#!/usr/bin/env python3
"""Read-only Analogue Memory inspection and Mario Party EEPROM search.

Search results are byte coincidences requiring game-specific investigation.
No Memory writer or save injection is implemented here.
"""

import argparse
import json
from pathlib import Path
import struct
import zlib

from cartridge import swap_units, validate_raw
from pak import sha256

MAX_MEMORY_BYTES = 32 * 1024 * 1024


def inspect_memory(data):
    if len(data) > MAX_MEMORY_BYTES or not data.startswith(b"\x89PNG\r\n\x1a\n"):
        raise ValueError("expected a PNG Memory no larger than 32 MiB")
    offset = 8
    chunks = []
    apmd = []
    ended = False
    image = False
    trailer = None
    metadata = {}
    signature_version = None
    while offset < len(data):
        remaining = data[offset:]
        if ended and len(remaining) == 96 and remaining.startswith(b"Analogue3DAnalog"):
            trailer = {"offset": offset, "size_bytes": 96, "sha256": sha256(remaining)}
            offset = len(data)
            break
        if len(data) - offset < 12:
            raise ValueError("truncated PNG chunk header or unrecognized trailer")
        size = struct.unpack_from(">I", data, offset)[0]
        end = offset + 12 + size
        if end > len(data):
            raise ValueError("truncated PNG chunk body")
        kind = data[offset + 4 : offset + 8]
        body = data[offset + 8 : end - 4]
        crc = struct.unpack_from(">I", data, end - 4)[0]
        if zlib.crc32(kind + body) & 0xFFFFFFFF != crc:
            raise ValueError("invalid PNG CRC for " + repr(kind))
        if not chunks and (kind != b"IHDR" or size != 13):
            raise ValueError("PNG must start with a 13-byte IHDR")
        if kind == b"IHDR":
            if chunks or not all(struct.unpack_from(">II", body)):
                raise ValueError("duplicate IHDR or invalid PNG dimensions")
        if kind == b"IDAT":
            if ended:
                raise ValueError("IDAT after IEND")
            image = True
        if kind == b"IEND":
            if ended or size:
                raise ValueError("invalid or duplicate IEND")
            ended = True
        if kind == b"tEXt" and b"\x00" in body:
            key, value = body.split(b"\x00", 1)
            if (
                key in (b"Software", b"Title", b"Source", b"A3DContent")
                and len(value) <= 512
            ):
                metadata[key.decode("ascii")] = value.decode("latin-1")
            if key == b"A3DSignature":
                signature_version = value.split(b";", 1)[0].decode(
                    "ascii", errors="replace"
                )
        if kind == b"apmd":
            apmd.append((offset + 8, body))
        chunks.append(
            {
                "type": kind.decode("ascii"),
                "offset": offset,
                "size_bytes": size,
                "crc_valid": True,
            }
        )
        offset = end
    if not ended or not image or len(apmd) != 1:
        raise ValueError("Memory requires IDAT, IEND and exactly one apmd state chunk")
    start, payload = apmd[0]
    magic = payload[:14].decode("ascii", errors="replace")
    supported = len(payload) == 0x810000 and magic in (
        "Ultra-FP64_R01",
        "Ultra-FP64_R02",
    )
    report = {
        "sha256": sha256(data),
        "size_bytes": len(data),
        "chunks": chunks,
        "state": {
            "offset": start,
            "size_bytes": len(payload),
            "magic": magic,
            "recognized_rdram_layout": supported,
        },
        "trailer": trailer,
        "metadata": metadata,
        "a3d_signature": {
            "present": signature_version is not None,
            "version": signature_version,
            "verified": False,
        },
        "hardware_tested": False,
        "read_only": True,
    }
    if supported:
        report["state"].update(rdram_offset=start + 0x10000, rdram_size_bytes=0x800000)
    return report, payload


def occurrences(haystack, needle):
    result = []
    offset = 0
    while len(result) < 65:
        found = haystack.find(needle, offset)
        if found < 0:
            break
        result.append(found)
        offset = found + 1
    return result[:64], len(result) > 64


def experiment(data, save, game):
    if game not in ("mario-party-1", "mario-party-2"):
        raise ValueError("unsupported experiment profile")
    validate_raw(save, "eeprom-4k")
    if not save.startswith(b"HUDSON"):
        raise ValueError("Mario Party EEPROM candidate lacks HUDSON signature")
    report, payload = inspect_memory(data)
    if not report["state"]["recognized_rdram_layout"]:
        raise ValueError(
            "EEPROM search requires a recognized uncompressed RDRAM layout"
        )
    target_id = "025b1beb" if game == "mario-party-1" else "6bb03f80"
    source_id = report["metadata"].get("Source")
    if source_id is not None and source_id.lower().removeprefix("0x") != target_id:
        raise ValueError(
            "PNG source identity differs from the selected experiment profile"
        )
    candidates = []
    for order, width in (("raw", 1), ("swap16", 2), ("swap32", 4)):
        expected = save if width == 1 else swap_units(save, width)
        for label, needle in (
            ("full-eeprom", expected),
            ("header-anchor-32", expected[:32]),
            ("signature-anchor-6", expected[:6]),
        ):
            matches, truncated = occurrences(payload, needle)
            candidates.append(
                {
                    "byte_order": order,
                    "match_type": label,
                    "matches": [
                        {
                            "state_offset": p,
                            "comparison_bytes": len(payload[p : p + len(expected)]),
                            "differing_bytes": sum(
                                a != b
                                for a, b in zip(
                                    payload[p : p + len(expected)], expected
                                )
                            ),
                            "candidate_window_sha256": sha256(
                                payload[p : p + len(expected)]
                            ),
                            "png_offset": report["state"]["offset"] + p,
                            "rdram_address": (
                                hex(0x80000000 + p - 0x10000)
                                if 0x10000 <= p < 0x810000
                                else None
                            ),
                        }
                        for p in matches
                    ],
                    "results_truncated": truncated,
                }
            )
    report["experiment"] = {
        "game": game,
        "target_cartridge_id": "025b1beb" if game == "mario-party-1" else "6bb03f80",
        "source_identity_check": (
            "matches-png-metadata" if source_id else "metadata-unavailable"
        ),
        "eeprom_sha256": sha256(save),
        "candidates": candidates,
        "classification": "experimental",
        "injection_validated": False,
        "interpretation": "Matches do not identify the live game context or demonstrate restoration. No bytes were written.",
    }
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("memory", type=Path)
    parser.add_argument("--save", type=Path)
    parser.add_argument(
        "--game", choices=("mario-party-1", "mario-party-2"), default="mario-party-1"
    )
    parser.add_argument(
        "--reported-firmware",
        help="owner-reported version, separate from encoded format magic",
    )
    args = parser.parse_args()
    try:
        if args.memory.stat().st_size > MAX_MEMORY_BYTES:
            raise ValueError("Memory exceeds 32 MiB")
        original = args.memory.read_bytes()
        report = (
            experiment(original, args.save.read_bytes(), args.game)
            if args.save
            else inspect_memory(original)[0]
        )
        if args.reported_firmware:
            report["owner_reported_firmware"] = args.reported_firmware
        if sha256(args.memory.read_bytes()) != sha256(original):
            raise ValueError("Memory changed concurrently during inspection")
        print(json.dumps(report, indent=2))
    except (ValueError, OSError) as error:
        parser.exit(1, f"inspection failed: {error}\n")


if __name__ == "__main__":
    main()

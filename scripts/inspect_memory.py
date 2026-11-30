#!/usr/bin/env python3
"""Read-only validation and metadata inspection of original Analogue Memories."""

import argparse
import json
from pathlib import Path
import struct
import zlib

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


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("memory", type=Path)
    parser.add_argument(
        "--reported-firmware",
        help="owner-reported version, separate from encoded format magic",
    )
    args = parser.parse_args()
    try:
        if args.memory.stat().st_size > MAX_MEMORY_BYTES:
            raise ValueError("Memory exceeds 32 MiB")
        original = args.memory.read_bytes()
        report = inspect_memory(original)[0]
        if args.reported_firmware:
            report["owner_reported_firmware"] = args.reported_firmware
        if sha256(args.memory.read_bytes()) != sha256(original):
            raise ValueError("Memory changed concurrently during inspection")
        print(json.dumps(report, indent=2))
    except (ValueError, OSError) as error:
        parser.exit(1, f"inspection failed: {error}\n")


if __name__ == "__main__":
    main()

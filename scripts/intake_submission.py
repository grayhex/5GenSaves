#!/usr/bin/env python3
"""Inspect a contributor ZIP privately; normalize only explicitly reviewed entries.

No extraction, network access, game guessing, publication or execution of uploads.
The JSON plan declares each member's game identity and source conversion profile.
"""

import argparse
import io
import json
from pathlib import Path, PurePosixPath
import stat
import zipfile

from cartridge import normalize
from inspect_memory import inspect_memory
from ps1_card import inspect_mcd
from pak import DEX_SIGNATURE, convert, inspect_pak, sha256

ROOT = Path(__file__).resolve().parents[1]
MAX_ARCHIVE = 32 * 1024 * 1024
MAX_TOTAL = 64 * 1024 * 1024
MAX_MEMBER = 16 * 1024 * 1024
MAX_MEMBERS = 1000
EXTENSIONS = {
    ".mcd",
    ".png",
    ".img",
    ".mpk",
    ".n64",
    ".eep",
    ".sra",
    ".srm",
    ".fla",
    ".sav",
    ".bin",
}
ROM_MAGIC = (b"\x80\x37\x12\x40", b"\x37\x80\x40\x12", b"\x40\x12\x37\x80")


def read_archive(data):
    """Bound all decompression and validate every path before reading payloads."""
    if len(data) > MAX_ARCHIVE:
        raise ValueError("archive exceeds 32 MiB intake limit")
    archive = zipfile.ZipFile(io.BytesIO(data))
    infos = archive.infolist()
    if len(infos) > MAX_MEMBERS or sum(i.file_size for i in infos) > MAX_TOTAL:
        raise ValueError("too many members or oversized uncompressed archive")
    seen = set()
    for info in infos:
        name = info.filename
        path = PurePosixPath(name)
        if (
            info.orig_filename != name
            or path.is_absolute()
            or ".." in path.parts
            or "\\" in name
            or ":" in name
            or "\x00" in name
            or name.rstrip("/") != path.as_posix()
            or name in seen
        ):
            raise ValueError("unsafe or duplicate ZIP member")
        seen.add(name)
        if info.flag_bits & 1 or stat.S_ISLNK(info.external_attr >> 16):
            raise ValueError("encrypted or symlink ZIP member")
        if info.file_size > MAX_MEMBER:
            raise ValueError("oversized ZIP member")
    files = {}
    for info in infos:
        if not info.is_dir():
            with archive.open(info) as stream:
                payload = stream.read(MAX_MEMBER + 1)
            if len(payload) != info.file_size or len(payload) > MAX_MEMBER:
                raise ValueError("ZIP member size mismatch")
            files[info.filename] = payload
    archive.close()
    return files


def filter_file(name, data):
    if data.startswith(ROM_MAGIC):
        raise ValueError("ROM rejected")
    suffix = PurePosixPath(name).suffix.lower()
    if suffix not in EXTENSIONS or PurePosixPath(name).name.startswith("."):
        raise ValueError(
            "unsupported file type (states, ROMs and unrelated files are excluded)"
        )
    if suffix == ".n64" and not data.startswith(DEX_SIGNATURE):
        raise ValueError(".n64 accepted only with a signed DexDrive header")
    sizes = {
        ".mcd": {131072},
        ".img": {32768},
        ".mpk": {32768, 131072, 262144},
        ".eep": {512, 2048, 4096, 16384},
        ".sra": {32768},
        ".srm": {32768, 296960},
        ".fla": {131072, 262144},
        ".sav": {512, 2048, 4096, 16384, 32768, 131072, 262144, 296960},
    }
    if suffix in sizes and len(data) not in sizes[suffix]:
        raise ValueError(
            "truncated or unsupported save size; missing bytes are never invented"
        )
    if suffix == ".png":
        inspect_memory(data)
    elif suffix not in (".n64", ".bin") and len(set(data)) <= 1:
        raise ValueError("blank save")


def normalize_entry(data, entry):
    """Existing strict converters remain the only conversion implementation."""
    kind, profile = entry["type"], entry["profile"]
    recipe = entry.get("conversion", {})
    if kind == "memory-card" and profile == "ps1-mcd":
        output = data
        inspection = inspect_mcd(data)
    elif kind == "controller-pak":
        output = convert(data, profile, **recipe)
        inspection = inspect_pak(output)
        if any(n["game_code"] != entry["game_code"] for n in inspection["notes"]):
            raise ValueError("Pak includes another game or region")
    elif kind == "cartridge-save":
        output = normalize(data, entry["memory_type"], profile, **recipe)
        inspection = None
    elif kind == "memories" and profile == "analogue-memory":
        inspect_memory(data)
        if not entry.get("three_dos_version") or entry.get("revision") is None:
            raise ValueError("Memory needs exact revision and source 3DOS version")
        output, inspection = data, None
    else:
        raise ValueError("unsupported save type or profile")
    return output, inspection


def audit(data, plan=(), output=None):
    files = read_archive(data)
    report = {"archive_sha256": sha256(data), "files": [], "candidates": []}
    for name, payload in files.items():
        row = {"member": name, "size_bytes": len(payload), "sha256": sha256(payload)}
        try:
            filter_file(name, payload)
            row["status"] = "needs-review"
        except ValueError as error:
            row.update(status="excluded", reason=str(error))
        report["files"].append(row)
    accepted = {r["member"] for r in report["files"] if r["status"] == "needs-review"}
    for index, entry in enumerate(plan):
        row = {"selection": entry, "status": "blocked"}
        try:
            if entry["member"] not in accepted:
                raise ValueError(
                    "selected member is missing or rejected by file filter"
                )
            payload = files[entry["member"]]
            normalized, inspection = normalize_entry(payload, entry)
            row.update(
                status="format-validated",
                source_sha256=sha256(payload),
                sha256=sha256(normalized),
                size_bytes=len(normalized),
                hardware_tested=False,
            )
            if inspection:
                row["inspection"] = inspection
            if output:
                name = f"candidate-{index:04d}.raw"
                (output / name).write_bytes(normalized)
                row["output"] = name
        except (ValueError, KeyError) as error:
            row["reason"] = str(error)
        report["candidates"].append(row)
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument(
        "--plan", type=Path, help="reviewed JSON list of explicit selections"
    )
    parser.add_argument(
        "--output", type=Path, required=True, help="private directory outside checkout"
    )
    args = parser.parse_args()
    output = args.output.resolve()
    if output.is_relative_to(ROOT):
        parser.error("intake output must stay outside checkout")
    output.mkdir(parents=True, exist_ok=True)
    with args.archive.open("rb") as stream:
        data = stream.read(MAX_ARCHIVE + 1)
    plan = json.loads(args.plan.read_text()) if args.plan else []
    if isinstance(plan, dict):
        plan = [c["selection"] for c in plan["candidates"]]
    report = audit(data, plan, output)
    (output / "report.json").write_text(
        json.dumps(report, indent=2, ensure_ascii=False) + "\n"
    )
    print(
        f"Inspected {len(report['files'])} files; {sum(x['status'] == 'format-validated' for x in report['candidates'])} normalized candidates. Nothing published."
    )


if __name__ == "__main__":
    main()

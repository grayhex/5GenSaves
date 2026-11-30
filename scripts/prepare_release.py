#!/usr/bin/env python3
"""Prepare approved bundled saves; no player-side conversion is needed."""

import argparse
import json
from pathlib import Path
from catalog import ROOT, build, safe_path
from releases import package_spec, zip_bytes, digest


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--id", required=True)
    parser.add_argument(
        "--device",
        required=True,
        choices=[
            "analogue3d-memory",
            "analogue3d-controller-pak",
            "summercart64",
            "everdrive64",
        ],
    )
    parser.add_argument(
        "--game-folder", help="Verified exact Analogue folder, including cartridge ID"
    )
    parser.add_argument(
        "--rom-basename", help="SummerCart64 game filename without extension"
    )
    args = parser.parse_args()
    save = next((s for s in build()["saves"] if s["id"] == args.id), None)
    if save is None:
        parser.error("unknown save ID")
    spec = package_spec(
        save, args.device, game_folder=args.game_folder, rom_basename=args.rom_basename
    )
    data = safe_path(ROOT, save["artifact"]["path"]).read_bytes()
    package = zip_bytes(spec["member"], data)
    relative = Path(save["artifact"]["path"]).parent / (args.device + ".zip")
    safe_path(ROOT, relative.as_posix()).write_bytes(package)
    record = {
        "save_id": args.id,
        **spec,
        "path": relative.as_posix(),
        "sha256": digest(package),
        "size_bytes": len(package),
    }
    if args.game_folder:
        record["game_folder"] = args.game_folder
    if args.rom_basename:
        record["rom_basename"] = args.rom_basename
    path = ROOT / "data/downloads.json"
    records = json.loads(path.read_text())
    records = [
        r for r in records if (r["save_id"], r["device"]) != (args.id, args.device)
    ] + [record]
    path.write_text(
        json.dumps(
            sorted(records, key=lambda r: (r["save_id"], r["device"])),
            ensure_ascii=False,
            indent=2,
        )
        + "\n"
    )
    print(relative)


if __name__ == "__main__":
    main()

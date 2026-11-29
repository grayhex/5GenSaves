#!/usr/bin/env python3
"""Verify a user-downloaded original and materialize a catalog save locally."""

import argparse
from pathlib import Path

from catalog import ROOT, build, safe_path, validate_artifact, load
from pak import convert, sha256


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("save_id")
    parser.add_argument(
        "--source",
        type=Path,
        required=True,
        help="original downloaded file, extracted from ZIP if necessary",
    )
    parser.add_argument(
        "--dest", type=Path, required=True, help="output directory outside the checkout"
    )
    args = parser.parse_args()
    try:
        catalog = build()
        item = next((s for s in catalog["saves"] if s["id"] == args.save_id), None)
        if item is None:
            raise ValueError("unknown save ID")
        destination = args.dest.resolve()
        if destination.is_relative_to(ROOT.resolve()):
            raise ValueError(
                "use a destination outside the checkout for external saves"
            )
        data = args.source.read_bytes()
        source = item["source"]
        if len(data) != source["size_bytes"] or sha256(data) != source["sha256"]:
            raise ValueError("original file size or SHA-256 differs from catalog")
        if item["type"] == "controller-pak":
            conversion = item["conversion"]
            data = convert(
                data,
                source["format"],
                conversion.get("bank"),
                conversion["repair_dex_checksums"],
                conversion["pad_free_pages"],
            )
        cart = next(
            c
            for c in load(ROOT / "data/cartridges.json")["cartridges"]
            if (c["region"], c["cartridge_id"])
            == (item["region"], item["cartridge_id"])
        )
        validate_artifact(item, data, cart)
        target = safe_path(destination, item["artifact"]["path"])
        target.parent.mkdir(parents=True, exist_ok=True)
        with target.open("xb") as stream:
            stream.write(data)
        print(f"Created {target}")
        print(f"SHA-256 {sha256(data)}")
        print("Compatibility " + item["compatibility"]["status"])
        print(
            "Game progress claims require in-game verification. Back up your SD card before manual installation."
        )
    except (ValueError, OSError) as error:
        parser.exit(1, f"materialization failed: {error}\n")


if __name__ == "__main__":
    main()

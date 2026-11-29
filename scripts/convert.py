#!/usr/bin/env python3
"""Convert DexDrive/raw/multi-pak to a validated Analogue 3D RAW pak."""

import argparse
import json
from pathlib import Path
from pak import convert, inspect_pak, sha256


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument(
        "--format", required=True, choices=("dexdrive", "raw", "multipak")
    )
    parser.add_argument("--bank", type=int)
    parser.add_argument("--repair-dex-checksums", action="store_true")
    parser.add_argument("--pad-free-pages", action="store_true")
    args = parser.parse_args()
    try:
        source = args.input.read_bytes()
        output = convert(
            source,
            args.format,
            args.bank,
            args.repair_dex_checksums,
            args.pad_free_pages,
        )
        # Exclusive creation preserves existing saves, including the input itself.
        with args.output.open("xb") as stream:
            stream.write(output)
        print(
            json.dumps(
                {
                    "input_sha256": sha256(source),
                    "output_sha256": sha256(output),
                    "repair_dex_checksums": args.repair_dex_checksums,
                    "pad_free_pages": args.pad_free_pages,
                    "inspection": inspect_pak(output),
                },
                indent=2,
            )
        )
    except (ValueError, OSError) as error:
        parser.exit(1, f"conversion failed: {error}\n")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Convert a known cartridge save profile to exact-size big-endian RAW."""

import argparse
import json
from pathlib import Path
from cartridge import FORMATS, MEMORY_SIZES, normalize
from pak import sha256


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--memory-type", required=True, choices=MEMORY_SIZES)
    parser.add_argument("--format", required=True, choices=FORMATS)
    parser.add_argument("--padding-byte", type=int, choices=(0, 170, 255))
    parser.add_argument("--note-slot", type=int, choices=range(16))
    parser.add_argument("--wii-member")
    args = parser.parse_args()
    try:
        source = args.input.read_bytes()
        output = normalize(
            source,
            args.memory_type,
            args.format,
            padding_byte=args.padding_byte,
            note_slot=args.note_slot,
            wii_member=args.wii_member,
        )
        with args.output.open("xb") as stream:
            stream.write(output)
        print(
            json.dumps(
                {
                    "input_sha256": sha256(source),
                    "output_sha256": sha256(output),
                    "memory_type": args.memory_type,
                    "byte_order": "big-endian",
                    "size_bytes": len(output),
                    "hardware_tested": False,
                },
                indent=2,
            )
        )
    except (ValueError, OSError) as error:
        parser.exit(1, f"normalization failed: {error}\n")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Prepare shared SC64 / ED64 player ZIPs for approved project-hosted saves."""

import json
from pathlib import PurePosixPath

from bundles import bundle_spec, bundle_bytes
from catalog import ROOT, build, safe_path
from pak import sha256


def main():
    catalog = build()
    records = []
    for save in catalog["saves"]:
        if save["distribution"]["mode"] != "bundled" or save["type"] == "memories":
            continue
        if not {"summercart64", "everdrive64"}.issubset(
            d["device"] for d in save["downloads"]
        ):
            continue
        spec = bundle_spec(save)
        payload = safe_path(ROOT, save["artifact"]["path"]).read_bytes()
        data = bundle_bytes(spec["members"], payload)
        path = str(PurePosixPath(save["artifact"]["path"]).parent / "flashcarts.zip")
        safe_path(ROOT, path).write_bytes(data)
        records.append(
            {
                "save_id": save["id"],
                **spec,
                "path": path,
                "sha256": sha256(data),
                "size_bytes": len(data),
            }
        )
    (ROOT / "data/bundles.json").write_text(
        json.dumps(records, indent=2, ensure_ascii=False) + "\n"
    )
    print(
        f"Prepared {len(records)} shared player ZIPs; individual integration exports retained."
    )


if __name__ == "__main__":
    main()

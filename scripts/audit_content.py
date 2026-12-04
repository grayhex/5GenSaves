#!/usr/bin/env python3
"""Recheck actual download payloads against normalized originals, privately.

Only receipts and content identities enter the repository. External binaries
remain in the private cache; Controller Pak identity ignores filesystem layout
but preserves every note header, name, extension and payload.
"""

import argparse
import concurrent.futures
import io
import json
from pathlib import Path
from urllib.request import urlopen
import zipfile

from catalog import ROOT, build
from intake_submission import read_archive
from linked import BASE, equivalent_paks
from pak import inspect_pak, sha256
from transform import transform
from content import content_id, game_content_digest


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, required=True)
    parser.add_argument("--community-archive", type=Path, required=True)
    parser.add_argument(
        "--source-archive",
        type=Path,
        action="append",
        default=[],
        help="Additional submitted source ZIP; repeat for each contribution",
    )
    parser.add_argument("--refresh", action="store_true")
    parser.add_argument("--checked-on", required=True)
    args = parser.parse_args()
    cache = args.cache.resolve()
    if cache.is_relative_to(ROOT):
        parser.error("cache must stay outside checkout")
    cache.mkdir(parents=True, exist_ok=True)
    catalog = build(skip_content_audit=True)
    source_archives = [args.community_archive, *args.source_archive]
    submitted = {}
    for path in source_archives:
        data = path.read_bytes()
        submitted[sha256(data)] = data
        if data.startswith(b"PK\x03\x04"):
            for member in read_archive(data).values():
                submitted[sha256(member)] = member
    originals = {
        s["source"]["sha256"]: s["source"]["mirror_url"]
        for s in catalog["historical_sources"]
    }
    codes = {
        cid: g["game_code"] for g in catalog["games"] for cid in g["cartridge_ids"]
    }

    def fetch(url):
        if not url.startswith(BASE):
            raise ValueError("audit downloads must use the pinned source archive")
        target = cache / (sha256(url.encode()) + ".bin")
        if args.refresh or not target.exists():
            with urlopen(url, timeout=45) as response:
                data = response.read(4 * 1024 * 1024 + 1)
            if len(data) > 4 * 1024 * 1024:
                raise ValueError("oversized audit input")
            target.write_bytes(data)
        return target.read_bytes()

    ready = [s for s in catalog["saves"] if s["downloads"]]
    urls = set()
    for save in ready:
        if save["distribution"]["mode"] == "external":
            urls.add(originals[save["source"]["sha256"]])
        urls.update(
            d["url"] for d in save["downloads"] if d.get("delivery") == "external"
        )
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        downloaded = dict(zip(sorted(urls), pool.map(fetch, sorted(urls))))
    records = []
    for save in ready:
        if save["distribution"]["mode"] == "bundled":
            canonical = (ROOT / save["artifact"]["path"]).read_bytes()
            original = submitted.get(save["source"]["sha256"])
            if original is None:
                parser.error(
                    "Missing original ZIP for "
                    + save["id"]
                    + "; supply --source-archive"
                )
        else:
            original = downloaded[originals[save["source"]["sha256"]]]
            canonical = transform(save, original)
        if (
            sha256(original) != save["source"]["sha256"]
            or len(original) != save["source"]["size_bytes"]
        ):
            raise ValueError("original source differs: " + save["id"])
        if (
            transform(save, original) != canonical
            or sha256(canonical) != save["artifact"]["sha256"]
        ):
            raise ValueError("original normalization differs: " + save["id"])
        row = {
            "save_id": save["id"],
            "source_sha256": save["source"]["sha256"],
            "normalization_profile": save["source"]["format"],
            "conversion": save["conversion"],
            "type": save["type"],
            "game_code": codes[save["cartridge_id"]],
            "canonical_sha256": sha256(canonical),
            "content_digest": game_content_digest(save, canonical),
            "content_id": content_id(save, canonical, codes[save["cartridge_id"]]),
            "downloads": [],
        }
        for download in save["downloads"]:
            if download.get("delivery") == "external":
                data = downloaded[download["url"]]
                payload = data
            else:
                data = (ROOT / download["path"]).read_bytes()
                with zipfile.ZipFile(io.BytesIO(data)) as archive:
                    if archive.namelist() != [download["member"]]:
                        raise ValueError("unexpected device ZIP members")
                    payload = archive.read(download["member"])
            if (
                sha256(data) != download["sha256"]
                or len(data) != download["size_bytes"]
            ):
                raise ValueError("download hash/size differs: " + save["id"])
            if save["type"] == "controller-pak":
                equivalent_paks(canonical, payload)
                inspect_pak(payload)
            elif payload != canonical:
                raise ValueError(
                    "download changes cartridge/Memory contents: " + save["id"]
                )
            if (
                download["media"] != save["type"]
                or content_id(save, payload, codes[save["cartridge_id"]])
                != row["content_id"]
            ):
                raise ValueError("download changes medium or game content")
            row["downloads"].append(
                {
                    "device": download["device"],
                    "location": download.get("url", download.get("path")),
                    "sha256": download["sha256"],
                    "payload_sha256": sha256(payload),
                    "same_game_content": True,
                }
            )
        if save.get("flashcart_bundle"):
            bundle = save["flashcart_bundle"]
            with zipfile.ZipFile(ROOT / bundle["path"]) as archive:
                for member in bundle["members"].values():
                    if archive.read(member) != canonical:
                        raise ValueError("shared ZIP changes canonical content")
            row["bundle_sha256"] = bundle["sha256"]
        records.append(row)
    groups = {}
    for record in records:
        groups.setdefault(record["content_id"], []).append(record["save_id"])
    report = {
        "checked_on": args.checked_on,
        "scope": "Every ready save and device export; game progress claims are not hardware-tested",
        "records": sorted(records, key=lambda r: r["save_id"]),
        "equivalent_sources": [sorted(ids) for ids in groups.values() if len(ids) > 1],
    }
    (ROOT / "data/content-audit.json").write_text(json.dumps(report, indent=2) + "\n")
    print(
        f"Checked {len(records)} ready saves, {sum(len(r['downloads']) for r in records)} exports and {len(urls)} actual pinned URLs; {len(groups)} distinct content variants; {len(report['equivalent_sources'])} equivalent-source groups; no payload mismatches."
    )


if __name__ == "__main__":
    main()

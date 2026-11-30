#!/usr/bin/env python3
"""Index verified, prepared archive files as external downloads, never mirrors.

All binary inputs remain in the explicit private cache. Only measured metadata,
standard manifests and links to the source archive are committed.
"""

import argparse
import concurrent.futures
import csv
import io
import json
from pathlib import Path, PurePosixPath

from catalog import ROOT, safe_path
from import_historical import fetch, COMMIT
from linked import external_spec, equivalent_paks
from pak import sha256
from cartridge import validate_raw, EXTENSIONS
from transform import transform
from urllib.parse import unquote


def write(path, value):
    path = safe_path(ROOT, path.relative_to(ROOT).as_posix())
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n")


def audit(source, game, csv_game, cache):
    n = source["normalization"]
    if n["status"] != "validated":
        return None, "normalization blocked"
    if (
        source["curator_review"]["status"] == "revision mismatch"
        or "byte order is assumed" in source["curator_review"]["notes"]
    ):
        return None, "unresolved revision or byte order"
    devices = (
        ["analogue3d-controller-pak", "summercart64", "everdrive64"]
        if source["type"] == "controller-pak"
        else ["summercart64", "everdrive64"]
    )
    paths = {
        "analogue3d-controller-pak": csv_game["pak_a3d_file"],
        "summercart64": csv_game["pak_mpk_file"]
        if source["type"] == "controller-pak"
        else csv_game["cart_sc64_file"],
        "everdrive64": csv_game["pak_mpk_file"]
        if source["type"] == "controller-pak"
        else csv_game["cart_everdrive_file"],
    }
    folder = (
        PurePosixPath(csv_game["pak_a3d_file"]).parent.name
        if source["type"] == "controller-pak"
        else None
    )
    original_path = unquote(source["source"]["mirror_url"].split("/" + COMMIT + "/")[1])
    original, _ = fetch(original_path, cache)
    if sha256(original) != source["source"]["sha256"]:
        raise ValueError("original input hash mismatch")
    canonical = transform(
        {
            "type": source["type"],
            "source": {"format": n["profile"]},
            "conversion": n["recipe"],
            **(
                {"memory_type": source["memory_type"]}
                if "memory_type" in source
                else {}
            ),
        },
        original,
    )
    if sha256(canonical) != n["sha256"]:
        raise ValueError("canonical normalization hash mismatch")
    passed = []
    for device in devices:
        data, url = fetch(paths[device], cache)
        if len(data) != n["size_bytes"]:
            return (
                None,
                f"{device}: prepared artifact size differs from strict normalization",
            )
        verification = {"method": "byte-identical", "canonical_sha256": n["sha256"]}
        if source["type"] == "controller-pak":
            try:
                inspection, directory_hash = equivalent_paks(canonical, data)
            except ValueError as error:
                return None, f"{device}: {error}"
            if sha256(data) != n["sha256"]:
                verification.update(
                    method="controller-pak-notes",
                    inspection=inspection,
                    directory_sha256=directory_hash,
                )
        else:
            validate_raw(data, source["memory_type"])
            if sha256(data) != n["sha256"]:
                return (
                    None,
                    f"{device}: prepared cartridge bytes differ from strict normalization",
                )
        passed.append((device, url, sha256(data), len(data), verification))
    return (source, game, folder, passed), None


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--cache", required=True, type=Path)
    args = p.parse_args()
    cache = args.cache.resolve()
    if cache.is_relative_to(ROOT):
        p.error("binary cache must be outside checkout")
    cache.mkdir(parents=True, exist_ok=True)
    report = json.loads((ROOT / "data/historical.json").read_text())
    csv_bytes, _ = fetch("data/games.csv", cache)
    if sha256(csv_bytes) != report["provenance"]["games_csv_sha256"]:
        raise ValueError("CSV snapshot differs")
    rows = {
        r["a3d_cart_id"]: r
        for r in csv.DictReader(io.StringIO(csv_bytes.decode("utf-8-sig")))
    }
    games = {g["id"]: g for g in report["games"]}
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        results = list(
            pool.map(
                lambda s: audit(s, games[s["game_id"]], rows[s["cartridge_id"]], cache),
                report["sources"],
            )
        )
    registry = json.loads((ROOT / "data/cartridges.json").read_text())
    carts = {c["cartridge_id"]: c for c in registry["cartridges"]}
    existing = [
        json.loads(path.read_text()) for path in (ROOT / "NTSC-U").glob("*/*/*.json")
    ]
    records = [
        r
        for r in json.loads((ROOT / "data/downloads.json").read_text())
        if r.get("delivery") != "external"
    ]
    counts = {}
    skipped = []
    for result, reason in results:
        if not result:
            skipped.append(reason)
            continue
        source, game, folder, passed = result
        cart = carts.get(source["cartridge_id"])
        if cart is None:
            cart = {
                "cartridge_id": source["cartridge_id"],
                "game": game["rom_basename"],
                "game_code": source["game_code"],
                "region": source["region"],
                "revision": source["revision"],
                "revision_status": "metadata-mapped",
                "source": f"https://github.com/heyjonanderson/N64GameSaves/blob/{report['provenance']['commit']}/data/games.csv",
            }
            carts[cart["cartridge_id"]] = cart
            registry["cartridges"].append(cart)
        save = next(
            (
                s
                for s in existing
                if s["cartridge_id"] == source["cartridge_id"]
                and s["type"] == source["type"]
                and s["artifact"]["sha256"] == source["normalization"]["sha256"]
            ),
            None,
        )
        if save is None:
            prefix = f"{source['region']}/{source['cartridge_id']}/{source['type']}/{source['id']}"
            filename = (
                "controller_pak.img"
                if source["type"] == "controller-pak"
                else "save." + EXTENSIONS[source["memory_type"]]
            )
            save = {
                "id": source["id"],
                "game": cart["game"],
                "cartridge_id": cart["cartridge_id"],
                "region": source["region"],
                "revision": cart["revision"],
                "type": source["type"],
                "description": source["description"],
                "author": source["author"],
                "source": {
                    "page_url": source["source"]["page_url"],
                    "download_url": source["source"]["mirror_url"],
                    "format": source["normalization"]["profile"],
                    "sha256": source["source"]["sha256"],
                    "size_bytes": source["source"]["size_bytes"],
                },
                "distribution": {
                    "mode": "external",
                    "permission": "not-established",
                    "evidence_url": None,
                },
                "conversion": source["normalization"]["recipe"],
                "artifact": {
                    "path": prefix + "/" + filename,
                    "sha256": source["normalization"]["sha256"],
                    "size_bytes": source["normalization"]["size_bytes"],
                },
                "compatibility": {
                    "status": "structurally-validated"
                    if source["type"] == "controller-pak"
                    else "format-validated",
                    "hardware_tested": False,
                    "three_dos_version": None,
                    "evidence_url": None,
                    "notes": "Format and source-archive output hashes checked; console restoration and progress have not been tested. Archive review: "
                    + source["curator_review"]["notes"],
                },
                "installation": {
                    "category": "direct"
                    if source["type"] == "controller-pak"
                    else "hardware-required",
                    "method": "sd-card-controller-pak"
                    if source["type"] == "controller-pak"
                    else "programmer-or-flashcart",
                    "requirements": []
                    if source["type"] == "controller-pak"
                    else [
                        "Compatible flashcart or cartridge programmer",
                        "Matching USA game and a backup of the existing save",
                    ],
                },
            }
            if source["type"] == "controller-pak":
                save["inspection"] = source["normalization"]["inspection"]
            else:
                save["memory_type"] = source["memory_type"]
                save["artifact"]["byte_order"] = "big-endian"
            if source["curator_review"]["status"] != "ready":
                save["progress_label"] = (
                    "Checkpoint"
                    if any(
                        w in source["curator_review"]["notes"].lower()
                        for w in (
                            "final",
                            "late-game",
                            "mid-game",
                            "last level",
                            "level saves",
                            "mid/late",
                        )
                    )
                    else "Shared Progress"
                )
            write(ROOT / (prefix + ".json"), save)
            existing.append(save)
        for device, url, export_hash, export_size, verification in passed:
            spec = external_spec(
                save,
                device,
                rom_basename=game["rom_basename"],
                game_folder=folder if device == "analogue3d-controller-pak" else None,
            )
            if spec["url"] != url:
                raise ValueError("archive path disagrees with reviewed profile")
            records.append(
                {
                    "save_id": save["id"],
                    "historical_source_id": source["id"],
                    **spec,
                    "sha256": export_hash,
                    "size_bytes": export_size,
                    "verification": verification,
                    "checked_on": "2026-11-30",
                }
            )
            counts[device] = counts.get(device, 0) + 1
    registry["cartridges"].sort(
        key=lambda c: (c["region"], c["game"], c["cartridge_id"])
    )
    write(ROOT / "data/cartridges.json", registry)
    write(
        ROOT / "data/downloads.json",
        sorted(records, key=lambda r: (r["save_id"], r["device"])),
    )
    print(
        "Verified linked exports:",
        counts,
        "games:",
        len({r["save_id"] for r in records}),
        "not promoted:",
        len(skipped),
    )
    from collections import Counter

    print("Reasons:", dict(Counter(skipped)))


if __name__ == "__main__":
    main()

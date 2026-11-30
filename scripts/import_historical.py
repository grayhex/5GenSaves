#!/usr/bin/env python3
"""Audit pinned historical metadata and originals; never publish save binaries.

Network downloads and normalized files stay in the explicitly supplied cache,
which must be outside this checkout. The committed report contains facts only.
The source metadata is MIT; its license explicitly excludes save files.
"""

import argparse
import concurrent.futures
import csv
import hashlib
import io
import json
from pathlib import Path
import re
import urllib.parse
import urllib.request
import zipfile

import Crypto  # noqa: F401 — Fail early if the declared conversion dependency is missing.

from cartridge import normalize
from pak import convert, inspect_pak

ROOT = Path(__file__).resolve().parents[1]
COMMIT = "5356501d464ca33016aede05386f153e6bc7cc9c"
REPO = "heyjonanderson/N64GameSaves"
BASE = f"https://raw.githubusercontent.com/{REPO}/{COMMIT}/"
MEMORY = {
    "EEPROM 4Kbit": "eeprom-4k",
    "EEPROM 16Kbit": "eeprom-16k",
    "SRAM 256Kbit": "sram",
    "FlashRAM 1Mbit": "flashram",
}


def sha(data):
    return hashlib.sha256(data).hexdigest()


def fetch(path, cache):
    url = BASE + urllib.parse.quote(path, safe="/")
    destination = cache / (hashlib.sha256(path.encode()).hexdigest() + ".bin")
    if destination.exists():
        data = destination.read_bytes()
    else:
        with urllib.request.urlopen(url, timeout=60) as response:
            data = response.read(4 * 1024 * 1024 + 1)
        if len(data) > 4 * 1024 * 1024:
            raise ValueError("oversized input")
        destination.write_bytes(data)
    if data.startswith(
        (
            b"\x80\x37\x12\x40",
            b"\x37\x80\x40\x12",
            b"\x40\x12\x37\x80",
            b"<!DOCTYPE",
            b"<html",
        )
    ):
        raise ValueError("ROM or HTML input rejected")
    return data, url


def normalize_original(record, game, data):
    recipe = {"repair_dex_checksums": False, "pad_free_pages": False}
    kind = record["save_kind"]
    fmt = record["original_format"].lower()
    if kind == "controller pak":
        if len(data) in (4 * 32768, 8 * 32768):
            profile = "multipak"
            recipe["bank"] = 0
        elif len(data) == 32768:
            profile = "raw"
        else:
            profile = "dexdrive"
        # Only the converter's bounded checksum repair and unallocated-tail
        # padding are allowed. Never fabricate missing live pages.
        failures = []
        for repair, pad in [(False, False), (True, False), (False, True), (True, True)]:
            try:
                output = convert(data, profile, recipe.get("bank"), repair, pad)
                inspection = inspect_pak(output)
                if any(
                    n["game_code"] != game["game_code"] for n in inspection["notes"]
                ):
                    raise ValueError(
                        "Controller Pak note game/region differs from metadata"
                    )
                recipe.update(repair_dex_checksums=repair, pad_free_pages=pad)
                return output, profile, recipe, inspection
            except ValueError as error:
                failures.append(str(error))
        raise ValueError(failures[-1])
    memory = MEMORY[game["cart_save_type"]]
    if data.startswith(b"PK\x03\x04"):
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            extension = (
                ".eep"
                if memory.startswith("eeprom")
                else ".sra"
                if memory == "sram"
                else ".fla"
            )
            candidates = [
                x for x in archive.infolist() if x.filename.lower().endswith(extension)
            ]
            if len(candidates) != 1 or candidates[0].file_size > 1024 * 1024:
                raise ValueError("ambiguous or oversized save archive")
            recipe["archive_member"] = candidates[0].filename
            data = archive.read(candidates[0])
    if "dexdrive" in fmt:
        profile = "dexdrive-gameshark"
        slots = [
            slot
            for slot in range(16)
            if data[4160 + 768 + slot * 32 : 4160 + 774 + slot * 32]
            == bytes.fromhex("3badd1e5fade")
        ]
        if len(slots) != 1:
            raise ValueError("GameShark backup note is missing or ambiguous")
        recipe["note_slot"] = slots[0]
    elif "wii" in fmt:
        profile = "wii-vc-export"
        match = re.search(
            r"extracted ((?:EEP|RAM)_[A-Z0-9]{4})", game["cart_conversion"]
        )
        if not match:
            raise ValueError("Wii member not identified")
        recipe["wii_member"] = match[1]
    elif "native" in fmt or "summercart" in fmt:
        profile = "raw"
    else:
        profile = "project64"
    kwargs = {k: recipe[k] for k in ("note_slot", "wii_member") if k in recipe}
    try:
        output = normalize(data, memory, profile, **kwargs)
    except ValueError:
        # Permit trimming only when the strict implementation verifies every
        # extra byte. Missing allocated bytes remain rejected.
        for padding in (0, 170, 255):
            try:
                output = normalize(
                    data, memory, profile, padding_byte=padding, **kwargs
                )
                recipe["padding_byte"] = padding
                break
            except ValueError:
                if padding == 255:
                    raise
    return output, profile, recipe, None


def audit(pair, cache):
    record, game = pair
    identity = re.sub("[^a-z0-9]+", "-", game["game_code"].lower()).strip("-")
    entry = {
        "id": f"historical-{identity}-{'pak' if record['save_kind'] == 'controller pak' else 'cart'}",
        "game_id": "ntsc-u-" + identity,
        "game": record["game"],
        "region": "NTSC-U",
        "cartridge_id": game["a3d_cart_id"],
        "revision": game["header_version"],
        "game_code": game["game_code"],
        "type": "controller-pak"
        if record["save_kind"] == "controller pak"
        else "cartridge-save",
        "description": record["stated_completion"] or "Progress not stated by source",
        "author": record["creator"] or "Unknown",
        "source": {
            "page_url": record["source_page"],
            "download_url": record["direct_url"],
            "format_description": record["original_format"],
            "upload_date": record["upload_date"],
            "stated_version": record["source_stated_version"],
        },
        "distribution": {
            "mode": "external",
            "permission": "not-established",
            "evidence_url": None,
            "notes": record["redistribution_note"],
        },
        "compatibility": {
            "hardware_tested": False,
            "status": "unverified",
            "notes": "Source progress claims have not been tested. Redistribution permission has not been established.",
        },
        "normalization": {"status": "blocked"},
    }
    if entry["type"] == "cartridge-save":
        entry["memory_type"] = MEMORY[game["cart_save_type"]]
    try:
        original, url = fetch(record["original_location"], cache)
        entry["source"].update(
            mirror_url=url, sha256=sha(original), size_bytes=len(original)
        )
        try:
            output, profile, recipe, inspection = normalize_original(
                record, game, original
            )
            destination = cache / (entry["id"] + ".raw")
            destination.write_bytes(output)
            entry["normalization"] = {
                "status": "validated",
                "profile": profile,
                "recipe": recipe,
                "sha256": sha(output),
                "size_bytes": len(output),
            }
            if inspection:
                entry["normalization"]["inspection"] = inspection
            entry["compatibility"]["status"] = "format-validated"
        except (ValueError, KeyError, zipfile.BadZipFile) as error:
            entry["normalization"]["reason"] = str(error)
    except Exception as error:
        entry["normalization"]["reason"] = "Source unavailable: " + str(error)
    # Curator warnings are evidence, never overridden by successful parsing.
    prefix = "pak" if entry["type"] == "controller-pak" else "cart"
    entry["curator_review"] = {
        "status": game[prefix + "_status"],
        "notes": game[prefix + "_notes"],
    }
    return entry


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, required=True)
    args = parser.parse_args()
    cache = args.cache.resolve()
    if cache.is_relative_to(ROOT):
        parser.error("cache must be outside checkout")
    cache.mkdir(parents=True, exist_ok=True)
    games_bytes, _ = fetch("data/games.csv", cache)
    credits_bytes, _ = fetch("data/credits.csv", cache)
    games = {
        r["rom_file"]: r
        for r in csv.DictReader(io.StringIO(games_bytes.decode("utf-8-sig")))
    }
    credits = list(csv.DictReader(io.StringIO(credits_bytes.decode("utf-8-sig"))))
    pairs = [
        (r, games[r["rom_file"]])
        for r in credits
        if "(USA)" in r["rom_file"] or "(Japan, USA)" in r["rom_file"]
    ]
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        sources = list(pool.map(lambda pair: audit(pair, cache), pairs))
    report = {
        "provenance": {
            "repository": f"https://github.com/{REPO}",
            "commit": COMMIT,
            "metadata_license": "MIT",
            "license_url": BASE + "LICENSE",
            "games_csv_sha256": sha(games_bytes),
            "credits_csv_sha256": sha(credits_bytes),
            "save_files_license": "Excluded from MIT; individual permissions not established",
            "audited_on": "2026-11-29",
        },
        "games": [
            {
                "id": "ntsc-u-" + g["game_code"].lower(),
                "title": r["game"],
                "region": "NTSC-U",
                "game_code": g["game_code"],
                "cartridge_id": g["a3d_cart_id"],
                "revision": g["header_version"],
                "rom_basename": Path(g["rom_file"]).stem,
            }
            for r, g in pairs
        ],
        "sources": sorted(sources, key=lambda x: x["id"]),
    }
    (ROOT / "data/historical.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n"
    )
    print(
        f"Audited {len(sources)} originals; {sum(x['normalization']['status'] == 'validated' for x in sources)} strictly normalized; binaries remain private."
    )


if __name__ == "__main__":
    main()

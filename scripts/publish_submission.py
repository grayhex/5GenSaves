#!/usr/bin/env python3
"""Publish one reviewed N64 issue attachment using the existing catalog tooling."""

import argparse
import json
import os
import re
import subprocess
import tempfile
import sys
import shutil
from datetime import datetime, timezone
from pathlib import Path

from bundles import bundle_bytes, bundle_spec
from cartridge import EXTENSIONS, MEMORY_SIZES, normalize
from catalog import ROOT, build, load
from content import content_id, game_content_digest
from fetch_submission import attachment_url
from inspect_memory import inspect_memory
from intake_submission import filter_file, read_archive
from pak import DEX_SIGNATURE, convert, inspect_pak, sha256
from releases import package_spec, zip_bytes
from transform import transform
from jsonschema import Draft202012Validator


def sections(body):
    chunks = re.split(r"(?m)^### (.+)\s*$", body)
    return {chunks[i].strip(): chunks[i + 1].strip() for i in range(1, len(chunks), 2)}


def answer(fields, name):
    value = fields.get(name, "").strip()
    return "" if value == "_No response_" else value


def title_key(title):
    return re.sub(r"[^a-z0-9]", "", re.sub(r"\([^)]*\)", "", title).lower())


def prepare_save(
    root,
    issue,
    archive,
    *,
    cartridge_id=None,
    profile="auto",
    memory_type="auto",
    member=None,
):
    fields = sections(issue["body"])
    permission = answer(fields, "Permission and privacy")
    if not re.search(r"(?im)^- \[x\] I have the right to share", permission):
        raise ValueError("The issue must include its checked redistribution grant")
    if not re.search(r"(?im)^- \[x\] I (?:understand|checked)", permission):
        raise ValueError(
            "The issue must include its checked public-file/privacy confirmation"
        )
    if "NTSC-U" not in answer(fields, "Cartridge region"):
        raise ValueError("This action currently publishes NTSC-U N64 submissions")
    game = answer(fields, "Game title")
    folder = answer(fields, "SD card game folder or game filename (if available)")
    registry = load(root / "data/cartridges.json")["cartridges"]
    candidates = [
        cart
        for cart in registry
        if cart["region"] == "NTSC-U" and title_key(cart["game"]) == title_key(game)
    ]
    folder_id = re.search(r"\b([0-9a-f]{8})\b", folder, re.I)
    selected_id = (
        cartridge_id.lower()
        if cartridge_id
        else (folder_id[1].lower() if folder_id else None)
    )
    if selected_id:
        candidates = [
            cart for cart in candidates if cart["cartridge_id"] == selected_id
        ]
    if len(candidates) != 1:
        raise ValueError(
            "Game identity is missing or ambiguous; supply a reviewed cartridge ID"
        )
    cart = candidates[0]
    files = read_archive(archive)
    accepted = {}
    for name, payload in files.items():
        try:
            filter_file(name, payload)
        except ValueError:
            continue
        accepted[name] = payload
    if member is None:
        if len(accepted) != 1:
            raise ValueError(
                "Choose one reviewed ZIP member; the archive has zero or multiple save candidates"
            )
        member = next(iter(accepted))
    if member not in accepted:
        raise ValueError("The selected ZIP member failed intake checks")
    payload = accepted[member]
    kind = answer(fields, "Save type")
    device = answer(fields, "Where did the save come from?")
    conversion = {"repair_dex_checksums": False, "pad_free_pages": False}
    firmware = None
    inspection = None
    if kind == "Original Analogue 3D Memory (PNG)":
        media = "memories"
        inspect_memory(payload)
        filename = Path(member).name
        firmware = answer(fields, "3DOS version")
        revision = answer(fields, "Cartridge revision (if known)")
        if (
            not firmware
            or not revision
            or revision != cart["revision"]
            or not folder_id
        ):
            raise ValueError(
                "A Memory needs its exact registered revision, source 3DOS and game-folder ID"
            )
        if not re.search(r" - \d{14}\.png$", filename):
            raise ValueError("Preserve the Memory's original timestamped filename")
        canonical, source_bytes, source_profile = payload, payload, "analogue-memory"
    elif "Controller Pak" in kind:
        media = "controller-pak"
        source_profile = (
            ("dexdrive" if payload.startswith(DEX_SIGNATURE) else "raw")
            if profile == "auto"
            else profile
        )
        canonical = convert(payload, source_profile)
        inspection = inspect_pak(canonical)
        if not inspection["notes"]:
            raise ValueError("The Controller Pak contains no game saves")
        if any(note["game_code"] != cart["game_code"] for note in inspection["notes"]):
            raise ValueError("The Pak contains a different game's notes or region")
        source_bytes, filename = archive, "controller_pak.img"
        conversion["archive_member"] = member
    elif "cartridge save" in kind.lower():
        media = "cartridge-save"
        if memory_type == "auto":
            existing = build(root)["saves"]
            types = {
                s["memory_type"]
                for s in existing
                if s["cartridge_id"] == cart["cartridge_id"] and s["type"] == media
            }
            if len(types) == 1:
                memory_type = types.pop()
            elif len(payload) in (512, 2048):
                memory_type = "eeprom-4k" if len(payload) == 512 else "eeprom-16k"
            else:
                raise ValueError("Supply the game's reviewed EEPROM/SRAM/FlashRAM type")
        if profile == "auto":
            if device.startswith("EverDrive") or device == "SummerCart64":
                source_profile = (
                    "everdrive-native" if device.startswith("EverDrive") else "raw"
                )
                if "older" in device.lower():
                    raise ValueError(
                        "Choose an explicit profile for an older EverDrive menu"
                    )
            elif device == "Project64":
                source_profile = "project64"
            elif device.startswith("RetroArch"):
                source_profile = "retroarch"
            elif (
                memory_type.startswith("eeprom")
                and len(payload) == MEMORY_SIZES[memory_type]
            ):
                source_profile = "raw"
            else:
                raise ValueError(
                    "Choose an explicit source profile; SRAM/FlashRAM byte order is ambiguous"
                )
        else:
            source_profile = profile
        canonical = normalize(payload, memory_type, source_profile)
        filename = "save." + EXTENSIONS[memory_type]
        source_bytes = archive
        conversion["archive_member"] = member
    else:
        raise ValueError(
            "This action handles N64 Memories, Controller Paks and cartridge saves"
        )
    description = answer(fields, "What does this save unlock or contain?")
    if not description:
        raise ValueError("Describe this exact file's progress before publication")
    description = re.sub(r"(?m)^[-*] ", "", description)
    source_url = attachment_url(
        re.search(
            r"https://github\.com/user-attachments/files/\d+/[^\s)]+\.zip",
            issue["body"],
            re.I,
        )[0]
    )
    save_id = "community-issue-" + str(issue["number"])
    relative = Path("NTSC-U") / cart["cartridge_id"] / media / save_id / filename
    restore_report = answer(
        fields, "Did you restore this exact file on real Analogue 3D hardware?"
    )
    details = answer(fields, "Device or emulator details (if known)")
    save = {
        "id": save_id,
        "game": cart["game"],
        "cartridge_id": cart["cartridge_id"],
        "region": "NTSC-U",
        "revision": cart["revision"],
        "type": media,
        "progress_label": "All Unlockables"
        if re.search(r"\ball (?:content|unlockables) unlocked\b", description, re.I)
        else "Checkpoint"
        if media == "memories"
        else "Shared Progress",
        "description": description,
        "author": answer(fields, "Credit name (optional)") or issue["user"]["login"],
        "source": {
            "page_url": issue["html_url"],
            "download_url": source_url,
            "format": source_profile,
            "sha256": sha256(source_bytes),
            "size_bytes": len(source_bytes),
        },
        "distribution": {
            "mode": "bundled",
            "permission": "contributor-grant",
            "evidence_url": issue["html_url"],
        },
        "artifact": {
            "path": relative.as_posix(),
            "sha256": sha256(canonical),
            "size_bytes": len(canonical),
        },
        "conversion": conversion,
        "compatibility": {
            "status": "format-validated",
            "hardware_tested": False,
            "three_dos_version": firmware,
            "evidence_url": issue["html_url"],
            "notes": f"Contributor restore report: {restore_report or 'Not supplied'}. Source device: {device or 'Unknown'}. {details} Input and export bytes were format-checked. The registry revision is a metadata target; device-specific hardware verification requires reviewed firmware and restore evidence.",
        },
        "installation": {
            "category": "hardware-required" if media == "cartridge-save" else "direct",
            "method": "programmer-or-flashcart"
            if media == "cartridge-save"
            else "sd-card-memory"
            if media == "memories"
            else "sd-card-controller-pak",
            "requirements": ["Back up the existing save", "Matching NTSC-U game"],
        },
    }
    if media == "cartridge-save":
        save["memory_type"] = memory_type
        save["artifact"]["byte_order"] = "big-endian"
    if inspection is not None:
        save["inspection"] = inspection
    Draft202012Validator(load(root / "schema/save.schema.json")).validate(save)
    if transform(save, source_bytes) != canonical:
        raise ValueError("Source replay differs from normalized bytes")
    return save, canonical, folder


def publish(root, issue, archive, **options):
    existing = build(root)
    for save in existing["saves"]:
        if save["source"]["page_url"] == issue["html_url"]:
            matches = {
                sha256(archive),
                *(sha256(data) for data in read_archive(archive).values()),
            }
            if save["source"]["sha256"] not in matches:
                raise ValueError(
                    "This issue already published a different file; use a new submission for new progress"
                )
            print("Already published:", save["id"])
            return save["id"]
    save, canonical, folder = prepare_save(root, issue, archive, **options)
    artifact = root / save["artifact"]["path"]
    if artifact.parent.exists():
        raise ValueError(
            "The publication directory already exists; review it before retrying"
        )
    rom_basename = save["game"]
    devices = (
        ["analogue3d-memory"]
        if save["type"] == "memories"
        else ["summercart64", "everdrive64"]
    )
    if save["type"] == "controller-pak" and re.search(r" [0-9a-f]{8}$", folder, re.I):
        devices.insert(0, "analogue3d-controller-pak")
    prepared = []
    for device in devices:
        spec = package_spec(
            save,
            device,
            game_folder=folder if device.startswith("analogue3d") else None,
            rom_basename=rom_basename if not device.startswith("analogue3d") else None,
        )
        path = artifact.parent / (device + ".zip")
        data = zip_bytes(spec["member"], canonical)
        record = {
            "save_id": save["id"],
            **spec,
            "path": path.relative_to(root).as_posix(),
            "sha256": sha256(data),
            "size_bytes": len(data),
        }
        if device.startswith("analogue3d"):
            record["game_folder"] = folder
        else:
            record["rom_basename"] = rom_basename
        prepared.append((path, data, record))
    save["downloads"] = [
        {k: v for k, v in record.items() if k != "save_id"} for _, _, record in prepared
    ]
    bundle = None
    if save["type"] != "memories":
        spec = bundle_spec(save)
        data = bundle_bytes(spec["members"], canonical)
        bundle = {
            "save_id": save["id"],
            **spec,
            "path": (artifact.parent / "flashcarts.zip").relative_to(root).as_posix(),
            "sha256": sha256(data),
            "size_bytes": len(data),
        }
    audit = {
        "save_id": save["id"],
        "source_sha256": save["source"]["sha256"],
        "normalization_profile": save["source"]["format"],
        "conversion": save["conversion"],
        "type": save["type"],
        "game_code": next(
            c["game_code"]
            for c in load(root / "data/cartridges.json")["cartridges"]
            if c["cartridge_id"] == save["cartridge_id"]
        ),
        "canonical_sha256": sha256(canonical),
        "content_digest": game_content_digest(save, canonical),
        "downloads": [],
        "checked_on": datetime.now(timezone.utc).date().isoformat(),
    }
    audit["content_id"] = content_id(save, canonical, audit["game_code"])
    for _, _, record in prepared:
        audit["downloads"].append(
            {
                "device": record["device"],
                "location": record["path"],
                "sha256": record["sha256"],
                "payload_sha256": sha256(canonical),
                "same_game_content": True,
            }
        )
    if bundle:
        audit["bundle_sha256"] = bundle["sha256"]
    manifest = artifact.parent.with_suffix(".json")
    metadata_paths = [
        root / "data" / filename
        for filename in ("downloads.json", "bundles.json", "content-audit.json")
    ]
    backups = {path: path.read_bytes() for path in metadata_paths}
    try:
        artifact.parent.mkdir(parents=True)
        artifact.write_bytes(canonical)
        del save["downloads"]
        manifest.write_text(json.dumps(save, indent=2, ensure_ascii=False) + "\n")
        for path, data, _ in prepared:
            path.write_bytes(data)
        downloads = load(root / "data/downloads.json") + [
            record for _, _, record in prepared
        ]
        (root / "data/downloads.json").write_text(
            json.dumps(
                sorted(downloads, key=lambda r: (r["save_id"], r["device"])),
                indent=2,
                ensure_ascii=False,
            )
            + "\n"
        )
        if bundle:
            (artifact.parent / "flashcarts.zip").write_bytes(
                bundle_bytes(bundle["members"], canonical)
            )
            (root / "data/bundles.json").write_text(
                json.dumps(
                    load(root / "data/bundles.json") + [bundle],
                    indent=2,
                    ensure_ascii=False,
                )
                + "\n"
            )
        report = load(root / "data/content-audit.json")
        report["records"].append(audit)
        report["records"].sort(key=lambda row: row["save_id"])
        matching = sorted(
            row["save_id"]
            for row in report["records"]
            if row["content_id"] == audit["content_id"]
        )
        if len(matching) > 1:
            report["equivalent_sources"] = [
                group
                for group in report["equivalent_sources"]
                if not set(group).intersection(matching)
            ] + [matching]
        (root / "data/content-audit.json").write_text(
            json.dumps(report, indent=2) + "\n"
        )
        build(root)
    except Exception:
        for path, data in backups.items():
            path.write_bytes(data)
        manifest.unlink(missing_ok=True)
        shutil.rmtree(artifact.parent, ignore_errors=True)
        raise
    print("Prepared:", save["id"])
    return save["id"]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--issue", type=int, required=True)
    parser.add_argument("--cartridge-id")
    parser.add_argument("--profile", default="auto")
    parser.add_argument("--memory-type", default="auto")
    parser.add_argument("--member")
    args = parser.parse_args()
    repository = os.environ.get("GITHUB_REPOSITORY", "grayhex/5GenSaves")
    if args.issue < 1 or not re.fullmatch(
        r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", repository
    ):
        parser.error("Invalid issue or repository")
    issue = json.loads(
        subprocess.check_output(
            ["gh", "api", f"repos/{repository}/issues/{args.issue}"]
        )
    )
    if "pull_request" in issue:
        parser.error("Use a save submission issue")
    matches = re.findall(
        r"https://github\.com/user-attachments/files/\d+/[^\s)]+\.zip",
        issue["body"],
        re.I,
    )
    if len(matches) != 1:
        parser.error("The submission must contain one original ZIP attachment")
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "source.zip"
        subprocess.run(
            [
                sys.executable,
                str(ROOT / "scripts/fetch_submission.py"),
                matches[0],
                str(path),
            ],
            check=True,
        )
        publish(
            ROOT,
            issue,
            path.read_bytes(),
            cartridge_id=args.cartridge_id,
            profile=args.profile,
            memory_type=args.memory_type,
            member=args.member,
        )


if __name__ == "__main__":
    main()

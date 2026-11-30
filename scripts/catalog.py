#!/usr/bin/env python3
"""Validate save manifests and deterministically generate catalog.json."""

import argparse
import json
from pathlib import Path, PurePosixPath
import re
import struct
import zlib

from jsonschema import Draft202012Validator
from pak import inspect_pak, sha256
from cartridge import MEMORY_SIZES, EXTENSIONS, FORMATS, validate_raw
from inspect_memory import inspect_memory
from library import enrich
from playstation import collection as playstation_collection

ROOT = Path(__file__).resolve().parents[1]
REGIONS = {"NTSC-U"}


def load(path):
    def unique(pairs):
        result = {}
        for key, value in pairs:
            if key in result:
                raise ValueError(f"duplicate JSON key {key}")
            result[key] = value
        return result

    return json.loads(path.read_text(encoding="utf-8"), object_pairs_hook=unique)


def memory_png(data):
    """Check PNG framing/CRCs, retaining all opaque state bytes verbatim."""
    if not data.startswith(b"\x89PNG\r\n\x1a\n"):
        raise ValueError("Memory must be an original PNG container")
    offset = 8
    kinds = []
    while offset + 12 <= len(data):
        size = struct.unpack_from(">I", data, offset)[0]
        end = offset + size + 12
        if end > len(data):
            raise ValueError("truncated PNG chunk")
        kind = data[offset + 4 : offset + 8]
        payload = data[offset + 8 : end - 4]
        expected = struct.unpack_from(">I", data, end - 4)[0]
        if zlib.crc32(kind + payload) & 0xFFFFFFFF != expected:
            raise ValueError("PNG chunk CRC mismatch")
        kinds.append(kind)
        offset = end
        if kind == b"IEND":
            if size or kinds[0] != b"IHDR" or b"IDAT" not in kinds:
                raise ValueError("invalid PNG framing")
            return
    raise ValueError("PNG has no IEND")


def safe_path(root, name):
    path = PurePosixPath(name)
    if (
        path.is_absolute()
        or ".." in path.parts
        or "\\" in name
        or path.as_posix() != name
    ):
        raise ValueError(f"unsafe artifact path {name}")
    target = root.joinpath(*path.parts)
    if not target.resolve().is_relative_to(root.resolve()):
        raise ValueError("artifact path escapes root")
    if target.is_symlink() or any(
        p.is_symlink() for p in target.parents if p != root.parent
    ):
        raise ValueError("symlink artifacts are unsupported")
    return target


def validate_artifact(item, data, cartridge):
    artifact = item["artifact"]
    if len(data) != artifact["size_bytes"] or sha256(data) != artifact["sha256"]:
        raise ValueError("artifact size or SHA-256 mismatch")
    if item["type"] == "controller-pak":
        inspection = inspect_pak(data)
        if inspection != item["inspection"]:
            raise ValueError("pak inspection does not match manifest")
        if any(
            note["game_code"] != cartridge["game_code"] for note in inspection["notes"]
        ):
            raise ValueError("pak contains a different game or region")
    elif item["type"] == "cartridge-save":
        validate_raw(data, item["memory_type"])
    else:
        inspect_memory(data)


def validate_item(item, manifest, root, cartridges, artifact_root=None):
    key = (item["region"], item["cartridge_id"])
    if key not in cartridges:
        raise ValueError("unknown cartridge identity")
    cart = cartridges[key]
    if item["game"] != cart["game"] or item["revision"] != cart["revision"]:
        raise ValueError("game or revision disagrees with cartridge registry")
    if item["region"] not in REGIONS:
        raise ValueError("region is not yet enabled")
    base = Path(item["region"]) / item["cartridge_id"] / item["type"]
    if manifest.relative_to(root) != base / (item["id"] + ".json"):
        raise ValueError("manifest is in the wrong directory")
    artifact = item["artifact"]
    expected_parent = base / item["id"]
    if PurePosixPath(artifact["path"]).parent != PurePosixPath(
        expected_parent.as_posix()
    ):
        raise ValueError("artifact is outside its save directory")
    target = safe_path(root, artifact["path"])
    compatibility = item["compatibility"]
    if compatibility["hardware_tested"] != (
        compatibility["status"] == "hardware-verified"
    ):
        raise ValueError("inconsistent hardware verification status")
    if compatibility["hardware_tested"] and not all(
        (
            compatibility["three_dos_version"],
            compatibility["evidence_url"],
            item["revision"] is not None,
        )
    ):
        raise ValueError(
            "hardware verification requires 3DOS, exact revision and public evidence"
        )
    source = item["source"]
    conversion = item["conversion"]
    installation = item["installation"]
    if item["type"] == "cartridge-save":
        if (
            installation["category"] not in ("hardware-required", "experimental")
            or installation["method"] != "programmer-or-flashcart"
            or not installation["requirements"]
        ):
            raise ValueError(
                "cartridge saves require equipment and cannot be directly installed as Memories"
            )
    else:
        method = (
            "sd-card-controller-pak"
            if item["type"] == "controller-pak"
            else "sd-card-memory"
        )
        if (
            installation["category"] not in ("direct", "experimental")
            or installation["method"] != method
        ):
            raise ValueError("installation method disagrees with the save type")
        if "memory_type" in item or "byte_order" in artifact:
            raise ValueError("physical memory metadata applies only to cartridge saves")
    if (
        compatibility["status"] == "incompatible"
        and installation["category"] != "experimental"
    ):
        raise ValueError(
            "incompatible saves must have experimental installation status"
        )
    if item["type"] == "controller-pak":
        if set(conversion) - {
            "repair_dex_checksums",
            "pad_free_pages",
            "bank",
            "archive_member",
        }:
            raise ValueError("cartridge conversion options used on a native pak")
        if target.name != "controller_pak.img" or artifact["size_bytes"] != 32768:
            raise ValueError(
                "pak artifact must be controller_pak.img, exactly 32768 bytes"
            )
        if (
            source["format"] not in ("dexdrive", "raw", "multipak")
            or "inspection" not in item
        ):
            raise ValueError(
                "pak requires a supported source format and PFS inspection"
            )
        if any(
            n["game_code"] != cart["game_code"] for n in item["inspection"]["notes"]
        ):
            raise ValueError("manifest note serial does not match the cartridge")
        if (source["format"] == "multipak") != ("bank" in conversion):
            raise ValueError("explicit bank required only for multi-pak")
        if source["format"] != "dexdrive" and any(
            conversion[k] for k in ("repair_dex_checksums", "pad_free_pages")
        ):
            raise ValueError("DexDrive options used on another format")
    elif item["type"] == "cartridge-save":
        memory_type = item.get("memory_type")
        if memory_type not in MEMORY_SIZES:
            raise ValueError("cartridge save requires a known physical memory type")
        if (
            artifact["size_bytes"] != MEMORY_SIZES[memory_type]
            or target.name != "save." + EXTENSIONS[memory_type]
            or artifact.get("byte_order") != "big-endian"
        ):
            raise ValueError(
                "cartridge artifact must have exact RAW size, extension and big-endian byte order"
            )
        if source["format"] not in FORMATS or "inspection" in item:
            raise ValueError(
                "invalid cartridge source profile or native-pak inspection"
            )
        if (
            conversion["repair_dex_checksums"]
            or conversion["pad_free_pages"]
            or "bank" in conversion
        ):
            raise ValueError(
                "native pak conversion options cannot be used for cartridge memory"
            )
        if (source["format"] == "dexdrive-gameshark") != ("note_slot" in conversion):
            raise ValueError("GameShark extraction requires an explicit note slot")
        if (source["format"] == "wii-vc-export") != ("wii_member" in conversion):
            raise ValueError("Wii export requires an explicit save member")
        if (
            "wii_member" in conversion
            and conversion["wii_member"][4:] != cart["game_code"]
        ):
            raise ValueError("Wii member serial differs from cartridge identity")
    else:
        if source["format"] != "analogue-memory" or target.suffix.lower() != ".png":
            raise ValueError("Memories require an original Analogue PNG")
        if not re.search(r" - \d{14}\.png$", target.name):
            raise ValueError("preserve the original Memory timestamp filename")
        if (
            source["sha256"] != artifact["sha256"]
            or source["size_bytes"] != artifact["size_bytes"]
        ):
            raise ValueError("Memories must be copied byte for byte")
        if not compatibility["three_dos_version"] or item["revision"] is None:
            raise ValueError(
                "Memories require source 3DOS version and exact cartridge revision"
            )
        if (
            any(conversion.values())
            or set(conversion) != {"repair_dex_checksums", "pad_free_pages"}
            or "inspection" in item
        ):
            raise ValueError("Memories cannot use conversion flags")
    distribution = item["distribution"]
    if distribution["mode"] == "bundled":
        if (
            distribution["permission"] == "not-established"
            or not distribution["evidence_url"]
        ):
            raise ValueError("bundled save requires redistribution permission evidence")
        validate_artifact(item, target.read_bytes(), cart)
    else:
        if not source["download_url"]:
            raise ValueError("external save requires source download URL")
        if target.exists():
            raise ValueError("external save payload must stay outside the checkout")
    if artifact_root is not None:
        validate_artifact(
            item, safe_path(artifact_root, artifact["path"]).read_bytes(), cart
        )


def build(root=ROOT, artifact_root=None, *, skip_content_audit=False):
    validator = Draft202012Validator(load(root / "schema/save.schema.json"))
    entries = load(root / "data/cartridges.json")["cartridges"]
    cartridges = {(c["region"], c["cartridge_id"]): c for c in entries}
    if len(cartridges) != len(entries):
        raise ValueError("duplicate cartridge identity")
    saves = []
    ids = set()
    # Search catalog regions, keeping dependency and website JSON out of manifests.
    region_names = REGIONS | {entry["region"] for entry in entries}
    manifests = []
    for region in sorted(region_names):
        manifests.extend(safe_path(root, region).glob("*/*/*.json"))
    for manifest in sorted(manifests):
        if manifest.parts[-4] not in REGIONS:
            raise ValueError(f"unsupported region in {manifest}")
        if manifest.is_symlink():
            raise ValueError("symlink manifests are unsupported")
        item = load(manifest)
        validator.validate(item)
        if item["id"] in ids:
            raise ValueError("duplicate save ID")
        ids.add(item["id"])
        validate_item(item, manifest, root, cartridges, artifact_root)
        saves.append(item)
    library = enrich(
        root, saves, cartridges, load, safe_path, check_content=not skip_content_audit
    )
    bundled = {
        s["artifact"]["path"] for s in saves if s["distribution"]["mode"] == "bundled"
    }
    bundled.update(
        d["path"]
        for s in saves
        for d in s["downloads"]
        if d.get("delivery") != "external"
    )
    bundled.update(
        s["flashcart_bundle"]["path"] for s in saves if s.get("flashcart_bundle")
    )
    # Unmanifested binaries must never enter the public region trees.
    for region in REGIONS:
        for path in (root / region).rglob("*"):
            if (
                path.is_file()
                and path.suffix != ".json"
                and path.relative_to(root).as_posix() not in bundled
            ):
                raise ValueError(f"unmanifested payload {path}")
    playstation = playstation_collection(root, load)
    return {
        "playstation": playstation,
        "platforms": [
            {
                "id": "nintendo-64",
                "title": "Nintendo 64",
                "catalog_pointer": "/",
                "game_count": len(library["games"]),
                "save_count": len(saves),
            },
            {
                "id": "playstation",
                "title": "PlayStation",
                "catalog_pointer": "/playstation",
                "game_count": len(playstation["games"]),
                "save_count": len(playstation["saves"]),
            },
        ],
        "experiments": [],  # Reserved v4 field; retired research is in Git history.
        **library,
        "schema_version": 4,
        "catalog_version": "0.6.0",
        "regions": sorted(REGIONS),
        "saves": sorted(
            saves, key=lambda s: (s["region"], s["cartridge_id"], s["type"], s["id"])
        ),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    parser.add_argument(
        "--artifacts", type=Path, help="also validate all locally materialized payloads"
    )
    args = parser.parse_args()
    try:
        catalog = build(artifact_root=args.artifacts)
        serialized = json.dumps(catalog, ensure_ascii=False, indent=2) + "\n"
        target = ROOT / "catalog.json"
        if args.check:
            if target.read_text(encoding="utf-8") != serialized:
                raise ValueError(
                    "catalog.json is stale, run python3 scripts/catalog.py"
                )
        else:
            temporary = target.with_suffix(".json.tmp")
            temporary.write_text(serialized, encoding="utf-8")
            temporary.replace(target)
        print(
            f"Validated {len(catalog['saves'])} N64 saves and {len(catalog['playstation']['saves'])} PlayStation cards"
        )
    except Exception as error:
        parser.exit(1, f"catalog validation failed: {error}\n")


if __name__ == "__main__":
    main()

"""Validate the independent PlayStation collection without changing N64 records."""

import re
import hashlib
from pathlib import PurePosixPath
from pak import sha256
from ps1_card import inspect_mcd
from urllib.parse import quote
from jsonschema import Draft202012Validator


def collection(root, load):
    data = load(root / "data/playstation/pezz82.json")
    community_path = root / "data/playstation/community.json"
    if community_path.exists():
        community = load(community_path)
        existing_games = {g["id"]: g for g in data["games"]}
        for game in community["games"]:
            if game["id"] in existing_games:
                raise ValueError(
                    "community games must reference existing identities without redefining them"
                )
            data["games"].append(game)
            existing_games[game["id"]] = game
        for save in community["saves"]:
            game = existing_games.get(save["game_id"])
            if not game:
                raise ValueError("community card references unknown game")
            if save["id"] not in game["save_ids"]:
                game["save_ids"].append(save["id"])
            data["saves"].append(save)
    schema = load(root / "schema/playstation.schema.json")
    Draft202012Validator(schema).validate(data)
    by_game = {g["id"]: g for g in data["games"]}
    if len(by_game) != len(data["games"]):
        raise ValueError("duplicate PlayStation game ID")
    revision = data["source"]["revision"]
    owners, seen, source_paths, owned_paths = {}, set(), set(), set()
    for save in data["saves"]:
        if save["id"] in seen or save["source"]["path"] in source_paths:
            raise ValueError("duplicate PlayStation source record")
        seen.add(save["id"])
        source_paths.add(save["source"]["path"])
        game = by_game.get(save["game_id"])
        if (
            not game
            or save["id"] not in game["save_ids"]
            or not set(save["game_ids"]) <= set(game["game_ids"])
            or save["identity"]["game_id"] not in save["game_ids"]
            or save["region"] not in game["regions"]
            or save["identity"]["region"] != save["region"]
        ):
            raise ValueError("PlayStation card and game identity disagree")
        source = save["source"]
        if source["repository"] in ("grayhex/5GenSaves", "grayhex/Analogue3DSaves"):
            path = PurePosixPath(source["path"])
            target = root / path
            if (
                path.is_absolute()
                or ".." in path.parts
                or "\\" in source["path"]
                or not source["path"].startswith("PlayStation/")
                or target.is_symlink()
                or not target.resolve().is_relative_to(root.resolve())
            ):
                raise ValueError("unsafe contributed PlayStation card path")
            owned_paths.add(source["path"])
            payload = target.read_bytes()
            if (
                sha256(payload) != source["sha256"]
                or hashlib.sha1(
                    b"blob " + str(len(payload)).encode() + b"\0" + payload
                ).hexdigest()
                != source["git_blob_sha1"]
                or inspect_mcd(payload, strict=False) != save["inspection"]
            ):
                raise ValueError(
                    "contributed PlayStation card differs from its manifest"
                )
            if save["distribution"]["permission"] not in (
                "author-grant",
                "licensed",
            ) or not save["distribution"].get("evidence_url"):
                raise ValueError(
                    "contributed PlayStation card requires redistribution evidence"
                )
        elif source["repository"] == data["source"]["repository"]:
            if (
                not source["path"].startswith("Individual Games/")
                or source["revision"] != revision
            ):
                raise ValueError("Channel Pack or unpinned source record is forbidden")
        else:
            raise ValueError("unapproved PlayStation source repository")
        if not source["path"].lower().endswith(".mcd"):
            raise ValueError("expected an MCD source file")
        expected = (
            f"https://raw.githubusercontent.com/{source['repository']}/{source['revision']}/"
            + quote(source["path"], safe="/")
        )
        if source["url"] != expected or source["size_bytes"] != 131072:
            raise ValueError("PlayStation download URL or card size differs")
        inspection = save["inspection"]
        state = save["compatibility"]
        expected_status = (
            "source-warning"
            if not inspection["structure_valid"]
            or save["identity"]["status"] == "needs-review"
            else "empty"
            if inspection["empty"]
            else "format-validated"
        )
        if state["status"] != expected_status or state["hardware_tested"] is not False:
            raise ValueError("unsubstantiated PlayStation compatibility claim")
        for serial in save["game_ids"]:
            if not re.fullmatch(r"[A-Z]{4}-[0-9]{5}", serial):
                raise ValueError("unsafe MemCard PRO GameID")
            if serial in owners and owners[serial] != game["id"]:
                raise ValueError("conflicting games share a MemCard PRO directory")
            owners[serial] = game["id"]
    for game in data["games"]:
        if set(game["save_ids"]) != {
            s["id"] for s in data["saves"] if s["game_id"] == game["id"]
        }:
            raise ValueError("PlayStation game card list is stale")
        for serial in game["game_ids"]:
            ordinals = [s["ordinal"] for s in data["saves"] if serial in s["game_ids"]]
            if len(ordinals) > 8 or sorted(ordinals) != list(range(len(ordinals))):
                raise ValueError("PlayStation card channels overlap or overflow")
    for target in (root / "PlayStation").rglob("*"):
        if target.is_file() and target.relative_to(root).as_posix() not in owned_paths:
            raise ValueError("unmanifested PlayStation payload")
    return data

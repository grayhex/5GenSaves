"""Stable game-content identities and checked audit receipts for the catalog."""

import json
from jsonschema import Draft202012Validator
from linked import equivalent_paks
from pak import sha256


def game_content_digest(save, data):
    return (
        equivalent_paks(data, data)[1]
        if save["type"] == "controller-pak"
        else sha256(data)
    )


def identity(save, digest, game_code):
    scope = (
        "controller-pak-notes"
        if save["type"] == "controller-pak"
        else save.get("memory_type", save["type"])
    )
    parts = [save["region"], game_code, scope, digest]
    if save["type"] == "memories":
        parts += [save["cartridge_id"], save["compatibility"]["three_dos_version"]]
    return sha256(json.dumps(parts, separators=(",", ":")).encode())


def content_id(save, data, game_code):
    return identity(save, game_content_digest(save, data), game_code)


def attach_content(root, saves, cartridges, load):
    path = root / "data/content-audit.json"
    if not path.exists():
        return
    report = load(path)
    by_id = {s["id"]: s for s in saves}
    seen = set()
    for row in report["records"]:
        save = by_id.get(row["save_id"])
        if save is None or save["id"] in seen or not save["downloads"]:
            raise ValueError(
                "content audit references missing, duplicate or unavailable save"
            )
        seen.add(save["id"])
        if (
            row["source_sha256"] != save["source"]["sha256"]
            or row["normalization_profile"] != save["source"]["format"]
            or row["conversion"] != save["conversion"]
        ):
            raise ValueError("content audit source or normalization recipe is stale")
        code = cartridges[(save["region"], save["cartridge_id"])]["game_code"]
        if (
            row["type"] != save["type"]
            or row["canonical_sha256"] != save["artifact"]["sha256"]
            or row["game_code"] != code
        ):
            raise ValueError("content audit media, game or canonical hash is stale")
        receipts = {d["device"]: d for d in row["downloads"]}
        if len(receipts) != len(row["downloads"]) or set(receipts) != {
            d["device"] for d in save["downloads"]
        }:
            raise ValueError("content audit device set is stale")
        for download in save["downloads"]:
            receipt = receipts[download["device"]]
            if receipt["location"] != download.get("url", download.get("path")):
                raise ValueError("content audit download location is stale")
            if (
                receipt["sha256"] != download["sha256"]
                or receipt["same_game_content"] is not True
            ):
                raise ValueError("content audit download hash or equivalence is stale")
            if (
                download.get("delivery") != "external"
                or download["verification"]["method"] == "byte-identical"
            ):
                if receipt["payload_sha256"] != save["artifact"]["sha256"]:
                    raise ValueError("content audit payload is not canonical")
            else:
                if (
                    row["content_digest"]
                    != download["verification"]["directory_sha256"]
                    or receipt["payload_sha256"] != download["sha256"]
                ):
                    raise ValueError(
                        "content audit Pak notes differ from verified export"
                    )
        if (
            save["type"] != "controller-pak"
            and row["content_digest"] != save["artifact"]["sha256"]
        ):
            raise ValueError("cartridge content digest differs from canonical bytes")
        expected = identity(save, row["content_digest"], code)
        if row["content_id"] != expected:
            raise ValueError("content audit identity is inconsistent")
        if save["distribution"]["mode"] == "bundled":
            data = (root / save["artifact"]["path"]).read_bytes()
            if content_id(save, data, code) != expected:
                raise ValueError("bundled content differs from audit identity")
        if row.get("bundle_sha256") != save.get("flashcart_bundle", {}).get("sha256"):
            raise ValueError("content audit shared package is stale")
        Draft202012Validator(
            load(root / "schema/save.schema.json")["properties"]["content_id"]
        ).validate(expected)
        save["content_id"] = expected
    if seen != {s["id"] for s in saves if s["downloads"]}:
        raise ValueError(
            "content audit does not cover every ready save; rerun audit_content.py"
        )

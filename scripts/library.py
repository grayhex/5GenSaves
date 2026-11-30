"""Join approved downloads and research sources without confusing availability."""

import re
from jsonschema import Draft202012Validator
from releases import validate_download
from linked import validate_external
from cartridge import MEMORY_SIZES, FORMATS
from bundles import validate_bundle
from content import attach_content


def enrich(root, saves, cartridges, load, safe_path, *, check_content=True):
    by_save = {s["id"]: s for s in saves}
    report = load(root / "data/historical.json")
    historical = {s["id"]: s for s in report["sources"]}
    for save in saves:
        if "content_id" in save:
            raise ValueError("content identities are generated from the content audit")
        if save.get("downloads"):
            raise ValueError("declare prepared downloads only in data/downloads.json")
        if save.get("flashcart_bundle"):
            raise ValueError("declare shared packages only in data/bundles.json")
        save["downloads"] = []
    downloads = load(root / "data/downloads.json")
    seen = set()
    for record in downloads:
        save = by_save.get(record["save_id"])
        if save is None:
            raise ValueError("download references an unknown save")
        key = (record["save_id"], record["device"])
        if key in seen:
            raise ValueError("duplicate device download")
        seen.add(key)
        download = {
            k: v
            for k, v in record.items()
            if k not in ("save_id", "historical_source_id")
        }
        download_schema = load(root / "schema/save.schema.json")["properties"][
            "downloads"
        ]["items"]
        Draft202012Validator(download_schema).validate(download)
        if download.get("delivery") == "external":
            validate_external(
                save, download, historical.get(record.get("historical_source_id"))
            )
        else:
            validate_download(save, download, root, safe_path)
        save["downloads"].append(download)
    bundle_path = root / "data/bundles.json"
    bundle_ids = set()
    for record in load(bundle_path) if bundle_path.exists() else []:
        identity = record["save_id"]
        if identity not in by_save or identity in bundle_ids:
            raise ValueError("unknown or duplicate shared package save ID")
        bundle_ids.add(identity)
        bundle = {k: v for k, v in record.items() if k != "save_id"}
        Draft202012Validator(
            load(root / "schema/save.schema.json")["properties"]["flashcart_bundle"]
        ).validate(bundle)
        validate_bundle(by_save[identity], bundle, root, safe_path)
        by_save[identity]["flashcart_bundle"] = bundle
    if check_content:
        attach_content(root, saves, cartridges, load)
    schema = load(root / "schema/catalog.schema.json")["properties"][
        "historical_sources"
    ]["items"]
    validator = Draft202012Validator(schema)
    games = {}

    def add(identity, title, region, code, cart_id):
        if identity not in games:
            games[identity] = {
                "id": identity,
                "title": title,
                "region": region,
                "game_code": code,
                "cartridge_ids": [],
                "save_ids": [],
                "historical_source_ids": [],
                "ready_save_count": 0,
            }
        game = games[identity]
        if cart_id not in game["cartridge_ids"]:
            game["cartridge_ids"].append(cart_id)
        return game

    research_games = {}
    for metadata in report["games"]:
        game = add(
            metadata["id"],
            metadata["title"],
            metadata["region"],
            metadata["game_code"],
            metadata["cartridge_id"],
        )
        research_games[metadata["id"]] = metadata
    source_ids = set()
    for source in report["sources"]:
        validator.validate(source)
        if source["id"] in source_ids:
            raise ValueError("duplicate historical source ID")
        source_ids.add(source["id"])
        game = games.get(source["game_id"])
        metadata = research_games.get(source["game_id"])
        if (
            not game
            or source["region"] != game["region"]
            or source["cartridge_id"] != metadata["cartridge_id"]
            or source["game_code"] != game["game_code"]
            or source["revision"] != metadata["revision"]
        ):
            raise ValueError(
                "historical source identity disagrees with pinned metadata"
            )
        n = source["normalization"]
        if n["status"] == "validated":
            if not all(k in n for k in ("sha256", "size_bytes", "profile", "recipe")):
                raise ValueError(
                    "validated source requires reproducible normalization evidence"
                )
            if source["compatibility"]["status"] != "format-validated":
                raise ValueError("inconsistent historical validation")
            if source["type"] == "controller-pak":
                if n["profile"] not in ("raw", "dexdrive", "multipak"):
                    raise ValueError("unsupported historical Pak profile")
                if (n["profile"] == "multipak") != ("bank" in n["recipe"]):
                    raise ValueError("historical multi-Pak requires an explicit bank")
                if (
                    n["size_bytes"] != 32768
                    or "inspection" not in n
                    or any(
                        x["game_code"] != source["game_code"]
                        for x in n["inspection"]["notes"]
                    )
                ):
                    raise ValueError("historical Controller Pak game/region mismatch")
            else:
                if n["profile"] not in FORMATS:
                    raise ValueError("unsupported historical cartridge profile")
                if n["size_bytes"] != MEMORY_SIZES[source["memory_type"]]:
                    raise ValueError("historical cartridge memory size mismatch")
                if (n["profile"] == "dexdrive-gameshark") != (
                    "note_slot" in n["recipe"]
                ):
                    raise ValueError(
                        "historical GameShark extraction requires a note slot"
                    )
                if (n["profile"] == "wii-vc-export") != ("wii_member" in n["recipe"]):
                    raise ValueError(
                        "historical Wii export requires an explicit member"
                    )
                if (
                    "wii_member" in n["recipe"]
                    and n["recipe"]["wii_member"][4:] != source["game_code"]
                ):
                    raise ValueError("historical Wii member region/game mismatch")
        elif not n.get("reason") or source["compatibility"]["status"] != "unverified":
            raise ValueError("blocked source requires a reason and no validation claim")
        game["historical_source_ids"].append(source["id"])
    for save in saves:
        cart = cartridges[(save["region"], save["cartridge_id"])]
        identity = save["region"].lower() + "-" + cart["game_code"].lower()
        title = re.sub(r"\s*\([^)]*\)", "", save["game"]).strip()
        game = add(
            identity, title, save["region"], cart["game_code"], save["cartridge_id"]
        )
        game["save_ids"].append(save["id"])
    for game in games.values():
        game["ready_save_count"] = len(
            {
                by_save[s].get("content_id", s)
                for s in game["save_ids"]
                if by_save[s]["downloads"]
            }
        )
        for field in ("cartridge_ids", "save_ids", "historical_source_ids"):
            game[field].sort()
    return {
        "games": sorted(
            games.values(), key=lambda g: (g["region"], g["title"].casefold())
        ),
        "historical_sources": report["sources"],
        "historical_provenance": report["provenance"],
    }

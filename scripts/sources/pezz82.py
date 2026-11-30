#!/usr/bin/env python3
"""Import only Individual Games from one pinned MemCard-Pro-Packs revision.

Original MCD bytes stay in the private cache. Metadata links directly to them;
the player packages those unchanged bytes locally for their selected device.
"""

import argparse
from collections import defaultdict
import hashlib
import io
import json
from pathlib import Path, PurePosixPath
import re
import sys
from urllib.parse import quote
from urllib.request import urlopen
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from ps1_card import inspect_mcd

ROOT = Path(__file__).resolve().parents[2]
REPO = "Pezz82/MemCard-Pro-Packs"
DEFAULT_REVISION = "87f07b48ae0a1ec9835595d219daa44023eadb94"


def sha(data):
    return hashlib.sha256(data).hexdigest()


def text(data):
    try:
        return data.decode("utf-8-sig").replace("\r\n", "\n").strip()
    except UnicodeDecodeError:
        return data.decode("cp1252").replace("\r\n", "\n").strip()


def attribution(notes, basename, ordinal, total):
    """Preserve explicit card mappings; identify source-order mappings honestly."""
    scope = "game"
    selected = notes
    explicit = list(re.finditer(r"(?im)^([^\n]+?\.mcd)\s*-\s*", notes))
    if explicit:
        for i, match in enumerate(explicit):
            if match[1].strip().lower() == basename.lower():
                selected = notes[
                    match.end() : explicit[i + 1].start()
                    if i + 1 < len(explicit)
                    else len(notes)
                ]
                scope = "card"
                break
    else:
        blocks = list(
            re.finditer(r"(?im)^\s*\d*\s*From\s+(.+?)\s*\(([^\n]*)\)\s*$", notes)
        )
        if len(blocks) == total:
            match = blocks[ordinal]
            selected = notes[
                match.start() : blocks[ordinal + 1].start()
                if ordinal + 1 < len(blocks)
                else len(notes)
            ]
            scope = "source-order" if total > 1 else "card"
    author = "Unknown (not credited for this card)"
    match = re.search(r"(?im)^From\s+(.+?)\s*\(", selected) or re.search(
        r"Made by\s+(.+?)\s*`", selected, re.I
    )
    if match:
        author = match[1].strip()
    else:
        match = re.search(r"(?im)^(?:by\s+|@)(.+?)(?:\s+via Twitter)?\s*$", selected)
        if match:
            author = match[1].strip()
        elif "Tomáš Bílek" in selected:
            author = "Tomáš Bílek"
    authors = re.findall(r"(?im)^\s*\d*\s*From\s+([^\n(]+?)(?:\s*\(|\s*$)", selected)
    outside_quotes = "\n".join(selected.split("`")[::2])
    authors += re.findall(
        r"(?im)\b(?:Made by|By)\s+([^\n`]+?)(?:\s+-\s*$|\s*$)", outside_quotes
    )
    authors = [a.strip().strip('"').strip() for a in authors if a.strip()]
    if not authors and author.startswith("Unknown"):
        # These unprefixed credits were individually reviewed in the snapshot.
        for credit in ("Sean", "SEAN", "HippyJ3"):
            if re.search(r"(?m)^\s*" + re.escape(credit) + r"\s*$", selected):
                authors.append(credit)
    if authors:
        author = "; ".join(dict.fromkeys(a.replace("\\_", "_") for a in authors))
    quoted = re.findall(r"`([^`]+)`", selected, re.S)
    if quoted:
        description = "\n\n".join(q.strip() for q in quoted)
    else:
        description = re.sub(r"(?im)^From\s+.+?\([^\n]*\)\s*\n?", "", selected)
        description = re.sub(r"https?://\S+", "", description)
        description = re.sub(
            r"(?im)^\s*(?:by\s+.+|@.+(?:via Twitter)?|Tomáš Bílek)\s*$", "", description
        )
        for credit in ("Sean", "SEAN", "HippyJ3"):
            if credit in author:
                description = re.sub(
                    r"(?m)^\s*" + re.escape(credit) + r"\s*$", "", description
                )
        description = re.sub(r"\n{3,}", "\n\n", description).strip()
    if not description:
        description = "Progress not described by the source."
    # Multiple unnumbered descriptions cannot be attributed to a particular MCD.
    if scope == "game" and total > 1 and len(re.findall(r"(?im)^From\s", notes)) > 1:
        description = "Progress is not mapped to this card in the source notes."
        author = "Unknown (see game source notes for credits)"
    return {"description": description, "author": author, "description_scope": scope}


def import_archive(archive_bytes, revision, identities, *, allow_new=False):
    if not re.fullmatch(r"[0-9a-f]{40}", revision):
        raise ValueError("source revision must be an immutable Git commit SHA")
    prefix = f"https://raw.githubusercontent.com/{REPO}/{revision}/"
    source_page = f"https://github.com/{REPO}/blob/{revision}/"
    files = {}
    with zipfile.ZipFile(io.BytesIO(archive_bytes)) as archive:
        members = archive.infolist()
        if len(members) > 10000:
            raise ValueError("too many source members")
        for info in members:
            parts = PurePosixPath(info.filename).parts
            if len(parts) < 3 or parts[1] != "Individual Games" or info.is_dir():
                continue
            if ".." in parts or "\\" in info.filename or info.file_size > 262144:
                raise ValueError("unsafe or oversized source member")
            relative = PurePosixPath(*parts[1:]).as_posix()
            if relative in files:
                raise ValueError("duplicate source member")
            files[relative] = archive.read(info)
    grouped = defaultdict(list)
    for path in files:
        parts = PurePosixPath(path).parts
        if path.lower().endswith(".mcd"):
            if len(parts) != 4:
                raise ValueError("unexpected Individual Games MCD layout")
            grouped[parts[1]].append(path)
    games, saves = [], []
    target_owners = {}
    for title, paths in sorted(grouped.items()):
        identity = "ps1-" + re.sub("[^a-z0-9]+", "-", title.lower()).strip("-")
        by_source_id = defaultdict(list)
        for path in sorted(paths):
            by_source_id[PurePosixPath(path).parts[2]].append(path)
        game = {
            "id": identity,
            "title": title,
            "platform": "playstation",
            "game_ids": [],
            "regions": [],
            "save_ids": [],
            "source_notes": [],
        }
        for source_id, cards in sorted(by_source_id.items()):
            key = f"{title}/{source_id}"
            if key not in identities and not allow_new:
                raise ValueError(f"new source identity needs review: {key}")
            mapping = identities.get(key) or {
                "game_id": source_id,
                "region": "NTSC-U"
                if source_id.startswith(("SLUS", "SCUS"))
                else "PAL"
                if source_id.startswith(("SLES", "SCES"))
                else "NTSC-J",
                "title": title,
                "cover_name": title,
                "status": "needs-review",
                "evidence_url": f"https://github.com/{REPO}/tree/{revision}/"
                + quote(f"Individual Games/{title}/{source_id}", safe="/"),
                "notes": "New source GameID requires independent review before SD installation.",
            }
            target = mapping["game_id"]
            if not re.fullmatch(r"[A-Z]{4}-[0-9]{5}", target):
                raise ValueError("unsafe target GameID")
            if target in target_owners and target_owners[target] != identity:
                raise ValueError("two games would overwrite the same GameID")
            target_owners[target] = identity
            if len(cards) > 8:
                raise ValueError(
                    "more than eight cards cannot fit one GameID without conflicts"
                )
            game["game_ids"].append(target)
            if mapping["region"] not in game["regions"]:
                game["regions"].append(mapping["region"])
            # Prefer the independently cross-checked title when available.
            game["title"] = mapping.get("title", title)
            game["cover_name"] = mapping.get("cover_name", title)
            notes_paths = [
                p
                for p in files
                if str(PurePosixPath(p).parent)
                == f"Individual Games/{title}/{source_id}"
                and not p.lower().endswith(".mcd")
            ]
            if not notes_paths:
                notes_paths = [
                    p
                    for p in files
                    if str(PurePosixPath(p).parent) == f"Individual Games/{title}"
                    and not p.lower().endswith(".mcd")
                ]
            notes = "\n\n".join(text(files[p]) for p in sorted(notes_paths))
            if notes:
                game["source_notes"].append(
                    {
                        "game_id": target,
                        "text": notes,
                        "urls": [
                            source_page + quote(p, safe="/")
                            for p in sorted(notes_paths)
                        ],
                    }
                )
            for ordinal, path in enumerate(cards):
                data = files[path]
                inspection = inspect_mcd(data, strict=False)
                integrity_status = (
                    "source-warning"
                    if not inspection["structure_valid"]
                    or mapping["status"] == "needs-review"
                    else "empty"
                    if inspection["empty"]
                    else "format-validated"
                )
                save_id = "ps1-" + sha(path.encode())[:20]
                entry = {
                    "id": save_id,
                    "game_id": identity,
                    "platform": "playstation",
                    "type": "memory-card",
                    "format": "ps1-mcd",
                    "game_ids": [target],
                    "source_game_id": source_id,
                    "ordinal": ordinal,
                    "region": mapping["region"],
                    **attribution(notes, PurePosixPath(path).name, ordinal, len(cards)),
                    "source": {
                        "repository": REPO,
                        "revision": revision,
                        "path": path,
                        "url": prefix + quote(path, safe="/"),
                        "page_url": source_page + quote(path, safe="/"),
                        "readme_urls": [
                            source_page + quote(p, safe="/")
                            for p in sorted(notes_paths)
                        ],
                        "sha256": sha(data),
                        "git_blob_sha1": hashlib.sha1(
                            f"blob {len(data)}\0".encode() + data
                        ).hexdigest(),
                        "size_bytes": len(data),
                    },
                    "distribution": {
                        "mode": "external",
                        "permission": "not-established",
                    },
                    "compatibility": {
                        "status": integrity_status,
                        "hardware_tested": False,
                        "notes": "RAW card structure checked. Progress is a source claim; MemCard PRO, PRO2 and console restoration have not been hardware-tested by this archive.",
                    },
                    "inspection": inspection,
                    "identity": mapping,
                }
                if inspection["empty"]:
                    entry["description"] = "Empty card. No active saves are present."
                    entry["description_scope"] = "inspected-card"
                saves.append(entry)
                game["save_ids"].append(save_id)
        games.append(game)
    return {
        "schema_version": 1,
        "platform": "playstation",
        "source": {
            "repository": REPO,
            "revision": revision,
            "directory": "Individual Games",
            "page_url": f"https://github.com/{REPO}/tree/{revision}/Individual%20Games",
            "license_url": prefix + "LICENSE",
            "metadata_license": "MIT",
            "save_files_license": "Original contributors retain their rights; files are linked, not mirrored",
            "archive_sha256": sha(archive_bytes),
        },
        "games": games,
        "saves": saves,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--revision", default=DEFAULT_REVISION)
    parser.add_argument("--cache", type=Path, required=True)
    parser.add_argument(
        "--allow-new-source-ids",
        action="store_true",
        help="import new identities as review-only, never ready for SD",
    )
    args = parser.parse_args()
    cache = args.cache.resolve()
    if cache.is_relative_to(ROOT) or not re.fullmatch(r"[0-9a-f]{40}", args.revision):
        parser.error("use a private cache and a full commit SHA")
    cache.mkdir(parents=True, exist_ok=True)
    target = cache / (args.revision + ".zip")
    if not target.exists():
        with urlopen(
            f"https://codeload.github.com/{REPO}/zip/{args.revision}", timeout=90
        ) as response:
            data = response.read(64 * 1024 * 1024 + 1)
        if len(data) > 64 * 1024 * 1024:
            raise ValueError("oversized source archive")
        target.write_bytes(data)
    identities = json.loads((ROOT / "data/playstation/identities.json").read_text())
    result = import_archive(
        target.read_bytes(),
        args.revision,
        identities,
        allow_new=args.allow_new_source_ids,
    )
    (ROOT / "data/playstation/pezz82.json").write_text(
        json.dumps(result, indent=2, ensure_ascii=False) + "\n"
    )
    print(
        f"Imported {len(result['games'])} games / {len(result['saves'])} checked cards; no Channel Pack entries or MCD payloads published."
    )


if __name__ == "__main__":
    main()

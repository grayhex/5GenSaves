"""PlayStation source isolation, provenance and read-only MCD diagnostics."""

import copy
import hashlib
import io
import json
import shutil
import tempfile
from pathlib import Path
import sys
import unittest
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from catalog import ROOT, build, load
from playstation import collection
from intake_submission import normalize_entry, filter_file
from ps1_card import inspect_mcd
from sources.pezz82 import import_archive, attribution


def card_fixture(empty=False):
    data = bytearray(131072)
    data[:2] = b"MC"
    for block in range(1, 16):
        off = block * 128
        data[off] = 0xA0
        data[off + 8 : off + 10] = b"\xff\xff"
    if not empty:
        data[128] = 0x51
        data[133] = 32
        data[138:155] = b"BASLUS-00001TEST\0"
        data[8192:8196] = b"SC\x11\x01"
    for block in range(16):
        checksum = 0
        for byte in data[block * 128 : block * 128 + 127]:
            checksum ^= byte
        data[block * 128 + 127] = checksum
    return bytes(data)


class PlayStationTests(unittest.TestCase):
    def test_complete_source_snapshot_stays_outside_the_n64_contract(self):
        catalog = build()
        ps1 = load(ROOT / "data/playstation/pezz82.json")
        if ps1["source"]["revision"] == "87f07b48ae0a1ec9835595d219daa44023eadb94":
            self.assertEqual(len(ps1["games"]), 404)
            self.assertEqual(len(ps1["saves"]), 521)
            self.assertEqual(
                sum(
                    s["compatibility"]["status"] == "format-validated"
                    for s in ps1["saves"]
                ),
                473,
            )
            self.assertEqual(
                sum(
                    s["compatibility"]["status"] == "source-warning"
                    for s in ps1["saves"]
                ),
                34,
            )
            self.assertEqual(
                sum(s["compatibility"]["status"] == "empty" for s in ps1["saves"]), 14
            )
        self.assertEqual(catalog["schema_version"], 4)
        for platform in catalog["platforms"]:
            target = catalog
            pointer = platform["catalog_pointer"]
            if pointer:
                for token in pointer[1:].split("/"):
                    target = target[token.replace("~1", "/").replace("~0", "~")]
            self.assertEqual(len(target["games"]), platform["game_count"])
            self.assertEqual(len(target["saves"]), platform["save_count"])
        self.assertTrue(
            all(
                len(s["cartridge_id"]) == 8 and s["region"] == "NTSC-U"
                for s in catalog["saves"]
            )
        )
        for save in ps1["saves"]:
            self.assertTrue(save["source"]["path"].startswith("Individual Games/"))
            self.assertNotIn("Channel 1 Pack", save["source"]["path"])
            self.assertNotIn("Channel 8 Pack", save["source"]["path"])
            self.assertEqual(save["source"]["size_bytes"], 131072)
            self.assertEqual(len(save["source"]["sha256"]), 64)
            self.assertFalse(save["compatibility"]["hardware_tested"])
            self.assertTrue(save["author"])
            if save["inspection"]["empty"]:
                self.assertIn("Empty card", save["description"])

    def test_mcd_checksums_chains_and_diagnostics_preserve_original_bytes(self):
        raw = card_fixture()
        report = inspect_mcd(raw)
        self.assertEqual(report["used_blocks"], 1)
        self.assertEqual(report["entries"][0]["save_id"], "BASLUS-00001TEST")
        self.assertTrue(inspect_mcd(card_fixture(True))["empty"])
        wrong = bytearray(raw)
        wrong[255] ^= 1
        with self.assertRaisesRegex(ValueError, "checksum"):
            inspect_mcd(wrong, strict=False)
        unusual = bytearray(raw)
        unusual[8192:8194] = b"sc"
        before = bytes(unusual)
        with self.assertRaisesRegex(ValueError, "SC save"):
            inspect_mcd(unusual)
        self.assertFalse(inspect_mcd(unusual, strict=False)["structure_valid"])
        self.assertEqual(bytes(unusual), before)
        with self.assertRaisesRegex(ValueError, "128 KiB"):
            inspect_mcd(bytes(8 * 1024 * 1024))

    def test_adapter_imports_only_individual_games_and_keeps_exact_original_hashes(
        self,
    ):
        revision = "a" * 40
        raw = card_fixture()
        stream = io.BytesIO()
        with zipfile.ZipFile(stream, "w") as archive:
            for folder in (
                "Individual Games/Test/SLUS-00001",
                "Channel 1 Pack/SLUS-00001",
                "Channel 8 Pack/SLUS-00001",
            ):
                archive.writestr(f"repo/{folder}/SLUS-00001-1.mcd", raw)
            archive.writestr(
                "repo/Individual Games/Test/SLUS-00001/readme",
                "From FixtureAuthor (01/01/2001; 131KB)\nAll levels unlocked\n",
            )
        identities = {
            "Test/SLUS-00001": {
                "game_id": "SLUS-00001",
                "region": "NTSC-U",
                "title": "Test",
                "cover_name": "Test",
                "status": "metadata-cross-checked",
                "evidence_url": "https://example.org/test",
            }
        }
        result = import_archive(stream.getvalue(), revision, identities)
        self.assertEqual(len(result["saves"]), 1)
        save = result["saves"][0]
        self.assertEqual(save["source"]["sha256"], hashlib.sha256(raw).hexdigest())
        self.assertEqual(save["author"], "FixtureAuthor")
        self.assertEqual(save["description"], "All levels unlocked")
        self.assertIn(revision, save["source"]["url"])
        new = import_archive(stream.getvalue(), revision, {}, allow_new=True)
        self.assertEqual(new["saves"][0]["compatibility"]["status"], "source-warning")

    def test_attribution_preserves_multiple_authors_and_explicit_card_descriptions(
        self,
    ):
        notes = "SLUS-00001-1.mcd - https://example.org/saves\n1. Dated 01/01/2001 By AuthorA - `First slot`\n2. Dated 01/02/2001 By AuthorB - `Second slot`"
        info = attribution(notes, "SLUS-00001-1.mcd", 0, 1)
        self.assertIn("AuthorA", info["author"])
        self.assertIn("AuthorB", info["author"])
        self.assertIn("First slot", info["description"])
        self.assertIn("Second slot", info["description"])

    def test_contributed_mcd_requires_matching_bytes_identity_and_permission(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            shutil.copytree(ROOT / "schema", root / "schema")
            shutil.copytree(ROOT / "data/playstation", root / "data/playstation")
            data = load(root / "data/playstation/pezz82.json")
            original = next(
                s
                for s in data["saves"]
                if s["ordinal"] == 0
                and sum(x["game_id"] == s["game_id"] for x in data["saves"]) == 1
            )
            save = copy.deepcopy(original)
            save["id"] = "ps1-community-test"
            save["ordinal"] = 1
            raw = card_fixture()
            save["inspection"] = inspect_mcd(raw, strict=False)
            save["compatibility"]["status"] = "format-validated"
            source = save["source"]
            source.update(
                repository="grayhex/Analogue3DSaves",
                revision="b" * 40,
                path="PlayStation/test.mcd",
                sha256=hashlib.sha256(raw).hexdigest(),
                git_blob_sha1=hashlib.sha1(b"blob 131072\0" + raw).hexdigest(),
            )
            source["url"] = (
                f"https://raw.githubusercontent.com/{source['repository']}/{source['revision']}/{source['path']}"
            )
            save["distribution"] = {
                "mode": "external",
                "permission": "author-grant",
                "evidence_url": "https://github.com/grayhex/Analogue3DSaves/issues/1",
            }
            (root / "PlayStation").mkdir()
            (root / source["path"]).write_bytes(raw)
            community = {"games": [], "saves": [save]}

            def validate():
                (root / "data/playstation/community.json").write_text(
                    json.dumps(community)
                )
                return collection(root, load)

            self.assertEqual(len(validate()["saves"]), len(data["saves"]) + 1)
            stray = root / "PlayStation/unrelated.bin"
            stray.write_bytes(b"not a card")
            with self.assertRaisesRegex(ValueError, "unmanifested"):
                validate()
            stray.unlink()
            save["distribution"]["evidence_url"] = None
            with self.assertRaisesRegex(ValueError, "redistribution evidence"):
                validate()
            save["distribution"]["evidence_url"] = "https://example.org/grant"
            (root / source["path"]).write_bytes(raw[:-1] + b"X")
            with self.assertRaisesRegex(ValueError, "differs"):
                validate()

    def test_submission_intake_preserves_original_mcd_and_rejects_wrappers(self):
        raw = card_fixture()
        filter_file("original.mcd", raw)
        output, inspection = normalize_entry(
            raw, {"type": "memory-card", "profile": "ps1-mcd"}
        )
        self.assertEqual(output, raw)
        self.assertEqual(inspection["used_blocks"], 1)
        with self.assertRaises(ValueError):
            filter_file("PS2.mcd", bytes(8 * 1024 * 1024))
        with self.assertRaises(ValueError):
            normalize_entry(
                b"wrapper" + raw, {"type": "memory-card", "profile": "ps1-mcd"}
            )

    def test_catalog_rejects_changed_urls_channel_overflow_and_invented_hardware_tests(
        self,
    ):
        data = load(ROOT / "data/playstation/pezz82.json")
        for change in ("url", "channel", "hardware"):
            wrong = copy.deepcopy(data)
            if change == "url":
                wrong["saves"][0]["source"]["url"] = "https://example.org/wrong.mcd"
            if change == "channel":
                wrong["saves"][0]["ordinal"] = 8
            if change == "hardware":
                wrong["saves"][0]["compatibility"]["hardware_tested"] = True
            with self.subTest(change=change), self.assertRaises(Exception):
                collection(
                    ROOT, lambda p: wrong if p.name == "pezz82.json" else load(p)
                )


if __name__ == "__main__":
    unittest.main()

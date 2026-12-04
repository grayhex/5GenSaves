"""Game-content comparisons do not confuse media, regions or PFS layout."""

import copy
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from catalog import ROOT, build, load
from content import attach_content, content_id
from test_tools import fixture


class ContentTests(unittest.TestCase):
    def test_identity_compares_game_payload_and_preserves_media_boundaries(self):
        pak = {"region": "NTSC-U", "type": "controller-pak"}
        raw = fixture()
        changed_serial = bytearray(raw)
        changed_serial[0] ^= 1  # PFS scratch/label area, not a game note.
        self.assertEqual(
            content_id(pak, raw, "NPDE"), content_id(pak, changed_serial, "NPDE")
        )
        changed_progress = bytearray(raw)
        changed_progress[1280] ^= 1
        self.assertNotEqual(
            content_id(pak, raw, "NPDE"), content_id(pak, changed_progress, "NPDE")
        )
        self.assertNotEqual(content_id(pak, raw, "NPDE"), content_id(pak, raw, "NPDJ"))
        cart = {"region": "NTSC-U", "type": "cartridge-save", "memory_type": "sram"}
        self.assertNotEqual(content_id(pak, raw, "NPDE"), content_id(cart, raw, "NPDE"))

    def test_audit_covers_every_actual_export_and_rejects_stale_receipts(self):
        catalog = build()
        report = load(ROOT / "data/content-audit.json")
        ready = [s for s in catalog["saves"] if s["downloads"]]
        self.assertEqual(
            {r["save_id"] for r in report["records"]}, {s["id"] for s in ready}
        )
        self.assertTrue(
            all(
                d["same_game_content"]
                for r in report["records"]
                for d in r["downloads"]
            )
        )
        duplicates = sum(len(group) - 1 for group in report["equivalent_sources"])
        self.assertEqual(len({s["content_id"] for s in ready}), len(ready) - duplicates)
        carts = {
            (c["region"], c["cartridge_id"]): c
            for c in load(ROOT / "data/cartridges.json")["cartridges"]
        }
        for change in ("medium", "hash", "identity", "coverage", "location", "source"):
            wrong = copy.deepcopy(report)
            if change == "medium":
                wrong["records"][0]["type"] = "memories"
            if change == "hash":
                wrong["records"][0]["downloads"][0]["sha256"] = "0" * 64
            if change == "identity":
                wrong["records"][0]["content_id"] = "0" * 64
            if change == "coverage":
                wrong["records"].pop()
            if change == "location":
                wrong["records"][0]["downloads"][0]["location"] = (
                    "https://example.org/wrong-file"
                )
            if change == "source":
                wrong["records"][0]["source_sha256"] = "0" * 64
            with self.subTest(change=change), self.assertRaises(ValueError):
                attach_content(
                    ROOT,
                    copy.deepcopy(catalog["saves"]),
                    carts,
                    lambda p: wrong if p.name == "content-audit.json" else load(p),
                )

    def test_quake_two_exports_are_the_same_pak_and_perfect_dark_media_differ(self):
        catalog = build()
        quake = [
            s
            for s in catalog["saves"]
            if s["cartridge_id"] == "37579204" and s["downloads"]
        ]
        self.assertEqual(len(quake), 2)
        self.assertEqual(len({s["content_id"] for s in quake}), 1)
        self.assertEqual(
            {d["media"] for s in quake for d in s["downloads"]}, {"controller-pak"}
        )
        dark = [
            s
            for s in catalog["saves"]
            if s["cartridge_id"] == "bc576a02" and s["downloads"]
        ]
        self.assertEqual(
            {s["type"] for s in dark}, {"cartridge-save", "controller-pak"}
        )
        self.assertEqual(len({s["content_id"] for s in dark}), 2)


if __name__ == "__main__":
    unittest.main()

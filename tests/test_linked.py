"""External links are audited references, never permission grants or mirrors."""

import copy
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from catalog import build
from linked import external_spec, validate_external, equivalent_paks, note_identity
from cartridge import normalize, MEMORY_SIZES, validate_raw
from test_tools import fixture
from pak import inspect_pak, sha256


class LinkedTests(unittest.TestCase):
    def test_audited_links_are_ready_without_claiming_redistribution_or_console_tests(
        self,
    ):
        c = build()
        ready = [s for s in c["saves"] if s["downloads"]]
        self.assertGreaterEqual(len(ready), 100)
        self.assertGreaterEqual(sum(g["ready_save_count"] > 0 for g in c["games"]), 100)
        for save in ready:
            self.assertEqual(save["distribution"]["mode"], "external")
            self.assertEqual(save["distribution"]["permission"], "not-established")
            self.assertFalse(save["compatibility"]["hardware_tested"])
            self.assertNotEqual(save["type"], "memories")
            self.assertFalse(
                (
                    Path(__file__).resolve().parents[1] / save["artifact"]["path"]
                ).exists()
            )
            for d in save["downloads"]:
                self.assertEqual(d["delivery"], "external")
                self.assertIn(
                    "/5356501d464ca33016aede05386f153e6bc7cc9c/saves/", d["url"]
                )
                self.assertNotIn("path", d)
                self.assertNotIn("member", d)
                self.assertEqual(
                    d["verification"]["canonical_sha256"], save["artifact"]["sha256"]
                )
        self.assertEqual(
            c["experiments"][0]["native_capture"]["sha256"],
            "630ad88179b03e6245a9b34dacda3d4166990bfcbd700a57f505df898345e1dd",
        )
        self.assertFalse(any(s["type"] == "memories" for s in c["saves"]))

    def test_external_paths_hash_receipts_and_media_cannot_be_forged(self):
        c = build()
        save = next(
            s for s in c["saves"] if s["type"] == "cartridge-save" and s["downloads"]
        )
        d = copy.deepcopy(save["downloads"][0])
        source = next(
            s
            for s in c["historical_sources"]
            if s["cartridge_id"] == save["cartridge_id"] and s["type"] == save["type"]
        )
        validate_external(save, d, source)
        for field, value in [
            ("url", "https://example.org/unknown.sav"),
            ("device", "analogue3d-memory"),
            ("size_bytes", 513),
            ("sha256", "0" * 64),
            ("path", "NTSC-U/pretend.zip"),
        ]:
            bad = copy.deepcopy(d)
            bad[field] = value
            with self.assertRaises(ValueError):
                validate_external(save, bad, source)
        bad = copy.deepcopy(d)
        bad["verification"]["canonical_sha256"] = "0" * 64
        with self.assertRaises(ValueError):
            validate_external(save, bad, source)
        bad_source = copy.deepcopy(source)
        bad_source["normalization"]["status"] = "blocked"
        with self.assertRaises(ValueError):
            validate_external(save, d, bad_source)
        bad_source = copy.deepcopy(source)
        bad_source["curator_review"]["status"] = "revision mismatch"
        with self.assertRaises(ValueError):
            validate_external(save, d, bad_source)

    def test_repacked_paks_preserve_names_payloads_and_duplicates(self):
        original = fixture()
        moved = bytearray(original)
        # A synthetic note moves to another PFS directory slot; no game data changes.
        moved[0x320:0x340] = moved[0x300:0x320]
        moved[0x300:0x320] = bytes(32)
        report, receipt = equivalent_paks(original, bytes(moved))
        self.assertNotEqual(
            report["notes"][0]["slot"], inspect_pak(original)["notes"][0]["slot"]
        )
        self.assertEqual(len(receipt), 64)
        self.assertEqual(note_identity(report), note_identity(inspect_pak(original)))
        altered = bytearray(moved)
        altered[5 * 256] ^= 1
        with self.assertRaisesRegex(ValueError, "game note"):
            equivalent_paks(original, bytes(altered))
        altered = bytearray(moved)
        altered[0x320 + 16] ^= 1
        with self.assertRaisesRegex(ValueError, "directory metadata"):
            equivalent_paks(original, bytes(altered))
        self.assertNotEqual(sha256(original), sha256(moved))

    def test_everdrive_native_is_exact_physical_order_not_retroarch_srm(self):
        for memory, size in MEMORY_SIZES.items():
            raw = bytes(range(256)) * (size // 256)
            self.assertEqual(normalize(raw, memory, "everdrive-native"), raw)
            validate_raw(raw, memory)
        with self.assertRaises(ValueError):
            normalize(bytes(296960), "sram", "everdrive-native")
        with self.assertRaises(ValueError):
            normalize(bytes(512), "eeprom-4k", "everdrive-native")
        c = build()
        save = next(
            s
            for s in c["saves"]
            if s["type"] == "cartridge-save"
            and s.get("memory_type") == "sram"
            and s["downloads"]
        )
        d = next(d for d in save["downloads"] if d["device"] == "everdrive64")
        self.assertTrue(d["filename"].endswith(".srm"))
        self.assertTrue(d["destination"].startswith("ED64/gamedata/"))
        self.assertIn("3.07–3.11", " ".join(d["steps"]))
        self.assertIn("ED64/save", " ".join(d["steps"]))
        for memory, extension in [
            ("eeprom-4k", ".eep"),
            ("eeprom-16k", ".eep"),
            ("sram", ".srm"),
            ("flashram", ".fla"),
        ]:
            sample = copy.deepcopy(save)
            sample["memory_type"] = memory
            spec = external_spec(sample, "everdrive64", rom_basename="Test (USA)")
            self.assertTrue(spec["filename"].endswith(extension))


if __name__ == "__main__":
    unittest.main()

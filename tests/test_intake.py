"""Submission boundary checks and explicit conversions; fixtures are not saves."""

import io
import json
from pathlib import Path
import stat
import sys
import tempfile
import unittest
from unittest.mock import patch
import warnings
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from catalog import ROOT, build
from fetch_submission import attachment_url, redirect_url
from intake_submission import audit, read_archive
from pak import sha256
from test_tools import fixture


def zipped(files):
    stream = io.BytesIO()
    with zipfile.ZipFile(stream, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, payload in files:
            archive.writestr(name, payload)
    return stream.getvalue()


class IntakeTests(unittest.TestCase):
    def test_archive_boundary_before_decompression(self):
        for name in (
            "../escape.eep",
            "/absolute.eep",
            "dir\\escape.eep",
            "C:/save.eep",
            "a//b.eep",
        ):
            with self.subTest(name=name), self.assertRaisesRegex(ValueError, "unsafe"):
                read_archive(zipped([(name, b"test")]))
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", UserWarning)
            duplicate = zipped([("same.eep", b"one"), ("same.eep", b"two")])
        with self.assertRaisesRegex(ValueError, "duplicate"):
            read_archive(duplicate)
        symlink = zipfile.ZipInfo("link.eep")
        symlink.create_system = 3
        symlink.external_attr = (stat.S_IFLNK | 0o777) << 16
        with self.assertRaisesRegex(ValueError, "symlink"):
            read_archive(zipped([(symlink, b"target")]))
        data = zipped([("save.eep", bytes(range(256)) * 2)])
        with (
            patch("intake_submission.MAX_TOTAL", 511),
            self.assertRaisesRegex(ValueError, "oversized"),
        ):
            read_archive(data)
        with (
            patch("intake_submission.MAX_MEMBER", 511),
            self.assertRaisesRegex(ValueError, "oversized"),
        ):
            read_archive(data)
        with (
            patch("intake_submission.MAX_ARCHIVE", 1),
            self.assertRaisesRegex(ValueError, "32 MiB"),
        ):
            read_archive(data)

    def test_rom_states_truncation_and_extension_spoofing_are_filtered(self):
        names = [
            ("fake.eep", b"\x80\x37\x12\x40" + bytes(508)),
            ("state.pj", bytes(512)),
            ("truncated.sra", bytes(3036)),
            ("not-dex.n64", fixture()),
            ("blank.eep", bytes(512)),
        ]
        report = audit(zipped(names))
        self.assertTrue(all(f["status"] == "excluded" for f in report["files"]))
        self.assertEqual(report["candidates"], [])

    def test_explicit_profiles_and_game_serials_preserve_real_payload_bytes(self):
        raw = fixture()
        eep = bytes(range(256)) * 2
        data = zipped([("pak.mpk", raw * 4), ("game.eep", eep + bytes(1536))])
        plan = [
            {
                "member": "pak.mpk",
                "type": "controller-pak",
                "profile": "multipak",
                "game_code": "NPDE",
                "conversion": {"bank": 2},
            },
            {
                "member": "game.eep",
                "type": "cartridge-save",
                "profile": "project64",
                "memory_type": "eeprom-4k",
                "conversion": {"padding_byte": 0},
            },
        ]
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            report = audit(data, plan, output)
            for candidate, expected in zip(report["candidates"], (raw, eep)):
                self.assertEqual(candidate["status"], "format-validated")
                self.assertEqual(candidate["sha256"], sha256(expected))
                self.assertEqual((output / candidate["output"]).read_bytes(), expected)
                self.assertFalse(candidate["hardware_tested"])
            plan[0]["game_code"] = "NPDJ"
            plan[1]["conversion"] = {}
            self.assertTrue(
                all(c["status"] == "blocked" for c in audit(data, plan)["candidates"])
            )

    def test_attachment_fetch_cannot_use_arbitrary_hosts_or_redirects(self):
        valid = "https://github.com/user-attachments/files/12345/save.zip"
        self.assertEqual(attachment_url(valid), valid)
        for bad in (
            "http://github.com/user-attachments/files/1/a.zip",
            "https://localhost/a.zip",
            valid + "?token=private",
            valid.replace("github.com", "github.com.evil.example"),
            valid.replace("/12345/", "/../"),
        ):
            with self.subTest(url=bad), self.assertRaises(ValueError):
                attachment_url(bad)
        redirect_url("https://objects.githubusercontent.com/example")
        for bad in (
            "http://github.com/example",
            "https://127.0.0.1/file",
            "https://githubusercontent.com.evil.example/file",
            "https://github.com@evil.example/file",
        ):
            with self.assertRaises(ValueError):
                redirect_url(bad)

    def test_published_intake_and_package_provenance_stay_consistent(self):
        report = json.loads((ROOT / "data/community-saves-2026-11.json").read_text())
        saves = {s["id"]: s for s in build()["saves"]}
        self.assertEqual(len(report["candidates"]), 133)
        seen = set()
        for candidate in report["candidates"]:
            save = saves[candidate["save_id"]]
            self.assertEqual(save["artifact"]["sha256"], candidate["sha256"])
            self.assertEqual(save["progress_label"], "Untested")
            self.assertEqual(save["source"]["sha256"], report["archive_sha256"])
            self.assertEqual(
                save["conversion"]["archive_member"], candidate["selection"]["member"]
            )
            self.assertEqual(save["distribution"]["permission"], "contributor-grant")
            self.assertFalse(save["compatibility"]["hardware_tested"])
            self.assertNotEqual(save["type"], "memories")
            identity = (save["cartridge_id"], save["artifact"]["sha256"])
            self.assertNotIn(identity, seen)
            seen.add(identity)
            self.assertEqual(
                len(save["downloads"]), 3 if save["type"] == "controller-pak" else 2
            )


if __name__ == "__main__":
    unittest.main()

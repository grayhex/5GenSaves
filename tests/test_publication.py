"""Reviewed issue publication preserves bytes and can be safely retried."""

import copy
import io
from pathlib import Path
import shutil
import sys
import tempfile
import unittest
from unittest.mock import patch
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import publish_submission as publication
from catalog import ROOT, build


def submission():
    issue = {
        "number": 9999,
        "html_url": "https://github.com/grayhex/5GenSaves/issues/9999",
        "user": {"login": "Test contributor"},
        "body": """### Save type
SummerCart64 or EverDrive 64 cartridge save
### Game title
Bomberman 64: The Second Attack!
### Cartridge region
NTSC-U (USA)
### Where did the save come from?
EverDrive 64 X5 / X7
### What does this save unlock or contain?
All content unlocked.
### Attach your original save ZIP
https://github.com/user-attachments/files/123/test.zip
### Permission and privacy
- [x] I have the right to share this file and grant distribution permission.
- [x] I understand that this issue and attachment are public.
""",
    }
    # Bytes from a reviewed real contribution, confined to a temporary test checkout.
    raw = (
        ROOT / "NTSC-U/3897882c/cartridge-save/community-issue-14/save.eep"
    ).read_bytes()
    stream = io.BytesIO()
    with zipfile.ZipFile(stream, "w") as archive:
        archive.writestr("test.eep", raw)
    return issue, stream.getvalue(), raw


class PublicationTests(unittest.TestCase):
    def test_exact_native_source_and_missing_permission(self):
        issue, archive, raw = submission()
        save, canonical, _ = publication.prepare_save(ROOT, issue, archive)
        self.assertEqual(canonical, raw)
        self.assertEqual(save["source"]["format"], "everdrive-native")
        self.assertEqual(save["memory_type"], "eeprom-4k")
        self.assertEqual(save["progress_label"], "All Unlockables")
        self.assertFalse(save["compatibility"]["hardware_tested"])
        for old, new in [
            ("- [x] I have", "- [ ] I have"),
            ("NTSC-U (USA)", "PAL"),
            ("Bomberman 64: The Second Attack!", "Unknown game"),
        ]:
            changed = copy.deepcopy(issue)
            changed["body"] = changed["body"].replace(old, new)
            with self.assertRaises(ValueError):
                publication.prepare_save(ROOT, changed, archive)

    def test_publication_retry_and_rollback(self):
        issue, archive, raw = submission()
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            for name in ("data", "schema", "NTSC-U"):
                shutil.copytree(ROOT / name, root / name)
            before = {
                name: (root / "data" / name).read_bytes()
                for name in ("downloads.json", "bundles.json", "content-audit.json")
            }
            real_build = publication.build
            calls = 0

            def fail_final_build(*args, **kwargs):
                nonlocal calls
                calls += 1
                if calls == 3:
                    raise ValueError("Simulated post-write validation failure")
                return real_build(*args, **kwargs)

            with (
                patch.object(publication, "build", side_effect=fail_final_build),
                self.assertRaisesRegex(ValueError, "Simulated"),
            ):
                publication.publish(root, issue, archive)
            for name, previous in before.items():
                self.assertEqual((root / "data" / name).read_bytes(), previous)
            self.assertFalse(
                (root / "NTSC-U/3897882c/cartridge-save/community-issue-9999").exists()
            )
            save_id = publication.publish(root, issue, archive)
            self.assertEqual(save_id, "community-issue-9999")
            published = build(root)
            save = next(s for s in published["saves"] if s["id"] == save_id)
            self.assertEqual((root / save["artifact"]["path"]).read_bytes(), raw)
            self.assertEqual(len(save["downloads"]), 2)
            self.assertIn("flashcart_bundle", save)
            snapshot = (root / "data/content-audit.json").read_bytes()
            self.assertEqual(publication.publish(root, issue, archive), save_id)
            self.assertEqual((root / "data/content-audit.json").read_bytes(), snapshot)
            changed = io.BytesIO()
            with zipfile.ZipFile(changed, "w") as zip_:
                zip_.writestr("different.eep", raw[::-1])
            with self.assertRaisesRegex(ValueError, "different file"):
                publication.publish(root, issue, changed.getvalue())


if __name__ == "__main__":
    unittest.main()

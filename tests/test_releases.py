"""Artificial release fixtures; none are catalog saves."""

import copy
import io
from pathlib import Path
import sys
import tempfile
import unittest
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from catalog import build, safe_path
from releases import package_spec, zip_bytes, validate_download, digest
from bundles import bundle_spec, bundle_bytes, validate_bundle


def save_fixture(kind="cartridge-save"):
    return {
        "id": "artificial-test",
        "type": kind,
        **({"memory_type": "eeprom-4k"} if kind == "cartridge-save" else {}),
        "cartridge_id": "01234567",
        "distribution": {
            "mode": "bundled",
            "permission": "author-grant",
            "evidence_url": "https://example.org/test-permission",
        },
        "compatibility": {"status": "format-validated", "hardware_tested": False},
        "installation": {
            "category": "direct" if kind != "cartridge-save" else "hardware-required"
        },
        "artifact": {
            "path": "NTSC-U/01234567/"
            + kind
            + "/artificial-test/"
            + ("Test - 20000101000000.png" if kind == "memories" else "save.eep"),
            "sha256": digest(bytes(range(256)) * 2),
            "size_bytes": 512,
        },
    }


class ReleaseTests(unittest.TestCase):
    def test_shared_flashcart_zip_preserves_data_with_two_correct_layouts(self):
        save = save_fixture()
        save["downloads"] = [
            {"device": device, "rom_basename": "Test (USA)"}
            for device in ("summercart64", "everdrive64")
        ]
        spec = bundle_spec(save)
        self.assertEqual(
            spec["members"],
            {
                "summercart64": "SummerCart64/saves/Test (USA).sav",
                "everdrive64": "EverDrive64/ED64/gamedata/Test (USA).eep",
            },
        )
        raw = bytes(range(256)) * 2
        packed = bundle_bytes(spec["members"], raw)
        self.assertEqual(packed, bundle_bytes(spec["members"], raw))
        path = str(Path(save["artifact"]["path"]).parent / "flashcarts.zip")
        record = {
            **spec,
            "path": path,
            "sha256": digest(packed),
            "size_bytes": len(packed),
        }
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            original = root / save["artifact"]["path"]
            original.parent.mkdir(parents=True)
            original.write_bytes(raw)
            target = root / path
            target.write_bytes(packed)
            validate_bundle(save, record, root, safe_path)
            bad = bundle_bytes(spec["members"], raw[::-1])
            target.write_bytes(bad)
            with self.assertRaisesRegex(ValueError, "canonical"):
                validate_bundle(
                    save,
                    {**record, "sha256": digest(bad), "size_bytes": len(bad)},
                    root,
                    safe_path,
                )
        save["downloads"][0]["delivery"] = "external"
        with self.assertRaisesRegex(ValueError, "approved"):
            bundle_spec(save)

    def test_device_media_and_permission_gates(self):
        for kind, allowed in [
            ("memories", {"analogue3d-memory"}),
            (
                "controller-pak",
                {"analogue3d-controller-pak", "summercart64", "everdrive64"},
            ),
            ("cartridge-save", {"summercart64", "everdrive64"}),
        ]:
            save = save_fixture(kind)
            for device in (
                "analogue3d-memory",
                "analogue3d-controller-pak",
                "summercart64",
                "everdrive64",
            ):
                if device in allowed:
                    package_spec(
                        save,
                        device,
                        game_folder="Test 01234567",
                        rom_basename="Test (USA)",
                    )
                else:
                    with self.assertRaisesRegex(ValueError, "incompatible"):
                        package_spec(save, device)
            save["distribution"]["permission"] = "not-established"
            with self.assertRaisesRegex(ValueError, "permission"):
                package_spec(save, next(iter(allowed)))
        save = save_fixture()
        save["installation"]["category"] = "experimental"
        with self.assertRaisesRegex(ValueError, "experimental"):
            package_spec(save, "summercart64")

    def test_verified_paths_and_whole_pak_instructions(self):
        memory = package_spec(
            save_fixture("memories"), "analogue3d-memory", game_folder="Test 01234567"
        )
        self.assertEqual(
            memory["member"], "Memories/N64/Test 01234567/Test - 20000101000000.png"
        )
        pak = package_spec(
            save_fixture("controller-pak"),
            "analogue3d-controller-pak",
            game_folder="Test 01234567",
        )
        self.assertEqual(
            pak["member"], "Library/N64/Games/Test 01234567/controller_pak.img"
        )
        self.assertIn("System", pak["steps"][1])
        cart = package_spec(save_fixture(), "summercart64", rom_basename="Test (USA)")
        self.assertEqual(cart["member"], "saves/Test (USA).sav")
        self.assertIn("folder containing", cart["steps"][1])
        scpak = package_spec(save_fixture("controller-pak"), "summercart64")
        self.assertEqual(scpak["member"], "cpak_saves/artificial-test.mpk")
        self.assertIn("physical Controller Pak", scpak["steps"][2])
        for value in ("../bad", "/bad", "bad/name", "bad\\name", ".."):
            with self.assertRaises(ValueError):
                package_spec(save_fixture(), "summercart64", rom_basename=value)
        with self.assertRaises(ValueError):
            package_spec(
                save_fixture("memories"),
                "analogue3d-memory",
                game_folder="Wrong 76543210",
            )

    def test_zip_integrity_extra_members_and_payload_identity(self):
        save = save_fixture()
        spec = package_spec(save, "summercart64", rom_basename="Test (USA)")
        raw = bytes(range(256)) * 2
        packed = zip_bytes(spec["member"], raw)
        self.assertEqual(packed, zip_bytes(spec["member"], raw))
        path = str(Path(save["artifact"]["path"]).parent / "summercart64.zip")
        download = {
            **spec,
            "rom_basename": "Test (USA)",
            "path": path,
            "sha256": digest(packed),
            "size_bytes": len(packed),
        }
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            target = root / path
            target.parent.mkdir(parents=True)
            target.write_bytes(packed)
            validate_download(save, download, root, safe_path)
            for field, value in [
                ("sha256", "0" * 64),
                ("member", "../escape"),
                ("steps", ["wrong path"]),
            ]:
                invalid = copy.deepcopy(download)
                invalid[field] = value
                with self.assertRaises(ValueError):
                    validate_download(save, invalid, root, safe_path)
            for member, data in [(spec["member"], raw[::-1]), ("../escape", raw)]:
                bad = zip_bytes(member, data)
                target.write_bytes(bad)
                invalid = {**download, "sha256": digest(bad), "size_bytes": len(bad)}
                with self.assertRaises(ValueError):
                    validate_download(save, invalid, root, safe_path)
            stream = io.BytesIO(packed)
            with zipfile.ZipFile(stream, "a") as archive:
                archive.writestr("unrelated.txt", "test")
            bad = stream.getvalue()
            target.write_bytes(bad)
            with self.assertRaises(ValueError):
                validate_download(
                    save,
                    {**download, "sha256": digest(bad), "size_bytes": len(bad)},
                    root,
                    safe_path,
                )

    def test_historical_research_remains_separate_from_prepared_exports(self):
        catalog = build()
        self.assertGreaterEqual(len(catalog["games"]), 100)
        self.assertGreaterEqual(len(catalog["historical_sources"]), 100)
        for source in catalog["historical_sources"]:
            self.assertEqual(len(source["source"]["sha256"]), 64)
            self.assertGreater(source["source"]["size_bytes"], 0)
            self.assertFalse(source["compatibility"]["hardware_tested"])
            self.assertEqual(source["distribution"]["permission"], "not-established")
            self.assertNotIn("downloads", source)
        for game in catalog["games"]:
            self.assertEqual(
                game["ready_save_count"],
                len(
                    {
                        s.get("content_id", s["id"])
                        for s in catalog["saves"]
                        if s["id"] in game["save_ids"] and s["downloads"]
                    }
                ),
            )


if __name__ == "__main__":
    unittest.main()

"""Synthetic PFS fixtures exercise corruption handling, never enter the catalog."""

import copy
import shutil
from pathlib import Path
import struct
import sys
import tempfile
import unittest
import zlib

from jsonschema import Draft202012Validator
from referencing import Registry, Resource

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from pak import convert, inspect_pak, sha256
from catalog import (
    ROOT,
    build,
    safe_path,
    validate_artifact,
    validate_item,
    load,
    memory_png,
)


def fixture():
    data = bytearray(32768)
    block = bytearray(32)
    struct.pack_into(">H", block, 24, 1)
    block[26] = 1
    checksum = sum(struct.unpack(">14H", block[:28])) & 0xFFFF
    struct.pack_into(">HH", block, 28, checksum, (0xFFF2 - checksum) & 0xFFFF)
    for offset in (0x20, 0x60, 0x80, 0xC0):
        data[offset : offset + 32] = block
    table = bytearray(256)
    for page in range(5, 128):
        struct.pack_into(">H", table, page * 2, 3)
    struct.pack_into(">H", table, 10, 1)
    table[1] = sum(table[10:]) & 255
    data[256:512] = table
    data[512:768] = table
    data[768:774] = b"NPDE4Y"
    struct.pack_into(">H", data, 774, 5)
    data[776] = 2
    data[1280:1536] = bytes(range(256))
    return bytes(data)


def inode(data, page, value):
    result = bytearray(data)
    for base in (256, 512):
        struct.pack_into(">H", result, base + page * 2, value)
        result[base + 1] = sum(result[base + 10 : base + 256]) & 255
    return bytes(result)


class PakTests(unittest.TestCase):
    def test_containers_preserve_payload(self):
        raw = fixture()
        dex = b"123-456-STD\0".ljust(4160, b"\0") + raw
        self.assertEqual(convert(raw, "raw"), raw)
        self.assertEqual(convert(dex, "dexdrive"), raw)
        self.assertEqual(convert(raw * 4, "multipak", bank=3), raw)
        self.assertEqual(inspect_pak(raw)["used_pages"], 1)
        with self.assertRaises(ValueError):
            convert(raw * 4, "multipak")
        with self.assertRaises(ValueError):
            convert(raw + b"extra", "raw")
        with self.assertRaises(ValueError):
            convert(bytes(36928), "dexdrive")

    def test_bounded_dex_repair(self):
        raw = fixture()
        bad = bytearray(raw)
        for offset in (63, 127, 159, 223):
            bad[offset] ^= 12
        dex = b"123-456-STD\0".ljust(4160, b"\0") + bad
        with self.assertRaises(ValueError):
            convert(dex, "dexdrive")
        self.assertEqual(convert(dex, "dexdrive", repair_dex_checksums=True), raw)
        for offset in (61, 125, 157, 221):
            bad[offset] ^= 1
        with self.assertRaises(ValueError):
            convert(dex[:4160] + bad, "dexdrive", repair_dex_checksums=True)

    def test_truncation_only_free_pages(self):
        raw = fixture()
        header = b"123-456-STD\0".ljust(4160, b"\0")
        with self.assertRaises(ValueError):
            convert(header + raw[:1536], "dexdrive")
        self.assertEqual(
            convert(header + raw[:1536], "dexdrive", pad_free_pages=True), raw
        )
        missing = inode(raw, 6, 1)
        with self.assertRaises(ValueError):
            convert(header + missing[:1536], "dexdrive", pad_free_pages=True)

    def test_cycles_orphans_bad_checksums_and_roms(self):
        raw = fixture()
        invalid_images = (
            inode(raw, 5, 5),
            inode(raw, 6, 1),
            inode(raw, 5, 128),
            bytes(32768),
            b"\x80\x37\x12\x40" + bytes(32764),
        )
        for bad in invalid_images:
            with self.assertRaises(ValueError):
                inspect_pak(bad)
        bad = bytearray(raw)
        bad[257] ^= 1
        with self.assertRaises(ValueError):
            inspect_pak(bad)


class CatalogTests(unittest.TestCase):
    def test_catalog_is_reproducible(self):
        self.assertEqual(build(), build())
        self.assertGreaterEqual(len(build()["saves"]), 10)
        self.assertGreaterEqual(len({s["game"] for s in build()["saves"]}), 10)

    def test_dependency_json_is_not_a_save_manifest(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for name in ("NTSC-U", "data", "schema"):
                shutil.copytree(ROOT / name, root / name)
            dependency = root / "node_modules" / "vendor" / "package" / "package.json"
            dependency.parent.mkdir(parents=True)
            dependency.write_text('{"name": "unrelated-package"}')
            self.assertEqual(build(root), build())

    def test_published_schemas(self):
        save_schema = load(ROOT / "schema/save.schema.json")
        catalog_schema = load(ROOT / "schema/catalog.schema.json")
        Draft202012Validator.check_schema(save_schema)
        Draft202012Validator.check_schema(catalog_schema)
        registry = Registry().with_resource(
            save_schema["$id"], Resource.from_contents(save_schema)
        )
        ps1_schema = load(ROOT / "schema/playstation.schema.json")
        Draft202012Validator.check_schema(ps1_schema)
        registry = registry.with_resource(ps1_schema["$id"], Resource.from_contents(ps1_schema))
        Draft202012Validator(catalog_schema, registry=registry).validate(build())

    def test_memory_png_crc_and_byte_preservation(self):
        def chunk(kind, payload):
            return (
                struct.pack(">I", len(payload))
                + kind
                + payload
                + struct.pack(">I", zlib.crc32(kind + payload) & 0xFFFFFFFF)
            )

        # An artificial PNG exercises container checks only, with no game state.
        header = struct.pack(">IIBBBBB", 1, 1, 8, 2, 0, 0, 0)
        png = (
            b"\x89PNG\r\n\x1a\n"
            + chunk(b"IHDR", header)
            + chunk(b"IDAT", zlib.compress(bytes(4)))
            + chunk(b"IEND", b"")
        )
        memory_png(png + b"opaque-state-test-bytes")
        with self.assertRaises(ValueError):
            memory_png(png[:-1])
        corrupt = bytearray(png)
        corrupt[20] ^= 1
        with self.assertRaises(ValueError):
            memory_png(bytes(corrupt))

    def test_paths_hashes_and_region_mismatch(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for name in ("../escape", "/absolute", "a/../../b", "a\\b"):
                with self.assertRaises(ValueError):
                    safe_path(root, name)
            (root / "link").symlink_to("/tmp")
            with self.assertRaises(ValueError):
                safe_path(root, "link/file")
        item = copy.deepcopy(build()["saves"][0])
        with self.assertRaises(ValueError):
            validate_artifact(item, fixture(), {"game_code": "NPDE"})
        item["artifact"].update(sha256=sha256(fixture()), size_bytes=32768)
        item["inspection"] = inspect_pak(fixture())
        with self.assertRaises(ValueError):
            validate_artifact(item, fixture(), {"game_code": "NPDJ"})

    def test_permission_and_hardware_gates(self):
        item = copy.deepcopy(build()["saves"][0])
        carts = {
            (c["region"], c["cartridge_id"]): c
            for c in load(ROOT / "data/cartridges.json")["cartridges"]
        }
        manifest = (
            ROOT
            / item["region"]
            / item["cartridge_id"]
            / item["type"]
            / (item["id"] + ".json")
        )
        item["distribution"]["mode"] = "bundled"
        with self.assertRaisesRegex(ValueError, "permission"):
            validate_item(item, manifest, ROOT, carts)
        item["distribution"]["mode"] = "external"
        item["compatibility"].update(status="hardware-verified", hardware_tested=True)
        with self.assertRaisesRegex(ValueError, "3DOS"):
            validate_item(item, manifest, ROOT, carts)


if __name__ == "__main__":
    unittest.main()

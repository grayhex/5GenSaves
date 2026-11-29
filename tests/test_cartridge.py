"""Normalization regressions use artificial byte patterns, never catalog saves."""

import hashlib
import struct
import sys
from pathlib import Path
import unittest
import zlib

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from cartridge import MEMORY_SIZES, normalize
from inspect_memory import inspect_memory, experiment
from wii import SD_KEY, SD_IV, MD5_BLANKER, extract_save


class CartridgeTests(unittest.TestCase):
    def test_physical_sizes_and_no_eeprom_byteswap(self):
        for kind, size in MEMORY_SIZES.items():
            raw = b"\x01\x23\x45\x67" * (size // 4)
            self.assertEqual(normalize(raw, kind, "raw"), raw)
            with self.assertRaises(ValueError):
                normalize(raw[:-1], kind, "raw")
            with self.assertRaises(ValueError):
                normalize(bytes(size), kind, "raw")
        for profile in ("project64", "everdrive", "wii-vc"):
            raw = b"\x01\x23\x45\x67" * 128
            self.assertEqual(normalize(raw, "eeprom-4k", profile), raw)

    def test_endian_profiles(self):
        for kind in ("sram", "flashram"):
            repeats = MEMORY_SIZES[kind] // 4
            expected = bytes.fromhex("01234567") * repeats
            self.assertEqual(
                normalize(bytes.fromhex("67452301") * repeats, kind, "project64"),
                expected,
            )
            self.assertEqual(
                normalize(bytes.fromhex("23016745") * repeats, kind, "everdrive"),
                expected,
            )
            self.assertEqual(normalize(expected, kind, "wii-vc"), expected)

    def test_explicit_padding_prevents_silent_data_loss(self):
        raw = bytes(range(256)) * 2
        with self.assertRaises(ValueError):
            normalize(raw + bytes(1536), "eeprom-4k", "project64")
        self.assertEqual(
            normalize(raw + bytes(1536), "eeprom-4k", "project64", padding_byte=0), raw
        )
        with self.assertRaises(ValueError):
            normalize(
                raw + bytes(1535) + b"X", "eeprom-4k", "project64", padding_byte=0
            )
        with self.assertRaises(ValueError):
            normalize(raw + bytes(1536), "eeprom-4k", "raw", padding_byte=0)
        flash = bytes(range(256)) * 512
        self.assertEqual(
            normalize(flash + b"\xaa" * 131072, "flashram", "wii-vc", padding_byte=170),
            flash,
        )

    def test_retroarch_segment_boundaries(self):
        data = bytearray(296960)
        data[:2048] = b"\x01\x23\x45\x67" * 512
        data[0x20800:0x28800] = b"\x67\x45\x23\x01" * 8192
        data[0x28800:] = b"\xef\xcd\xab\x89" * 32768
        self.assertEqual(normalize(data, "eeprom-16k", "retroarch"), data[:2048])
        self.assertEqual(
            normalize(data, "sram", "retroarch"), b"\x01\x23\x45\x67" * 8192
        )
        self.assertEqual(
            normalize(data, "flashram", "retroarch"), b"\x89\xab\xcd\xef" * 32768
        )
        self.assertEqual(normalize(data, "sram", "retroarch-be"), data[0x20800:0x28800])
        with self.assertRaises(ValueError):
            normalize(data[:-1], "sram", "retroarch")

    def test_misplaced_recipe_parameters(self):
        raw = bytes(range(256)) * 2
        with self.assertRaises(ValueError):
            normalize(raw, "eeprom-4k", "raw", note_slot=0)
        with self.assertRaises(ValueError):
            normalize(raw, "eeprom-4k", "raw", wii_member="EEP_NMWE")
        with self.assertRaises(ValueError):
            normalize(raw, "eeprom-4k", "dexdrive-gameshark")


def png_chunk(kind, body):
    return (
        struct.pack(">I", len(body))
        + kind
        + body
        + struct.pack(">I", zlib.crc32(kind + body) & 0xFFFFFFFF)
    )


def artificial_memory(payload=None, after_iend=False):
    if payload is None:
        payload = b"Ultra-FP64_R02".ljust(0x810000, b"\0")
    header = png_chunk(b"IHDR", struct.pack(">IIBBBBB", 1, 1, 8, 2, 0, 0, 0))
    image = png_chunk(b"IDAT", zlib.compress(bytes(4)))
    end = png_chunk(b"IEND", b"")
    state = png_chunk(b"apmd", payload)
    return (
        b"\x89PNG\r\n\x1a\n"
        + header
        + image
        + (end + state if after_iend else state + end)
    )


class MemoryTests(unittest.TestCase):
    def test_state_layout_before_and_after_iend(self):
        for after in (False, True):
            data = artificial_memory(after_iend=after)
            report, payload = inspect_memory(data)
            self.assertTrue(report["state"]["recognized_rdram_layout"])
            self.assertTrue(report["read_only"])
            self.assertEqual(report["state"]["rdram_size_bytes"], 8388608)
            self.assertFalse(report["hardware_tested"])
            trailer = b"Analogue3DAnalog".ljust(96, b"\0")
            self.assertEqual(
                inspect_memory(data + trailer)[0]["trailer"]["size_bytes"], 96
            )

    def test_crc_duplicates_truncation_and_unknown_layout(self):
        data = artificial_memory()
        for bad in (
            data[:-1],
            data[:100] + bytes([data[100] ^ 1]) + data[101:],
            data + png_chunk(b"apmd", b"x"),
        ):
            with self.assertRaises(ValueError):
                inspect_memory(bad)
        report, _ = inspect_memory(artificial_memory(payload=b"unknown"))
        self.assertFalse(report["state"]["recognized_rdram_layout"])
        with self.assertRaises(ValueError):
            experiment(
                artificial_memory(payload=b"unknown"),
                b"HUDSON" + bytes(506),
                "mario-party-1",
            )

    def test_encoded_identity_and_unverified_signature(self):
        original = artificial_memory()
        metadata = png_chunk(b"tEXt", b"Source\x000x6bb03f80") + png_chunk(
            b"tEXt", b"A3DSignature\x00v0;opaque"
        )
        data = original[:33] + metadata + original[33:]
        report, _ = inspect_memory(data)
        self.assertTrue(report["a3d_signature"]["present"])
        self.assertFalse(report["a3d_signature"]["verified"])
        with self.assertRaisesRegex(ValueError, "source identity"):
            experiment(data, b"HUDSON" + bytes(range(253)) * 2, "mario-party-1")

    def test_read_only_party_search_reports_candidates_only(self):
        save = b"HUDSON" + bytes(range(253)) * 2
        self.assertEqual(len(save), 512)
        payload = bytearray(b"Ultra-FP64_R02".ljust(0x810000, b"\0"))
        payload[0x12000:0x12200] = save
        data = artificial_memory(bytes(payload))
        digest = hashlib.sha256(data).digest()
        report = experiment(data, save, "mario-party-1")
        exact = report["experiment"]["candidates"][0]["matches"]
        self.assertEqual(exact[0]["rdram_address"], "0x80002000")
        self.assertFalse(report["experiment"]["injection_validated"])
        self.assertEqual(hashlib.sha256(data).digest(), digest)


class WiiTests(unittest.TestCase):
    def export(self):
        from Crypto.Cipher import AES

        header = bytearray(0xF0C0)
        header[8:12] = (0xF0A0).to_bytes(4, "big")
        header[32:36] = b"WIBN"
        header[14:30] = MD5_BLANKER
        header[14:30] = hashlib.md5(header).digest()
        backup = bytearray(128)
        backup[:6] = b"\x00\x00\x00\x70Bk"
        backup[12:16] = (1).to_bytes(4, "big")
        h = bytearray(128)
        h[:4] = bytes.fromhex("03adf17e")
        h[4:8] = (512).to_bytes(4, "big")
        h[10] = 1
        h[11:19] = b"EEP_NMWE"
        raw = bytes(range(256)) * 2
        return (
            AES.new(SD_KEY, AES.MODE_CBC, SD_IV).encrypt(header)
            + backup
            + h
            + AES.new(SD_KEY, AES.MODE_CBC, bytes(16)).encrypt(raw),
            raw,
        )

    def test_encrypted_export_and_rejection(self):
        data, raw = self.export()
        self.assertEqual(extract_save(data, "EEP_NMWE"), raw)
        self.assertEqual(
            normalize(data, "eeprom-4k", "wii-vc-export", wii_member="EEP_NMWE"), raw
        )
        with self.assertRaises(ValueError):
            extract_save(data, "EEP_NXXX")
        with self.assertRaises(ValueError):
            extract_save(data[:-1], "EEP_NMWE")
        with self.assertRaises(ValueError):
            extract_save(b"X" + data[1:], "EEP_NMWE")


class CartridgeCatalogTests(unittest.TestCase):
    def test_installation_and_recipe_gates(self):
        import copy
        from catalog import ROOT, build, load, validate_item

        item = next(s for s in build()["saves"] if s["type"] == "cartridge-save")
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
        bad = copy.deepcopy(item)
        bad["installation"]["category"] = "direct"
        with self.assertRaisesRegex(ValueError, "equipment"):
            validate_item(bad, manifest, ROOT, carts)
        bad = copy.deepcopy(item)
        bad["artifact"]["size_bytes"] += 1
        with self.assertRaisesRegex(ValueError, "RAW size"):
            validate_item(bad, manifest, ROOT, carts)
        bad = copy.deepcopy(item)
        bad["conversion"]["bank"] = 0
        with self.assertRaisesRegex(ValueError, "native pak"):
            validate_item(bad, manifest, ROOT, carts)

    def test_eight_bank_project64_paks(self):
        from test_tools import fixture
        from pak import convert

        raw = fixture()
        self.assertEqual(convert(raw * 8, "multipak", bank=7), raw)
        with self.assertRaises(ValueError):
            convert(raw * 8, "multipak", bank=8)
        with self.assertRaises(ValueError):
            convert(raw * 4, "multipak", bank=4)

    def test_gameshark_extraction_checks_marker_and_chain(self):
        from test_tools import fixture, inode

        data = bytearray(inode(inode(fixture(), 5, 6), 6, 1))
        data[768:774] = bytes.fromhex("3badd1e5fade")
        payload = b"HUDSON" + bytes(range(253)) * 2
        data[1280:1792] = payload
        header = b"123-456-STD\0".ljust(4160, b"\0")
        source = header + data
        self.assertEqual(
            normalize(source, "eeprom-4k", "dexdrive-gameshark", note_slot=0), payload
        )
        with self.assertRaises(ValueError):
            normalize(source, "eeprom-16k", "dexdrive-gameshark", note_slot=0)
        data[768] ^= 1
        with self.assertRaises(ValueError):
            normalize(header + data, "eeprom-4k", "dexdrive-gameshark", note_slot=0)


if __name__ == "__main__":
    unittest.main()

"""Normalize known N64 cartridge-save profiles to canonical big-endian RAW.

Sizes are bytes. The caller must select the game's physical memory type.
"""

import struct

from pak import DEX_SIGNATURE, word

MEMORY_SIZES = {"eeprom-4k": 512, "eeprom-16k": 2048, "sram": 32768, "flashram": 131072}
EXTENSIONS = {"eeprom-4k": "eep", "eeprom-16k": "eep", "sram": "sra", "flashram": "fla"}
FORMATS = (
    "raw",
    "project64",
    "everdrive",  # Compatibility alias: historical 16-bit-swapped convention only.
    "everdrive-native",
    "wii-vc",
    "wii-vc-export",
    "retroarch",
    "retroarch-be",
    "dexdrive-gameshark",
)


def swap_units(data, width):
    if len(data) % width:
        raise ValueError("unaligned byte-order conversion")
    return b"".join(data[i : i + width][::-1] for i in range(0, len(data), width))


def validate_raw(data, memory_type):
    size = MEMORY_SIZES[memory_type]
    if len(data) != size:
        raise ValueError(f"{memory_type} requires exactly {size} bytes")
    if len(set(data)) == 1:
        raise ValueError("uniform blank data is not a catalog cartridge save")


def gameshark_eeprom(data, memory_type, slot):
    """Extract a declared EEPROM backup note, with no native-pak compatibility claim."""
    if memory_type not in ("eeprom-4k", "eeprom-16k"):
        raise ValueError("GameShark note extraction supports EEPROM only")
    if (
        len(data) != 36928
        or not data.startswith(DEX_SIGNATURE)
        or slot not in range(16)
    ):
        raise ValueError("expected full DexDrive and explicit GameShark note slot")
    pak = data[4160:]
    if pak[256:512] != pak[512:768]:
        raise ValueError("GameShark backup has conflicting inode tables")
    entry = pak[768 + slot * 32 : 800 + slot * 32]
    if entry[:6] != bytes.fromhex("3badd1e5fade"):
        raise ValueError("selected note is not a recognized GameShark backup")
    page = word(entry, 6)
    pages = []
    while page != 1:
        if not 5 <= page < 128 or page in pages:
            raise ValueError("invalid GameShark page chain")
        pages.append(page)
        page = word(pak, 256 + page * 2)
    payload = b"".join(pak[p * 256 : (p + 1) * 256] for p in pages)
    if len(payload) != MEMORY_SIZES[memory_type]:
        raise ValueError("GameShark EEPROM note size differs from selected memory type")
    return payload


def normalize(
    data,
    memory_type,
    format_name,
    *,
    padding_byte=None,
    note_slot=None,
    wii_member=None,
):
    if memory_type not in MEMORY_SIZES or format_name not in FORMATS:
        raise ValueError("unsupported memory type or source profile")
    if note_slot is not None and format_name != "dexdrive-gameshark":
        raise ValueError("note slot applies only to GameShark backups")
    if wii_member is not None and format_name != "wii-vc-export":
        raise ValueError("Wii member applies only to an encrypted Wii export")
    if format_name == "dexdrive-gameshark":
        data = gameshark_eeprom(data, memory_type, note_slot)
    elif format_name == "wii-vc-export":
        from wii import extract_save

        data = extract_save(data, wii_member)
    elif format_name in ("retroarch", "retroarch-be"):
        if len(data) != 296960:
            raise ValueError("expected a 296,960-byte Mupen64Plus-Next SRM")
        spans = {
            "eeprom-4k": (0, 2048),
            "eeprom-16k": (0, 2048),
            "sram": (0x20800, 0x28800),
            "flashram": (0x28800, 0x48800),
        }
        start, end = spans[memory_type]
        data = data[start:end]
    size = MEMORY_SIZES[memory_type]
    # Only known source-size profiles may have explicitly declared trailing padding.
    permitted_sizes = {size}
    if memory_type.startswith("eeprom") and format_name in (
        "project64",
        "everdrive",
        "retroarch",
        "retroarch-be",
    ):
        permitted_sizes.add(2048)
    if format_name in ("wii-vc", "wii-vc-export"):
        permitted_sizes.update(
            (4096, 16384) if memory_type.startswith("eeprom") else ()
        )
        if memory_type == "flashram":
            permitted_sizes.add(262144)
    if len(data) not in permitted_sizes:
        raise ValueError("input size does not match the selected source profile")
    if len(data) > size:
        if padding_byte not in (0, 170, 255) or data[size:] != bytes([padding_byte]) * (
            len(data) - size
        ):
            raise ValueError(
                "trailing data requires matching explicit padding byte 0, 170 or 255"
            )
        data = data[:size]
    if memory_type in ("sram", "flashram"):
        if format_name in ("project64", "retroarch"):
            data = swap_units(data, 4)
        elif format_name == "everdrive":
            data = swap_units(data, 2)
    validate_raw(data, memory_type)
    return data

"""Read-only N64 PFS validation and conservative container conversion.

Format references and limitations are documented in docs/maintainers/formats.md.
"""

import hashlib
import struct

SIZE = 32768
DEX_SIGNATURE = b"123-456-STD\x00"


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def word(data, offset):
    return struct.unpack_from(">H", data, offset)[0]


def inspect_pak(data):
    if len(data) != SIZE:
        raise ValueError(f"expected {SIZE} bytes, got {len(data)}")
    valid_ids = []
    for offset in (0x20, 0x60, 0x80, 0xC0):
        checksum = sum(word(data, offset + i) for i in range(0, 28, 2)) & 0xFFFF
        inverse = (0xFFF2 - checksum) & 0xFFFF
        if (word(data, offset + 28), word(data, offset + 30)) == (checksum, inverse):
            if data[offset + 26] == 1 and word(data, offset + 24) & 1:
                valid_ids.append(offset)
    if not valid_ids:
        raise ValueError("no valid single-bank Controller Pak ID block")
    tables = [data[0x100:0x200], data[0x200:0x300]]
    if tables[0] != tables[1]:
        raise ValueError("primary and backup inode tables differ, repair separately")
    table = tables[0]
    if table[1] != sum(table[10:]) & 0xFF:
        raise ValueError("invalid inode checksum")
    inodes = [word(table, i * 2) for i in range(128)]
    if any(value not in (1, 3) and not 5 <= value < 128 for value in inodes[5:]):
        raise ValueError("invalid inode pointer")
    occupied = set()
    notes = []
    for slot in range(16):
        offset = 0x300 + slot * 32
        entry = data[offset : offset + 32]
        if word(entry, 6) == 0:
            continue
        if entry[:6] == bytes(6):
            raise ValueError(f"partially cleared note {slot}")
        if not entry[8] & 2:
            raise ValueError(f"note {slot} is not marked occupied")
        try:
            code = entry[:4].decode("ascii")
            company = entry[4:6].decode("ascii")
        except UnicodeDecodeError as error:
            raise ValueError("invalid note serial") from error
        if not code.isalnum() or not company.isalnum():
            raise ValueError("invalid note serial")
        page = word(entry, 6)
        pages = []
        while page != 1:
            if page < 5 or page >= 128 or page in occupied:
                raise ValueError(f"broken, cyclic or shared page chain in note {slot}")
            occupied.add(page)
            pages.append(page)
            page = inodes[page]
        if not pages:
            raise ValueError("empty occupied note")
        notes.append(
            {
                "slot": slot,
                "game_code": code,
                "company_code": company,
                "pages": len(pages),
                "payload_sha256": sha256(
                    b"".join(data[p * 256 : (p + 1) * 256] for p in pages)
                ),
            }
        )
    allocated = {i for i in range(5, 128) if inodes[i] != 3}
    if allocated != occupied:
        raise ValueError("orphaned allocated pages")
    if not notes:
        raise ValueError("empty Controller Pak is not a catalog save")
    return {
        "notes": notes,
        "used_pages": len(occupied),
        "valid_id_copies": len(valid_ids),
    }


def convert(
    data, format_name, bank=None, repair_dex_checksums=False, pad_free_pages=False
):
    """Unwrap containers without changing game payloads. No guessing or truncation."""
    if format_name == "dexdrive":
        if (
            not data.startswith(DEX_SIGNATURE)
            or not 0x1040 + 1280 <= len(data) <= 0x1040 + SIZE
            or (len(data) - 0x1040) % 256
        ):
            raise ValueError(
                "expected a signed, page-aligned single-pak DexDrive container"
            )
        if bank is not None:
            raise ValueError("bank selection applies only to multi-pak files")
        result = data[0x1040:]
        if len(result) != SIZE:
            if not pad_free_pages:
                raise ValueError(
                    "truncated DexDrive image requires explicit --pad-free-pages"
                )
            present_pages = len(result) // 256
            if any(word(result, 0x100 + p * 2) != 3 for p in range(present_pages, 128)):
                raise ValueError("truncated DexDrive is missing allocated pages")
            result = result.ljust(SIZE, b"\x00")
    elif format_name == "raw":
        if bank is not None or len(data) != SIZE:
            raise ValueError("raw input must contain exactly one 32 KiB pak")
        result = data
    elif format_name == "multipak":
        if (
            len(data) not in (SIZE * 4, SIZE * 8)
            or bank is None
            or bank not in range(len(data) // SIZE)
        ):
            raise ValueError(
                "multi-pak requires four or eight banks and an explicit valid bank index"
            )
        result = data[bank * SIZE : (bank + 1) * SIZE]
    else:
        raise ValueError("unsupported container")
    if pad_free_pages and format_name != "dexdrive":
        raise ValueError("padding applies only to DexDrive")
    if repair_dex_checksums:
        if format_name != "dexdrive":
            raise ValueError("DexDrive repair requires a DexDrive input")
        repaired = bytearray(result)
        for offset in (0x20, 0x60, 0x80, 0xC0):
            checksum = sum(word(result, offset + i) for i in range(0, 28, 2)) & 0xFFFF
            inverse = (0xFFF2 - checksum) & 0xFFFF
            # Only the documented XOR-0x000c inverse-checksum defect is repaired.
            if (
                word(result, offset + 28) == checksum
                and word(result, offset + 30) == inverse ^ 0xC
            ):
                struct.pack_into(">H", repaired, offset + 30, inverse)
        result = bytes(repaired)
    inspect_pak(result)
    return result

"""Read N64 save members from Wii SD data.bin exports.

Independently implemented from WiiBrew Savegame Files and HackMii's published
Wii SD format constants. Export signatures are not verified by this reader.
"""

import hashlib
import struct

# Public Wii SD format constants, shared by all consoles, not account credentials.
SD_KEY = bytes.fromhex("ab01b9d8e1622b08afbad84dbfc2a55d")
SD_IV = bytes.fromhex("216712e6aa1f689f95c5a22324dc6a98")
MD5_BLANKER = bytes.fromhex("0e65378199be4517ab06ec22451a5793")


def extract_save(data, member):
    from Crypto.Cipher import AES

    if len(data) < 0xF140 or not member or not member.startswith(("EEP_", "RAM_")):
        raise ValueError("Wii export requires an explicit EEP_/RAM_ member")
    header = bytearray(AES.new(SD_KEY, AES.MODE_CBC, SD_IV).decrypt(data[:0xF0C0]))
    stored = bytes(header[14:30])
    header[14:30] = MD5_BLANKER
    if hashlib.md5(header).digest() != stored or header[32:36] != b"WIBN":
        raise ValueError("invalid Wii header MD5 or banner magic")
    backup = data[0xF0C0:0xF140]
    if backup[:6] != b"\x00\x00\x00\x70Bk":
        raise ValueError("invalid Wii backup header")
    count = struct.unpack_from(">I", backup, 12)[0]
    if not 1 <= count <= 1024:
        raise ValueError("invalid Wii file count")
    offset = 0xF140
    found = []
    for _ in range(count):
        h = data[offset : offset + 128]
        if len(h) != 128 or h[:4] != b"\x03\xad\xf1\x7e":
            raise ValueError("invalid or truncated Wii file header")
        size = struct.unpack_from(">I", h, 4)[0]
        name = h[11:80].split(b"\x00", 1)[0].decode("ascii")
        kind = h[10]
        if kind not in (1, 2) or (kind == 2 and size):
            raise ValueError("unsupported Wii file entry")
        padded = (size + 63) // 64 * 64
        if offset + 128 + padded > len(data):
            raise ValueError("truncated Wii file data")
        if name == member and kind == 1:
            payload = data[offset + 128 : offset + 128 + padded]
            found.append(
                AES.new(SD_KEY, AES.MODE_CBC, h[80:96]).decrypt(payload)[:size]
            )
        offset += 128 + padded
    if len(found) != 1:
        raise ValueError("Wii save member missing or ambiguous")
    return found[0]

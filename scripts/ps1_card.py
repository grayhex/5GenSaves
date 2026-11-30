"""Read-only validation of unwrapped 128 KiB PlayStation memory cards."""

import unicodedata

SIZE = 131072


def inspect_mcd(data, *, strict=True):
    warnings = []

    def problem(message):
        if strict:
            raise ValueError(message)
        warnings.append(message)

    if len(data) != SIZE or data[:2] != b"MC":
        raise ValueError("expected a RAW 128 KiB PlayStation MCD with an MC header")
    frames = [data[i * 128 : (i + 1) * 128] for i in range(16)]
    for i, frame in enumerate(frames):
        checksum = 0
        for byte in frame[:127]:
            checksum ^= byte
        if checksum != frame[127]:
            raise ValueError(f"memory-card directory checksum differs in frame {i}")
    occupied = set()
    entries = []
    for first in range(1, 16):
        frame = frames[first]
        if frame[0] not in (0x51, 0x52, 0x53, 0xA0, 0xA1, 0xA2, 0xA3):
            problem("unknown memory-card directory state")
        if frame[0] != 0x51:
            continue
        chain = []
        block = first
        while True:
            if not 1 <= block <= 15 or block in occupied:
                problem("broken, cyclic or shared memory-card block chain")
                break
            occupied.add(block)
            chain.append(block)
            entry = frames[block]
            if entry[0] not in (0x51, 0x52, 0x53):
                problem("allocated chain points to a free/deleted block")
                break
            link = int.from_bytes(entry[8:10], "little")
            if link == 0xFFFF:
                break
            block = link + 1
        body = data[first * 8192 : (first + 1) * 8192]
        if body[:2] != b"SC":
            problem("active save has no PlayStation SC save header")
        title = body[4:68].split(b"\0", 1)[0].decode("shift_jis", errors="replace")
        entries.append(
            {
                "first_block": first,
                "blocks": len(chain),
                "save_id": frame[10:30]
                .split(b"\0", 1)[0]
                .decode("ascii", errors="replace"),
                "title": unicodedata.normalize("NFKC", title).strip(),
            }
        )
    if occupied != {i for i in range(1, 16) if frames[i][0] in (0x51, 0x52, 0x53)}:
        problem("orphaned allocated memory-card blocks")
    return {
        "entries": entries,
        "used_blocks": len(occupied),
        "free_blocks": 15 - len(occupied),
        "directory_checksums_valid": True,
        "structure_valid": not warnings,
        "warnings": sorted(set(warnings)),
        "empty": not entries,
    }

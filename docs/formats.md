# Save formats and validation

A single-bank Controller Pak is a big-endian 32,768-byte PFS image with 128 pages of 256 bytes. Page 0 contains redundant ID blocks, pages 1–2 the inode tables, pages 3–4 sixteen directory entries, and pages 5–127 game data.

The validator requires a valid single-bank device ID, matching inode tables, a valid inode checksum, valid note serials and status, bounded non-overlapping page chains, no cycles, no orphaned allocated pages and at least one occupied note. Historical directory slots with start page zero are inactive, even when residual name and serial bytes remain. Their bytes are preserved. The catalog restricts all occupied notes to the target game's exact serial.

The format rules were independently implemented from public format descriptions and checked against historical files. [PFS format description](https://github.com/alexishida/libctrpak/blob/main/docs/FORMAT.md) · [MPKEdit parser](https://github.com/bryc/mpkedit/blob/master/js/parser.js) · [Save File Converter](https://savefileconverter.com/).

## Supported containers

| Input | Conversion |
| --- | --- |
| RAW MPK or IMG, exactly 32,768 bytes | Validate and preserve bytes |
| DexDrive with `123-456-STD` signature | Remove the 4,160-byte header, retain pak data |
| Four- or eight-bank MPK, exactly 131,072 or 262,144 bytes | Extract the explicitly selected bank, numbered 0–3 or 0–7 |
| Original Analogue Memory PNG | Preserve the complete file byte for byte |

The converter rejects trailing comments, unknown sizes, unsigned containers and ambiguous multi-bank input. File extension alone cannot identify a format. An `.n64` file can also be a ROM, and only a recognized DexDrive signature is accepted here.

Two explicit options handle observed historical DexDrive defects.

- `--repair-dex-checksums` repairs an inverse ID checksum only when the forward checksum already matches and the inverse differs from the expected value by exactly XOR `0x000c`. The comparison uses 16-bit arithmetic. Every other ID defect remains subject to validation.
- `--pad-free-pages` allows a page-aligned truncated pak after the complete system area. Every omitted page must be marked free in the inode table. Missing free pages receive zero bytes. Missing allocated pages are rejected.

Both options preserve game-note payload bytes. Seven initial files use the bounded ID correction. Turok 3 also uses free-page padding. The manifest stores the selected options and hashes the full output image, including system pages. The `inspection.notes[].payload_sha256` values independently identify the game data.

Mismatched inode copies and invalid allocation graphs require separate investigation. The converter never chooses a conflicting copy or rebuilds game data. The rejected Duke Nukem sample is documented in the research log.

## Cartridge storage and Memories

EEPROM, SRAM and FlashRAM contain cartridge saves. Placing such data inside a Controller Pak file does not make a game read it from that accessory. Some historical DexDrive files are GameShark backup notes of internal cartridge storage. Their game code and directory contents need inspection before inclusion.

Memories are original console-generated PNG containers with opaque save-state data. PNG framing, chunk CRCs and exact hashes can be checked automatically. These checks cannot establish that the console will restore the state. A contributor must supply its source console, cartridge revision and 3DOS version. A normal screenshot has no established Memory provenance and cannot qualify through its extension alone.

No emulator state conversion into an Analogue Memory is implemented. A cartridge EEPROM or SRAM save needs an owner-assisted import and capture workflow before it can become an original Memory. The cartridge-save type now supports these internal memory formats through explicit source profiles. Original Memories still require an actual hardware capture. [Cartridge profiles and capture workflow](cartridge-saves.md).

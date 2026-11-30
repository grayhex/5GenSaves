# Historical cartridge saves

Catalog v0.2.0 adds `cartridge-save` and schema major 2. Normalized artifacts use physical cartridge byte order, big-endian, with exact byte counts. The type must come from the game's documented hardware. A filename or size alone cannot distinguish SRAM from a Controller Pak.

| Physical memory | `memory_type` | RAW bytes | Catalog filename |
| --- | --- | --- | --- |
| EEPROM 4 Kbit | eeprom-4k | 512 | save.eep |
| EEPROM 16 Kbit | eeprom-16k | 2,048 | save.eep |
| SRAM 256 Kbit | sram | 32,768 | save.sra |
| FlashRAM 1 Mbit | flashram | 131,072 | save.fla |

Super Smash Bros. uses SRAM. The earlier research log incorrectly called it EEPROM, and this release corrects that classification. Mario Party 1–2, Mario Kart 64 and GoldenEye use 4 Kbit EEPROM. Mario Party 3 and Mario Tennis use 16 Kbit EEPROM.

## Source profiles

| `source.format` | Normalization to canonical RAW |
| --- | --- |
| raw | Exact-size physical-order data |
| project64 | EEPROM unchanged. SRAM/FlashRAM reversed within each 32-bit word |
| everdrive-native | Modern native big-endian files; EEPROM 512/2048 B, SRAM 32768 B, FlashRAM 131072 B. SRAM extension is `.srm`. |
| everdrive | Historical 16-bit-swapped SRAM/FlashRAM reversed within each byte pair. EEPROM unchanged |
| wii-vc | Already extracted `EEP_`/`RAM_` member in physical order |
| wii-vc-export | Decrypt a Wii SD `data.bin` export and select an explicit `EEP_`/`RAM_` member |
| retroarch | Extract selected memory from little-endian Mupen64Plus-Next SRM. SRAM/FlashRAM words are reversed |
| retroarch-be | The same SRM layout with physical-order SRAM/FlashRAM, for explicitly identified big-endian exports |
| dexdrive-gameshark | Extract an explicitly selected GameShark EEPROM backup note with marker `3badd1e5fade` |

EverDrive firmware and exporters differ. Use `everdrive` only for the historical 16-bit-swapped convention. A modern physical-order file uses `everdrive-native` (or `raw`). This is distinct from a 296960-byte RetroArch `.srm` container. See [EverDrive research](everdrive64.md). RetroArch core name and host byte order matter. Arbitrary `.srm` formats from other cores are rejected by the Mupen64Plus-Next size check.

The SRM layout is EEPROM at `0x00000..0x00800`, four paks at `0x00800..0x20800`, SRAM at `0x20800..0x28800`, and FlashRAM at `0x28800..0x48800`. Total size is 296,960 bytes. EEPROM 4K uses the first 512 bytes of its 2,048-byte region, with explicit validation of any discarded padding.

Trailing padding is removed only for known source-size profiles and an explicit matching `padding_byte` of 0, 170 or 255. Wii EEPROM members can be 4 or 16 KiB. Wii FlashRAM members can be 256 KiB, with the unused trailing half checked before truncation. Short saves and unexpected non-padding bytes are rejected. The incomplete 1,384-byte Mario Party 3 EEPROM candidate was excluded. A complete USA-labelled SRM supplies that game's catalog entry.

Wii SD exports use the publicly documented SD encryption constants. The reader verifies plaintext header MD5, banner and backup/file magic, member uniqueness and data bounds. It does not verify the Wii certificate chain or signature. Catalog input hashes pin the exact researched exports. ZIP wrappers use a declared, unique bounded member and ZIP CRC validation. RAR files require separate extraction and are outside the catalog conversion recipes.

GameShark EEPROM backups become cartridge saves. They cannot provide progress by being installed as native Controller Pak notes. The importer checks the special directory marker, matching inode copies, bounded page chain and exact EEPROM size. Native pak imports continue to require a matching ASCII game serial.

These profiles follow public format descriptions and independently implemented transformations. [sbn64](https://github.com/DarkMatterCore/sbn64) · [Historical n64SaveConverter](https://github.com/ChronoAndross/n64SaveConverter) · [Mupen64Plus-Next layout](https://github.com/libretro/mupen64plus-libretro-nx/blob/develop/libretro/libretro_memory.h) · [Wii export format](https://wiibrew.org/wiki/Savegame_Files) · [Published Wii SD format constants](https://hackmii.com/2008/04/keys-keys-keys/).

## Commands

For catalog entries, download the exact original and use `materialize.py`. It checks both SHA-256 hashes, applies the recorded recipe, and writes outside the checkout.

```sh
.venv/bin/python scripts/materialize.py gamefaqs-29607 \
  --source /tmp/mario-party-2.29607.bin --dest /tmp/a3d-saves
```

Standalone conversion requires explicit memory type and source profile.

```sh
.venv/bin/python scripts/normalize_cartridge.py original.eep save.eep \
  --memory-type eeprom-4k --format project64 --padding-byte 0
.venv/bin/python scripts/normalize_cartridge.py original.sra save.sra \
  --memory-type sram --format project64
.venv/bin/python scripts/normalize_cartridge.py original.srm save.eep \
  --memory-type eeprom-16k --format retroarch
.venv/bin/python scripts/normalize_cartridge.py data.bin save.eep \
  --memory-type eeprom-4k --format wii-vc-export \
  --wii-member EEP_NMWE --padding-byte 170
```

Output files are exclusively created to protect existing data. The tools perform no hardware writes. Format validation establishes byte layout, size and recorded hashes. Game-specific checksums and unlock progress still need independent verification.

## Generate original Memories with hardware

A cartridge-save file needs compatible equipment before Analogue 3D can capture it as an original Memory. Each cartridge entry uses installation category `hardware-required`. The `experimental` category is available for conversions or save modifications with unresolved assumptions. Native Controller Pak and owner-captured Memory files use `direct`, independently of their hardware verification status.

### SummerCart64

1. Back up existing flashcart saves and the Analogue SD card. Use a legally obtained dump of the exact game revision you own. Confirm the cartridge ID against a trusted mapping. This project supplies saves and metadata.
2. Materialize the catalog save. Rename a copy from `save.eep`, `save.sra` or `save.fla` to the matching game basename with `.sav`. Keep its bytes unchanged.
3. Use the menu's configured save folder. The community default convention uses a `saves` subfolder alongside the game files, such as `/roms/saves/Game.sav` for `/roms/Game.z64`. If your menu has a configured save directory, use that setting. Confirm the game's selected save type matches EEPROM 4K/16K, SRAM or FlashRAM. Keep the exact game basename.
4. Start the game through the flashcart and check its native load screen, progress and unlocks. Save normally in-game and allow the flashcart's SD writeback to finish.
5. Capture a new Memory using Analogue 3D. Shut down safely and copy the complete original PNG from the Analogue SD card. Record the actual folder ID, exact game revision, flashcart/menu versions and exact 3DOS version.
6. Restore the captured Memory on the same setup. Treat restoration on an original cartridge as a separate compatibility test. A flashcart menu or runtime can produce a different observed identity. Preserve the source identity until a cross-device test establishes compatibility.

SummerCart64 supports all four memory types and automatic save writeback. Menu paths can be configured, so inspect your menu settings. [SummerCart64 documentation](https://github.com/Polprzewodnikowy/SummerCart64) · [N64FlashcartMenu](https://github.com/Polprzewodnikowy/N64FlashcartMenu) · [Community save installation notes](https://github.com/heyjonanderson/N64GameSaves#summercart64-n64flashcartmenu).

### Original-cartridge programmer

1. Identify the exact cartridge revision and physical save device. Confirm your programmer supports writing that memory type on N64 cartridges.
2. Read the original save twice and compare hashes. Preserve both backups before writing.
3. Materialize the historical save and check its canonical byte order and exact size against the programmer's documented import convention. Apply any programmer-specific conversion to a separate copy and document it.
4. Write only save memory using the device's supported procedure. Read it back and compare against the intended data. ROM-flashing operations are outside this workflow.
5. Boot the cartridge on Analogue 3D, check progress and save normally. Capture and restore an original Memory as described above, recording the observed cartridge ID and 3DOS version.
6. Submit the original PNG with permission, exact revision, source provenance and test evidence through a PR. Keep historical source and native Memory as separate linked entries.

The project contains no programmer drivers and has performed no physical save writes. A programmer's backup, write and verify operations depend on its hardware and firmware. [Open Source Cartridge Reader project](https://github.com/sanni/cartreader).

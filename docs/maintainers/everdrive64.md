# EverDrive 64 formats and menu paths

Reviewed on **2026-11-30**. Prepared downloads target **EverDrive 64 X5/X7 with official OS 3.07–3.11**. This is format/menu research and byte verification, not a hardware test.

| Save medium | Prepared extension | Exact size | Byte order |
| --- | --- | ---: | --- |
| EEPROM 4K | `.eep` | 512 | Native |
| EEPROM 16K | `.eep` | 2048 | Native |
| SRAM | `.srm` | 32768 | Native big-endian |
| FlashRAM | `.fla` | 131072 | Native big-endian |
| Controller Pak | `.mpk` | 32768 | Native PFS image |

A RetroArch/Mupen64Plus-Next **296960-byte `.srm` is a different container**. Extract the declared physical save with the existing RetroArch normalizer; do not rename the aggregate to an EverDrive save. A Project64 SRAM/FlashRAM file needs 32-bit word normalization first. Do not infer a byte-order transformation from an extension alone.

`--format everdrive-native` validates an already native file without swapping it. The existing `everdrive` profile retains its explicitly documented historical 16-bit-swapped convention for compatibility; it is **not** the default exporter for modern EverDrive. No existing source hashes or recipes are silently changed.

## Current path, with primary-source evidence

The [official X-series OS directory](https://krikzz.com/pub/support/everdrive-64/x-series/OS/) lists **OS-V3.11.zip**, dated 2026-05-19. Its `ED64/readme.txt` identifies `/gamedata` as the location for saves and other game data. The official [changelist](https://krikzz.com/pub/support/everdrive-64/x-series/OS/changelist.txt), under **OS-V3.07 (2022-07-17)**, explicitly directs migration from `ED64/save` and `ED64/cheats` to **`ED64/gamedata`**.

The older [X7 PDF manual](https://krikzz.com/pub/support/everdrive-64/x-series/everdrive-64-manual.pdf) still names `ED64/save`. Its Controller Pak file-menu section documents copying dumps to and from the physical Pak. The folder discrepancy is a menu-version change, not a reason to pick either directory arbitrarily.

For cartridge saves, copy the file to `ED64/gamedata` and match its basename to the legally owned matching USA game. Back up first and return to the EverDrive menu before replacing a file so a pending save is not written over the replacement. X5 users should reset back to the menu after playing before powering off. Existing installations and other menus may differ; use the matching instructions instead of assuming every EverDrive generation has the same path.

The OS 3.07 changelist also stops supporting the older v2/v3 cartridges and recommends OS 2.x for them. The [legacy 2.13 changelist](https://krikzz.com/pub/support/everdrive-64/v2x-v3x/os-bin/changelist.txt) was reviewed. Legacy hardware/menu combinations are not advertised as tested by this archive.

## Controller Pak is separate

The prepared `.mpk` is a full physical Controller Pak dump. Open it through the EverDrive file browser and use the Controller Pak file menu to copy it to a connected **physical Pak**. Back up that Pak first; all its notes are replaced. EverDrive does not emulate a Controller Pak. An Analogue 3D Virtual Pak is installed through the console SD folder using the blue button instead.

## Archive and byte checks

[N64GameSaves at 5356501d464ca33016aede05386f153e6bc7cc9c](https://github.com/heyjonanderson/N64GameSaves/tree/5356501d464ca33016aede05386f153e6bc7cc9c) includes dedicated `saves/everdrive` exports and shared raw `saves/controller-pak` images. We audited every offered file:

- Cartridge bytes must equal our independently normalized canonical EEPROM/SRAM/FlashRAM artifact, rather than trusting the extension or the archive's status label.
- Controller Paks must pass PFS integrity checks and preserve every original note's data, name, extension and duplicates. Only filesystem allocation/slot layout may differ.
- 106 saves have EverDrive links: 29 cartridge saves and 77 physical Controller Pak dumps. This includes all three Tony Hawk games, while their undocumented completion remains labelled shared progress rather than all-unlocked.
- Ocarina of Time's known revision mismatch and uncertain Resident Evil 2 byte order remain excluded. Truncated saves are not padded into invented completion data.

The archive's MIT license explicitly excludes its save binaries. We link to its existing prepared files, retain the original author's credit, and do **not** mirror or relicense them. The source owner's general permission to edit this repository is not recorded as a grant from historical save authors.

As an independent format reference, [Save File Converter's N64 flashcart code](https://github.com/euan-forrester/save-file-converter/blob/main/frontend/src/save-formats/FlashCarts/N64/N64.js) and [N64 utilities](https://github.com/euan-forrester/save-file-converter/blob/main/frontend/src/util/N64.js) distinguish unchanged EEPROM from the 32-bit word swap between Project64-style data and flashcart data. No converter source or binary fixtures are copied into this project. The small `pilona/n64saves` collection was also considered but adds Japanese/bad-dump-labelled variants without sufficiently established revision mapping; it is not promoted as an additional compatible set.

No game ROMs or EverDrive OS firmware are distributed by Analogue3DSaves.

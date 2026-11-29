# Initial research and provenance audit

Research date is 2026-11-29. The initial release follows the approved external-file workflow. Ten originals were downloaded from GameFAQs, converted on the development machine and checked against their manifests. Converted images are outside the checkout. The public repository distributes the index and tools. Every entry carries source and output SHA-256, original author, exact source URL and structural inspection results.

## Sources examined

| Source | Findings | Publication decision |
| --- | --- | --- |
| GameFAQs N64 save pages | Author names, progress descriptions, North America groupings and direct DexDrive downloads | Index original links and hashes. Redistribution grant remains unestablished |
| RetroMaggedon N64 archive and archive instructions | Native emulator saves, US by default unless specified. The N64 index links Ocarina of Time and WCW/nWo Revenge | Retain research links. No verified native Controller Pak candidate added from this source |
| Zophar Project64 SRAM archive and legal page | Historical cartridge saves for many priority titles. The inspected legal page gives no general save redistribution grant | Retain research links. Internal cartridge storage needs an owner-assisted Memory capture workflow |
| Save File Converter source and test fixtures | Useful DexDrive/PFS implementation references and real format edge cases, including GameShark internal-save backups | Use as technical evidence. Its program license alone does not establish permission from original save authors |
| MPKEdit | Public parser documents DexDrive signature, header removal, ID checksum repair and note-chain parsing | Use as format reference |
| A3D-Manager | Eight-digit Analogue cartridge ID algorithm and game identity database | Include a small pinned metadata subset with MIT notice |
| Analogue3DUtility and Analogue3DDesktop | Actual SD-card paths for virtual paks and original PNG Memories | Use as installation reference |

[RetroMaggedon N64 index](https://retromaggedon.com/index.php/about-the-save-archive/nintendo-64-n64-save-files/) · [Archive instructions](https://retromaggedon.com/index.php/about-the-save-archive/) · [Zophar N64 archive](https://www.zophar.net/savestates/n64.html) · [Zophar legal page](https://www.zophar.net/legal.html) · [Save File Converter source](https://github.com/euan-forrester/save-file-converter) · [MPKEdit](https://github.com/bryc/mpkedit).

GameFAQs author and progress fields are taken from each entry's save listing. Descriptions are source claims. Region grouping is cross-checked against the native note serial in the downloaded file. None of these checks establishes the claimed in-game completion percentage.

## Priority-game findings

| Requested game | Storage or sampled archive finding | Initial outcome |
| --- | --- | --- |
| Mario Kart 64 | Unlock progress is internal EEPROM. Sample 1116 contains a 121-page ghost note with serial `NKTJ` despite the North America listing. Sample 1102 has an inactive native-note status | Excluded from NTSC-U native-progress set. Ghosts and a verified owner Memory remain contribution targets |
| Super Smash Bros. | Unlock progress uses internal SRAM | Requires an original owner Memory for this catalog's supported progress workflow |
| Super Mario 64 | Progress uses internal EEPROM. Historical DexDrive samples include cartridge-backup notes | Requires an original owner Memory |
| Zelda Ocarina of Time | Internal SRAM. RetroMaggedon provides native emulator save material | Requires an owner-assisted import and original Memory capture |
| Zelda Majora's Mask | Internal FlashRAM | Requires an original owner Memory |
| GoldenEye 007 | Internal EEPROM. GameFAQs advertises complete-unlock DexDrive backups | A DexDrive extension alone does not establish native Controller Pak loading |
| Perfect Dark | Native USA Controller Pak note `NPDE` in save 1043 | Included |
| Diddy Kong Racing | Main unlock progress uses internal EEPROM. Controller Pak ghost data is a separate use case | An original Memory is needed for the requested completed-game progress |
| Mario Party 2 | Progress uses internal EEPROM | Requires an original owner Memory |
| Turok Dinosaur Hunter | Native USA note `NTUE`, final save point with keys and Chronoscepter progress | Included |

Substitutions use actual native USA Controller Pak saves. The included games are Perfect Dark, Turok Dinosaur Hunter, Turok 2, Turok 3, Turok Rage Wars, Doom 64, Forsaken 64, South Park, Beetle Adventure Racing and San Francisco Rush. Source authors and individual download pages are retained in every manifest and the generated catalog.

An additional Duke Nukem 64 candidate, GameFAQs save 18018 by BlueberryButtface, was downloaded and rejected because its primary and backup inode tables differ. That candidate remains outside the catalog. Tony Hawk's Pro Skater 2 sample 1163 also failed conservative validation. These failures were not repaired by guessing which filesystem copy or note bytes to trust. [Duke Nukem source](https://gamefaqs.gamespot.com/n64/197176-duke-nukem-64/saves) · [Tony Hawk's Pro Skater 2 source](https://gamefaqs.gamespot.com/n64/470189-tony-hawks-pro-skater-2/saves).

## Actual conversion changes

The DexDrive header was removed for all ten files. The known XOR-0x000c inverse ID-checksum defect was corrected in seven files, including Turok 3. The other three images needed header removal only. Turok 3's source is 9,536 bytes and omits free trailing pages. Those free pages were explicitly padded with zeros to produce the 32,768-byte pak. Allocation checks confirm the omitted pages contain no live note data.

The PFS chains, note game codes and hashes are stored in `inspection`. The GameFAQs originals remain unchanged outside the checkout. All ten outputs were revalidated through the catalog validator and reproduced through the materializer's normal command-line entry point.

## Cartridge identity and revision limits

The registry pins the A3D-Manager database at commit `e95fb8a2a9444553b53f34730c90c904240f655c`. IDs are the community-documented CRC32 of the first 8 KiB in native big-endian order. No ROM acquisition is needed to use its published identity mapping. [Pinned database](https://github.com/TheLeggett/A3D-Manager/blob/e95fb8a2a9444553b53f34730c90c904240f655c/data/cart-names.json) · [Algorithm](https://github.com/TheLeggett/A3D-Manager/blob/e95fb8a2a9444553b53f34730c90c904240f655c/docs/CART_ID_ALGORITHM.md).

The upstream database has missing revision numbers and includes both `36bc864b` and `03cc04ee` under the USA Mario Kart title. Its documentation also mentions an Ocarina ID different from the database entry. The registry preserves source IDs with unknown revision metadata. It does not invent revision labels or merge IDs based on title alone. Each initial save targets one published identity. Owners must match the exact existing SD folder and provide revision evidence before adding revision-specific compatibility claims or Memories.

Hardware testing, progress verification, an original Memory collection and save redistribution grants remain community contribution work. Version 0.1.0 provided ten reproducibly converted external saves with explicitly bounded compatibility claims. Version 0.2.0 extends that work as described below.

## Cartridge-save expansion, v0.2.0

Thirteen additional real originals were downloaded and independently materialized. The catalog now contains 23 entries. Historical internal saves for Mario Party, Mario Kart, GoldenEye and Super Mario 64 were extracted from recognized GameShark EEPROM backup notes. Original Wii VC exports supply Mario Party 2, Mario Tennis, Super Smash Bros. and Majora's Mask. An original USA-labelled RetroArch SRM supplies Mario Party 3. Ocarina of Time uses Montie2k's Project64 SRAM in a ZIP wrapper.

Tony Hawk's Pro Skater 1 uses GameFAQs DexDrive 903. The native note has serial `NTFE`. Compatible USA notes for THPS 2 and 3 were found in Project64 eight-bank MPK images, with serials `NTQE` and `N3TE`. Their original uploader is madmodder123, whose collection describes a multiplayer-unlocks focus and does not credit original authors per file. Their exact unlock coverage is unverified. The source paths and full input/output hashes are in the manifests. The GameFAQs THPS 2 sample 1163 lacks native game serial metadata and explicitly excludes Skate Heaven. The THPS 3 GameFAQs listings encountered include saves for other platforms. Those samples were excluded from the native N64 imports.

The collection was discovered through heyjonanderson/N64GameSaves, whose credits preserve useful original links and permission limitations. This release downloads the original files from their pinned upstream source. It does not republish them or inherit another collection's hardware test claims. [Discovery credits](https://github.com/heyjonanderson/N64GameSaves/blob/main/data/credits.csv) · [Pinned original archive](https://github.com/madmodder123/retropie_saves/tree/2848dd20b5c3b4958db6750f098ae1f62f1a2e6e/n64).

The Mario Party 2 GameBanana reference was also inspected and locally extracted. It credits Nox as save author and Soniceurs as redistributor, with a CC BY-NC-ND 4.0 notice. It contains a 512-byte Project64 EEPROM. It remains a research reference, while the catalog's Mario Party 2 entry uses an explicitly North American Wii export. No modified copy of the GameBanana save is distributed. [GameBanana reference](https://gamebanana.com/mods/53963).

The initial EEPROM classification for Super Smash Bros. was incorrect. SRAM is used in the new entry and documentation. Wii VC N64 save contents remain in physical byte order. Majora's Mask's 256 KiB Wii member was reduced only after confirming an all-0xAA unused trailing half. The resulting canonical 128 KiB image matches the independent Save File Converter fixture after converting that fixture from emulator word order. Real output reproduction is separate from the artificial parser fixtures used by the test suite.

The read-only native Memory experiment now targets Mario Party 1 following the owner's clarification, with reported ID `025b1beb` and firmware `1.7.0`. The owner subsequently provided an original ZIP. Its 9,009,664-byte PNG passed the read-only inspector, including all PNG chunk CRCs. Encoded metadata confirms the game, cartridge ID and firmware. A unique raw HUDSON signature was found at state offset 864,432, corresponding to RDRAM address 0x800c30b0 in this capture. The surrounding 512-byte window differs from the historical EEPROM at 345 positions. No full EEPROM or 32-byte header match was found, and live-buffer semantics and native injection remain unvalidated. [Research procedure](memory-research.md).

The Ocarina Project64 SRAM conversion was also compared byte-for-byte against an independently compiled sbn64 Project64-to-Wii64 conversion. The outputs match. No sbn64 code or binary is included in this repository.

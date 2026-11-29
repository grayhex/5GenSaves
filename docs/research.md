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
| Super Smash Bros. | Unlock progress uses internal EEPROM | Requires an original owner Memory for this catalog's supported progress workflow |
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

Hardware testing, progress verification, an original Memory collection and save redistribution grants remain community contribution work. The current release provides ten reproducibly converted external saves with explicitly bounded compatibility claims.

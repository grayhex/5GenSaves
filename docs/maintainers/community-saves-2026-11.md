# Community collection: Saves.zip (30 November 2026)

grayhex supplied `Saves.zip` directly to the project and requested publication of useful saves with the label **Untested**. Publication and conversion were explicitly authorized by the contributor. This is recorded as `contributor-grant`, not as original authorship, an author license, or a license for other historical archives. Save binaries are not relicensed under the project's software MIT license. Keep this provenance and the recorded authors with redistributed packages.

Archive SHA-256: `ff910a7a2c5ca7d67409cfba25a7bd4b8b1b39a2a3bb2f0e548bdc6cc001c02f` (3,537,541 bytes). The original ZIP remains outside the repository because it also contains states, other regions and unrelated files.

The [machine-readable intake report](../../data/community-saves-2026-11.json) records original filenames and hashes, explicit conversion selections, canonical hashes, held entries and resulting save IDs. Each manifest references this submission and preserves the archive member needed to reproduce its conversion. Where the exact contents match a previously audited historical save, the original credited author is retained (19 entries). Otherwise authorship is **Unknown (collection shared by grayhex)**; the contributor is not represented as the original author.

## Published

- **133 distinct saves for 94 NTSC-U games**: 98 Controller Paks and 35 cartridge saves.
- **364 prepared ZIPs**: 98 Analogue 3D Controller Paks, 133 SummerCart64 exports and 133 EverDrive 64 exports.
- **133 shared flashcart ZIPs** provide a single player button with both device layouts; the individual exports above remain available for catalog clients.
- All say **Untested. Progress not documented.** No completion, unlock, hardware or successful-restore claim is made.
- No native Analogue 3D Memories were present. Emulator states are not converted into Memories.

Controller Paks pass ID, inode, directory and page-chain validation. Every note must belong to the same known NTSC-U game; mixed-game or mixed-region cards are held. Every bank is considered separately, empty and broken banks are excluded, and equivalent note contents are deduplicated even when the card serial or page allocation differs. Only the existing bounded DexDrive checksum correction and free-tail padding are allowed; game-note payloads are preserved.

Cartridge selections require explicit `(U)` or `(JU)` source labeling, a known game-memory mapping and an exact final size. EEPROM profiles preserve byte order and remove only verified, uniformly padded trailing bytes. Three SRAM/FlashRAM selections use native RAW rather than word swapping: the source F-Zero X, Ocarina of Time and Majora's Mask files already contain correctly ordered `F-ZERO X`, `ZELDA` and `ZELDA3` signatures. An `.sra` extension alone does **not** prove Project64 byte order. Revision labels are registry targets from pinned metadata; source revisions have not been verified on hardware.

## Held or excluded

All 352 non-directory members were inspected. Truncated cartridge saves are rejected, including several Smash Bros., Mario Party 3 and Mario Tennis files. Missing game bytes are never filled in. Other files are held for unknown region, uncertain byte order, mixed-region notes, invalid PFS structures or duplication. The explicitly labeled 1080° Snowboarding, Jet Force Gemini and The New Tetris files remain held because byte order needs independent confirmation. The alleged Donkey Kong 64 SRAM file disagrees with that game's EEPROM memory and is rejected. `.pj`/`.s` states and `.DS_Store` are excluded. A `.n64` extension is accepted only for a signed DexDrive container; ROM signatures are rejected.

Structural validation cannot prove that a game will load the save or that progress is useful. Each prepared ZIP is independently checked against its manifest's canonical bytes and the device's installation profile. SummerCart64 and EverDrive Controller Pak exports require a physical Controller Pak; they are never presented as cartridge saves.

## Reproduce privately

With the contributor's original ZIP available outside the checkout:

```sh
python scripts/intake_submission.py /private/Saves.zip \
  --plan data/community-saves-2026-11.json --output /private/review
```

The report's candidate hashes must match the committed canonical artifacts. The intake tool writes no repository files and makes no publication or compatibility decisions. Follow the [intake process](intake.md) for future collections.

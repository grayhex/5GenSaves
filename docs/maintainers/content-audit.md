# Download content audit — 30 November 2026

The audit re-read **318 pinned source URLs**, replayed normalization from originals and the contributor's `Saves.zip`, and checked **239 ready save records / 653 device exports**. All 133 shared flashcart ZIPs were also checked against canonical bytes. **No export contained different game progress from its parent save.** The committed [receipts](../../data/content-audit.json) record original/canonical identities and each actual download's payload hash. No external save binaries are mirrored by this audit.

There are **220 distinct game-content variants**, including **19 groups** where a community submission and an existing historical record contain the same progress. Source records, authorship, distribution permissions, filenames and individual device exports remain intact. The storefront shows each verified content group once, prefers approved project-hosted downloads and may use the progress description from an equivalent historical source. That description remains a source claim until supported by a player report.

## What “the same save” means

- Cartridge saves: canonical bytes, physical memory type, game and region must match. EEPROM/SRAM/FlashRAM are never grouped with a Controller Pak.
- Controller Paks: compare every note's game/company serial, flags, name, extension and complete game payload, retaining duplicate notes. Card IDs, inode allocation and directory slot positions can differ. Whole-file SHA-256 can therefore differ without changing game progress. The comparison does not discard different profiles, save slots or game payloads.
- Native Memories: whole-file identity plus exact cartridge identity and source firmware; a cartridge save or Pak can never stand in for a Memory.
- Byte order, containers and filesystem layout are normalized or inspected before comparison. Device installation paths and filenames are independently validated. ZIP hash differences alone do not mean different game content.

`content_id` is scoped to game, region and medium. It does not certify completion, game checksums or restoration on hardware. Files without a verified identity are kept separate.

## Concrete cases

| Game | Finding | Player presentation |
| --- | --- | --- |
| Quake II | Every offered export is a Controller Pak, including the SC64/ED64 MPK. Both historical and community versions have the same three-page note payload (`ff4c28a55116cd25e8dc83d7ca699e353f9195f23dc0e6bcd0de45f3dc170e30`), directory metadata and progress. | One Checkpoint row. “This will take you to the last level” is the source author's description for all its available targets. Flashcarts restore it to a **physical Pak**. This is not a cartridge-memory conversion or a hardware-test result. |
| Perfect Dark | The EEPROM cartridge save and the 28-page Controller Pak note have different content identities and different storage media. | Two rows, with independent descriptions and reports. No transfer of unlock claims between them. |
| Cruis'n World | The contributed file is a cartridge save; there is no approved Pak or native Memory download. | Memory and Pak occupy their usual slots but are disabled. Only the flashcart download is active. |

## Reproduce

Keep source files and the audit cache outside the checkout:

```sh
python scripts/audit_content.py --cache /private/content-audit \
  --community-archive /private/Saves.zip --refresh --checked-on 2026-11-30
python scripts/catalog.py
python scripts/catalog.py --check
```

Omit `--refresh` to replay the measured cache. The script accepts the pinned historical host and bounds downloads; it never trusts extensions as proof of content. It bypasses old content receipts while rebuilding them, but still runs normal manifest, artifact, ZIP, media and installation validation. Offline CI rejects stale audit identities, changed payloads, changed device sets, missing receipts or changed shared packages. New prepared content must be audited before publication. A different incoming collection needs its own original-source mapping before it is included in a replay; never substitute the November archive for another contributor's ZIP.

## Updating a description after a player's test

Every progress row links to **Tested this save? Add progress details**. The GitHub form prefills the exact displayed save ID and game; the player supplies their device, observed progress, outcome and setup. No fresh save attachment, Git or JSON editing is required. A report is a proposal until reviewed.

Check the reported download and device against the exact manifest. Update that manifest's `description` and `progress_label` with the observed scope and add `progress_evidence_url` pointing to the public report. Keep the original author/source and all file hashes unchanged. The storefront can reuse that description only for audited identical game content. Conflicting reports need investigation, not an automatic overwrite.

For a flashcart/emulator report, retain `hardware_tested=false` for Analogue 3D. Promote to `hardware-verified` only after a documented restore of the exact file on Analogue 3D with its exact cartridge revision, ID and 3DOS version. Check normal save/reload behavior separately from loading a checkpoint. Never turn a player's limited spot check into a 100% completion claim.

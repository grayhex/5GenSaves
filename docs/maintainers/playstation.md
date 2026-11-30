# PlayStation collection and MemCard PRO

## Source, integrity and attribution

`scripts/sources/pezz82.py` is the independent source adapter. The initial snapshot is Pezz82/MemCard-Pro-Packs commit `87f07b48ae0a1ec9835595d219daa44023eadb94`: 404 games, 405 GameID directories and 521 MCDs from **Individual Games only**. Channel 1/8 packs are excluded. Rival Schools has two disc directories under one game. The adapter never extracts source files into the repository or executes upstream content. Its archive/member/count bounds reject oversized inputs.

```sh
.venv/bin/python scripts/sources/pezz82.py --revision 87f07b48ae0a1ec9835595d219daa44023eadb94 --cache /tmp/ps1-source
.venv/bin/python scripts/catalog.py
npm run build -- --update-readme
```

The adapter checks every original's exact 128 KiB size, MC signature and all 16 system/directory-frame XOR checksums. `scripts/ps1_card.py` also inspects allocation chains, loops, shared/orphan blocks and SC save headers without changing bytes. All 521 pass size/signature/checksums; 473 are structurally valid and nonempty, 34 have diagnostic warnings, and 14 are empty. Nonstandard cards can still work in a game; a warning is not proof of irreparable corruption. Automatic SD installation accepts only reviewed, structurally valid nonempty cards. Complete downloads preserve warnings and empty cards with a report.

Each record includes SHA-256, Git blob SHA-1, immutable raw URL, original path, original README links, source notes, author, description scope and inspection results. Source-order attribution is explicitly recorded where the README gives ordered entries without filenames. Game-level descriptions are labeled as collection notes rather than claims about an individually matched card. Unknown authors/progress stay unknown. No imported card is hardware-tested by this archive.

Upstream's MIT notice covers its collection metadata/code; it does not establish every original save creator's redistribution consent. The site fetches pinned original MCDs directly, validates them again, and packages unchanged bytes for the requesting player. They are not mirrored in this repository or Pages artifact. No ROMs, emulator states or PS2 cards are imported.

## GameIDs and covers

`data/playstation/identities.json` records reviewed source-to-disc identities. Initial factual cross-check: DuckStation GameDB revision `bb34ef3dac7611c7ba206c0eba28e27086819af2` (no emulator code or database copy imported). Source-mapped exceptions remain explicitly labeled. The source Urban Chaos directory `SLUS-01019` is installed as **SLUS-01091**, avoiding Threads of Fate's ID. Pong `SLUS-80889` is installed as **SLUS-00889**. These corrections affect destination directories only: embedded save filenames are preserved, even when they differ from the disc ID.

Regions follow the reviewed disc GameID, not an inconsistent folder label. Never duplicate one save across regional IDs without evidence. Multi-disc games can report different disc IDs; automatic card selection depends on the GameID emitted by the running setup. A player can select the card/channel manually. Do not invent multi-disc aliases.

`web/ps1-art.json` contains URL references for all 404 games: 402 from AppCakeLtd/psx-covers revision `89fd4692e84d50ae5647a22c8eaf13fb45912280`, plus Rockman 1/4 Japanese box art from libretro-thumbnails/Sony_-_PlayStation revision `d3b75560b3313e3bbe4702bea0944151969f0cb4`. Images remain upstream; use `object-fit: contain` and a title fallback.

## SD layouts and channel allocation

| Model | SD-root-relative destination |
| --- | --- |
| MemCard PRO (original) | `MemoryCards/<GAMEID>/<GAMEID>-<channel>.mcd` |
| MemCard PRO2, PS1 mode | `PS1/<GAMEID>/<GAMEID>-<channel>.mcd` |

Evidence: [Pezz82's pinned instructions](https://github.com/Pezz82/MemCard-Pro-Packs/blob/87f07b48ae0a1ec9835595d219daa44023eadb94/README.md), [PRO2-aware save-manager instructions](https://github.com/NoteMakoti/ps2-save-manager/tree/435436ebd9213e5cd040b5abe426ac89162bf547), and the [manufacturer's PRO2 product information](https://8bitmods.com/memcard-pro2-for-ps2-and-ps1-charcoal-black/). These are researched paths, not a hardware restoration report. PS1 MCDs do not go in PRO2's PS2 directory. Files belong on the memory card's SD, not the ODE game SD.

[xStation firmware 1.1.0](https://github.com/x-station/xstation-releases/releases/tag/1.1.0) introduced GameID transmission; latest published release checked was 2.0.2. Regional IDs must match the running game. Firmware can select a GameID; the player still selects the channel shown in our UI. Never promise all regional/multi-disc editions will auto-select a single alias.

`plannedCards` assigns `(firstChannel - 1 + ordinal) % 8 + 1`, default first channel 8. Ordinals are contiguous and scoped to a GameID. Thus four variants use 8,1,2,3, including when downloaded individually. More than eight cards for one ID, duplicate destinations and IDs owned by different games are rejected. Bulk and individual plans use the same mapping.

ZIPs are produced by a fflate Web Worker after source SHA/structure checks; buffers are copied before transfer. The complete ZIP includes an installation/credits/warnings report. The SD installer uses File System Access API in a secure context, with the directory picker invoked during the original click gesture. Browsers without the API retain ZIP downloads.

Before writing, the installer loads and checks the whole plan and reads existing destination hashes. Keeping existing files is the default. Replacement requires an explicit separate confirmation. Each replaced file is copied to `5GenSaves-backups/<dated-unique-session>/<original-path>` and read-back verified before replacement. Destination changes after preflight abort the operation; writes are read-back verified. Cancellation/failure can leave completed cards and backups; progress is reported. This is not a filesystem-wide transaction or protection against concurrent external writers: the console should be off. No SD handles leave the browser.

## Automated updates

`.github/workflows/playstation-source.yml` runs weekly or manually with an optional full revision SHA. It resolves upstream HEAD once, imports bounded source content, validates metadata/MCDs and runs all tests. It opens a **draft PR**, never automatically publishes a new source snapshot. Review new descriptions, warning changes, identities and cover references. `--allow-new-source-ids` preserves new IDs as `needs-review`, disabling automatic SD installation until reviewed. A ninth card for one ID fails instead of silently reusing a channel.

The repository must allow GitHub Actions to create PRs; the workflow grants contents/pull-requests write only to its update job. A no-change import creates no PR. New source commits may change collection counts; initial snapshot count assertions are conditional on its immutable revision.

## Community PS1 cards

The player form is `.github/ISSUE_TEMPLATE/submit-ps1-save.yml`. Original `.mcd` attachments can be inspected by `scripts/intake_submission.py`; explicit reviewed normalization profile `ps1-mcd` validates and preserves MCD bytes. Other PS1 wrapper formats are not silently accepted as raw cards.

1. Review the author's redistribution grant, identity, progress and test evidence. Inspect all card slots and personal data.
2. Commit an approved unchanged MCD under `PlayStation/<GameID>/<save-id>.mcd` first. Record that immutable commit SHA; no current PS1 source binaries are mirrored.
3. Add the card metadata to `data/playstation/community.json`, following `schema/playstation.schema.json`. Use the current repository identity (`grayhex/5GenSaves` after renaming), the pinned payload commit, exact raw URL, SHA-256, Git blob hash, inspection and author-grant/license evidence URL. New games go in `community.games`; existing game IDs are referenced without redefining them. Allocate the next unused ordinal per GameID. Both adapter and community records share the eight-channel limit.
4. Regenerate the catalog and run tests/build in a PR. The combined validator checks the owned local payload and permission evidence. Publication follows review.

The initial collection schema conservatively requires `hardware_tested: false`. A future schema change must define evidence and distinguish devices before accepting positive hardware verification; never promote a player report to every model automatically.

## Integration contract

Catalog **schema version 4** and the N64 root `games`, `saves`, `regions`, paths and IDs remain unchanged. Catalog release 0.6.0 adds optional `platforms` discovery and `playstation`, whose independent `schema_version` is 1. PS1 records never appear in N64 root arrays. Clients may ignore the extension. PS1 source metadata lives under `data/playstation/`, with its own schema, read-only inspector and adapter; it does not overload N64 cartridge types or device exports.

Tests cover source isolation, authorship, identities, URL pinning, channel collisions for every model/start channel, byte-preserving ZIPs, corrupt/empty card rejection, SD skip/backup/replace/race behavior and browser/mobile/theme flows. Artificial cards exist only in test fixtures and are never part of the catalog or deployment.

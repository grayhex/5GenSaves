# Integration contract v4

Read `catalog.json` at a pinned Git commit or release together with its packages. `schema_version=4` is the API major; `catalog_version=0.7.0` is this content release. Reject unsupported majors. The current schema is maintained under `schema/`; previous versions remain in Git history. Existing save IDs, source hashes, canonical artifact hashes and region/cartridge/type paths are preserved.

This release adds permission-approved community ZIPs and the additive `distribution.permission=contributor-grant` value, distinguished from an original author's grant or a license. Its evidence URL records the contributor's authorization and provenance; retain it with attribution. `progress_label=Untested` means progress is undocumented, even when structural validation passed. New submissions do not change existing save IDs or external URLs.

## Games, saves and ready downloads

`games[]` groups entries by region and game code, **for browsing only**. It lists exact `cartridge_ids`, stable `save_ids`, `historical_source_ids` and `ready_save_count` (distinct audited content identities with downloads, falling back to save IDs when no audit exists). Revision variants remain separate identities. Never infer that a Memory works with every revision grouped under a game.

`saves[]` retains the v2 contract: identity, author, description, source, canonical artifact, conversion recipe, distribution, compatibility and installation. A canonical external `artifact.path` is a local materialization destination, not a public URL. External saves can now link to checked prepared files on their source archive. They do not acquire redistribution permission.

**`saves[].downloads[]`** contains zero or more prepared exports of the same semantic save. Do not count each device export as a separate progress variant. Each export includes:

| Field | Meaning |
| --- | --- |
| `device` | `analogue3d-memory`, `analogue3d-controller-pak`, `summercart64` or `everdrive64` |
| `media` | `memories`, `controller-pak` or `cartridge-save`; must match the canonical save |
| `path`, `sha256`, `size_bytes` | Committed ZIP relative to the repository root, verified independently from the canonical artifact |
| `member` | Exact ZIP member path; its bytes match the canonical artifact hash |
| `steps` | Short, reviewed installation instructions for this export |
| `menu_version`, `menu_source` | SummerCart menu profile reviewed; null for Analogue exports |
| `game_folder` / `rom_basename` | Verified destination name where applicable |

For **bundled ZIPs**, on Pages download URLs are `data/<download.path>` relative to the site's base. On GitHub use the **same pinned commit** as the catalog. Only `downloads` produce player buttons. Bundled ZIPs require permission evidence. Every export requires validated compatibility and non-experimental installation. Verify ZIP hash, size and contents before installation.

Optional `saves[].flashcart_bundle` adds one player ZIP with `path`, `sha256`, `size_bytes`, per-device `members` and `steps`. Its two members contain identical canonical bytes in explicitly prefixed `SummerCart64/` and `EverDrive64/` folders. It does not replace `downloads[]`; clients may continue consuming individual device exports. Device counts still count each save once for each supported target, not the extra bundle. `data/bundles.json` is the declaration source.

Version 4 adds **external RAW links** with `delivery=external`, `url`, `format=raw`, `filename`, `destination`, `checked_on` and a `verification` receipt. They have no local `path` or ZIP `member`: use `url` directly, never prefix it with the Pages base. The URL is pinned to the audited source-archive commit. `distribution.mode` remains `external` and `permission` may remain `not-established`; this permits linking, not republishing. Do not fetch these files into a mirror or automatically install them without the user's action.

`verification.method=byte-identical` requires the external SHA-256 to match the canonical artifact. `controller-pak-notes` permits only audited PFS reallocation while preserving all notes, names, extensions and duplicates. The export hash can differ from the canonical hash; verify it against the **download's** hash. Its `canonical_sha256` retains the stable original reference. The audit code compares raw directory entries and records `directory_sha256`; offline CI checks receipt consistency, while optional reindexing redownloads and rechecks the actual bytes.

Gold targets are original Memories only. Blue targets are native Virtual Controller Paks only. Green SummerCart64 and purple EverDrive 64 targets are native cartridge saves or physical Controller Pak dumps, with distinct instructions. EverDrive SRAM uses `.srm` (32 KiB), not a RetroArch aggregate container. Do not extract EEPROM from a Memory or infer native Memory compatibility from a cartridge file. [Exact release profiles](releases.md).

## Historical sources

`historical_sources[]` adds 142 real measured originals and their provenance. `historical_provenance` records the pinned metadata commit, CSV hashes and license boundary. These research records are not themselves downloads; a checked prepared export must be attached to a standard `saves[]` manifest. They retain original source/mirror URLs, author claims, region/revision metadata, input size/hash, distribution state, curator warnings and strict normalization results.

`normalization.status=validated` includes profile, explicit recipe, output hash/size and PFS inspection where applicable. `blocked` includes the reason; do not replace this with invented padding or imply compatibility. Successfully parsing a file does not remove curator revision warnings. The historical manifest's declared original format is human-readable; use `normalization.profile` for reproducible conversion when validated.

Sources can duplicate originals already represented in `saves[]`; deduplicate by input SHA-256 when counting unique files. Neither source reachability, completion nor in-game checksums are rechecked by offline CI. [Audit reproduction and permission process](historical-archive.md).

## Compatibility and equipment

- `unverified`: no structural claim.
- `structurally-validated` or `format-validated`: bounded format checks. Progress and game behavior remain untested.
- `hardware-verified`: documented successful Analogue 3D restore, with `hardware_tested=true`, exact revision, 3DOS version and public evidence.
- `incompatible`: observed problem described in notes; never a ready export.

A native Memory's `three_dos_version` records the source firmware even when its restoration has not been tested. Firmware metadata is not a hardware-test claim. `installation.category` describes the canonical artifact's equipment needs, while each `downloads` export describes its own installation: a cartridge save may be ready for SummerCart64 while still requiring equipment to create an Analogue 3D Memory.

The reserved `experiments` field is an empty array for v4 compatibility. The retired game-specific research workflow is available only in Git history.

## Generation

Source manifests are under `region/cartridge-id/type/`. Ready package declarations are in `data/downloads.json`; do not put downloads in individual manifests. `scripts/catalog.py` validates and joins all metadata, checks bundled binaries/packages, and sorts output without a volatile timestamp. The Pages build preserves the exact catalog bytes and copies only authorized declared packages.

The player application has no conversion or source-save upload flow. Optional SD installation selects a destination card and matching game filename; ROM contents are never read. Converter code remains under `scripts/`, with its own maintainer regression checks, excluded from the production bundle. Third-party clients should use prepared exports by default. A3D Manager and Analogue3DDesktop integrations remain future work in those applications.

## Content identity and progress reports

Optional `saves[].content_id` identifies audited game content independently of container, target filename or Pak filesystem allocation. The same game/region/medium and all game data must match. Different media always have different identities. Native Memories additionally retain exact cartridge and firmware scope. Clients can group equal identities for browsing while preserving every source record and export. Source IDs, file hashes, permissions and paths are unchanged. The current 239 ready source records represent 220 distinct content variants.

The storefront prefers project-hosted bytes within an equivalent group and may display a source description from another record with the same identity. It never infers equal progress from game title, filename, shared wording or differing media. Optional `progress_evidence_url` records a reviewed player's description report, independently of Analogue hardware verification. [Audit details and report workflow](content-audit.md).

## Optional platform extension (0.6.0)

`platforms[]` discovers Nintendo 64 (`catalog_pointer: ""`, the RFC 6901 root pointer) and PlayStation (`/playstation`). Existing N64 arrays and payloads retain their contract. `playstation.schema_version=1` introduces an independent PS1 game/card graph with pinned original MCD URLs, SHA-256, source README/author notes, GameIDs, region, inspection and compatibility. Consult [the PlayStation contract and device paths](playstation.md) and `schema/playstation.schema.json`. Never interpret PS1 cards as N64 saves. `format-validated` means a nonempty card passed structural checks; `source-warning` and `empty` are retained archival originals, not automatic SD-install candidates. All initial PS1 hardware-test flags are false.

### Pages manifest

`data/manifest.json` is a small discovery document generated with every site build. `schemaVersion` describes the adjacent `catalog.json`, `generatedAt` is the build time in UTC, and `catalogSha256` is the lowercase SHA-256 of the exact published catalog bytes. `counts` summarizes the Nintendo 64 and PlayStation records independently; Nintendo 64 also exposes the count of games with ready downloads and distinct progress variants by device. Clients can fetch the manifest first, keep the previously verified catalog when its hash is unchanged, and verify the downloaded bytes before replacing a local copy.

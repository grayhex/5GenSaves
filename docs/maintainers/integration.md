# Integration contract v3

Read `catalog.json` at a pinned Git commit or release together with its packages. `schema_version=3` is the API major; `catalog_version=0.3.0` is this content release. Reject unsupported majors. Version 2 schemas remain in `schema/v2/`; existing save IDs, source hashes, canonical artifact hashes and region/cartridge/type paths are preserved.

## Games, saves and ready downloads

`games[]` groups entries by region and game code, **for browsing only**. It lists exact `cartridge_ids`, stable `save_ids`, `historical_source_ids` and `ready_save_count`. Revision variants remain separate identities. Never infer that a Memory works with every revision grouped under a game.

`saves[]` retains the v2 contract: identity, author, description, source, canonical artifact, conversion recipe, distribution, compatibility and installation. A canonical external `artifact.path` is a local materialization destination, not a public URL. External saves cannot have ready downloads.

The new **`saves[].downloads[]`** contains zero or more prepared exports of the same semantic save. Do not count each device export as a separate progress variant. Each export includes:

| Field | Meaning |
| --- | --- |
| `device` | `analogue3d-memory`, `analogue3d-controller-pak` or `summercart64` |
| `media` | `memories`, `controller-pak` or `cartridge-save`; must match the canonical save |
| `path`, `sha256`, `size_bytes` | Committed ZIP relative to the repository root, verified independently from the canonical artifact |
| `member` | Exact ZIP member path; its bytes match the canonical artifact hash |
| `steps` | Short, reviewed installation instructions for this export |
| `menu_version`, `menu_source` | SummerCart menu profile reviewed; null for Analogue exports |
| `game_folder` / `rom_basename` | Verified destination name where applicable |

On Pages, download URLs are `data/<download.path>` relative to the site's base. On GitHub use the **same pinned commit** as the catalog. Only `downloads` produce player download buttons. Check that the source save is bundled, permission evidence exists, compatibility is validated, and installation is not experimental. Verify ZIP hash, size and contents before installation.

Gold targets are original Memories only. Blue targets are native Virtual Controller Paks only. Green targets are native cartridge saves or physical Controller Pak dumps, with distinct instructions. Do not extract EEPROM from a Memory or infer native Memory compatibility from a cartridge file. [Exact release profiles](releases.md).

## Historical sources

`historical_sources[]` adds 142 real measured originals and their provenance. `historical_provenance` records the pinned metadata commit, CSV hashes and license boundary. These records are deliberately **not saves ready for download**. They retain original source/mirror URLs, author claims, region/revision metadata, input size/hash, distribution state, curator warnings and strict normalization results.

`normalization.status=validated` includes profile, explicit recipe, output hash/size and PFS inspection where applicable. `blocked` includes the reason; do not replace this with invented padding or imply compatibility. Successfully parsing a file does not remove curator revision warnings. The historical manifest's declared original format is human-readable; use `normalization.profile` for reproducible conversion when validated.

Sources can duplicate originals already represented in `saves[]`; deduplicate by input SHA-256 when counting unique files. Neither source reachability, completion nor in-game checksums are rechecked by offline CI. [Audit reproduction and permission process](historical-archive.md).

## Compatibility and equipment

- `unverified`: no structural claim.
- `structurally-validated` or `format-validated`: bounded format checks. Progress and game behavior remain untested.
- `hardware-verified`: documented successful Analogue 3D restore, with `hardware_tested=true`, exact revision, 3DOS version and public evidence.
- `incompatible`: observed problem described in notes; never a ready export.

A native Memory's `three_dos_version` records the source firmware even when its restoration has not been tested. Firmware metadata is not a hardware-test claim. `installation.category` describes the canonical artifact's equipment needs, while each `downloads` export describes its own installation: a cartridge save may be ready for SummerCart64 while still requiring equipment to create an Analogue 3D Memory.

The top-level `experiments[]` remains read-only research, never a downloadable generated Memory. Mario Party 1 retains `injection_validated=false` and `hardware_tested=false`.

## Generation

Source manifests are under `region/cartridge-id/type/`. Ready package declarations are in `data/downloads.json`; do not put downloads in individual manifests. `scripts/catalog.py` validates and joins all metadata, checks bundled binaries/packages, and sorts output without a volatile timestamp. The Pages build preserves the exact catalog bytes and copies only authorized declared packages.

The player application has no conversion, source-upload or file-selection flow. Legacy conversion reference code remains for maintainer regression checks, excluded from the production bundle. Third-party clients should use prepared exports by default. A3D Manager and Analogue3DDesktop integrations remain future work in those applications.

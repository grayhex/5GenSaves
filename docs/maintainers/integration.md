# Integration contract v2

Read `catalog.json` at a pinned Git commit or release to obtain a consistent view of metadata and bundled assets. `schema_version` is the integer API major version, currently 2. `catalog_version` is the content release version, currently `0.2.0`. Consumers should reject unsupported schema majors and tolerate additional fields within a supported version.

Each entry has a stable `id`, exact `cartridge_id`, `region`, nullable `revision`, `type`, `description`, `author`, `source`, `distribution`, `artifact`, `conversion`, `installation` and `compatibility`. Entry syntax is defined in `schema/save.schema.json`. Save IDs are globally unique. Paths are relative to the repository or local materialization root and use `/` separators.

## Fetch and materialize

1. Match the exact eight-character cartridge ID and region from the user's SD card. Four-character game codes identify notes but cannot establish cartridge revision compatibility.
2. Display the source author, description, permission state and compatibility status. A `null` revision or 3DOS version means unknown. The progress description remains the author's claim until tested in the game.
3. For `distribution.mode = external`, direct the user to `source.page_url` to download the original. `source.download_url` identifies the exact indexed archive file. These links can move or become unavailable. Respect source terms, authentication and access restrictions.
4. Check the original file against `source.size_bytes` and `source.sha256`. Convert using `source.format` and the explicit `conversion` flags. Check output size, SHA-256 and PFS inspection against `artifact` and `inspection`.
5. Cartridge saves require their declared `memory_type` and exact-size big-endian RAW output. Use `source.format` to select normalization. An explicit `conversion.archive_member` selects a ZIP member after the complete downloaded archive has passed its source hash check.
6. For `distribution.mode = bundled`, obtain `artifact.path` from the same pinned repository revision. Check size and SHA-256 before use. A bundled entry must have redistribution permission evidence.
7. Ask the user to back up the existing SD data and select the matching existing title folder before installing. A whole-pak replacement overwrites all notes. Keep installation separate from catalog browsing and conversion.

External artifacts have a local output path but no payload in the public checkout. Applications must inspect `distribution.mode` before constructing a repository download URL. The CLI materializer deliberately accepts a user-downloaded local source to avoid silently accepting archive terms on their behalf.

The initial catalog was verified offline after downloading originals. Routine CI validates metadata and bundled assets without contacting external sources. An optional local `--artifacts` check validates the complete materialized collection. Offline metadata validation cannot establish that an external download is still reachable.

## Compatibility

- `unverified` records provenance without a structural validation claim.
- `structurally-validated` records native pak format checks with game serial and content hashes.
- `format-validated` records cartridge profile, byte-order, size and hash validation. Game-specific checksums and progress remain unverified.
- `hardware-verified` requires a test report URL, exact cartridge revision and 3DOS version, with `hardware_tested = true`.
- `incompatible` records a known failure, explained in `compatibility.notes`.

Only `hardware-verified` establishes observed restoration on Analogue 3D, for the reported cartridge and 3DOS version. A structurally valid Controller Pak can still fail in a game. Preserve this distinction in application interfaces. A3D Manager and Analogue3DDesktop integration remains future work in those projects.

The generator sorts entries deterministically and emits no changing timestamp. Changing a save's bytes requires new hashes and renewed validation. Use a new stable save ID for a materially different save. Revision-specific Memory captures should always receive separate IDs and artifacts.

## Installation and experimental research

The schema major increases because consumers must handle `cartridge-save`, its required `memory_type`, RAW artifact byte order, new normalization recipes and explicit installation metadata. Version 1 consumers must reject version 2 until upgraded. Existing entry IDs and hashes remain stable.

- `installation.category = direct` means the file has a native SD-card installation path, with compatibility reported separately.
- `hardware-required` means a cartridge programmer or flashcart must load the RAW cartridge save before a console capture can be made.
- `experimental` means unresolved save conversion, runtime editing or compatibility assumptions require investigation.

Only cartridge entries may declare `memory_type`. Native pak and Memory entries must match their own installation methods. Hardware verification requirements remain independent of installation category.

The top-level `experiments` list contains read-only research records, including their historical save references, original capture hashes and observed analysis results. These records are separate from installable save artifacts. Consumers must never offer an experiment record as a downloadable modified Memory. The initial Mario Party 1 experiment records read-only inspection of an owner-provided original, a unique short-signature candidate and `injection_validated = false`.

# Historical archive and permission queue

The player shelf offers **verified prepared files**, either linked directly from their existing source archive or hosted by this project with permission. Research coverage is a separate measure: 142 NTSC-U games have real originals audited, including shared Japan/USA releases; 106 have checked source-hosted downloads. A link does not grant permission to mirror a file.

## Pinned source and audit

`data/historical.json` imports the MIT metadata from [heyjonanderson/N64GameSaves at 5356501d464ca33016aede05386f153e6bc7cc9c](https://github.com/heyjonanderson/N64GameSaves/tree/5356501d464ca33016aede05386f153e6bc7cc9c). Its [license](../../LICENSES/N64GameSaves-metadata.txt) explicitly excludes save binaries. “No reposting terms stated,” an available download, and a repository's “ready” status do **not** establish redistribution rights.

The audit downloads only named save files, never ROMs. Every original has a measured size/SHA-256 and a pinned mirror URL, with the original author's source URL retained. 108 originals pass the project's strict normalization, including 77 native Controller Paks and 31 cartridge saves. The other 34 retain exact failure reasons. Curator warnings, including revision mismatches, remain visible in metadata even where a file parses. Normalization checks physical size/order or PFS integrity and serials, not game-specific checksums, completion or hardware behavior.

Sources include GameFAQs DexDrive, historical Project64/RetroPie collections, Wii VC exports and native SummerCart64 backups. The archive contains all three Tony Hawk games and popular Mario, Zelda, Rare, racing, fighting and sports titles. Existing save manifests and their hashes remain intact, so some games have several independently sourced progress variants. Mirror records with the same original SHA-256 are provenance references, not additional unique saves.

Reproduce the audit from the repository root:

```sh
python -m pip install -r requirements.txt
python scripts/import_historical.py --cache /tmp/analogue3dsaves-audit
python scripts/catalog.py
```

The cache must be **outside the checkout**. It contains private originals and normalized outputs. No cache is uploaded to CI, Pages or the repository. The importer uses exact pinned CSV snapshots and source paths. Review changes to the upstream commit deliberately. CI validates the recorded report offline; it does not claim to redownload external files on every run.

Blocked originals stay blocked: missing EEPROM/Flash bytes are not invented, unsafe padding is not trimmed, mismatched regional notes are not relabelled, and conflicting PFS structures are not silently repaired. A complete alternative source is preferable.

## Prepared source-hosted files

`scripts/index_prepared.py` verifies the existing prepared files in the pinned N64GameSaves archive and writes external download declarations plus standard save manifests. Originals and prepared binaries stay in the private cache. It does not upload or republish them. Their redistribution permission remains `not-established`, never changed to an author grant on the repository owner's behalf.

```sh
python scripts/index_prepared.py --cache /tmp/analogue3dsaves-audit
python scripts/catalog.py
```

Every cartridge export must match the strict canonical output byte for byte. A rebuilt Controller Pak can change its ID blocks, allocation and directory slots; the audit independently validates PFS and compares every game-note payload, game/company code, page count, duplicate count, and all directory-entry bytes except the allocation pointer. Names and extensions must be preserved. `verification.method=controller-pak-notes` records the canonical hash, observed export inspection and comparison receipt, keeping original canonical hashes unchanged.

106 sources pass: 77 Controller Paks with three device links each and 29 cartridge saves with SummerCart64/EverDrive links, for 289 device exports. 34 originals remain blocked; Ocarina of Time's revision mismatch and Resident Evil 2's assumed byte order are not promoted. “Needs review” notes about incomplete progress are preserved as checkpoints or shared progress, never relabelled 100%. The start-of-game owner Mario Party Memory is intentionally excluded.

## Obtain permission to mirror

Use the [permission record form](https://github.com/grayhex/Analogue3DSaves/issues/new?template=permission.yml) to track a request or supply an author's grant. A maintainer may draft the following message for the credited author; contact them only with authorization to send it.

> May Analogue3DSaves host your save “[title / description]”, originally published at [source URL], SHA-256 [hash]? We would credit you as [name], retain the source link, normalize compatible formats and distribute prepared files through our public GitHub archive, GitHub Pages and compatible catalog clients. May we make these conversions and redistribute them? Please state any attribution, commercial-use or other conditions. We cannot assume permission from the original download page.

Record the author's actual response and its scope at a durable public URL. Verify their authority and compatible conditions; do not infer a grant from silence or from `repost_restricted=no`. A contributor can provide their own original console capture instead. Do not upload an uncertain binary while requesting permission.

## Promote a historical save

1. Establish explicit permission or a license that actually covers that save, conversions and redistribution. Preserve its terms and attribution.
2. Resolve curator compatibility warnings and match the exact region, cartridge ID and revision. Never promote a blocked record by deleting its failure reason.
3. Create a regular `NTSC-U/<id>/<type>/<save-id>.json` manifest using the existing normalization tools. Materialize and verify hashes privately first.
4. Bundle the verified canonical artifact, set distribution evidence, then prepare device packages using [release preparation](releases.md).
5. Test the result in game if hardware is available. Leave `hardware_tested=false` until an evidence report establishes successful restoration of that exact file.

The technical catalog retains historical records after promotion for provenance. Link the new stable save ID in the review issue; clients must deduplicate by source hash when reporting unique original counts.

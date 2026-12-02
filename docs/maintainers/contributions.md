# Contributing saves

The easiest route is to [submit a save through an issue](https://github.com/grayhex/5GenSaves/issues/new?template=submit-save.yml). A maintainer can prepare the manifest and import your file for you. See the [quick submission guide](../submit-save.md) for the steps and maintainer intake checklist.

Experienced contributors can use the pull request workflow below. The initial supported region is NTSC-U (USA). Supply your own game progress and give credit for any work by others.

## Before submitting

Back up your console SD card. Remove personal information from in-game profiles through the game itself, then capture a fresh save. Check every note in a Controller Pak dump, since a pak can hold several games or unrelated private data. Submit one game's native notes per image.

Include an explicit license or redistribution grant from the save author. An archive download link establishes provenance and access to a file. Permission to mirror it needs its own evidence. External entries may carry `permission = not-established` and retain links and hashes. Bundled files require `author-grant`, a documented `contributor-grant` within the contributor’s rights, or `licensed` plus an evidence URL, such as a public permission statement in the PR. Include the actual grant wording and author identity in that statement.

The repository's MIT license covers project code. Select a suitable license for your save or state that you allow this repository to redistribute and convert your contributed save with attribution. Identify any restrictions. Credit historical authors and preserve original source links. Submit ROM-free payloads only.

## Identify the cartridge

1. Run your physical cartridge on Analogue 3D and record its exact eight-digit ID from the SD game folder.
2. Record its region and revision. Provide evidence for the revision mapping, such as a console capture and the cartridge's revision identification. A case label alone may be insufficient to establish the internal revision.
3. Add a reviewed identity to `data/cartridges.json` when needed. Keep distinct IDs separate even when the displayed game name matches. Do not infer unknown revision numbers from another release's name.

Memories require an exact revision and source 3DOS version. Controller Pak entries may retain an unknown revision while targeting a known exact cartridge ID. Cross-revision compatibility needs explicit testing.

## Submit an original Memory

Use the console's Memories feature to capture the desired progress. Locate the original timestamped PNG in `Memories/N64/<title> <cartridge-id>/` on the SD card. Copy the entire file without opening it in an image editor or optimizing it.

Create a new save ID and manifest for the capture, with the progress visible in that exact capture. The storefront displays each approved native Memory in its own tab. Reuse an existing entry only to correct its metadata, such as a reviewed test report about the same file.

Place the file under the following path and add a sibling manifest.

```text
NTSC-U/<cartridge-id>/memories/<save-id>/<original title> - <YYYYMMDDHHMMSS>.png
NTSC-U/<cartridge-id>/memories/<save-id>.json
```

State in the PR that you captured the original on your Analogue 3D. Include the 3DOS version, exact cartridge revision, capture steps, game progress, and permission grant. Verify that the Memory restores on your console before reporting `hardware-verified`. Include the test steps and a public report or evidence link. If restoration was not tested, use `format-validated` only after the read-only inspector passes, and explain that console testing is pending.

## Submit a Controller Pak

Copy your original `controller_pak.img` from `System/Library/N64/Games/<title> <cartridge-id>/`. For historical files, retain the original outside the checkout and use `scripts/convert.py` to inspect and convert it. Document all conversion flags. Preserve the original source SHA-256 and the resulting image SHA-256.

A RAW image must contain exactly 32,768 bytes with a valid PFS structure. EEPROM, SRAM, FlashRAM and GameShark cartridge-backup notes need a separately validated import workflow. Native game notes must have the expected USA serial.

```text
NTSC-U/<cartridge-id>/controller-pak/<save-id>/controller_pak.img
NTSC-U/<cartridge-id>/controller-pak/<save-id>.json
```

For an external entry, commit the manifest with an author-hosted download URL and keep the materialized payload outside the checkout. For a bundled entry, include the image and redistribution evidence.

## Write the manifest and validate

Use `schema/save.schema.json` and an existing entry as a field reference. Choose a unique lowercase save ID. Record game, cartridge ID, region, revision, type, author, description, source format and URL, input and output hashes, sizes, permission evidence, conversion options and compatibility information.

Controller Pak entries include the `inspection` object printed by the converter. Memories use `source.format = analogue-memory`, identical source and artifact hashes, and false conversion flags. Omit the Controller Pak inspection field for Memories. Preserve the Memory's original timestamped filename.

Set `three_dos_version` to `null` when unknown for a historical Controller Pak. Only report hardware verification with an exact revision, 3DOS version, test report URL and `hardware_tested = true`. Describe which save slot, load menu, progress and unlocks you actually checked. Report failures as `incompatible` and explain the observed behavior.

```sh
.venv/bin/python scripts/catalog.py
.venv/bin/python scripts/catalog.py --check
.venv/bin/python -m unittest discover -s tests -v
```

Include the generated `catalog.json` in the PR when possible. CI also produces the generated catalog artifact, and the main-branch workflow updates the committed catalog. Maintainers review provenance, permission, exact identity and validation independently of the author's progress description.

If submitting an external entry, also materialize and validate it locally. Attach command output and hashes to the PR without attaching a save whose redistribution permission is unresolved. Reports of incorrect metadata, broken source links and successful or failed hardware tests are welcome.

## Cartridge saves and research

Submit internal memory saves under `NTSC-U/<cartridge-id>/cartridge-save/<save-id>.json`. Set `memory_type` to `eeprom-4k`, `eeprom-16k`, `sram` or `flashram`, and use the exact-size canonical RAW artifact filename documented in the cartridge guide. Set `artifact.byte_order = big-endian`.

Record the explicit source profile and any padding byte, GameShark note slot, Wii save member or ZIP member. `source.sha256` identifies the complete downloaded source, including its ZIP wrapper when used. Input and normalized output hashes are both required. A generic size check does not verify game checksums or completion. Use `format-validated` for that bounded claim.

Cartridge saves use `installation.category = hardware-required` and method `programmer-or-flashcart`, with equipment requirements listed. `experimental` is available where assumptions remain unresolved. Native Controller Pak and original Memory entries use their corresponding SD installation methods. All entries retain this metadata in schema v4.

Keep source author claims distinct from observed in-game results. A source repository's general focus on unlockables cannot establish every flag in each save. Give uploader credit and identify the original author as uncredited when necessary. The initial THPS 2–3 and Mario Party 3 entries preserve that limitation.

Original Memories are checked with `scripts/inspect_memory.py` without rewriting them. Artificial parser fixtures belong only in tests. [Cartridge guide](cartridge-saves.md).

## Prepared device exports

After reviewing permission and canonical bytes, follow [release preparation](releases.md). The player shelf lists only saves with approved prepared downloads, not every historical source.

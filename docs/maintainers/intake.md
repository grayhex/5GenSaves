# Submission intake

## Review

Players can now submit cartridge saves from flashcarts and emulators as well as Memories and Paks. Firmware and the Analogue folder are required for Memories only; never ask flashcart contributors to invent them. Source device, version and original filename help select a conversion profile. GitHub issue forms cannot restrict attachment MIME types: the form explains accepted inputs, while the intake tool checks actual bytes and sizes. No browser conversion is involved.

- Keep incoming files outside the checkout until reviewed. Inspect ZIP contents before extracting; reject unsafe paths, unrelated files and oversized or unexpected payloads. Do not execute uploaded files.
- Record the issue permalink as provenance and permission evidence; check that the submitter is the author or has redistribution rights. Do not treat permission for personal progress as a license to distribute third-party game assets.
- Check the exact cartridge ID, region, revision and canonical game name against [data/cartridges.json](../../data/cartridges.json). Review new mappings before adding them. If identity or source firmware is missing for a Memory, ask for clarification instead of guessing.
- Run the existing read-only Memory inspector or Controller Pak validator. Preserve the PNG unchanged; calculate SHA-256 and size. For a Memory, input and output hashes and sizes must match.
- Use a unique lowercase save ID; add the original binary and sibling manifest under the existing region structure (example paths below). Use `schema/save.schema.json` and `CONTRIBUTING.md` for the actual manifest contract. Record bundled distribution with appropriate permission evidence, compatibility status and installation method.
- Use hardware-verified only with an exact revision, 3DOS version and public evidence of successful restoration of this file; otherwise use the appropriate non-hardware-verified status. Never infer unlocks from a filename.
- Regenerate and validate the catalog, run tests, review the PR, and link the accepted entry back to the submission issue before closing it. No incoming binary is automatically merged.

```text
NTSC-U/<cartridge-id>/memories/<save-id>.json
NTSC-U/<cartridge-id>/memories/<save-id>/<original timestamped filename>.png
NTSC-U/<cartridge-id>/controller-pak/<save-id>.json
NTSC-U/<cartridge-id>/controller-pak/<save-id>/controller_pak.img
```

```sh
python scripts/catalog.py
python scripts/catalog.py --check
python -m unittest discover -s tests -v
```

See the [technical contribution guide](contributions.md) for schema and validation details.

Prepare approved device packages before publishing the save: [release preparation](releases.md).

## Bounded inspection and project-side conversion

```sh
python scripts/intake_submission.py /private/submission.zip --output /private/review
python scripts/intake_submission.py /private/submission.zip \
  --plan /private/reviewed-plan.json --output /private/normalized
```

The output must stay outside the checkout. ZIPs are limited to 32 MiB compressed, 64 MiB expanded, 1,000 members and 16 MiB per member. Unsafe/duplicate paths, symlinks and encryption reject the archive. The filter excludes ROM signatures, states, unsupported extensions and truncated or blank cartridge files. `.n64` is accepted only with a signed DexDrive header. The filter does not establish game identity or byte order; candidates still need explicit review.

A reviewed plan is a JSON list of selections with `member`, `type`, `profile`, `conversion`, and the known `game_code` for Paks or `memory_type` for cartridge saves. Memories also require `revision` and `three_dos_version`. Optional identity fields document the maintainer's mapping. A committed intake report containing `candidates[].selection` can also be replayed. All normalization delegates to the existing strict converters: RAW/DexDrive/multi-bank Pak; RAW, Project64, EverDrive legacy/native, Wii VC, RetroArch or GameShark EEPROM cartridge profiles. Never infer endianness solely from a suffix. Every accepted result remains `hardware_tested=false`.

In GitHub Actions, run **Review a community save ZIP** with the public GitHub ZIP attachment URL from the issue. With no plan, it returns an inspection report. A reviewed plan on the selected branch also produces normalized candidates. This maintainer-only workflow has read-only repository permissions, bounds the download, allows redirects only to GitHub storage and uploads a 14-day review artifact. It never posts comments, commits binaries, publishes a download or modifies Pages. Review artifacts are accessible to signed-in repository readers; attachments in submission issues are already public.

The [November community intake](community-saves-2026-11.md) provides a real reproducible example. A `contributor-grant` records a contributor's explicit authorization and the extent of their rights without pretending they are the original author or relicensing historical sources. Preserve attribution and evidence; unresolved third-party permissions still belong in the external research catalog.

## Publish a reviewed N64 issue without a manual PR

Open **Actions → Publish community save → Run workflow**, select `main`, enter the issue number and run it. The maintainer launching the action reviews the source, progress description and redistribution grant first. The ordinary path needs only the issue number. The action fetches the original ZIP, identifies a unique NTSC-U registry game, validates or normalizes one supported member, creates device packages and content receipts, runs the checks, commits the result to main and deploys Pages.

Standard single-file N64 cartridge saves, native Controller Paks and original Memories are supported. A Memory still needs its exact game-folder ID, registered cartridge revision and source 3DOS in the issue. Native Pak downloads for Analogue 3D need the verified game folder; when it is omitted, only the physical-Pak flashcart exports are prepared. PlayStation contributions continue through the PS1 maintainer workflow.

Use the optional cartridge ID, source profile, memory type or ZIP-member inputs when automatic selection is ambiguous. Source profiles that need additional repair/padding/bank recipes require the existing reviewed intake tools. The action stops before publication when these details cannot be established.

An unchanged issue can be retried safely. A different file on an already published issue requires a new submission, preserving the existing progress. Failed validation rolls back local prepared data and prevents a push. If the branch changes concurrently and cannot be rebased, retry from the latest main. A workflow run from another branch does not publish. No issue comments or hardware verification are generated automatically.

Issue #14 is the first published example. See [its source, hashes and reported restore details](submission-14.md).

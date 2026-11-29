# Submission intake

## Review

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

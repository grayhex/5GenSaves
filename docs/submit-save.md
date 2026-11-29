# Share a save with Analogue3DSaves

**[Submit a save](https://github.com/grayhex/Analogue3DSaves/issues/new?template=submit-save.yml)**

You don't need to install software, write JSON, fork the repository or know Git. A free GitHub account is enough. We welcome all-unlocked saves, completed games and useful checkpoints. The current catalog targets USA (NTSC-U) cartridges.

## 1. Find the original file

**Analogue 3D Memories**

1. On your Analogue 3D, open the game at the desired progress. Ideally capture it at a menu or safe checkpoint where the unlocks are visible.
2. Create a Memory using the console's Memories feature. If possible, test restoring it on your own console.
3. Shut down the console before removing its SD card. Back it up.
4. On your computer, open the following folder on the SD card:

   `Memories/N64/<game title> <8-digit cartridge ID>/`

5. Copy the original timestamped **.png** file. Preserve its exact filename and bytes. It is not just a screenshot: the original contains save-state data. Do not edit, crop, optimize or resave the image.

**Virtual Controller Pak**

Copy `controller_pak.img` from `Library/N64/Games/<game title> <8-digit cartridge ID>/`. This is a whole 32 KiB virtual memory card, not a single save slot. Check that it contains only the intended game's data.

## 2. Submit it

1. Put the original PNG or IMG into a ZIP archive. Do not include ROMs, firmware, unrelated saves or your entire SD card.
2. Open the [submission form](https://github.com/grayhex/Analogue3DSaves/issues/new?template=submit-save.yml).
3. Fill in the game name, region, exact SD folder name (including the cartridge ID), 3DOS version, revision if known, and a short description of the progress. Tell us whether you successfully restored this exact file on your console.
4. Drag the ZIP into the attachment field. A ZIP protects the original bytes and filename. If GitHub rejects the size, supply a public download link to the original ZIP that you control instead. Do not publish private files.
5. Confirm that you have the right to share the file and give the project permission to redistribute your contribution with attribution. Submit the issue.

Issues and attachments in this public repository are public. A Memory can include more than what is visible on the screen, including names or other in-game data; remove personal details in-game before capturing a fresh Memory. Share only files you are entitled to distribute. If you are not sure about the rights to embedded content, do not upload it.

Not sure about the revision or cartridge ID? Submit what you know; a maintainer can help identify it. A Memory will not enter the published catalog until its exact cartridge revision and source 3DOS version are established.

## 3. What happens next?

A maintainer reviews the issue, checks file integrity and cartridge identity, records your permission and credits you, and adds a manifest and payload to the catalog if accepted. Structural validation is not the same as testing on a console. An untested save will not be labeled hardware-verified.

You can also submit a save yourself using a pull request; see [CONTRIBUTING.md](../CONTRIBUTING.md).

## Maintainer intake checklist

- Keep incoming files outside the checkout until reviewed. Inspect ZIP contents before extracting; reject unsafe paths, unrelated files and oversized or unexpected payloads. Do not execute uploaded files.
- Record the issue permalink as provenance and permission evidence; check that the submitter is the author or has redistribution rights. Do not treat permission for personal progress as a license to distribute third-party game assets.
- Check the exact cartridge ID, region, revision and canonical game name against [data/cartridges.json](../data/cartridges.json). Review new mappings before adding them. If identity or source firmware is missing for a Memory, ask for clarification instead of guessing.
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

See the [technical contribution guide](../CONTRIBUTING.md) for schema and validation details.

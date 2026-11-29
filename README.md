# Analogue3DSaves

An open, community-maintained catalog of saves for Analogue 3D, designed for future use by A3D Manager and Analogue3DDesktop. The first catalog covers NTSC-U (USA).

Version 0.2.0 indexes **23 real historical saves**, comprising 13 Controller Pak images and 10 cartridge saves. Each original was downloaded and converted locally. Native pak images were structurally validated, and cartridge saves were validated for source profile, byte order, size and recorded hashes. Source and output SHA-256 hashes are recorded. Initial entries link to files hosted by their authors' archive. Redistribution permission has yet to be established for these files, so the repository contains metadata and conversion tools. The local materialization command produces the actual 32 KiB images after you download the originals.

**All initial saves remain untested on Analogue 3D hardware.** Completion descriptions come from the source authors. The recorded 3DOS version is `null` until an owner supplies evidence. There are currently no contributed Memories.

## Share your save

**[Submit a save](https://github.com/grayhex/Analogue3DSaves/issues/new?template=submit-save.yml)** · [Quick submission guide](docs/submit-save.md)

Have an Analogue 3D Memory with all characters, tracks, boards or minigames unlocked? A completed game or a useful checkpoint? Help build the library! No coding, Git or JSON knowledge is needed. Attach a ZIP containing your original Memory PNG (or Virtual Controller Pak image), describe your progress and grant permission to share it. A maintainer will review and catalog it. USA (NTSC-U) cartridges are the current focus. Developers can also [submit a pull request](CONTRIBUTING.md).

## Original Controller Pak collection

| Game | Author | Source description | Save ID |
| --- | --- | --- | --- |
| Perfect Dark | Asmodeus733 | All difficulties and four-player challenges completed | gamefaqs-1043 |
| Turok Dinosaur Hunter | TenebrusoM | All keys, Chronoscepter pieces and cheats, final save point | gamefaqs-1085 |
| Turok 2 Seeds of Evil | TenebrusoM | All keys, talismans and nuke pieces, final save point | gamefaqs-1084 |
| Turok 3 Shadow of Oblivion | AWing_Pilot | Final boss with Danielle | gamefaqs-11705 |
| Turok Rage Wars | DSieli | 48 medals, cheats, upgrades and extra modes | gamefaqs-849 |
| Doom 64 | slodeth | Saves for most levels | gamefaqs-864 |
| Forsaken 64 | TenebrusoM | Everything unlocked | gamefaqs-1079 |
| South Park | TenebrusoM | Final save point | gamefaqs-1088 |
| Beetle Adventure Racing | ACA | Fully unlocked save | gamefaqs-1143 |
| San Francisco Rush Extreme Racing | TenebrusoM | Everything unlocked | gamefaqs-1103 |

## Added in v0.2.0

Tony Hawk’s Pro Skater 1–3 now have native USA Controller Pak entries. The first comes from DexDrive. The second and third come from eight-bank Project64/RetroPie MPK archives with native USA note serials. Their collection targets unlockables, while exact per-file coverage remains undocumented.

Cartridge-save entries cover Mario Party 1–3, Mario Kart 64, GoldenEye 007, Super Mario 64, Mario Tennis, Super Smash Bros., Ocarina of Time and Majora’s Mask. Source authors claim completion or unlocked content where recorded. Mario Party 3's archive has no per-file completion statement. All entries retain these distinctions.

`installation.category` distinguishes `direct`, `hardware-required` and `experimental`. Cartridge saves need a programmer or compatible flashcart to generate original Analogue Memories. Their RAW files cannot be installed through the console's Memories menu. [Cartridge conversion and hardware capture](docs/cartridge-saves.md).

A read-only Memory inspector supports the first experiment with Mario Party 1, ID `025b1beb`, owner-reported firmware `1.7.0`. The owner-provided original PNG passed read-only inspection. One short-signature candidate was found. The full historical EEPROM did not match, and native injection and physical restoration remain unvalidated. [Memory research and commands](docs/memory-research.md).

The exact author descriptions, source download links and hashes are in [catalog.json](catalog.json). The research log explains the priority games, exclusions and source permissions. [Read the research log](docs/research.md).

## Prepare the tools

Use Python 3.12 or later. Only catalog schema validation needs an installed dependency. The standalone converter uses the Python standard library.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python scripts/catalog.py --check
.venv/bin/python -m unittest discover -s tests -v
```

## Download and convert a catalog save

Open the entry's `source.page_url` and download the original from `source.download_url` on the archive website, respecting its terms. Pass the exact downloaded file whose hash is in the catalog. Entries with `conversion.archive_member` expect the complete ZIP wrapper and extract the declared member internally. Keep all downloads and converted files outside this checkout.

For the Perfect Dark entry, download save 1043 from its GameFAQs page, then run the following command with the actual downloaded filename. [Perfect Dark source](https://gamefaqs.gamespot.com/n64/198275-perfect-dark/saves).

```sh
.venv/bin/python scripts/materialize.py gamefaqs-1043 \
  --source /tmp/perfect-dark.1043.n64 \
  --dest /tmp/analogue3d-saves
```

This verifies the original SHA-256, applies the catalog's explicit conversion options, verifies the resulting SHA-256 and PFS structure, and creates the following file. Existing files are protected by exclusive creation.

```text
/tmp/analogue3d-saves/NTSC-U/bc576a02/controller-pak/gamefaqs-1043/controller_pak.img
```

If the original hash changes, stop and investigate the new file. A metadata update requires a fresh review of the source, conversion and provenance.

## Install manually on an SD card

1. Back up the complete SD card, including `Library`, `Memories` and `Settings`. Quit the game and shut down the console before removing the card.
2. Start the exact physical cartridge on Analogue 3D once so 3DOS creates its folders. Check the eight-digit ID in the existing folder against the catalog's `cartridge_id`. Use the existing title folder, preserving its spelling and case. A different ID needs a separately reviewed compatibility record.
3. For a Controller Pak entry, copy the generated `controller_pak.img` into `Library/N64/Games/<existing title> <cartridge-id>/`, replacing that game's virtual pak only after backing it up. This replaces the whole pak, including every note in it. Select the virtual Controller Pak for the game in 3DOS if needed.
4. Safely eject the SD card, return it to the console and check the save in the game's own load menu. Some games offer a choice between cartridge and Controller Pak storage. Report the exact cartridge ID, revision and 3DOS version when testing.

For an owner-contributed Memory, copy the **entire original PNG** into `Memories/N64/<existing title> <cartridge-id>/`, preserving its filename and timestamp. Use the source 3DOS version and exact cartridge revision. The PNG carries opaque state data, so image editing, optimization or re-encoding can destroy the save. Restore through the console's Memories menu. Memory validation checks PNG framing and byte preservation. Owner evidence establishes actual restoration behavior.

The SD paths follow the community utilities' implementation. Menu details can vary with 3DOS version. [Controller Pak implementation](https://github.com/auntiepickle/Analogue3DUtility/blob/main/analogue3d/saves.py) · [Memories implementation](https://github.com/auntiepickle/Analogue3DUtility/blob/main/analogue3d/savestates.py).

## Repository layout

```text
NTSC-U/<cartridge-id>/controller-pak/<save-id>.json
NTSC-U/<cartridge-id>/controller-pak/<save-id>/controller_pak.img
NTSC-U/<cartridge-id>/cartridge-save/<save-id>.json
NTSC-U/<cartridge-id>/cartridge-save/<save-id>/save.eep
NTSC-U/<cartridge-id>/memories/<save-id>.json
NTSC-U/<cartridge-id>/memories/<save-id>/<original timestamped filename>.png
```

Payload paths above exist in the checkout for `bundled` entries with redistribution permission. For `external` entries, the same paths describe local materialization output. Each save has a stable ID. Cartridge IDs are real eight-digit Analogue identifiers, distinct from four-character N64 game serials. Their upstream mappings are pinned in `data/cartridges.json`. Unknown revision numbers remain `null`. Entries target one exact cartridge ID, and compatibility with other revisions requires separate evidence.

The schema and generator support all three save types. Cartridge artifacts use `save.eep`, `save.sra` or `save.fla` according to their physical memory type. Regions are explicitly enabled in `scripts/catalog.py` and advertised in the catalog. To add a region, add reviewed cartridge identities, enable the region and validate its entries.

## Development and integration

```sh
.venv/bin/python scripts/catalog.py
.venv/bin/python scripts/catalog.py --check
.venv/bin/python scripts/catalog.py --check --artifacts /tmp/analogue3d-saves
```

The last command verifies every save's materialized payload, so the output directory must contain all entries. CI validates manifests, runs the regression tests and generates a downloadable catalog artifact. On pushes to `main`, a second job commits a changed `catalog.json`. Repository branch protection must permit that bot write for automatic commits. PR validation runs with read-only permissions and never fetches third-party saves.

Consumers should implement the versioned contract and verify both input and output hashes. Integration into A3D Manager and Analogue3DDesktop can use this catalog without changing its directory structure. [Integration contract](docs/integration.md).

Standalone conversion is available for privately held files.

```sh
python3 scripts/convert.py original.n64 controller_pak.img --format dexdrive
python3 scripts/convert.py original.mpk controller_pak.img --format raw
python3 scripts/convert.py four-paks.mpk controller_pak.img --format multipak --bank 0
```

Only pass `--repair-dex-checksums` or `--pad-free-pages` after reviewing the diagnosed condition. For EEPROM, SRAM and FlashRAM use `scripts/normalize_cartridge.py` with an explicit profile. Emulator states and ROM files have separate formats. [Supported formats](docs/formats.md).

## Contribute and licensing

Owners can [submit saves through an issue](https://github.com/grayhex/Analogue3DSaves/issues/new?template=submit-save.yml) without using Git, or contribute directly through pull requests. [Quick submission guide](docs/submit-save.md) · [Technical contribution guide](CONTRIBUTING.md). Hardware test reports and permission grants are welcome.

Project code is MIT licensed. Individual save files retain their authors' rights and require an explicit redistribution grant or applicable license before bundling. Source attribution and permissions travel with each entry. Cartridge metadata is derived from A3D-Manager under MIT with its notice retained in `LICENSES/A3D-Manager.txt`. ROM files are excluded from submissions.

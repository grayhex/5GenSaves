<p align="center"><a href="https://grayhex.github.io/5GenSaves/"><img src="web/assets/archive-hero.png?v=286258b416da" alt="5GenSaves — a community archive of shared progress" width="100%"></a></p>

# 5GenSaves

**Find a save. Play. Share your progress.**

A community save archive for **Nintendo 64 and PlayStation** players. Choose your platform, find your game and download your progress for Analogue 3D, SummerCart64, EverDrive 64 or MemCard PRO / PRO2. No converters needed. The N64 collection focuses on NTSC-U; PlayStation includes USA, European and Japanese releases.

**[Browse the save shelf →](https://grayhex.github.io/5GenSaves/)** · **[Share Your Memory →](https://github.com/grayhex/5GenSaves/issues/new?template=submit-save.yml)**

<!-- catalog-stats:start -->
**139 games with downloads · 0 A3D Memories · 158 C-Pack · 221 SC64 · 221 ED64**

**PlayStation: 404 games · 521 original MCD cards · 473 structurally checked, nonempty cards**

N64 counts show distinct progress variants for each device. Console restoration tests are pending.
<!-- catalog-stats:end -->

## Download a save

1. Open the [archive](https://grayhex.github.io/5GenSaves/), choose **Nintendo 64** or **PlayStation**, then your game.
2. Choose the progress you want. Download using the button for your device:

   | Button | What you receive |
   | --- | --- |
   | 🟨 **Analogue 3D Memory** | An original console capture, packaged for the SD card. |
   | 🟦 **Analogue 3D Controller Pak** | A complete Virtual Controller Pak, packaged for that game. |
   | 🟩 **SummerCart64** | A cartridge save or a Controller Pak dump, clearly identified. Pak dumps require a physical Controller Pak. |
   | 🟪 **EverDrive 64** | A cartridge save for X5/X7 OS 3.07–3.11, or a physical Controller Pak dump. |
   | 🟦 **MemCard PRO / PRO2** | An original PlayStation memory card, in a ZIP prepared for your selected model and channel. |

3. Open **How to install** beside that button. Back up your existing save, then follow the short instructions.

**SC64 / ED64** combines identical save data into one button. A shared ZIP contains `SummerCart64` and `EverDrive64` folders: open only the folder for your device and follow its short instructions. Some archive-hosted cartridge files need different filenames; that button asks which device you use before downloading.

Active buttons download an available file. A dimmed Memory button marked “Not available yet” has no download. Zero-count device labels are waiting for community contributions. Downloads marked as archive-hosted come directly from N64GameSaves. Its files are not mirrored here, and a download link is not a redistribution license. Damaged or mismatched sources stay in the technical catalog without buttons. A format check does not mean a successful console restore; each save reports its testing status.

Use the small corner switch to choose a light or dark theme; your preference is remembered.

## Install directly to your SD card

In Chrome or Edge, choose **Install to SD Card** beneath an available download. Turn off your console, select your SD card and follow the short prompts. Other browsers can use the prepared ZIPs.

- **Analogue 3D:** the installer finds the existing game folder by its exact cartridge ID. Run that cartridge once on the console first. Native Memories keep their original filenames and folders.
- **SummerCart64 / EverDrive 64:** choose your matching NTSC-U game filename from the SD card. The installer uses its name and the selected menu layout. It reads filenames only; ROM contents stay on your card. For a Controller Pak download, restore the copied file to a physical Pak through the flashcart menu afterward.
- **Existing saves stay untouched** unless you choose **Back up & replace**. Each backup is checked before replacement; copied files are checked again. Backups are stored under `5GenSaves-backups/`. Older backups retain their original folder names.

Game pages show one save at a time in tabs. Unidentified N64 variants are numbered **Untested #1**, **Untested #2**, and so on. Each tab keeps its own description, credit and device downloads.

## PlayStation and MemCard PRO

[Browse 404 PlayStation games →](https://grayhex.github.io/5GenSaves/?platform=playstation)

Choose **MemCard PRO** or **MemCard PRO2** and your first channel (default **8**). Multiple cards for one GameID use separate channels, wrapping from 8 to 1, so they never overwrite one another inside a download. Each card shows its assigned channel. Download one card, all cards for a game, or the whole collection.

Extract the ZIP to your **MemCard PRO's SD card root**. PRO uses `MemoryCards/<GameID>/`; PRO2 uses `PS1/<GameID>/`. For xStation, match the game's regional GameID and select the displayed channel. These files go on the memory card's SD, not xStation's game SD.

In Chrome or Edge, **Install to SD Card** can copy checked cards directly. Select the SD card root. Existing cards are kept unless you explicitly choose **Back up & replace**; replacement backups are verified first and stored under `5GenSaves-backups/`. ZIP downloads work in other modern browsers.

The imported collection contains **521 original cards** from [Pezz82/MemCard-Pro-Packs, Individual Games](https://github.com/Pezz82/MemCard-Pro-Packs/tree/87f07b48ae0a1ec9835595d219daa44023eadb94/Individual%20Games). **473 pass structural checks**, **34 need review**, and **14 are empty**. The complete download preserves all originals with a warning report; automatic SD installation skips empty or unreviewed cards. Progress descriptions are credited source claims. No PS1 restoration is marked hardware-tested. Original MCDs are fetched from pinned source links, checked and packaged unchanged; they are not mirrored in this repository.

## Share your progress

Choose **Share Your Memory** on a game's page. Sign in to GitHub, describe your progress and attach a ZIP of your original Memory, Controller Pak, flashcart or emulator save. Confirm that you have the right to share it. A maintainer handles format checks, supported conversions and publication with your credit. Unknown progress is labeled **Untested**. For PlayStation, the game page opens a dedicated form: attach your original **MCD** in a ZIP, with its game, region and progress. The [PS1 submission form](https://github.com/grayhex/5GenSaves/issues/new?template=submit-ps1-save.yml) is also available directly.

You do not need Git, Python or a converter. See the [submission guide](docs/submit-save.md) for help finding your file.

**Tried a save on your setup?** Select **Tested this save? Add progress details** beneath its downloads. Report a working restore, mismatched progress or a loading problem. Include your device, firmware or menu version and the progress you observed. A maintainer reviews the report and updates that save's description; no new upload is needed.

## About the archive

Original authors and source archives are credited. No ROMs are included. Save permissions are tracked individually; the project's MIT license covers its code and documentation, not third-party save files or retail cover art.

The machine-readable [catalog.json](catalog.json) supports future integration with [A3D Manager](https://github.com/TheLeggett/A3D-Manager) and [Analogue3DDesktop](https://github.com/auntiepickle/Analogue3DDesktop). These integrations are not shipped in those applications by this project.

[Contribute](CONTRIBUTING.md) · [Player help](https://grayhex.github.io/5GenSaves/guide.html) · [Maintainer documentation](docs/maintainers/README.md) · [Historical research and permissions](docs/maintainers/historical-archive.md)

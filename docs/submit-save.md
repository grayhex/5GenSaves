# Share a save with Analogue3DSaves

**[Submit a save](https://github.com/grayhex/Analogue3DSaves/issues/new?template=submit-save.yml)**

You don't need to install software, write JSON, fork the repository or know Git. A free GitHub account is enough. We welcome all-unlocked saves, completed games and useful checkpoints. The N64 catalog targets USA (NTSC-U); PlayStation accepts regional releases identified by their GameID.

## 1. Find the original file

**Analogue 3D Memories**

1. On your Analogue 3D, open the game at the desired progress. Ideally capture it at a menu or safe checkpoint where the unlocks are visible.
2. Create a Memory using the console's Memories feature. If possible, test restoring it on your own console.
3. Shut down the console before removing its SD card. Back it up.
4. On your computer, open the following folder on the SD card:

   `Memories/N64/<game title> <8-digit cartridge ID>/`

5. Copy the original timestamped **.png** file. Preserve its exact filename and bytes. It is not just a screenshot: the original contains save-state data. Do not edit, crop, optimize or resave the image.

**Virtual Controller Pak**

Copy `controller_pak.img` from `System/Library/N64/Games/<game title> <8-digit cartridge ID>/`. This is a whole 32 KiB virtual memory card, not a single save slot. Check that it contains only the intended game's data.

**SummerCart64, EverDrive 64 or emulator saves**

Copy the game's existing save file from your SD card or emulator's save folder. We accept cartridge saves (`.eep`, `.sra`, `.srm`, `.fla`, `.sav` or `.bin`) and Controller Pak dumps (`.mpk`) for review, including historical DexDrive saves. Keep the original filename. Tell us which device or emulator created it and its version if you know it. You do not need to identify the memory type or convert anything. A maintainer checks the bytes and prepares the supported downloads. Never upload the game ROM or an emulator save state.

**PlayStation / MemCard PRO**

Copy the original `.mcd` card (128 KiB) and put it in a ZIP. Use the [PlayStation submission form](https://github.com/grayhex/Analogue3DSaves/issues/new?template=submit-ps1-save.yml), also linked from each PS1 game. Tell us the game, region, GameID if known, progress and what you actually tested. A whole card may contain multiple saves: check it for unrelated or personal data. No PS2 cards or emulator states.

## 2. Submit it

1. Put the original save into a ZIP archive, under 32 MiB. Do not include ROMs, firmware, emulator states, unrelated saves or your entire SD card.
2. Open the [submission form](https://github.com/grayhex/Analogue3DSaves/issues/new?template=submit-save.yml).
3. Fill in the game name, region, source device and a short description of the progress (or say **Untested** if unknown). For a Memory, include the SD folder/cartridge ID and 3DOS version. Tell us what you actually tested.
4. Drag the ZIP into the attachment field. A ZIP protects the original bytes and filename. If GitHub rejects the size, supply a public download link to the original ZIP that you control instead. Do not publish private files.
5. Confirm that you have the right to share the file and give the project permission to redistribute your contribution with attribution. Submit the issue.

Issues and attachments in this public repository are public. A Memory can include more than what is visible on the screen, including names or other in-game data; remove personal details in-game before capturing a fresh Memory. Share only files you are entitled to distribute. If you are not sure about the rights to embedded content, do not upload it.

Not sure about the revision or cartridge ID? Submit what you know; a maintainer can help identify it. A Memory will not enter the published catalog until its exact cartridge revision and source 3DOS version are established.

## 3. What happens next?

A maintainer reviews the issue, checks file integrity and cartridge identity, records your permission and credits you, and adds a manifest and payload to the catalog if accepted. Structural validation is not the same as testing on a console. An untested save will not be labeled hardware-verified.

You can also submit a save yourself using a pull request; see [CONTRIBUTING.md](../CONTRIBUTING.md).

> Maintainers: see the [intake checklist](maintainers/intake.md) and [release preparation](maintainers/releases.md).

## Describe an existing save after testing it

On the game's page, choose **Tested this save? Add progress details** under the exact save you downloaded. The report form fills in the game and save ID. Choose your device, explain whether it loaded, and describe the progress you observed. Include firmware/menu details you know and optional evidence. You do not need to re-upload the file. After review, a maintainer updates the existing description and links your report. Testing on a flashcart does not count as testing on Analogue 3D.

[![Analogue3DSaves — shared progress for Analogue 3D](web/assets/archive-hero.png)](https://grayhex.github.io/Analogue3DSaves/)

# Analogue3DSaves

**Find a save. Play. Share your progress.**

A community archive for players of Analogue 3D. Discover completed games, unlocked characters and a head start on your next session. Every save credits its source and shows what you need to use it.

**[Browse the archive →](https://grayhex.github.io/Analogue3DSaves/)** &nbsp; · &nbsp; **[Contribute your save ↗](https://github.com/grayhex/Analogue3DSaves/issues/new?title=Save+submission+%E2%80%94+&body=%23%23+Your+save%0A%0AGame+and+region%3A%0ASave+type+%28Memory+%2F+Controller+Pak+%2F+cartridge+save%29%3A%0AProgress+and+unlocks%3A%0AName+to+credit%3A%0A3DOS+version+and+game-folder+ID%2C+if+known%3A%0AHave+you+restored+it+on+Analogue+3D%3F+What+did+you+check%3F%0A%0A%23%23+Original+file%0A%0AAttach+a+ZIP+with+your+original+save+here.+Keep+the+complete+Memory+PNG+or+controller_pak.img+intact.%0A%0A%23%23+Permission%0A%0A-+%5B+%5D+I+allow+Analogue3DSaves+to+host+and+prepare+this+save+with+credit+to+its+author%2C+and+I+have+the+right+to+grant+this+permission.%0A%0ASource+links+or+other+notes%3A%0A)**

<!-- catalog-stats:start -->
**23 games · 23 saves · 13 SD-card saves · 10 hardware-assisted saves**

Console testing is pending for all current saves. Progress descriptions come from their source authors.
<!-- catalog-stats:end -->

## Download a save

1. **Find your game** in the [archive](https://grayhex.github.io/Analogue3DSaves/). Check its region, progress and compatibility notes.
2. **Select Download Save.** Your browser handles preparation. If the source needs a manual download, get the linked original and select it on the site. Your file stays on your device.
3. **Back up your current progress**, then follow the save's installation steps.

The labels help you choose a save that fits your setup.

| Label | What you need |
| --- | --- |
| **Ready to copy** | Copy the downloaded file to the matching SD-card folder. |
| **Prepare in browser** | The site prepares the original archive for you. |
| **Hardware required** | A SummerCart64 or compatible cartridge programmer. |
| **Experimental** | Read the notes before trying it. Compatibility assumptions still need investigation. |

For a **Controller Pak**, copy the prepared `controller_pak.img` into your game's existing folder under `Library/N64/Games/` on the SD card. Match the eight-digit game-folder ID shown in the save's details. This replaces the whole virtual pak, so keep a backup.

For an **original Memory**, copy the complete PNG into the matching existing folder under `Memories/N64/`. Keep its filename and match the listed cartridge revision and 3DOS version.

Cartridge saves need equipment before they can be captured as original Memories. Each download panel explains the requirements. **[Installation guide →](https://grayhex.github.io/Analogue3DSaves/guide.html)**

## Share your progress

Finished a game? Unlocked the roster? Your save could make someone's next session.

1. Copy your original Memory PNG or `controller_pak.img` from the SD card and put it in a **ZIP**.
2. Open **[Contribute Your Save](https://github.com/grayhex/Analogue3DSaves/issues/new?title=Save+submission+%E2%80%94+&body=%23%23+Your+save%0A%0AGame+and+region%3A%0ASave+type+%28Memory+%2F+Controller+Pak+%2F+cartridge+save%29%3A%0AProgress+and+unlocks%3A%0AName+to+credit%3A%0A3DOS+version+and+game-folder+ID%2C+if+known%3A%0AHave+you+restored+it+on+Analogue+3D%3F+What+did+you+check%3F%0A%0A%23%23+Original+file%0A%0AAttach+a+ZIP+with+your+original+save+here.+Keep+the+complete+Memory+PNG+or+controller_pak.img+intact.%0A%0A%23%23+Permission%0A%0A-+%5B+%5D+I+allow+Analogue3DSaves+to+host+and+prepare+this+save+with+credit+to+its+author%2C+and+I+have+the+right+to+grant+this+permission.%0A%0ASource+links+or+other+notes%3A%0A)**, attach the ZIP and tell us what it unlocks.
3. A maintainer checks the file, credits you and adds it to the archive.

The form uses a free GitHub account. You can share without installing Git, using Python or editing JSON. Share files you created or have permission to distribute, and remove personal information through the game first. [More about contributing](CONTRIBUTING.md).

## Built by the community

Original authors and archives retain credit for their saves. Historical files stay at their source until redistribution permission is established. The site prepares those files locally and verifies them against the catalog. A format check and a documented console test are shown separately.

An independent community project, designed for future integration with [A3D Manager](https://github.com/TheLeggett/A3D-Manager) and [Analogue3DDesktop](https://github.com/auntiepickle/Analogue3DDesktop). [Credits](https://grayhex.github.io/Analogue3DSaves/credits.html) · [Report a problem](https://github.com/grayhex/Analogue3DSaves/issues/new).

For archive maintainers, [development, conversion, validation and publishing documentation](docs/maintainers/README.md) lives separately. The versioned [catalog.json](catalog.json) and save layout remain the integration source of truth.

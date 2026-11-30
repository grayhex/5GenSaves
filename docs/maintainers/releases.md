# Prepare ready downloads

Players never select source files or run conversion tools. Maintainers normalize privately, establish permission, validate the canonical file, then commit device packages.

A project-hosted package must be `distribution.mode=bundled`, have permission evidence, and pass structural checks. Existing source-hosted prepared RAW files use separate audited external-link declarations; [historical archive](historical-archive.md). Experimental, incompatible and unverified files cannot have ready packages. Download availability is independent of console testing: an original Memory can be offered with its restore test explicitly pending.

```sh
python scripts/catalog.py
python scripts/prepare_release.py --id SAVE_ID --device analogue3d-memory --game-folder 'Verified Title 01234567'
python scripts/prepare_release.py --id SAVE_ID --device analogue3d-controller-pak --game-folder 'Verified Title 01234567'
python scripts/prepare_release.py --id SAVE_ID --device summercart64 --rom-basename 'Matching Game (USA)'
python scripts/prepare_release.py --id SAVE_ID --device everdrive64 --rom-basename 'Matching Game (USA)'
python scripts/prepare_bundles.py
python scripts/catalog.py
npm run build -- --update-readme
```

Use only applicable commands: Memories have a gold target; native Controller Paks can have blue, green and purple targets; cartridge saves have green SummerCart64 and purple EverDrive targets. A Memory is never treated as an extracted cartridge save. For a green Pak package the ROM basename is unnecessary.

`data/downloads.json` records prepared exports for each stable save ID. The generator attaches them to `saves[].downloads`. Each ZIP has a fixed timestamp, a single prescribed member and SHA-256. Validation checks package hash, uncompressed size, exact member path and canonical payload hash; it rejects extra members and incorrect installation text. Prebuilt packages remain committed and checked in CI rather than being silently regenerated with a different compression library.

## Analogue 3D directories

- Memory ZIP: `Memories/N64/<verified title and ID>/<original timestamp filename>.png`; extract to SD root. Preserve the complete original PNG byte for byte.
- Virtual Pak ZIP: `Library/N64/Games/<verified title and ID>/controller_pak.img`; extract into the SD card's **System** folder. Verify the existing game folder first. This replaces the whole Pak, not one note.

The latter distinction matters: some utility documentation describes paths relative to System. Packaging a bare Library at SD root is not equivalent to the System/Library path. The exact destination title must be confirmed, not guessed solely from a game database.

References: [A3D Manager cartridge paths](https://github.com/TheLeggett/A3D-Manager/blob/e95fb8a2a9444553b53f34730c90c904240f655c/docs/CARTRIDGE_MANAGEMENT.md), [Analogue3DUtility Memory path](https://github.com/auntiepickle/Analogue3DUtility/blob/main/analogue3d/savestates.py).

## Shared flashcart player downloads

`prepare_bundles.py` prepares `flashcarts.zip` for approved bundled saves with both flashcart exports. `data/bundles.json` declares each shared package; the generator attaches it as optional `saves[].flashcart_bundle` without changing the existing device exports. The two ZIP members contain exactly the canonical bytes, under `SummerCart64/<SC64 member>` and `EverDrive64/<ED64 member>`. Both paths, every payload byte, ZIP hash/size and the device-specific copy instructions are validated. The player opens only the folder for their device. Individual exports remain available to integration clients.

The storefront combines verified identical external MPKs into one direct-download button as well. External cartridge exports often contain identical bytes but different extensions (`.sav` versus `.eep`, `.srm` or `.fla`): one player button opens a device choice and serves the existing correct filename. External files are not silently repackaged or mirrored. Payloads that differ retain separate buttons.

Prepared ZIPs are committed by the maintainer in the save's existing directory and included in Pages automatically. Contributors do not upload these generated packages manually; **Share Your Memory** accepts their untouched source ZIP and the maintainer handles preparation and the PR.

## SummerCart64 / N64FlashcartMenu V0.3.10

Reviewed against the latest release found on 2026-11-29, [V0.3.10](https://github.com/n64brew/N64FlashcartMenu/tree/V0.3.10), released 2026-11-27. These are source-code checks, not hardware tests.

- [cart_load.c](https://github.com/n64brew/N64FlashcartMenu/blob/V0.3.10/src/menu/cart_load.c) replaces the game extension with `.sav` and inserts a sibling `saves` subdirectory when **Use Saves Folder** is enabled. [settings.c](https://github.com/n64brew/N64FlashcartMenu/blob/V0.3.10/src/menu/settings.c) enables it by default; [cart_load.h](https://github.com/n64brew/N64FlashcartMenu/blob/V0.3.10/src/menu/cart_load.h) defines the directory name. It is not necessarily `/saves` at SD root.
- A cartridge package contains `saves/<game basename>.sav` in native big-endian order, exact EEPROM 512/2048, SRAM 32768 or FlashRAM 131072 bytes. Extract into the directory containing the matching legally owned game. Names must match even when the extension of the game is `.n64` or `.v64`. With the setting disabled, move the SAV beside the game.
- The menu's [Controller Pak manager](https://github.com/n64brew/N64FlashcartMenu/blob/V0.3.10/src/menu/views/cpakfs_manager.c) uses `sd:/cpak_saves`, and instructs players to open `.mpk` or `.pak` in the file browser to restore a dump. Our green Pak export is one complete 32 KiB `.mpk` under `cpak_saves/`.
- Restoration writes to a **physical Controller Pak**. SummerCart64 does not emulate one, and this download is not an Analogue Virtual Pak installation.

Do not assume every alternative SummerCart64 menu uses these paths. New menu profiles need separate reviewed installation instructions. The archive currently targets N64FlashcartMenu V0.3.10 only.

## EverDrive 64

See the [format and OS research](everdrive64.md). Bundled EverDrive ZIPs target `ED64/gamedata/<game basename>.<eep|srm|fla|mpk>`. The file remains in canonical native byte order; the legacy swap16 profile must not be applied to modern exports. External archive links deliver the same prepared RAW file directly and show copy instructions rather than ZIP extraction steps.

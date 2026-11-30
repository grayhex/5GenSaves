"""Deterministic, permission-gated device packages, prepared by maintainers."""

import hashlib
import io
from pathlib import PurePosixPath
import zipfile

TARGETS = {
    "analogue3d-memory": {"memories"},
    "analogue3d-controller-pak": {"controller-pak"},
    "summercart64": {"controller-pak", "cartridge-save"},
    "everdrive64": {"controller-pak", "cartridge-save"},
}
MENU_VERSION = "V0.3.10"
MENU_SOURCE = "https://github.com/n64brew/N64FlashcartMenu/tree/V0.3.10"


def digest(data):
    return hashlib.sha256(data).hexdigest()


def package_spec(save, device, *, game_folder=None, rom_basename=None):
    if device not in TARGETS or save["type"] not in TARGETS[device]:
        raise ValueError("device and save medium are incompatible")
    if (
        save["distribution"]["mode"] != "bundled"
        or save["distribution"]["permission"] == "not-established"
        or not save["distribution"]["evidence_url"]
    ):
        raise ValueError("ready packages require bundled files and permission evidence")
    if (
        save["compatibility"]["status"] in ("incompatible", "unverified")
        or save["installation"]["category"] == "experimental"
    ):
        raise ValueError("experimental or unvalidated saves cannot be ready packages")

    def component(value):
        if not value or value in (".", "..") or any(c in value for c in "/\\\x00"):
            raise ValueError("unsafe or missing destination name")
        return value

    kind = save["type"]
    menu = None
    if device.startswith("analogue3d"):
        component(game_folder)
        if not game_folder.endswith(" " + save["cartridge_id"]):
            raise ValueError("Analogue destination folder must match cartridge ID")
        if kind == "memories":
            member = f"Memories/N64/{game_folder}/{PurePosixPath(save['artifact']['path']).name}"
            steps = [
                "Back up your SD card, then turn off your Analogue 3D.",
                "Extract this ZIP to the root of your Analogue 3D SD card, keeping its folders.",
                f"Use the USA cartridge with ID {save['cartridge_id']}. Open Memories and restore this capture.",
            ]
        else:
            member = f"Library/N64/Games/{game_folder}/controller_pak.img"
            steps = [
                "Back up your existing Virtual Controller Pak and turn off the console.",
                "Extract this ZIP into the SD card’s System folder, keeping its Library folders.",
                f"Check that the existing game folder ends in {save['cartridge_id']}; replace only its controller_pak.img. Enable the Virtual Controller Pak for this game.",
            ]
    elif device == "everdrive64":
        component(rom_basename)
        extension = (
            "mpk"
            if kind == "controller-pak"
            else {
                "eeprom-4k": "eep",
                "eeprom-16k": "eep",
                "sram": "srm",
                "flashram": "fla",
            }[save["memory_type"]]
        )
        member = f"ED64/gamedata/{rom_basename}.{extension}"
        steps = [
            "Back up your existing save and Controller Pak. Return to the EverDrive menu before powering off.",
            "Extract this ZIP to the SD card root. ED64/gamedata is used by X5/X7 OS 3.07–3.11; older menus may use ED64/save.",
            "Open the MPK in the file browser and copy it to a physical Controller Pak; this replaces the whole Pak."
            if kind == "controller-pak"
            else "Match the save basename to your USA game filename. Start the game; on X5, reset back to the menu after playing before powering off.",
        ]
        menu = "EverDrive 64 X5/X7 OS 3.11"
    elif kind == "controller-pak":
        member = f"cpak_saves/{save['id']}.mpk"
        steps = [
            "Back up the physical Controller Pak you want to replace.",
            "Extract this ZIP to your SummerCart64 SD card. In N64FlashcartMenu, browse cpak_saves and open the MPK file.",
            "Restore the dump to a physical Controller Pak connected to your controller. This replaces the whole Pak; SummerCart64 does not emulate a Controller Pak.",
        ]
        menu = MENU_VERSION
    else:
        component(rom_basename)
        member = f"saves/{rom_basename}.sav"
        steps = [
            "Back up your existing save and switch the console off.",
            "Extract this ZIP into the folder containing your matching USA game file. Keep Use Saves Folder enabled in N64FlashcartMenu (the default).",
            f"The game filename must be {rom_basename}.z64 (or .n64/.v64). If yours has another name, rename the SAV to match it. With Use Saves Folder off, put the SAV beside the game instead.",
        ]
        menu = MENU_VERSION
    return {
        "device": device,
        "media": kind,
        "member": member,
        "steps": steps,
        "menu_version": menu,
        "menu_source": (
            "https://krikzz.com/pub/support/everdrive-64/x-series/OS/changelist.txt"
            if device == "everdrive64"
            else MENU_SOURCE
        )
        if menu
        else None,
    }


def zip_bytes(member, data):
    stream = io.BytesIO()
    with zipfile.ZipFile(
        stream, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9
    ) as archive:
        entry = zipfile.ZipInfo(member, date_time=(1980, 1, 1, 0, 0, 0))
        entry.compress_type = zipfile.ZIP_DEFLATED
        entry.external_attr = 0o100644 << 16
        archive.writestr(entry, data)
    return stream.getvalue()


def validate_download(save, download, root, safe_path):
    spec = package_spec(
        save,
        download["device"],
        game_folder=download.get("game_folder"),
        rom_basename=download.get("rom_basename"),
    )
    for field in ("device", "media", "member", "steps", "menu_version", "menu_source"):
        if download[field] != spec[field]:
            raise ValueError(
                "package installation metadata disagrees with verified device profile"
            )
    expected = (
        f"{PurePosixPath(save['artifact']['path']).parent}/{download['device']}.zip"
    )
    if download["path"] != expected:
        raise ValueError("download is outside its save directory")
    data = safe_path(root, download["path"]).read_bytes()
    if digest(data) != download["sha256"] or len(data) != download["size_bytes"]:
        raise ValueError("download package hash or size mismatch")
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        if archive.namelist() != [spec["member"]]:
            raise ValueError("unexpected ZIP members")
        info = archive.infolist()[0]
        if info.file_size != save["artifact"]["size_bytes"]:
            raise ValueError("ZIP payload size mismatch")
        if digest(archive.read(info)) != save["artifact"]["sha256"]:
            raise ValueError("ZIP payload differs from canonical save")

"""Verified links to prepared files on the source archive; no save mirroring."""

from urllib.parse import quote

from releases import TARGETS
from pak import inspect_pak, sha256

REPOSITORY = "heyjonanderson/N64GameSaves"
COMMIT = "5356501d464ca33016aede05386f153e6bc7cc9c"
BASE = f"https://raw.githubusercontent.com/{REPOSITORY}/{COMMIT}/"
ED_MANUAL = "https://krikzz.com/pub/support/everdrive-64/x-series/OS/changelist.txt"
ED_EXTENSIONS = {
    "eeprom-4k": "eep",
    "eeprom-16k": "eep",
    "sram": "srm",
    "flashram": "fla",
}


def component(value):
    if not value or value in (".", "..") or any(c in value for c in "/\\\x00"):
        raise ValueError("unsafe or missing destination name")
    return value


def external_spec(save, device, *, rom_basename, game_folder=None):
    if (
        device not in TARGETS
        or save["type"] not in TARGETS[device]
        or device == "analogue3d-memory"
    ):
        raise ValueError("device and external save medium are incompatible")
    if (
        save["distribution"]["mode"] != "external"
        or save["compatibility"]["status"] in ("incompatible", "unverified")
        or save["installation"]["category"] == "experimental"
    ):
        raise ValueError("external links require a validated external save")
    component(rom_basename)
    kind = save["type"]
    menu_version = None
    menu_source = None
    if device == "analogue3d-controller-pak":
        component(game_folder)
        if not game_folder.endswith(" " + save["cartridge_id"]):
            raise ValueError("Analogue folder does not match cartridge ID")
        filename = "controller_pak.img"
        destination = f"Library/N64/Games/{game_folder}/{filename}"
        upstream = "saves/analogue3d/" + destination
        steps = [
            "Back up your current Virtual Controller Pak and turn off the console.",
            f"On your SD card, find the existing Library → N64 → Games → {game_folder} folder (check inside System if needed). Copy the downloaded controller_pak.img into it.",
            "This replaces the whole Pak. Enable the Virtual Controller Pak for this game before playing.",
        ]
    elif kind == "controller-pak":
        filename = rom_basename + ".mpk"
        upstream = "saves/controller-pak/" + filename
        if device == "everdrive64":
            destination = "ED64/gamedata/" + filename
            menu_version = "EverDrive 64 X5/X7 OS 3.11"
            menu_source = ED_MANUAL
            steps = [
                "Back up the physical Controller Pak you want to replace.",
                f"Copy {filename} to ED64/gamedata on the SD card. In the EverDrive file browser, open the MPK file.",
                "Use the Controller Pak file menu to copy the dump to a physical Controller Pak. This replaces the whole Pak; EverDrive does not emulate one.",
            ]
        else:
            destination = "cpak_saves/" + filename
            menu_version = "N64FlashcartMenu V0.3.10"
            menu_source = "https://github.com/n64brew/N64FlashcartMenu/tree/V0.3.10"
            steps = [
                "Back up the physical Controller Pak you want to replace.",
                f"Copy {filename} into cpak_saves on your SummerCart64 SD card. Browse to the MPK in N64FlashcartMenu and open it.",
                "Restore the dump to a physical Controller Pak connected to your controller. This replaces the whole Pak; SummerCart64 does not emulate one.",
            ]
    elif device == "everdrive64":
        filename = rom_basename + "." + ED_EXTENSIONS[save["memory_type"]]
        destination = "ED64/gamedata/" + filename
        upstream = "saves/everdrive/" + filename
        menu_version = "EverDrive 64 X5/X7 OS 3.11"
        menu_source = ED_MANUAL
        steps = [
            "Back up your current save. Return to the EverDrive menu first so the previous session is saved to SD, then power off.",
            f"Copy {filename} into ED64/gamedata. This path applies to X5/X7 OS 3.07–3.11; older menus may use ED64/save.",
            "The save filename must match your USA game filename, except for its extension. Start the matching game. On X5, reset back to the menu after playing before powering off.",
        ]
    else:
        filename = rom_basename + ".sav"
        destination = "saves/" + filename
        upstream = "saves/summercart64/" + filename
        menu_version = "N64FlashcartMenu V0.3.10"
        menu_source = "https://github.com/n64brew/N64FlashcartMenu/tree/V0.3.10"
        steps = [
            "Back up your current save and power off the console.",
            f"Copy {filename} into the saves folder beside your matching USA game. Keep Use Saves Folder enabled in N64FlashcartMenu (the default).",
            "The save filename must match your game filename, except for .sav. With Use Saves Folder off, put the SAV beside the game instead.",
        ]
    return {
        "delivery": "external",
        "device": device,
        "media": kind,
        "format": "raw",
        "filename": filename,
        "destination": destination,
        "url": BASE + quote(upstream, safe="/"),
        "steps": steps,
        "menu_version": menu_version,
        "menu_source": menu_source,
        "rom_basename": rom_basename,
        **({"game_folder": game_folder} if game_folder else {}),
    }


def note_identity(inspection):
    return sorted(
        (n["game_code"], n["company_code"], n["pages"], n["payload_sha256"])
        for n in inspection["notes"]
    )


def equivalent_paks(canonical, prepared):
    """Allow PFS reallocation only; preserve note bytes, names and duplicates."""
    original = inspect_pak(canonical)
    inspection = inspect_pak(prepared)
    if (
        note_identity(original) != note_identity(inspection)
        or original["used_pages"] != inspection["used_pages"]
    ):
        raise ValueError("prepared image changes a game note")

    def entries(data, report):
        # Directory indices and the first-page pointer are filesystem layout,
        # while every other entry byte (including name/extension) is retained.
        records = []
        for note in report["notes"]:
            start = 0x300 + note["slot"] * 32
            entry = data[start : start + 32]
            records.append(
                entry[:6] + entry[8:] + bytes.fromhex(note["payload_sha256"])
            )
        return b"".join(sorted(records))

    source_entries = entries(canonical, original)
    if source_entries != entries(prepared, inspection):
        raise ValueError("prepared image changes note directory metadata")
    return inspection, sha256(source_entries)


def validate_external(save, download, historical):
    if not historical or historical["normalization"]["status"] != "validated":
        raise ValueError(
            "external download requires a strictly normalized historical source"
        )
    if (
        historical["curator_review"]["status"] == "revision mismatch"
        or "byte order is assumed" in historical["curator_review"]["notes"]
    ):
        raise ValueError("unresolved compatibility warning cannot have a download")
    if (historical["region"], historical["cartridge_id"], historical["type"]) != (
        save["region"],
        save["cartridge_id"],
        save["type"],
    ):
        raise ValueError(
            "external download identity differs from its historical source"
        )
    spec = external_spec(
        save,
        download["device"],
        rom_basename=download["rom_basename"],
        game_folder=download.get("game_folder"),
    )
    if any(download.get(k) != v for k, v in spec.items()):
        raise ValueError(
            "external download disagrees with reviewed device profile or pinned URL"
        )
    verification = download["verification"]
    if (
        verification["canonical_sha256"] != save["artifact"]["sha256"]
        or verification["canonical_sha256"] != historical["normalization"]["sha256"]
    ):
        raise ValueError("external download refers to a different canonical save")
    if (
        download["size_bytes"] != save["artifact"]["size_bytes"]
        or download["size_bytes"] != historical["normalization"]["size_bytes"]
    ):
        raise ValueError("external download size differs from validated media")
    if verification["method"] == "byte-identical":
        if (
            download["sha256"] != verification["canonical_sha256"]
            or "inspection" in verification
        ):
            raise ValueError("external byte identity is not established")
    elif verification["method"] == "controller-pak-notes":
        if save["type"] != "controller-pak" or "inspection" not in verification:
            raise ValueError(
                "note equivalence applies only to inspected Controller Paks"
            )
        if not verification.get("directory_sha256"):
            raise ValueError(
                "Controller Pak reallocation requires a directory comparison receipt"
            )
        if (
            note_identity(verification["inspection"])
            != note_identity(save["inspection"])
            or note_identity(verification["inspection"])
            != note_identity(historical["normalization"]["inspection"])
            or verification["inspection"]["used_pages"]
            != save["inspection"]["used_pages"]
        ):
            raise ValueError("prepared Controller Pak changes canonical game notes")
    else:
        raise ValueError("unknown external verification method")
    if "path" in download or "member" in download:
        raise ValueError("external file links cannot masquerade as local ZIP packages")

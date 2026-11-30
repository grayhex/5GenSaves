"""One player download for identical flashcart payloads, retaining device exports."""

import io
from pathlib import PurePosixPath
import zipfile

from pak import sha256
from releases import package_spec

PREFIXES = {"summercart64": "SummerCart64", "everdrive64": "EverDrive64"}


def bundle_spec(save):
    targets = {d["device"]: d for d in save["downloads"] if d["device"] in PREFIXES}
    if set(targets) != set(PREFIXES) or any(
        d.get("delivery") == "external" for d in targets.values()
    ):
        raise ValueError("shared ZIP requires both approved bundled flashcart exports")
    members, steps = {}, {}
    for device, prefix in PREFIXES.items():
        target = targets[device]
        spec = package_spec(save, device, rom_basename=target.get("rom_basename"))
        members[device] = prefix + "/" + spec["member"]
        steps[device] = list(spec["steps"])
        if device == "summercart64" and save["type"] == "cartridge-save":
            steps[device][1] = (
                "Open SummerCart64 inside the downloaded ZIP. Copy its contents into the folder containing your matching game file, keeping Use Saves Folder enabled (the default)."
            )
        else:
            steps[device][1] = (
                f"Open {prefix} inside the downloaded ZIP. Copy its contents to your device's SD card root."
            )
            if device == "everdrive64":
                steps[device][1] += (
                    " ED64/gamedata is for X5/X7 OS 3.07–3.11; older menus may use ED64/save."
                )
        steps[device].append(
            "Use only your device's folder; the save data in both folders is identical."
        )
    return {"members": members, "steps": steps}


def bundle_bytes(members, payload):
    stream = io.BytesIO()
    with zipfile.ZipFile(
        stream, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9
    ) as archive:
        for member in members.values():
            info = zipfile.ZipInfo(member, date_time=(1980, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o100644 << 16
            archive.writestr(info, payload)
    return stream.getvalue()


def validate_bundle(save, record, root, safe_path):
    spec = bundle_spec(save)
    if record["members"] != spec["members"] or record["steps"] != spec["steps"]:
        raise ValueError(
            "shared ZIP installation metadata differs from device profiles"
        )
    expected = str(PurePosixPath(save["artifact"]["path"]).parent / "flashcarts.zip")
    if record["path"] != expected:
        raise ValueError("shared ZIP is outside its save directory")
    payload = safe_path(root, save["artifact"]["path"]).read_bytes()
    data = safe_path(root, record["path"]).read_bytes()
    if len(data) != record["size_bytes"] or sha256(data) != record["sha256"]:
        raise ValueError("shared ZIP hash or size mismatch")
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        if archive.namelist() != list(spec["members"].values()):
            raise ValueError("shared ZIP has unexpected members")
        for member in archive.infolist():
            if member.file_size != len(payload) or archive.read(member) != payload:
                raise ValueError("shared ZIP changes the canonical save")

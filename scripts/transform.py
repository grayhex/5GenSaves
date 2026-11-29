"""Apply the explicit conversion recipe shared by the catalog and CLI."""

import io
import zipfile

from cartridge import normalize
from pak import convert


def transform(item, data):
    options = item["conversion"]
    if "archive_member" in options:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            matches = [
                x for x in archive.infolist() if x.filename == options["archive_member"]
            ]
            if len(matches) != 1 or matches[0].file_size > 1024 * 1024:
                raise ValueError("archive member is missing, ambiguous or too large")
            data = archive.read(matches[0])
    if item["type"] == "controller-pak":
        return convert(
            data,
            item["source"]["format"],
            options.get("bank"),
            options["repair_dex_checksums"],
            options["pad_free_pages"],
        )
    if item["type"] == "cartridge-save":
        return normalize(
            data,
            item["memory_type"],
            item["source"]["format"],
            padding_byte=options.get("padding_byte"),
            note_slot=options.get("note_slot"),
            wii_member=options.get("wii_member"),
        )
    return data

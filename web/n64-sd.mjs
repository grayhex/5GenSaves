import { unzipSync } from "fflate";
import { digest } from "./integrity.mjs";
import { readyDownloads, downloadUrl } from "./model.mjs";
const MAX = 32 * 1024 * 1024;
export async function loadN64Download(
  save,
  download,
  base,
  { fetcher = fetch, signal } = {},
) {
  if (!readyDownloads(save).includes(download))
    throw new Error("This download is not available for installation.");
  const response = await fetcher(downloadUrl(download, base), {
    credentials: "omit",
    signal,
  });
  if (!response.ok)
    throw new Error("The save could not be downloaded. Please retry.");
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (
    bytes.length > MAX ||
    bytes.length !== download.size_bytes ||
    (await digest(bytes)) !== download.sha256
  )
    throw new Error("Save integrity check failed. Nothing was installed.");
  let raw = bytes;
  if (download.delivery !== "external") {
    const files = unzipSync(bytes, {
      filter: (file) => {
        if (file.originalSize > MAX)
          throw new Error("Save package is too large.");
        return true;
      },
    });
    const names = Object.keys(files);
    if (names.length !== 1 || names[0] !== download.member)
      throw new Error("Unexpected save package contents.");
    raw = files[download.member];
    if (
      raw.length !== save.artifact.size_bytes ||
      (await digest(raw)) !== save.artifact.sha256
    )
      throw new Error("Packaged save differs from its catalog record.");
  }
  if (save.type === "controller-pak" && raw.length !== 32768)
    throw new Error("Invalid Controller Pak size.");
  if (
    save.type === "cartridge-save" &&
    !(
      { "eeprom-4k": 512, "eeprom-16k": 2048, sram: 32768, flashram: 131072 }[
        save.memory_type
      ] === raw.length
    )
  )
    throw new Error("Cartridge save size does not match its memory type.");
  if (
    save.type === "memories" &&
    (raw[0] !== 137 || raw[1] !== 80 || raw[2] !== 78 || raw[3] !== 71)
  )
    throw new Error("The original Memory PNG is missing.");
  return { bytes: raw, sha256: await digest(raw) };
}
async function directory(root, parts) {
  try {
    let dir = root;
    for (const part of parts) dir = await dir.getDirectoryHandle(part);
    return dir;
  } catch (e) {
    if (e.name === "NotFoundError") return null;
    throw e;
  }
}
export async function analoguePakDestination(root, save) {
  const matches = [];
  for (const prefix of ["System/Library/N64/Games", "Library/N64/Games"]) {
    const dir = await directory(root, prefix.split("/"));
    if (!dir) continue;
    for await (const handle of dir.values())
      if (
        handle.kind === "directory" &&
        handle.name
          .toLowerCase()
          .endsWith(" " + save.cartridge_id.toLowerCase())
      )
        matches.push(`${prefix}/${handle.name}/controller_pak.img`);
  }
  if (matches.length !== 1)
    throw new Error(
      matches.length
        ? "Several folders match this cartridge. Resolve the duplicate before installing."
        : "No matching Analogue 3D game folder found. Select the SD card root and run this exact cartridge once on the console first.",
    );
  return matches[0];
}
export async function findRoms(root, { limit = 6000, maxDepth = 8 } = {}) {
  let visited = 0;
  const result = [],
    skip = new Set([
      "system",
      "memories",
      "ed64",
      "saves",
      "cpak_saves",
      "5gensaves-backups",
      "analogue3dsaves-backups",
    ]);
  async function walk(dir, prefix, depth) {
    for await (const entry of dir.values()) {
      if (++visited > limit)
        throw new Error(
          "Too many files to choose a game safely. Use the ZIP download or a smaller game folder.",
        );
      const path = prefix + entry.name;
      if (entry.kind === "file" && /\.(z64|n64|v64)$/i.test(entry.name))
        result.push({ path, basename: entry.name.replace(/\.[^.]+$/, "") });
      else if (
        entry.kind === "directory" &&
        !skip.has(entry.name.toLowerCase()) &&
        depth < maxDepth
      )
        await walk(entry, path + "/", depth + 1);
    }
  }
  await walk(root, "", 0);
  return result.sort((a, b) => a.path.localeCompare(b.path));
}
export function flashcartDestination(
  save,
  download,
  rom,
  { useSavesFolder = true, legacyEverDrive = false } = {},
) {
  const original = download.destination || download.member;
  if (save.type === "controller-pak")
    return download.device === "everdrive64"
      ? `${legacyEverDrive ? "ED64/save" : "ED64/gamedata"}/${original.split("/").pop()}`
      : original;
  if (!rom || !/\.(z64|n64|v64)$/i.test(rom.path))
    throw new Error("Choose your matching USA game file first.");
  const name = rom.path
    .split("/")
    .pop()
    .replace(/\.[^.]+$/, "");
  if (download.device === "everdrive64")
    return `${legacyEverDrive ? "ED64/save" : "ED64/gamedata"}/${name}.${original.split(".").pop()}`;
  const parent = rom.path.slice(0, rom.path.lastIndexOf("/") + 1);
  return `${parent}${useSavesFolder ? "saves/" : ""}${name}.sav`;
}
export async function n64Destination(root, save, download, options = {}) {
  if (download.device === "analogue3d-controller-pak")
    return analoguePakDestination(root, save);
  if (download.device === "analogue3d-memory") {
    const path = download.destination || download.member;
    if (!path?.startsWith("Memories/N64/") || !path.endsWith(".png"))
      throw new Error("No verified native Memory destination.");
    if (!(await directory(root, ["System"])))
      throw new Error("Select an Analogue 3D SD card root containing System.");
    return path;
  }
  return flashcartDestination(save, download, options.rom, options);
}

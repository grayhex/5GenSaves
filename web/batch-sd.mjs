import { findRoms, loadN64Download, n64Destination } from "./n64-sd.mjs";
import {
  installable,
  loadCard,
  plannedCards,
  PS1_PROFILES,
} from "./ps1-model.mjs";
import { readyDownloads } from "./model.mjs";
import { prepareFiles } from "./sd-files.mjs";

export async function prepareBatch(
  root,
  selections,
  { base, options = {}, chooseRom, load = (fn) => fn(), signal } = {},
) {
  if (
    ["memorycards", "ps1", "ps2", "system", "ed64", "saves"].includes(
      root.name.toLowerCase(),
    )
  )
    throw new Error("Select the SD card root, not a device folder.");
  const pending = [];
  const errors = [];
  const skipped = [];
  const usedChannels = new Set();
  let roms;
  for (const selection of selections) {
    if (signal?.aborted) throw new DOMException("Cancelled", "AbortError");
    const { save, device, channel, key, title } = selection;
    try {
      if (!save) throw new Error("This save is no longer in the catalog.");
      if (Object.hasOwn(PS1_PROFILES, device)) {
        if (!installable(save))
          throw new Error(
            "This memory card cannot be installed automatically.",
          );
        let plan;
        for (let offset = 0; offset < 8; offset++) {
          const first = ((channel - 1 + offset) % 8) + 1;
          const candidate = plannedCards([save], device, first);
          if (
            candidate.every(({ path }) => !usedChannels.has(path.toLowerCase()))
          ) {
            plan = candidate;
            break;
          }
        }
        if (!plan)
          throw new Error(
            "All eight queued channels for this GameID are taken.",
          );
        const bytes = await load(
          (file) => loadCard(save, { signal, file }),
          selection,
        );
        for (const { path } of plan) {
          usedChannels.add(path.toLowerCase());
          pending.push({ path, bytes, sha256: save.source.sha256, key, title });
        }
      } else {
        const target = readyDownloads(save).find(
          (item) => item.device === device,
        );
        if (!target)
          throw new Error("This device download is no longer available.");
        let rom;
        if (save.type === "cartridge-save") {
          roms ??= await findRoms(root);
          const matches = roms.filter(
            (item) =>
              item.basename.toLowerCase() ===
              target.rom_basename?.toLowerCase(),
          );
          rom =
            matches.length === 1
              ? matches[0]
              : await chooseRom?.(selection, roms);
          if (!rom || !roms.includes(rom))
            throw new DOMException(
              "No matching game file selected.",
              "SkipError",
            );
        }
        const path = await n64Destination(root, save, target, {
          ...options,
          rom,
        });
        const payload = await load(
          (file) => loadN64Download(save, target, base, { signal, file }),
          selection,
        );
        pending.push({ path, ...payload, key, title });
      }
    } catch (error) {
      if (signal?.aborted || error.name === "AbortError") throw error;
      const item = { key, title, message: error.message };
      (error.name === "SkipError" ? skipped : errors).push(item);
    }
  }
  // Never pick a winner when two queued saves target the same file.
  const counts = new Map();
  for (const item of pending) {
    const key = item.path.toLowerCase();
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const entries = [];
  for (const item of pending) {
    if (signal?.aborted) throw new DOMException("Cancelled", "AbortError");
    if (counts.get(item.path.toLowerCase()) > 1) {
      skipped.push({
        ...item,
        message: "Two queued saves target this path. Remove one and retry.",
      });
      continue;
    }
    try {
      const prepared = await prepareFiles(root, [item]);
      entries.push(...prepared.entries);
    } catch (error) {
      errors.push({ key: item.key, title: item.title, message: error.message });
    }
  }
  return {
    root,
    entries,
    conflicts: entries.filter((item) => item.oldHash && !item.identical),
    skipped,
    errors,
  };
}

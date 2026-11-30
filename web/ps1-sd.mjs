import { installable, validateMcd } from "./ps1-model.mjs";
import { prepareFiles } from "./sd-files.mjs";
export { installPrepared } from "./sd-files.mjs";
export async function prepareInstall(root, plan, load, onProgress = () => {}) {
  if (["memorycards", "ps1", "ps2"].includes(root.name.toLowerCase()))
    throw new Error(
      "Select the SD card itself, not its MemoryCards or PS1 folder.",
    );
  const files = [];
  for (const item of plan) {
    if (!installable(item.save))
      throw new Error(
        "This source card needs review and cannot be installed automatically.",
      );
    const bytes = await load(item.save);
    validateMcd(bytes, true);
    files.push({ ...item, bytes, sha256: item.save.source.sha256 });
  }
  return prepareFiles(root, files, onProgress);
}

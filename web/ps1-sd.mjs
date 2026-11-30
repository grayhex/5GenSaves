import { digest, installable, validateMcd } from "./ps1-model.mjs";

function parts(path) {
  const values = path.split("/");
  if (values.some((p) => !p || p === "." || p === ".." || /[\\:\0]/.test(p)))
    throw new Error("Unsafe destination path.");
  return values;
}
async function parent(root, path, create = false) {
  const values = parts(path),
    name = values.pop();
  let dir = root;
  for (const part of values)
    dir = await dir.getDirectoryHandle(part, { create });
  return { dir, name };
}
async function existing(root, path) {
  try {
    const { dir, name } = await parent(root, path);
    const handle = await dir.getFileHandle(name),
      file = await handle.getFile();
    if (file.size > 8 * 1024 * 1024)
      throw new Error(
        "An existing destination is unexpectedly large. Nothing will overwrite it.",
      );
    return { handle, bytes: new Uint8Array(await file.arrayBuffer()) };
  } catch (error) {
    if (error.name === "NotFoundError") return null;
    throw error;
  }
}
async function writeVerified(root, path, bytes) {
  const { dir, name } = await parent(root, path, true),
    handle = await dir.getFileHandle(name, { create: true });
  const stream = await handle.createWritable({ mode: "exclusive" });
  try {
    await stream.write(bytes);
    await stream.close();
  } catch (error) {
    try {
      await stream.abort();
    } catch {}
    throw error;
  }
  const readback = new Uint8Array(await (await handle.getFile()).arrayBuffer());
  if ((await digest(readback)) !== (await digest(bytes)))
    throw new Error(
      "SD read-back verification failed. Keep the backup and check your card.",
    );
}
export async function prepareInstall(root, plan, load, onProgress = () => {}) {
  if (["memorycards", "ps1", "ps2"].includes(root.name.toLowerCase()))
    throw new Error(
      "Select the SD card itself, not its MemoryCards or PS1 folder.",
    );
  const prepared = [],
    paths = new Set();
  for (const [i, item] of plan.entries()) {
    if (!installable(item.save))
      throw new Error(
        "This source card needs review and cannot be installed automatically.",
      );
    parts(item.path);
    if (paths.has(item.path)) throw new Error("Duplicate install destination.");
    paths.add(item.path);
    const bytes = await load(item.save);
    validateMcd(bytes, true);
    if ((await digest(bytes)) !== item.save.source.sha256)
      throw new Error("Card changed before installation.");
    const old = await existing(root, item.path);
    const oldHash = old ? await digest(old.bytes) : null;
    prepared.push({
      ...item,
      bytes,
      oldBytes: old?.bytes || null,
      oldHash,
      identical: oldHash === item.save.source.sha256,
    });
    onProgress(i + 1, plan.length);
  }
  return {
    root,
    entries: prepared,
    conflicts: prepared.filter((p) => p.oldHash && !p.identical),
  };
}
export async function installPrepared(
  prepared,
  {
    policy = "skip",
    confirmed = false,
    session = new Date().toISOString().replace(/[^0-9TZ]/g, "") +
      "-" +
      crypto.randomUUID(),
    onProgress = () => {},
    signal,
  } = {},
) {
  if (!["skip", "replace"].includes(policy))
    throw new Error("Unknown conflict policy.");
  if (
    prepared.entries.some((p) => p.oldHash && !p.identical) &&
    policy === "replace" &&
    !confirmed
  )
    throw new Error("Confirm replacement before overwriting existing saves.");
  const result = {
    copied: 0,
    skipped: 0,
    backups: 0,
    backup_folder: `Analogue3DSaves-backups/${session}`,
  };
  try {
    for (const [i, item] of prepared.entries.entries()) {
      if (signal?.aborted)
        throw new DOMException(
          "Installation stopped after the last completed card.",
          "AbortError",
        );
      if (item.identical || (item.oldHash && policy === "skip")) {
        result.skipped++;
        continue;
      }
      const current = await existing(prepared.root, item.path),
        currentHash = current ? await digest(current.bytes) : null;
      if (currentHash !== item.oldHash)
        throw new Error(
          "A destination changed after the preview. Start again so it can be checked safely.",
        );
      if (item.oldHash) {
        const backup = `${result.backup_folder}/${item.path}`;
        if (await existing(prepared.root, backup))
          throw new Error(
            "A backup with this name already exists. Nothing was overwritten.",
          );
        await writeVerified(prepared.root, backup, item.oldBytes);
        result.backups++;
      }
      await writeVerified(prepared.root, item.path, item.bytes);
      result.copied++;
      onProgress(i + 1, prepared.entries.length);
    }
  } catch (error) {
    error.partial = result;
    throw error;
  }
  return result;
}

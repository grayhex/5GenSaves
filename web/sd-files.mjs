import { digest } from "./integrity.mjs";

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
    if (file.size > 64 * 1024 * 1024)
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
export async function prepareFiles(root, files, onProgress = () => {}) {
  const entries = [],
    paths = new Set();
  for (const [i, item] of files.entries()) {
    parts(item.path);
    const key = item.path.toLocaleLowerCase();
    if (paths.has(key)) throw new Error("Duplicate install destination.");
    paths.add(key);
    if ((await digest(item.bytes)) !== item.sha256)
      throw new Error("Save integrity check failed before writing.");
    const old = await existing(root, item.path),
      oldHash = old ? await digest(old.bytes) : null;
    entries.push({
      ...item,
      oldBytes: old?.bytes || null,
      oldHash,
      identical: oldHash === item.sha256,
    });
    onProgress(i + 1, files.length);
  }
  return {
    root,
    entries,
    conflicts: entries.filter((p) => p.oldHash && !p.identical),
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
    continueOnError = false,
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
    errors: [],
    completed: [],
    backup_folder: `5GenSaves-backups/${session}`,
  };
  try {
    for (const [i, item] of prepared.entries.entries()) {
      if (signal?.aborted)
        throw new DOMException(
          "Installation stopped after the last completed card.",
          "AbortError",
        );
      try {
        if (item.identical || (item.oldHash && policy === "skip")) {
          result.skipped++;
          if (item.identical) result.completed.push(item.path);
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
        const latest = await existing(prepared.root, item.path);
        if ((latest ? await digest(latest.bytes) : null) !== item.oldHash)
          throw new Error(
            "A destination changed while preparing its backup. Nothing replaced it.",
          );
        await writeVerified(prepared.root, item.path, item.bytes);
        result.copied++;
        result.completed.push(item.path);
        onProgress(i + 1, prepared.entries.length);
      } catch (error) {
        if (!continueOnError) throw error;
        result.errors.push({ path: item.path, message: error.message });
      }
    }
  } catch (error) {
    error.partial = result;
    throw error;
  }
  return result;
}

// Persist only catalog identities. Destination paths and bytes are planned anew
// against the selected SD root and current catalog for every installation.
export function createSdQueue(initial = [], onChange = () => {}) {
  const entries = new Map();
  const snapshot = () => [...entries.values()].map((item) => ({ ...item }));
  const key = (saveId, device) => `${device}/${saveId}`;
  function insert(saveId, device, channel) {
    if (
      typeof saveId !== "string" ||
      !/^[a-z0-9][a-z0-9._-]{0,159}$/i.test(saveId) ||
      typeof device !== "string" ||
      !/^[a-z0-9-]+$/.test(device) ||
      !Number.isInteger(channel) ||
      channel < 1 ||
      channel > 8
    )
      return false;
    const id = key(saveId, device);
    if (entries.has(id) || entries.size >= 64) return false;
    entries.set(id, { saveId, device, channel });
    return true;
  }
  if (Array.isArray(initial)) {
    for (const item of initial.slice(0, 64)) {
      if (item && typeof item === "object")
        insert(item.saveId, item.device, item.channel ?? 8);
    }
  }
  return {
    entries: snapshot,
    addToQueue(saveId, device, { channel = 8 } = {}) {
      if (!insert(saveId, device, channel)) return false;
      onChange(snapshot());
      return true;
    },
    remove(saveId, device) {
      if (entries.delete(key(saveId, device))) onChange(snapshot());
    },
  };
}

// Artificial cards and in-memory SD handles for tests; never catalog content.
export function cardFixture(marker = 1, empty = false) {
  const bytes = new Uint8Array(131072);
  bytes[0] = 77;
  bytes[1] = 67;
  for (let i = 1; i < 16; i++) {
    const off = i * 128;
    bytes[off] = 0xa0;
    bytes[off + 8] = 255;
    bytes[off + 9] = 255;
  }
  if (!empty) {
    const off = 128;
    bytes[off] = 0x51;
    bytes[off + 5] = 32;
    bytes.set(new TextEncoder().encode("BASLUS-00001TEST"), off + 10);
    bytes[8192] = 83;
    bytes[8193] = 67;
    bytes[8194] = 17;
    bytes[8195] = 1;
    bytes[8292] = marker;
  }
  for (let i = 0; i < 16; i++) {
    let sum = 0;
    for (let j = 0; j < 127; j++) sum ^= bytes[i * 128 + j];
    bytes[i * 128 + 127] = sum;
  }
  return bytes;
}
export class MemoryFile {
  constructor(bytes = new Uint8Array(), fail = false, onClose = null) {
    this.bytes = bytes.slice();
    this.fail = fail;
    this.onClose = onClose;
  }
  async getFile() {
    return new Blob([this.bytes]);
  }
  async createWritable() {
    let pending = this.bytes.slice();
    const file = this;
    return {
      async write(bytes) {
        pending = new Uint8Array(bytes).slice();
      },
      async close() {
        if (file.fail) throw new Error("Simulated backup failure");
        file.bytes = pending;
        if (file.onClose) await file.onClose();
      },
      async abort() {},
    };
  }
}
export class MemoryDirectory {
  constructor(name = "SD Card", options = {}) {
    this.name = name;
    this.entries = new Map();
    this.options = options;
  }
  async *values() {
    for (const [name, entry] of this.entries) {
      entry.name = name;
      entry.kind = entry instanceof MemoryDirectory ? "directory" : "file";
      yield entry;
    }
  }
  async getDirectoryHandle(name, { create = false } = {}) {
    if (!this.entries.has(name)) {
      if (!create) throw new DOMException("Missing", "NotFoundError");
      this.entries.set(
        name,
        new MemoryDirectory(name, {
          ...this.options,
          inBackup: this.options.inBackup || name === "5GenSaves-backups",
        }),
      );
    }
    const node = this.entries.get(name);
    if (!(node instanceof MemoryDirectory))
      throw new DOMException("Not a directory", "TypeMismatchError");
    return node;
  }
  async getFileHandle(name, { create = false } = {}) {
    if (!this.entries.has(name)) {
      if (!create) throw new DOMException("Missing", "NotFoundError");
      this.entries.set(
        name,
        new MemoryFile(
          new Uint8Array(),
          this.options.inBackup && this.options.failBackups,
          this.options.inBackup ? this.options.afterBackup : null,
        ),
      );
    }
    const node = this.entries.get(name);
    if (!(node instanceof MemoryFile))
      throw new DOMException("Not a file", "TypeMismatchError");
    return node;
  }
  async put(path, bytes) {
    const parts = path.split("/");
    const name = parts.pop();
    let dir = this;
    for (const p of parts)
      dir = await dir.getDirectoryHandle(p, { create: true });
    dir.entries.set(name, new MemoryFile(bytes));
  }
  async read(path) {
    const parts = path.split("/");
    const name = parts.pop();
    let dir = this;
    for (const p of parts) dir = await dir.getDirectoryHandle(p);
    return new Uint8Array(
      await (await (await dir.getFileHandle(name)).getFile()).arrayBuffer(),
    );
  }
}

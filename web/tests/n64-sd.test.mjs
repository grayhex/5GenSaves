import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { zipSync } from "fflate";
import { digest } from "../integrity.mjs";
import { readyDownloads } from "../model.mjs";
import {
  loadN64Download,
  analoguePakDestination,
  findRoms,
  flashcartDestination,
  n64Destination,
} from "../n64-sd.mjs";
import { prepareFiles, installPrepared } from "../sd-files.mjs";
import { MemoryDirectory } from "./fixtures/ps1.mjs";
const catalog = JSON.parse(readFileSync("catalog.json"));
test("real bundled N64 device and memory profiles keep their original payload hashes", async () => {
  const checked = new Set();
  for (const save of catalog.saves)
    for (const d of readyDownloads(save)) {
      if (d.delivery === "external") continue;
      const key =
        d.device + "/" + save.type + "/" + (save.memory_type || "pak");
      if (checked.has(key)) continue;
      checked.add(key);
      const payload = await loadN64Download(save, d, "https://example.org/", {
        fetcher: async () => new Response(readFileSync(d.path)),
      });
      assert.equal(payload.sha256, save.artifact.sha256);
      assert.equal(payload.bytes.length, save.artifact.size_bytes);
    }
  assert(checked.size >= 7);
});
test("N64 install rejects damaged packages and unapproved exports before writes", async () => {
  const save = catalog.saves.find(
      (s) => s.distribution.mode === "bundled" && s.downloads.length,
    ),
    d = readyDownloads(save)[0];
  await assert.rejects(
    loadN64Download(save, d, "https://example.org/", {
      fetcher: async () => new Response(new Uint8Array(d.size_bytes)),
    }),
    /integrity/,
  );
  await assert.rejects(
    loadN64Download(save, { ...d }, "https://example.org/"),
    /not available/,
  );
  const raw = new Uint8Array(32768),
    member = d.member;
  const bytes = zipSync({ [member]: raw, "unexpected.txt": raw });
  const wrong = { ...d, size_bytes: bytes.length, sha256: await digest(bytes) };
  const s = { ...save, downloads: [wrong] };
  await assert.rejects(
    loadN64Download(s, wrong, "https://example.org/", {
      fetcher: async () => new Response(bytes),
    }),
    /Unexpected/,
  );
});
test("Analogue SD detection uses the actual folder and exact cartridge ID, including System layouts", async () => {
  const save = { cartridge_id: "1234abcd" },
    root = new MemoryDirectory();
  await root.put(
    "System/Library/N64/Games/My game 1234abcd/controller_pak.img",
    new Uint8Array(32768),
  );
  await root.put(
    "System/Library/N64/Games/Other revision 87654321/controller_pak.img",
    new Uint8Array(32768),
  );
  assert.equal(
    await analoguePakDestination(root, save),
    "System/Library/N64/Games/My game 1234abcd/controller_pak.img",
  );
  await assert.rejects(
    analoguePakDestination(root, { cartridge_id: "00000000" }),
    /No matching/,
  );
  await root.put(
    "Library/N64/Games/My game 1234abcd/controller_pak.img",
    new Uint8Array(32768),
  );
  await assert.rejects(analoguePakDestination(root, save), /Several/);
  const legacy = new MemoryDirectory();
  await legacy.put(
    "Library/N64/Games/My game 1234abcd/controller_pak.img",
    new Uint8Array(),
  );
  assert.equal(
    await analoguePakDestination(legacy, save),
    "Library/N64/Games/My game 1234abcd/controller_pak.img",
  );
});
test("flashcart installation follows the selected game basename and menu settings without reading ROM bytes", async () => {
  const root = new MemoryDirectory();
  await root.put("Games/Racing/My custom USA name.z64", new Uint8Array());
  const file = await (
    await (await root.getDirectoryHandle("Games")).getDirectoryHandle("Racing")
  ).getFileHandle("My custom USA name.z64");
  file.getFile = async () => {
    throw new Error("ROM bytes must not be read");
  };
  const rom = (await findRoms(root))[0];
  assert.equal(rom.path, "Games/Racing/My custom USA name.z64");
  const save = { type: "cartridge-save" },
    sc = { device: "summercart64", member: "saves/original.sav" },
    ed = { device: "everdrive64", destination: "ED64/gamedata/original.eep" };
  assert.equal(
    flashcartDestination(save, sc, rom),
    "Games/Racing/saves/My custom USA name.sav",
  );
  assert.equal(
    flashcartDestination(save, sc, rom, { useSavesFolder: false }),
    "Games/Racing/My custom USA name.sav",
  );
  assert.equal(
    flashcartDestination(save, ed, rom),
    "ED64/gamedata/My custom USA name.eep",
  );
  assert.equal(
    flashcartDestination(save, ed, rom, { legacyEverDrive: true }),
    "ED64/save/My custom USA name.eep",
  );
  assert.throws(() => flashcartDestination(save, sc, null), /Choose/);
  assert.equal(
    flashcartDestination(
      { type: "controller-pak" },
      { device: "summercart64", member: "cpak_saves/original.mpk" },
    ),
    "cpak_saves/original.mpk",
  );
});
test("N64 shared SD writer requires backup confirmation and preserves whole Pak bytes", async () => {
  const root = new MemoryDirectory(),
    path = "System/Library/N64/Games/Test 1234abcd/controller_pak.img";
  const old = new Uint8Array(32768).fill(1),
    bytes = new Uint8Array(32768).fill(2);
  await root.put(path, old);
  const prepared = await prepareFiles(root, [
    { path, bytes, sha256: await digest(bytes) },
  ]);
  assert.equal(prepared.conflicts.length, 1);
  await assert.rejects(
    installPrepared(prepared, { policy: "replace" }),
    /Confirm/,
  );
  const skipped = await installPrepared(prepared);
  assert.equal(skipped.skipped, 1);
  assert.deepEqual(await root.read(path), old);
  const result = await installPrepared(prepared, {
    policy: "replace",
    confirmed: true,
    session: "n64-test",
  });
  assert.deepEqual(await root.read(path), bytes);
  assert.deepEqual(await root.read(result.backup_folder + "/" + path), old);
  await assert.rejects(
    prepareFiles(root, [
      { path: "../unsafe", bytes, sha256: await digest(bytes) },
    ]),
    /Unsafe/,
  );
  await assert.rejects(
    prepareFiles(root, [{ path: "safe", bytes, sha256: "0".repeat(64) }]),
    /integrity/,
  );
});
test("native Memories keep their original destination and require an Analogue SD layout", async () => {
  const root = new MemoryDirectory(),
    d = {
      device: "analogue3d-memory",
      member: "Memories/N64/Game 1234abcd/Game - 20261130120000.png",
    };
  await assert.rejects(
    n64Destination(root, { type: "memories" }, d),
    /SD card root/,
  );
  await root.getDirectoryHandle("System", { create: true });
  assert.equal(await n64Destination(root, { type: "memories" }, d), d.member);
  await assert.rejects(
    n64Destination(root, { type: "memories" }, { ...d, member: "wrong.png" }),
    /No verified/,
  );
});

test("a destination changed during backup is kept instead of being overwritten", async () => {
  const path = "saves/test.sav",
    old = new Uint8Array(512).fill(1),
    bytes = new Uint8Array(512).fill(2),
    newer = new Uint8Array(512).fill(3);
  let root;
  root = new MemoryDirectory("SD Card", {
    afterBackup: () => root.put(path, newer),
  });
  await root.put(path, old);
  const prepared = await prepareFiles(root, [
    { path, bytes, sha256: await digest(bytes) },
  ]);
  await assert.rejects(
    installPrepared(prepared, {
      policy: "replace",
      confirmed: true,
      session: "race",
    }),
    /changed while preparing/,
  );
  assert.deepEqual(await root.read(path), newer);
  assert.deepEqual(await root.read("5GenSaves-backups/race/" + path), old);
});

test("approved external Pak exports use their own audited hash rather than a different canonical filesystem", async () => {
  // Artificial bytes are scoped to this test; the real catalog is never changed.
  const original = catalog.saves.find(
    (s) =>
      s.distribution.mode === "external" &&
      s.type === "controller-pak" &&
      s.downloads.some(
        (d) =>
          d.delivery === "external" && d.device === "analogue3d-controller-pak",
      ),
  );
  const source = original.downloads.find(
    (d) => d.device === "analogue3d-controller-pak",
  );
  const bytes = new Uint8Array(32768).fill(37);
  const download = {
    ...source,
    sha256: await digest(bytes),
    size_bytes: bytes.length,
  };
  const save = { ...original, downloads: [download] };
  assert.notEqual(download.sha256, save.artifact.sha256);
  const prepared = await loadN64Download(
    save,
    download,
    "https://example.org/",
    { fetcher: async () => new Response(bytes) },
  );
  assert.equal(prepared.sha256, download.sha256);
  assert.deepEqual(prepared.bytes, bytes);
});

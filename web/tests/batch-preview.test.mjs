import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { prepareBatch } from "../batch-sd.mjs";
import { digest } from "../integrity.mjs";
import { inspectMcdSlots, inspectPakNotes } from "../save-preview.mjs";
import { createSdQueue, installPrepared } from "../sd-files.mjs";
import { cardFixture, MemoryDirectory } from "./fixtures/ps1.mjs";

const catalog = JSON.parse(readFileSync("catalog.json"));

test("queue stores identities once and does not retain the caller's object", () => {
  const queue = createSdQueue([
    { saveId: "safe", device: "summercart64" },
    { saveId: "../bad", device: "summercart64" },
  ]);
  assert.equal(queue.addToQueue("safe", "summercart64"), false);
  assert.equal(
    queue.addToQueue("same-game-card", "memcard-pro", { channel: 0 }),
    false,
  );
  assert.equal(
    queue.addToQueue("same-game-card", "memcard-pro", { channel: 8 }),
    true,
  );
  const copy = queue.entries();
  copy[0].device = "wrong";
  assert.equal(queue.entries()[0].device, "summercart64");
  queue.remove("safe", "summercart64");
  assert.equal(queue.entries().length, 1);
});

test("one preflight finds ROMs, allocates separate channels and skips duplicate flashcart destinations", async () => {
  const saved = catalog.saves.find((save) => save.id === "gamefaqs-1100");
  const cartridgeBytes = new Uint8Array(512).fill(42);
  const sha = await digest(cartridgeBytes);
  const cartridge = {
    ...saved,
    downloads: saved.downloads.map((target) => ({ ...target, sha256: sha })),
  };
  const rawCard = cardFixture(24);
  const card = {
    ...catalog.playstation.saves[0],
    game_ids: ["SLUS-00001"],
    ordinal: 0,
    source: {
      ...catalog.playstation.saves[0].source,
      sha256: await digest(rawCard),
    },
  };
  const root = new MemoryDirectory();
  await root.put("N64/Mario Party (USA).z64", new Uint8Array());
  const old = new Uint8Array(512).fill(12);
  const destination = "N64/saves/Mario Party (USA).sav";
  await root.put(destination, old);
  const n64 = { save: cartridge, device: "summercart64", key: "n64" };
  const batch = [
    n64,
    ...[1, 2].map((i) => ({
      save: card,
      channel: 8,
      device: "memcard-pro2",
      key: `ps${i}`,
    })),
  ];
  const options = {
    base: "https://example.org/",
    load: (fn, item) =>
      fn(new Blob([item.save === card ? rawCard : cartridgeBytes])),
  };
  const plan = await prepareBatch(root, batch, options);
  assert.deepEqual(
    plan.entries.map((entry) => entry.path),
    [
      destination,
      "PS1/SLUS-00001/SLUS-00001-8.mcd",
      "PS1/SLUS-00001/SLUS-00001-1.mcd",
    ],
  );
  assert.deepEqual(await root.read(destination), old);
  assert.equal(plan.conflicts.length, 1);
  const installed = await installPrepared(plan, {
    policy: "replace",
    confirmed: true,
  });
  assert.equal(installed.copied, 3);
  assert.equal(installed.backups, 1);
  assert.deepEqual(
    await root.read(installed.backup_folder + "/" + destination),
    old,
  );
  assert.deepEqual(await root.read(destination), cartridgeBytes);
  const duplicates = await prepareBatch(
    root,
    [n64, { ...n64, key: "duplicate" }],
    options,
  );
  assert.equal(duplicates.entries.length, 0);
  assert.equal(duplicates.skipped.length, 2);
});

test("preview reads a PlayStation title and icon and a real N64 note table without changing bytes", async () => {
  const card = cardFixture(1);
  card.set(new TextEncoder().encode("Crash checkpoint"), 8192 + 4);
  card[8192 + 0x62] = 31;
  card[8192 + 0x80] = 1;
  const before = await digest(card);
  const ps1 = inspectMcdSlots(card);
  assert.equal(ps1.used, 1);
  assert.equal(ps1.entries[0].title, "Crash checkpoint");
  assert.deepEqual([...ps1.entries[0].icon.slice(0, 4)], [255, 0, 0, 255]);
  assert.equal(await digest(card), before);
  const save = catalog.saves.find(
    (save) => save.id === "community-nive-4d09e6c06ed1",
  );
  const pak = readFileSync(save.artifact.path);
  const n64 = inspectPakNotes(pak);
  assert(n64.entries.length > 0);
  assert.equal(
    n64.entries.reduce((total, note) => total + note.pages, n64.free),
    123,
  );
  assert.equal(await digest(pak), save.artifact.sha256);
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  plannedCards,
  validateMcd,
  digest,
  loadCard,
  installable,
  matchesPs1,
  ps1ShareUrl,
} from "../ps1-model.mjs";
import { prepareInstall, installPrepared } from "../ps1-sd.mjs";
import { cardFixture, MemoryDirectory } from "./fixtures/ps1.mjs";
const collection = JSON.parse(readFileSync("data/playstation/pezz82.json"));
async function fixture(marker = 1) {
  const bytes = cardFixture(marker);
  return {
    bytes,
    save: {
      id: "artificial-test-" + marker,
      ordinal: 0,
      game_ids: ["SLUS-00001"],
      compatibility: { status: "format-validated" },
      inspection: { structure_valid: true, empty: false },
      source: {
        sha256: await digest(bytes),
        size_bytes: 131072,
        url: `https://raw.githubusercontent.com/Pezz82/MemCard-Pro-Packs/87f07b48ae0a1ec9835595d219daa44023eadb94/Individual%20Games/Artificial-${marker}/SLUS-00001/SLUS-00001-1.mcd`,
      },
    },
  };
}

test("every source card has a unique destination for every model and start channel", () => {
  if (
    collection.source.revision === "87f07b48ae0a1ec9835595d219daa44023eadb94"
  ) {
    assert.equal(collection.games.length, 404);
    assert.equal(collection.saves.length, 521);
  }
  for (const profile of ["memcard-pro", "memcard-pro2"])
    for (let channel = 1; channel <= 8; channel++) {
      const plan = plannedCards(collection.saves, profile, channel);
      assert.equal(plan.length, collection.saves.length);
      assert.equal(
        new Set(plan.map((p) => p.path)).size,
        collection.saves.length,
      );
      assert.ok(
        plan.every((p) =>
          p.path.startsWith(
            profile === "memcard-pro" ? "MemoryCards/" : "PS1/",
          ),
        ),
      );
    }
  const ff = collection.games.find((g) => g.title === "Final Fantasy VII");
  const cards = collection.saves.filter((s) => ff.save_ids.includes(s.id));
  assert.deepEqual(
    plannedCards(cards).map((p) => p.channel),
    [8, 1, 2, 3],
  );
  const urban = collection.saves.find((s) => s.game_id === "ps1-urban-chaos");
  assert.match(plannedCards([urban])[0].path, /SLUS-01091/);
  const pong = collection.saves.find(
    (s) => s.game_id === "ps1-pong-the-next-level",
  );
  assert.match(plannedCards([pong])[0].path, /SLUS-00889/);
});
test("channel overflow, duplicate cards and unsafe paths are rejected", async () => {
  const { save } = await fixture();
  assert.throws(() => plannedCards([save, save]), /same channel/);
  assert.throws(() => plannedCards([{ ...save, ordinal: 8 }]), /Too many/);
  assert.throws(
    () => plannedCards([{ ...save, game_ids: ["../escape"] }]),
    /Invalid/,
  );
  assert.throws(() => plannedCards([save], "ps2"), /supported/);
  assert.throws(() => plannedCards([save], "memcard-pro", 0), /channel/);
});
test("MCD checks reject damaged, empty, PS2 and cyclic cards without repairing bytes", () => {
  const raw = cardFixture();
  validateMcd(raw, true);
  const original = raw.slice();
  const checksum = raw.slice();
  checksum[255] ^= 1;
  assert.throws(() => validateMcd(checksum), /checksum/);
  assert.throws(() => validateMcd(new Uint8Array(8 * 1024 * 1024)), /128 KB/);
  assert.throws(() => validateMcd(cardFixture(1, true), true), /no active/);
  const cyclic = raw.slice();
  cyclic[136] = 0;
  cyclic[137] = 0;
  let sum = 0;
  for (let i = 128; i < 255; i++) sum ^= cyclic[i];
  cyclic[255] = sum;
  assert.throws(() => validateMcd(cyclic, true), /chain/);
  assert.deepEqual(raw, original);
});
test("source bytes must match SHA-256 and MCD framing before they enter a package", async () => {
  const { save, bytes } = await fixture(2);
  const actual = await loadCard(save, {
    fetcher: async () => new Response(bytes),
  });
  assert.deepEqual(actual, bytes);
  const wrong = { ...save, source: { ...save.source, sha256: "0".repeat(64) } };
  await assert.rejects(
    loadCard(wrong, { fetcher: async () => new Response(bytes) }),
    /integrity/,
  );
  await assert.rejects(
    loadCard({
      ...save,
      source: { ...save.source, url: "https://example.org/card.mcd" },
    }),
    /Unapproved/,
  );
});
test("preflight writes nothing; keeping conflicts preserves existing progress", async () => {
  const { save, bytes } = await fixture(3),
    root = new MemoryDirectory(),
    plan = plannedCards([save]);
  const old = cardFixture(99);
  await root.put(plan[0].path, old);
  const prepared = await prepareInstall(root, plan, async () => bytes);
  assert.equal(prepared.conflicts.length, 1);
  assert.deepEqual(await root.read(plan[0].path), old);
  const result = await installPrepared(prepared);
  assert.equal(result.copied, 0);
  assert.equal(result.skipped, 1);
  assert.equal(result.backups, 0);
  assert.deepEqual(await root.read(plan[0].path), old);
});
test("replacement requires confirmation and makes a verified backup before changing a card", async () => {
  const { save, bytes } = await fixture(4),
    root = new MemoryDirectory(),
    plan = plannedCards([save], "memcard-pro2");
  const old = cardFixture(77);
  await root.put(plan[0].path, old);
  const prepared = await prepareInstall(root, plan, async () => bytes);
  await assert.rejects(
    installPrepared({ ...prepared, conflicts: [] }, { policy: "replace" }),
    /Confirm/,
  );
  assert.deepEqual(await root.read(plan[0].path), old);
  const result = await installPrepared(prepared, {
    policy: "replace",
    confirmed: true,
    session: "test-backup",
  });
  assert.equal(result.backups, 1);
  assert.equal(result.copied, 1);
  assert.deepEqual(await root.read(plan[0].path), bytes);
  assert.deepEqual(
    await root.read(`${result.backup_folder}/${plan[0].path}`),
    old,
  );
});
test("backup failures and destinations changed after confirmation cannot silently overwrite saves", async () => {
  const { save, bytes } = await fixture(5),
    plan = plannedCards([save]),
    old = cardFixture(88);
  const full = new MemoryDirectory("SD Card", { failBackups: true });
  await full.put(plan[0].path, old);
  const first = await prepareInstall(full, plan, async () => bytes);
  await assert.rejects(
    installPrepared(first, {
      policy: "replace",
      confirmed: true,
      session: "failed",
    }),
    /backup failure/,
  );
  assert.deepEqual(await full.read(plan[0].path), old);
  const race = new MemoryDirectory();
  await race.put(plan[0].path, old);
  const second = await prepareInstall(race, plan, async () => bytes);
  const newer = cardFixture(89);
  await race.put(plan[0].path, newer);
  await assert.rejects(
    installPrepared(second, { policy: "replace", confirmed: true }),
    /changed after/,
  );
  assert.deepEqual(await race.read(plan[0].path), newer);
});
test("identical cards are skipped, source warnings cannot auto-install and submissions keep their game", async () => {
  const { save, bytes } = await fixture(6),
    root = new MemoryDirectory(),
    plan = plannedCards([save]);
  await root.put(plan[0].path, bytes);
  const result = await installPrepared(
    await prepareInstall(root, plan, async () => bytes),
  );
  assert.equal(result.skipped, 1);
  assert.equal(result.copied, 0);
  await assert.rejects(
    prepareInstall(
      root,
      plannedCards([{ ...save, compatibility: { status: "source-warning" } }]),
      async () => bytes,
    ),
    /needs review/,
  );
  const game = collection.games[0],
    url = new URL(ps1ShareUrl(game));
  assert.equal(url.searchParams.get("game"), game.title);
  assert.equal(url.searchParams.get("template"), "submit-ps1-save.yml");
  assert.equal(matchesPs1(collection, game, { q: game.title }), true);
  assert.equal(
    installable({
      ...save,
      inspection: { structure_valid: true, empty: true },
    }),
    false,
  );
});

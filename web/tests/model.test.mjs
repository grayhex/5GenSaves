import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  gameTitle,
  matchesGame,
  isHardwareTested,
  readyDownloads,
  savesForGame,
  shareUrl,
} from "../model.mjs";
import { prepareSave, sha256 } from "../conversion.mjs";

const catalog = JSON.parse(
  readFileSync(new URL("../../catalog.json", import.meta.url)),
);

test("availability requires approved bundled assets and compatible devices", () => {
  const save = structuredClone(
    catalog.saves.find((s) => s.type === "controller-pak"),
  );
  save.downloads = [
    { device: "analogue3d-controller-pak", media: "controller-pak" },
    { device: "summercart64", media: "controller-pak" },
    { device: "analogue3d-memory", media: "controller-pak" },
  ];
  assert.deepEqual(readyDownloads(save), []);
  save.distribution = {
    mode: "bundled",
    permission: "author-grant",
    evidence_url: "https://example.org/permission",
  };
  assert.deepEqual(
    readyDownloads(save).map((d) => d.device),
    ["analogue3d-controller-pak", "summercart64"],
  );
  save.installation.category = "experimental";
  assert.deepEqual(readyDownloads(save), []);
});

test("game search and ready filters never count historical references as downloads", () => {
  const party = catalog.games.find((g) => g.game_code === "CLBE");
  assert.equal(gameTitle(party), "Mario Party");
  assert.equal(
    matchesGame(catalog, party, { q: "Mario Party", region: "NTSC-U" }),
    true,
  );
  assert.equal(matchesGame(catalog, party, { region: "PAL" }), false);
  assert.equal(
    matchesGame(catalog, party, { device: "summercart64" }),
    savesForGame(catalog, party, "summercart64").length > 0,
  );
  assert.equal(
    new URL(shareUrl(party)).searchParams.get("game"),
    "Mario Party",
  );
  const pending = structuredClone(catalog.saves[0]);
  pending.compatibility = {
    status: "format-validated",
    hardware_tested: false,
  };
  assert.equal(isHardwareTested(pending), false);
  pending.compatibility = {
    status: "hardware-verified",
    hardware_tested: true,
  };
  assert.equal(isHardwareTested(pending), true);
  assert.ok(catalog.games.length >= 100);
});

test("maintainer conversion reference rejects a wrong original before conversion", async () => {
  await assert.rejects(
    prepareSave(catalog.saves[0], new Uint8Array(1)),
    /does not match/,
  );
});

test("conversion reference validates output and leaves the input untouched", async () => {
  const input = Uint8Array.from({ length: 32768 }, (_, i) => i % 256);
  const hash = await sha256(input);
  const save = {
    type: "controller-pak",
    source: { format: "raw", size_bytes: input.length, sha256: hash },
    artifact: { size_bytes: input.length, sha256: hash },
    conversion: {},
  };
  assert.deepEqual(await prepareSave(save, input), input);
  assert.equal(await sha256(input), hash);
  save.artifact.sha256 = "0".repeat(64);
  await assert.rejects(prepareSave(save, input), /final check/);
});

test("cartridge profiles preserve known physical byte order and reject undeclared padding", async () => {
  const physical = Uint8Array.from(
    { length: 32768 },
    (_, i) => [1, 35, 69, 103][i % 4],
  );
  const project64 = Uint8Array.from(
    { length: 32768 },
    (_, i) => [103, 69, 35, 1][i % 4],
  );
  const everdrive = Uint8Array.from(
    { length: 32768 },
    (_, i) => [35, 1, 103, 69][i % 4],
  );
  const srm = new Uint8Array(296960);
  srm.set(project64, 0x20800);
  for (const [format, input] of [
    ["project64", project64],
    ["everdrive", everdrive],
    ["everdrive-native", physical],
    ["wii-vc", physical],
    ["retroarch", srm],
  ]) {
    const save = {
      type: "cartridge-save",
      memory_type: "sram",
      source: { format, size_bytes: input.length, sha256: await sha256(input) },
      artifact: { size_bytes: physical.length, sha256: await sha256(physical) },
      conversion: {},
    };
    assert.deepEqual(await prepareSave(save, input), physical);
  }
  const eeprom = Uint8Array.from({ length: 512 }, (_, i) => i % 256);
  const padded = new Uint8Array(2048).fill(170);
  padded.set(eeprom);
  const save = {
    type: "cartridge-save",
    memory_type: "eeprom-4k",
    source: {
      format: "project64",
      size_bytes: padded.length,
      sha256: await sha256(padded),
    },
    artifact: { size_bytes: eeprom.length, sha256: await sha256(eeprom) },
    conversion: {},
  };
  await assert.rejects(prepareSave(save, padded), /Extra data/);
  save.conversion.padding_byte = 170;
  assert.deepEqual(await prepareSave(save, padded), eeprom);
});

test("ZIP preparation extracts only the declared save member", async () => {
  const { zipSync } = await import("fflate");
  const raw = Uint8Array.from({ length: 32768 }, (_, i) => i % 256);
  const archive = zipSync({
    "source.mpk": raw,
    "notes.txt": new TextEncoder().encode("Artificial test fixture"),
  });
  const save = {
    type: "controller-pak",
    source: {
      format: "raw",
      size_bytes: archive.length,
      sha256: await sha256(archive),
    },
    artifact: { size_bytes: raw.length, sha256: await sha256(raw) },
    conversion: { archive_member: "source.mpk" },
  };
  assert.deepEqual(await prepareSave(save, archive), raw);
  save.conversion.archive_member = "missing.mpk";
  await assert.rejects(prepareSave(save, archive), /missing/);
});

test("checked external files can be linked without implying permission to mirror them", () => {
  const save = catalog.saves.find((s) =>
    s.downloads?.some((d) => d.delivery === "external"),
  );
  assert.ok(save);
  assert.equal(save.distribution.permission, "not-established");
  assert.ok(readyDownloads(save).length > 0);
  const wrong = structuredClone(save);
  wrong.downloads[0].url = "https://example.com/unreviewed.eep";
  assert.ok(!readyDownloads(wrong).includes(wrong.downloads[0]));
  const memory = structuredClone(save);
  memory.type = "memories";
  memory.downloads.forEach((d) => {
    d.media = "memories";
    d.device = "analogue3d-memory";
  });
  assert.deepEqual(readyDownloads(memory), []);
});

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
  deviceCounts,
  flashcartOffer,
  progressVariants,
  testReportUrl,
} from "../model.mjs";

const catalog = JSON.parse(
  readFileSync(new URL("../../catalog.json", import.meta.url)),
);

test("identical flashcart data shares a button while filenames retain the correct device profile", () => {
  const bundled = catalog.saves.find((s) => s.flashcart_bundle);
  assert.equal(flashcartOffer(bundled).kind, "bundle");
  const pak = catalog.saves.find(
    (s) =>
      s.type === "controller-pak" &&
      s.distribution.mode === "external" &&
      s.downloads.length === 3,
  );
  assert.equal(flashcartOffer(pak).kind, "file");
  const cartridge = catalog.saves.find(
    (s) =>
      s.type === "cartridge-save" &&
      s.distribution.mode === "external" &&
      s.downloads.length === 2,
  );
  assert.equal(flashcartOffer(cartridge).kind, "choose");
  const different = structuredClone(cartridge);
  different.downloads[0].sha256 = "0".repeat(64);
  assert.equal(flashcartOffer(different), null);
});

test("availability requires approved bundled assets and compatible devices", () => {
  const save = structuredClone(
    catalog.saves.find((s) => s.type === "controller-pak"),
  );
  save.downloads = [
    { device: "analogue3d-controller-pak", media: "controller-pak" },
    { device: "summercart64", media: "controller-pak" },
    { device: "analogue3d-memory", media: "controller-pak" },
  ];
  save.distribution = {
    mode: "external",
    permission: "not-established",
    evidence_url: null,
  };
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

test("device counters count distinct available save IDs, not exports or pending records", () => {
  const prototype = catalog.saves.find((s) => s.downloads.length);
  const first = {
    ...structuredClone(prototype),
    id: "one",
    distribution: {
      mode: "bundled",
      permission: "author-grant",
      evidence_url: "https://example.org/grant",
    },
    type: "controller-pak",
    downloads: [
      { device: "analogue3d-controller-pak", media: "controller-pak" },
      { device: "summercart64", media: "controller-pak" },
      { device: "summercart64", media: "controller-pak" },
      { device: "everdrive64", media: "controller-pak" },
    ],
  };
  const second = {
    ...structuredClone(first),
    id: "two",
    content_id: "different-progress",
    downloads: [{ device: "summercart64", media: "controller-pak" }],
  };
  const unavailable = {
    ...structuredClone(first),
    id: "pending",
    installation: { category: "experimental" },
  };
  assert.deepEqual(deviceCounts([first, first, second, unavailable]), {
    "analogue3d-memory": 0,
    "analogue3d-controller-pak": 1,
    summercart64: 2,
    everdrive64: 1,
  });
  assert.deepEqual(deviceCounts([]), {
    "analogue3d-memory": 0,
    "analogue3d-controller-pak": 0,
    summercart64: 0,
    everdrive64: 0,
  });
});

test("Quake II equivalent sources share one progress row; different Perfect Dark media remain separate", () => {
  const quake = catalog.games.find((g) => g.game_code === "NQ2E");
  const variants = progressVariants(catalog, quake);
  assert.equal(variants.length, 1);
  assert.equal(
    variants[0].description,
    "This will take you to the last level.",
  );
  assert.equal(variants[0].distribution.mode, "bundled");
  assert.equal(variants[0].equivalent_sources.length, 2);
  assert.equal(variants[0].compatibility.hardware_tested, false);
  const dark = catalog.games.find((g) => g.game_code === "NPDE");
  assert.equal(progressVariants(catalog, dark).length, 2);
  assert.deepEqual(
    new Set(progressVariants(catalog, dark).map((s) => s.type)),
    new Set(["cartridge-save", "controller-pak"]),
  );
  const report = new URL(testReportUrl(variants[0]));
  assert.equal(report.searchParams.get("template"), "report-save.yml");
  assert.equal(report.searchParams.get("save_id"), variants[0].id);
  const copies = structuredClone(variants);
  copies.push({ ...copies[0], id: "same-game-content-another-source" });
  assert.equal(deviceCounts(copies).summercart64, 1);
});

test("progress badges stay scoped to an individual save and avoid false completion claims", async () => {
  const { progressBadges } = await import("../progress-badges.mjs");
  const labels = (save) => progressBadges(save).map((badge) => badge.label);
  assert.deepEqual(
    labels({
      description:
        "Starts at the final save point. Everything unlocked. Game 100% complete.",
    }),
    ["All Unlockables", "Final Save Point", "100% Completion"],
  );
  for (const description of [
    "100% items identified",
    "Not 100% complete",
    "Everything locked except two characters",
    "50% complete",
  ]) {
    assert.deepEqual(labels({ description }), []);
  }
  assert.deepEqual(
    labels({ description: "Everything unlocked", description_scope: "game" }),
    [],
  );
  assert.deepEqual(
    labels({ description: "Everything unlocked", inspection: { empty: true } }),
    [],
  );
});

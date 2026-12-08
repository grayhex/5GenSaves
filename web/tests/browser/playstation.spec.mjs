import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { unzipSync } from "fflate";
import { digest, plannedCards, installable } from "../../ps1-model.mjs";
import { cardFixture, MemoryDirectory, MemoryFile } from "../fixtures/ps1.mjs";
const catalog = JSON.parse(readFileSync("catalog.json"));
const collection = catalog.playstation;
test.beforeEach(async ({ page }) => {
  await page.route(
    "https://raw.githubusercontent.com/AppCakeLtd/psx-covers/**",
    (r) => r.abort(),
  );
  await page.route(
    "https://raw.githubusercontent.com/libretro-thumbnails/**",
    (r) => r.abort(),
  );
});
async function artificialCollection(page, { empty = false } = {}) {
  const game = structuredClone(
    collection.games.find((g) => g.id === "ps1-final-fantasy-vii"),
  );
  const originals = collection.saves.filter((s) =>
    game.save_ids.includes(s.id),
  );
  const bytes = [cardFixture(31), cardFixture(32, empty)];
  const saves = await Promise.all(
    originals.slice(0, 2).map(async (s, i) => ({
      ...s,
      description:
        empty && i === 1
          ? "Empty card. No active saves are present."
          : "Artificial test-only progress",
      author: "Artificial fixture",
      source: { ...s.source, sha256: await digest(bytes[i]) },
      inspection: {
        ...s.inspection,
        structure_valid: true,
        empty: empty && i === 1,
      },
      compatibility: {
        ...s.compatibility,
        status: empty && i === 1 ? "empty" : "format-validated",
      },
    })),
  );
  game.save_ids = saves.map((s) => s.id);
  await page.route("**/data/browse-playstation.json", (r) =>
    r.fulfill({
      json: {
        ...catalog,
        playstation: { ...collection, games: [game], saves },
      },
    }),
  );
  const byUrl = new Map(saves.map((s, i) => [s.source.url, bytes[i]]));
  await page.route(
    "https://raw.githubusercontent.com/Pezz82/MemCard-Pro-Packs/**",
    (r) =>
      r.fulfill({
        body: Buffer.from(byUrl.get(r.request().url())),
        contentType: "application/octet-stream",
        headers: { "Access-Control-Allow-Origin": "*" },
      }),
  );
  return { game, saves, bytes };
}
test("platform switch keeps N64 intact and PS1 is a compact paged searchable list", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator(".game-card")).toHaveCount(8);
  await page
    .getByRole("navigation", { name: "Platform", exact: true })
    .getByRole("link", { name: "PlayStation", exact: true })
    .click();
  await expect(page).toHaveURL(/platform=playstation/);
  await expect(page.locator(".game-card")).toHaveCount(24);
  await expect(page.locator("#results-count")).toContainText(
    `${collection.games.length} games`,
  );
  await page
    .getByRole("navigation", { name: "PlayStation game pages (top)" })
    .getByRole("button", { name: "Next →", exact: true })
    .click();
  await expect(page).toHaveURL(/page=2/);
  const top = page.getByRole("navigation", {
    name: "PlayStation game pages (top)",
  });
  const bottom = page.getByRole("navigation", {
    name: "PlayStation game pages (bottom)",
  });
  await expect(bottom).toContainText("Page 2 of");
  await bottom.getByRole("button", { name: "Next →", exact: true }).click();
  await expect(page).toHaveURL(/page=3/);
  await expect(top).toContainText("Page 3 of");
  await expect(page.locator(".ps1-game-row").first()).toBeFocused();

  await expect(page.locator(".game-card")).toHaveCount(24);
  await page.getByRole("searchbox").fill("Quake II");
  await expect(page.locator(".game-card")).toHaveCount(1);
  await page.locator(".game-card").click();
  await expect(page.locator(".game-intro h1")).toHaveText("Quake II");
  const share = new URL(
    await page.locator(".game-intro [data-share]").getAttribute("href"),
  );
  expect(share.searchParams.get("template")).toBe("submit-ps1-save.yml");
  expect(share.searchParams.get("game")).toBe("Quake II");
  const report = new URL(
    await page
      .locator(".progress-card:visible .report-save-link")
      .getAttribute("href"),
  );
  expect(report.searchParams.get("game")).toBe("Quake II");
  expect(report.searchParams.get("save_id")).toBe(
    await page.locator(".progress-card:visible").getAttribute("data-save-id"),
  );

  await page
    .getByRole("navigation", { name: "Platform", exact: true })
    .getByRole("link", { name: "Nintendo 64", exact: true })
    .click();
  await expect(page.locator(".game-card")).toHaveCount(8);
});
test("real ZIP worker gives each variant its own channel and preserves exact card bytes", async ({
  page,
}) => {
  const { game, saves, bytes } = await artificialCollection(page);
  await page.goto(`/games/${game.id}/`);
  await expect(page.locator(".progress-card")).toHaveCount(2);
  await expect(page.locator(".save-medium")).toHaveText([
    "PlayStation memory card · Channel 8",
    "PlayStation memory card · Channel 1",
  ]);
  const downloading = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Download all cards for this game" })
    .click();
  const file = await downloading;
  const files = unzipSync(readFileSync(await file.path()));
  const plan = plannedCards(saves);
  for (let i = 0; i < plan.length; i++)
    expect(await digest(files[plan[i].path])).toBe(await digest(bytes[i]));
  expect(Object.keys(files).filter((n) => n.endsWith(".mcd"))).toHaveLength(2);
  await expect(page.getByRole("dialog").getByRole("status")).toContainText("2 cards downloaded");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Close", exact: true })
    .click();
  await page.locator("[data-ps1-profile]").selectOption("memcard-pro2");
  await page.locator("[data-ps1-channel]").selectOption("3");
  await expect(page.locator(".save-medium").nth(1)).toHaveText(
    "PlayStation memory card · Channel 4",
  );
  await page.getByRole("tab", { name: "Card 2", exact: true }).click();
  const single = page.waitForEvent("download");
  await page.locator(".progress-card").nth(1).locator("[data-zip]").click();
  const d = await single;
  const packed = unzipSync(readFileSync(await d.path()));
  const target = plannedCards([saves[1]], "memcard-pro2", 3)[0];
  expect(target.path).toMatch(/^PS1\//);
  expect(await digest(packed[target.path])).toBe(await digest(bytes[1]));
});
test("entire source collection remains available while empty and warning cards are explained", async ({
  page,
}) => {
  await page.goto("/?platform=playstation");
  await page.locator(".shelf-collection summary").click();
  await page
    .getByRole("button", { name: "Download collection", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toContainText(
    `${collection.saves.length} original cards`,
  );
  await expect(
    page.getByRole("button", {
      name: `Download ${collection.saves.filter(installable).length} ready cards`,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", {
      name: `Download all ${collection.saves.length} originals`,
    }),
  ).toBeVisible();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Close", exact: true })
    .click();
  const { game } = await artificialCollection(page, { empty: true });
  await page.goto(`/games/${game.id}/`);
  const empty = page.locator(".progress-card").nth(1);
  await expect(empty.locator("h3")).toHaveText("Empty card");
  await expect(empty.locator("[data-sd]")).toBeDisabled();
  await expect(empty.locator("[data-zip]")).toBeEnabled();
  await page
    .getByRole("button", { name: "Download all cards for this game" })
    .click();
  const downloadTask = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Download all 2 originals", exact: true })
    .click();
  const download = await downloadTask;
  const files = unzipSync(readFileSync(await download.path()));
  expect(
    Object.keys(files).filter((name) => name.endsWith(".mcd")),
  ).toHaveLength(2);
  await expect(page.locator("#ps1-operation-status")).toContainText(
    "2 cards downloaded",
  );
});
test("browser SD flow preserves existing cards until explicit backup-and-replace confirmation", async ({
  page,
}) => {
  await page.addInitScript(
    `${MemoryFile.toString()}\n${MemoryDirectory.toString()}\nwindow.testSdRoot = new MemoryDirectory(); window.showDirectoryPicker = async(options) => {window.testPickerOptions=options;return window.testSdRoot;};`,
  );
  const { game, saves } = await artificialCollection(page);
  await page.goto(`/games/${game.id}/`);
  const plan = plannedCards([saves[0]]);
  const old = cardFixture(91);
  await page.evaluate(
    async ({ path, bytes }) =>
      window.testSdRoot.put(path, new Uint8Array(bytes)),
    { path: plan[0].path, bytes: [...old] },
  );
  await page.locator(".progress-card").first().locator("[data-sd]").click();
  await expect(page.getByRole("dialog")).toContainText(
    "1 channels already contain different cards",
  );
  expect(
    await page.evaluate(
      async (path) => (await window.testSdRoot.read(path))[8292],
      plan[0].path,
    ),
  ).toBe(91);
  await page
    .getByRole("button", { name: "Keep existing cards", exact: true })
    .click();
  await expect(page.getByRole("dialog").getByRole("status")).toContainText("0 installed, 1 kept");
  expect(
    await page.evaluate(
      async (path) => (await window.testSdRoot.read(path))[8292],
      plan[0].path,
    ),
  ).toBe(91);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Close", exact: true })
    .click();
  await page.locator(".progress-card").first().locator("[data-sd]").click();
  await page
    .getByRole("button", { name: "Back up & replace 1 cards", exact: true })
    .click();
  await expect(page.getByRole("dialog").getByRole("status")).toContainText("1 installed");
  expect(
    await page.evaluate(
      async (path) => (await window.testSdRoot.read(path))[8292],
      plan[0].path,
    ),
  ).toBe(31);
  const backup = await page.evaluate(async (path) => {
    const dir = await window.testSdRoot.getDirectoryHandle("5GenSaves-backups");
    const session = [...dir.entries.keys()][0];
    return (
      await window.testSdRoot.read("5GenSaves-backups/" + session + "/" + path)
    )[8292];
  }, plan[0].path);
  expect(backup).toBe(91);
  expect(await page.evaluate(() => window.testPickerOptions.mode)).toBe(
    "readwrite",
  );
});
test("PS1 cards, original artwork and controls fit mobile and both themes", async ({
  page,
}) => {
  await page.unroute(
    "https://raw.githubusercontent.com/AppCakeLtd/psx-covers/**",
  );
  await page.route(
    "https://raw.githubusercontent.com/AppCakeLtd/psx-covers/**",
    (r) =>
      r.fulfill({
        body: readFileSync("web/assets/archive-hero.png"),
        contentType: "image/png",
      }),
  );
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/?platform=playstation");
    await expect(page.locator(".game-card")).toHaveCount(24);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    const img = page.locator(".ps1-game-row .game-cover").first();
    await expect(img).toBeVisible();
    expect(await img.evaluate((e) => getComputedStyle(e).objectFit)).toBe(
      "contain",
    );
    if (width === 1440) {
      const box = await page.locator(".ps1-game-row").first().boundingBox();
      expect(box.height).toBeLessThan(130);
    }
    await page.getByRole("button", { name: "Switch to light theme" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await page.getByRole("button", { name: "Switch to dark theme" }).click();
  }
});

import { test, expect } from "@playwright/test";
import { readFileSync, writeFileSync, unlinkSync } from "node:fs";
import { createHash } from "node:crypto";
import { zipSync, unzipSync } from "fflate";
const catalog = JSON.parse(readFileSync("catalog.json"));
const digest = (data) => createHash("sha256").update(data).digest("hex");
test.beforeEach(async ({ page }) => {
  await page.route(
    "https://raw.githubusercontent.com/libretro-thumbnails/**",
    (route) => route.abort(),
  );
});

test("simple game cards, search, device filters and game-specific contribution", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator(".game-card")).toHaveCount(catalog.games.length);
  await expect(page.locator("input[type=file]")).toHaveCount(0);
  await expect(
    page.getByText("Prepare in browser", { exact: true }),
  ).toHaveCount(0);
  await page.getByRole("searchbox").fill("Mario Party");
  await expect(page.locator(".game-card")).toHaveCount(3);
  await page.locator('[data-game-id="ntsc-u-clbe"]').click();
  await expect(page).toHaveURL(/games\/ntsc-u-clbe\/$/);
  await expect(
    page.getByRole("heading", { name: "Mario Party", exact: true }),
  ).toBeVisible();
  const share = page.getByRole("link", { name: /Share Your Memory/ }).first();
  expect(
    new URL(await share.getAttribute("href")).searchParams.get("game"),
  ).toBe("Mario Party");
  await page.goto("/?device=summercart64");
  const count = catalog.games.filter((g) =>
    g.save_ids.some((id) =>
      catalog.saves
        .find((s) => s.id === id)
        ?.downloads.some((d) => d.device === "summercart64"),
    ),
  ).length;
  await expect(page.locator(".game-card")).toHaveCount(count);
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.locator(".game-card")).toHaveCount(catalog.games.length);
});

test("ready device download needs no source, file selection or conversion", async ({
  page,
}) => {
  // Artificial input exists only inside this test and is never a public save.
  const game = structuredClone(
    catalog.games.find((g) => g.game_code === "CLBE"),
  );
  const source = structuredClone(
    catalog.saves.find((s) => s.type === "controller-pak"),
  );
  const raw = Buffer.from(Array.from({ length: 32768 }, (_, i) => i % 256));
  const member = "Library/N64/Games/Test 01234567/controller_pak.img";
  const archive = Buffer.from(zipSync({ [member]: raw }));
  const save = {
    ...source,
    id: "artificial-test",
    description: "All characters unlocked",
    distribution: {
      mode: "bundled",
      permission: "author-grant",
      evidence_url: "https://example.org/test",
    },
    downloads: [
      {
        device: "analogue3d-controller-pak",
        media: "controller-pak",
        path: "test-package.zip",
        steps: ["Back up your save.", "Extract into the System folder."],
        menu_version: null,
      },
    ],
  };
  game.save_ids = [save.id];
  game.ready_save_count = 1;
  await page.route("**/data/catalog.json", (route) =>
    route.fulfill({ json: { ...catalog, games: [game], saves: [save] } }),
  );
  // Chromium's native download request bypasses Playwright routing. Serve
  // the fixture only for this test and remove it before any Pages upload.
  const fixturePath = "_site/data/test-package.zip";
  writeFileSync(fixturePath, archive, { flag: "wx" });
  try {
    await page.goto("/");
    await page.locator(".game-card").click();
    await expect(
      page.getByRole("heading", { name: "All Unlockables" }),
    ).toBeVisible();
    await expect(page.locator("input[type=file]")).toHaveCount(0);
    await expect(page.locator(".device-summercart64")).toHaveCount(0);
    await expect(page.locator(".device-analogue3d-memory")).toHaveCount(0);
    await expect(page.locator(".progress-card")).toHaveCount(1);
    await page.getByRole("button", { name: "How to install" }).click();
    await expect(page.getByRole("dialog")).toContainText("System folder");
    await page.keyboard.press("Escape");
    await expect(
      page.getByRole("button", { name: "How to install" }),
    ).toBeFocused();
    const downloading = page.waitForEvent("download");
    await page
      .getByRole("link", { name: "Analogue 3D Controller Pak" })
      .click();
    const download = await downloading;
    const bytes = readFileSync(await download.path());
    expect(digest(bytes)).toBe(digest(archive));
    expect(digest(unzipSync(bytes)[member])).toBe(digest(raw));
  } finally {
    unlinkSync(fixturePath);
  }
});

test("public packages download unchanged; empty games solicit original Memories", async ({
  page,
}) => {
  for (const save of catalog.saves.filter((s) => s.downloads.length)) {
    const game = catalog.games.find((g) => g.save_ids.includes(save.id));
    await page.goto(`/games/${game.id}/`);
    for (const target of save.downloads) {
      const downloading = page.waitForEvent("download");
      await page
        .locator(`[data-save-id="${save.id}"] .device-${target.device}`)
        .click();
      const download = await downloading;
      const data = readFileSync(await download.path());
      expect(digest(data)).toBe(target.sha256);
      const files = unzipSync(data);
      expect(Object.keys(files)).toEqual([target.member]);
      expect(digest(files[target.member])).toBe(save.artifact.sha256);
    }
  }
  const empty = catalog.games.find((g) => g.ready_save_count === 0);
  await page.goto(`/games/${empty.id}/`);
  await expect(
    page.getByText("No community Memories yet.", { exact: true }),
  ).toBeVisible();
  await expect(page.locator("a[download]")).toHaveCount(0);
  await expect(page.locator("input[type=file]")).toHaveCount(0);
});

test("mobile search and game pages have no horizontal overflow", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of [
    "/?q=Mario+Party",
    "/games/ntsc-u-clbe/",
    "/guide.html",
  ]) {
    await page.goto(path);
    await expect(page.locator("main")).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  }
});

test("one progress variant can offer blue and green Pak exports without offering a Memory", async ({
  page,
}) => {
  const game = structuredClone(
    catalog.games.find((g) => g.game_code === "CLBE"),
  );
  const save = structuredClone(
    catalog.saves.find((s) => s.type === "controller-pak"),
  );
  save.distribution = {
    mode: "bundled",
    permission: "author-grant",
    evidence_url: "https://example.org/test",
  };
  save.downloads = [
    {
      device: "analogue3d-controller-pak",
      media: "controller-pak",
      path: "unused-blue.zip",
    },
    {
      device: "summercart64",
      media: "controller-pak",
      path: "unused-green.zip",
    },
  ];
  game.save_ids = [save.id];
  game.ready_save_count = 1;
  await page.route("**/data/catalog.json", (route) =>
    route.fulfill({ json: { ...catalog, games: [game], saves: [save] } }),
  );
  await page.goto(`/games/${game.id}/`);
  await expect(page.locator(".progress-card")).toHaveCount(1);
  await expect(page.locator(".device-analogue3d-controller-pak")).toHaveCount(
    1,
  );
  await expect(page.locator(".device-summercart64")).toHaveCount(1);
  await expect(page.locator(".device-analogue3d-memory")).toHaveCount(0);
  await expect(
    page.getByText("Requires a physical Controller Pak", { exact: true }),
  ).toBeVisible();
});

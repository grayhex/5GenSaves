import { numberedProgress } from "../../progress-tabs.mjs";
import { deviceCounts, progressVariants, progressTitle } from "../../model.mjs";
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
    progress_label: "All Unlockables",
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
  await page.route("**/data/browse-nintendo-64.json", (route) =>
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
    await expect(page.locator("a.device-analogue3d-memory")).toHaveCount(0);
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

test("public packages download unchanged; unavailable Memories have disabled buttons", async ({
  page,
}) => {
  // Python validates every committed ZIP; exercise a real browser download for
  // every device/medium/memory profile without navigating hundreds of variants.
  const profiles = new Set();
  for (const save of catalog.saves) {
    const candidates = [
      ...save.downloads.filter(
        (d) =>
          d.delivery !== "external" && d.device === "analogue3d-controller-pak",
      ),
      ...(save.flashcart_bundle
        ? [{ ...save.flashcart_bundle, device: "flashcarts" }]
        : []),
    ];
    const targets = candidates.filter((d) => {
      const key = `${d.device}/${save.type}/${save.memory_type || "pak"}`;
      if (profiles.has(key)) return false;
      profiles.add(key);
      return true;
    });
    if (!targets.length) continue;
    const game = catalog.games.find((g) => g.save_ids.includes(save.id));
    await page.goto(`/games/${game.id}/?save=${save.id}`);
    for (const target of targets) {
      const row = page.locator(`[data-save-id="${save.id}"] .device-downloads`);
      const memory = row.locator(".device-option").first().locator("button");
      await expect(memory).toBeDisabled();
      await expect(memory).toHaveAccessibleName("Analogue 3D Memory");
      const icon = row.locator(`.device-${target.device} img`).first();
      await expect(icon).toBeVisible();
      expect(
        await icon.evaluate((el) => el.complete && el.naturalWidth > 0),
      ).toBe(true);
      const variant = progressVariants(catalog, game).find(
        (v) => v.id === save.id,
      );
      await expect(page.locator(`[data-save-id="${save.id}"] h3`)).toHaveText(
        numberedProgress(progressVariants(catalog, game), progressTitle)[
          progressVariants(catalog, game).findIndex((v) => v.id === variant.id)
        ],
      );
      const downloading = page.waitForEvent("download");
      await page
        .locator(`[data-save-id="${save.id}"] .device-${target.device}`)
        .click();
      const download = await downloading;
      const data = readFileSync(await download.path());
      expect(digest(data)).toBe(target.sha256);
      const files = unzipSync(data);
      const members = target.members
        ? Object.values(target.members)
        : [target.member];
      expect(Object.keys(files)).toEqual(members);
      for (const member of members)
        expect(digest(files[member])).toBe(save.artifact.sha256);
    }
  }
  const empty = catalog.games.find((g) => g.ready_save_count === 0);
  await page.goto(`/games/${empty.id}/`);
  await expect(
    page.getByRole("button", { name: "Analogue 3D Memory" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Analogue 3D Memory" }),
  ).toBeDisabled();
  await expect(
    page.getByText("Not available yet", { exact: true }),
  ).toHaveCount(3);
  await expect(page.locator(".memory-invitation")).toHaveCount(0);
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
  await page.route("**/data/browse-nintendo-64.json", (route) =>
    route.fulfill({ json: { ...catalog, games: [game], saves: [save] } }),
  );
  await page.goto(`/games/${game.id}/`);
  await expect(page.locator(".progress-card")).toHaveCount(1);
  await expect(page.locator(".device-analogue3d-controller-pak")).toHaveCount(
    1,
  );
  await expect(page.locator(".device-summercart64")).toHaveCount(1);
  await expect(page.locator("a.device-analogue3d-memory")).toHaveCount(0);
  await expect(
    page.getByText("Requires a physical Controller Pak", { exact: true }),
  ).toBeVisible();
});

test("prepared archive files have direct device links and EverDrive installation help", async ({
  page,
}) => {
  await page.goto("/?device=everdrive64");
  await expect(page.locator(".game-card")).toHaveCount(
    catalog.games.filter((g) =>
      g.save_ids.some((id) =>
        catalog.saves
          .find((s) => s.id === id)
          ?.downloads.some((d) => d.device === "everdrive64"),
      ),
    ).length,
  );
  const save = catalog.saves.find(
    (s) =>
      s.memory_type === "sram" &&
      s.downloads.some(
        (d) => d.device === "everdrive64" && d.delivery === "external",
      ),
  );
  const game = catalog.games.find((g) => g.save_ids.includes(save.id));
  const target = save.downloads.find((d) => d.device === "everdrive64");
  await page.goto(`/games/${game.id}/`);
  const row = page.locator(`[data-save-id="${save.id}"]`);
  await expect(row.locator(".device-everdrive64")).toHaveCount(0);
  await row
    .getByRole("button", { name: "SummerCart64 / EverDrive 64", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator(".device-everdrive64")).toHaveAttribute(
    "href",
    target.url,
  );
  await expect(dialog.locator(".device-everdrive64")).toHaveAttribute(
    "download",
    target.filename,
  );
  await expect(dialog).toContainText("The save data is identical");
  await expect(dialog).toContainText("ED64/gamedata");
  await expect(dialog).toContainText("3.07–3.11");
  await expect(dialog).toContainText("Console restore not yet tested");
  await expect(dialog).toContainText("N64FlashcartMenu");
});

test("all four count labels stay on one line at every card breakpoint", async ({
  page,
}) => {
  for (const width of [1440, 1100, 900, 780, 600, 430, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/?q=Mario+Party");
    await page.locator(".game-card").first().waitFor();
    const cards = await page.locator(".save-type-counts").evaluateAll((rows) =>
      rows.map((row) => {
        const rect = row.getBoundingClientRect();
        const chips = [...row.children].map((chip) =>
          chip.getBoundingClientRect(),
        );
        return {
          tops: chips.map((chip) => chip.top),
          inside: chips.every(
            (chip) => chip.left >= rect.left && chip.right <= rect.right + 1,
          ),
        };
      }),
    );
    for (const card of cards) {
      expect(new Set(card.tops).size).toBe(1);
      expect(card.inside).toBe(true);
    }
  }
});

test("landscape box art is fully contained on desktop and mobile", async ({
  page,
}) => {
  const wideImage = readFileSync("web/assets/archive-hero.png");
  // Wide image exercises containment; this test substitution is never deployed.
  await page.unroute(
    "https://raw.githubusercontent.com/libretro-thumbnails/**",
  );
  await page.route(
    "https://raw.githubusercontent.com/libretro-thumbnails/**",
    (route) => route.fulfill({ body: wideImage, contentType: "image/png" }),
  );
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/?q=Mario+Party");
    const img = page.locator(".game-card .game-cover").first();
    await img.evaluate(async (el) => {
      if (!el.complete) await new Promise((resolve) => (el.onload = resolve));
    });
    const geometry = await img.evaluate((el) => {
      const r = el.getBoundingClientRect(),
        f = el.parentElement.getBoundingClientRect();
      return {
        fit: getComputedStyle(el).objectFit,
        natural: el.naturalWidth / el.naturalHeight,
        frame: f.width / f.height,
        inside:
          r.left >= f.left &&
          r.right <= f.right &&
          r.top >= f.top &&
          r.bottom <= f.bottom,
      };
    });
    expect(geometry.fit).toBe("contain");
    expect(geometry.natural).toBeGreaterThan(1);
    expect(geometry.frame).toBeGreaterThan(1);
    expect(geometry.inside).toBe(true);
    await page.goto("/games/ntsc-u-clbe/");
    await expect(page.locator(".game-page-art .game-cover")).toBeVisible();
    expect(
      await page
        .locator(".game-page-art .game-cover")
        .evaluate((el) => getComputedStyle(el).objectFit),
    ).toBe("contain");
  }
});

test("cards and banner show device counts and NTSC-U, excluding unavailable offers", async ({
  page,
}) => {
  await page.goto("/?q=Mario+Party");
  for (const device of [
    "analogue3d-memory",
    "analogue3d-controller-pak",
    "summercart64",
    "everdrive64",
  ]) {
    const count = deviceCounts(catalog.saves)[device];
    await expect(
      page.locator(`#hero-stats [data-device-count="${device}"]`),
    ).toHaveAttribute("data-count", String(count));
  }
  const party = page.locator('.game-card[data-game-id="ntsc-u-clbe"]');
  await expect(party.locator(".region-tag")).toHaveText("NTSC-U");
  await expect(
    party.locator('[data-device-count="analogue3d-memory"]'),
  ).toHaveText("0 A3D Mem");
  await expect(party.locator('[data-device-count="summercart64"]')).toHaveText(
    "1 SC64",
  );
  await expect(party.locator('[data-device-count="everdrive64"]')).toHaveText(
    "1 ED64",
  );
  await expect(party).not.toContainText("1 save");
  const numberStyle = await party
    .locator(".type-count b")
    .first()
    .evaluate((el) => ({
      weight: getComputedStyle(el).fontWeight,
      background: getComputedStyle(el).backgroundColor,
    }));
  expect(Number(numberStyle.weight)).toBeGreaterThanOrEqual(700);
  expect(numberStyle.background).not.toBe("rgba(0, 0, 0, 0)");
  await party.click();
  const button = page.getByRole("button", { name: "Analogue 3D Memory" });
  await expect(button).toBeDisabled();
  await expect(button).not.toHaveAttribute("href");
});

test("dark is the default even on a light system and a manual choice persists across every page", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  const toggle = page.getByRole("button", { name: "Switch to light theme" });
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  expect(
    await page
      .locator(".hero-image")
      .evaluate((el) => getComputedStyle(el).filter),
  ).toBe("none");
  await toggle.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  expect(
    await page
      .locator(".hero-image")
      .evaluate((el) => getComputedStyle(el).filter),
  ).toContain("invert(1)");
  expect(
    await page.evaluate(() => localStorage.getItem("5gensaves-theme")),
  ).toBe("light");
  for (const path of ["/guide.html", "/credits.html", "/games/ntsc-u-clbe/"]) {
    await page.goto(path);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await expect(
      page.getByRole("button", { name: "Switch to dark theme" }),
    ).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator(".site-header svg.brand-mark")).toBeVisible();
    const logo = await page
      .locator(".site-header svg.brand-mark")
      .boundingBox();
    expect(logo.width).toBeGreaterThanOrEqual(27);
    expect(logo.width).toBe(logo.height);
  }
  await page.getByRole("button", { name: "Switch to dark theme" }).click();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});

test("theme and responsive controls work without browser storage", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Storage.prototype.getItem = () => {
      throw new DOMException("Storage blocked", "SecurityError");
    };
    Storage.prototype.setItem = () => {
      throw new DOMException("Storage blocked", "SecurityError");
    };
  });
  await page.emulateMedia({ colorScheme: "light" });
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await page.locator(".game-card").first().waitFor();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    const cta = await page.locator(".hero-copy .button").boundingBox();
    const stats = await page.locator("#hero-stats").boundingBox();
    expect(stats.y).toBeGreaterThanOrEqual(cta.y + cta.height);
    await page.getByRole("button", { name: "Switch to light theme" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  }
});

test("new native Memory keeps its own progress and download apart from a completed Pak", async ({
  page,
}) => {
  const game = structuredClone(
    catalog.games.find((g) => g.game_code === "CLBE"),
  );
  const pak = structuredClone(
    catalog.saves.find((s) =>
      s.downloads.some((d) => d.device === "analogue3d-controller-pak"),
    ),
  );
  pak.description =
    "Game 100% completed. Everything unlocked. Starts at the final save point.";
  pak.progress_label = "100% Completion";
  const memory = {
    ...pak,
    id: "artificial-memory-test",
    type: "memories",
    progress_label: "Checkpoint",
    description: "50% complete. Starts halfway through this capture.",
    installation: { category: "direct" },
    distribution: {
      mode: "bundled",
      permission: "author-grant",
      evidence_url: "https://example.org/test",
    },
    downloads: [
      {
        device: "analogue3d-memory",
        media: "memories",
        path: "unused-test-memory.zip",
      },
    ],
  };
  game.save_ids = [pak.id, memory.id];
  game.ready_save_count = 2;
  await page.route("**/data/browse-nintendo-64.json", (route) =>
    route.fulfill({
      json: { ...catalog, games: [game], saves: [pak, memory] },
    }),
  );
  await page.goto("/");
  await expect(
    page.locator('.game-card [data-device-count="analogue3d-memory"]'),
  ).toHaveText("1 A3D Mem");
  await page.locator(".game-card").click();
  await expect(page.getByRole("tab")).toHaveCount(2);
  const visible = page.locator(".progress-card:visible");
  await expect(visible.locator(".badge-complete svg")).toBeVisible();
  await expect(visible.locator(".progress-badges")).toHaveText(
    /All Unlockables.*Final Save Point/,
  );
  await expect(
    visible.getByRole("link", { name: "Analogue 3D Memory" }),
  ).toHaveCount(0);
  await expect(
    visible.getByRole("button", { name: "Analogue 3D Memory" }),
  ).toBeDisabled();
  await page.getByRole("tab", { name: "Checkpoint", exact: true }).click();
  await expect(visible).toContainText("50% complete");
  await expect(
    visible.getByRole("link", { name: "Analogue 3D Memory" }),
  ).toBeVisible();
  await expect(
    visible.getByRole("button", { name: "Analogue 3D Controller Pak" }),
  ).toBeDisabled();
  await expect(
    visible.locator(".progress-badges,.progress-heading-icon"),
  ).toHaveCount(0);
});

test("fixed download slots, progress scope and prefilled player reports", async ({
  page,
}) => {
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto("/games/ntsc-u-ncwe/");
    const row = page.locator(".progress-card").first();
    const buttons = row.locator(
      ".device-downloads > .device-option > .device-button",
    );
    await expect(buttons).toHaveCount(3);
    await expect(buttons.nth(0)).toHaveAccessibleName("Analogue 3D Memory");
    await expect(buttons.nth(1)).toHaveAccessibleName(
      "Analogue 3D Controller Pak",
    );
    await expect(buttons.nth(2)).toHaveAccessibleName(
      "SummerCart64 / EverDrive 64",
    );
    await expect(buttons.nth(0)).toBeDisabled();
    await expect(buttons.nth(1)).toBeDisabled();
    await expect(buttons.nth(1)).not.toHaveAttribute("href");
    await expect(buttons.nth(2)).toHaveAttribute("href", /flashcarts\.zip$/);
    await expect(row.locator(".save-medium")).toHaveText("Cartridge save");
    const report = new URL(
      await row
        .getByRole("link", { name: /Tested this save/ })
        .getAttribute("href"),
    );
    expect(report.searchParams.get("save_id")).toBe(
      await row.getAttribute("data-save-id"),
    );
    expect(report.searchParams.get("game")).toBe("Cruis'n World");
    expect(report.searchParams.get("template")).toBe("report-save.yml");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  await page.goto("/games/ntsc-u-nq2e/");
  await expect(page.locator(".progress-card")).toHaveCount(1);
  await expect(page.locator(".progress-card")).toContainText(
    "This will take you to the last level.",
  );
  await expect(page.locator(".save-medium")).toHaveText("Controller Pak save");
  await expect(page.locator(".content-scope")).toContainText(
    "same game progress",
  );
  await page.goto("/games/ntsc-u-npde/");
  await expect(page.locator(".progress-card")).toHaveCount(2);
  await expect(page.locator(".save-medium")).toHaveText([
    "Cartridge save",
    "Controller Pak save",
  ]);
  const share = page.locator(".game-intro [data-share]");
  await expect(share.locator(".arrow-icon")).toBeVisible();
  await expect(share.locator("img")).toHaveCount(0);
});

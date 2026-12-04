import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { MemoryDirectory, MemoryFile } from "../fixtures/ps1.mjs";
const catalog = JSON.parse(readFileSync("catalog.json"));
const digest = (b) => createHash("sha256").update(b).digest("hex");
test.beforeEach(async ({ page }) => {
  await page.route(
    "https://raw.githubusercontent.com/libretro-thumbnails/**",
    (r) => r.abort(),
  );
  await page.route(
    "https://raw.githubusercontent.com/AppCakeLtd/psx-covers/**",
    (r) => r.abort(),
  );
});
async function sdFixture(page) {
  await page.addInitScript(
    `${MemoryFile.toString()}\n${MemoryDirectory.toString()}\nwindow.testSdRoot=new MemoryDirectory();window.showDirectoryPicker=async(options)=>{window.testPickerOptions=options;return window.testSdRoot;};`,
  );
}
test("5GenSaves compact controls stay above the shelf and platform switches stay at the top", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto("/");
  await expect(page).toHaveTitle(/5GenSaves/);
  await expect(page.locator(".site-header .brand")).toHaveText("5GenSaves");
  const before = await page.locator(".hero").boundingBox();
  expect(before.height).toBeLessThan(300);
  const controls = await page.locator(".catalog-controls").boundingBox();
  expect(controls.x).toBeGreaterThan(before.x + before.width);
  for (const platform of ["PlayStation", "Nintendo 64"]) {
    await page
      .getByRole("navigation", { name: "Platform", exact: true })
      .getByRole("link", { name: platform, exact: true })
      .click();
    await page.locator(".game-card").first().waitFor();
    expect(await page.evaluate(() => scrollY)).toBe(0);
    expect(new URL(page.url()).hash).toBe("");
    expect((await page.locator("#game-grid").boundingBox()).y).toBeLessThan(
      550,
    );
  }
  await page
    .getByRole("navigation", { name: "Platform", exact: true })
    .getByRole("link", { name: "PlayStation", exact: true })
    .click();
  await expect(
    page.locator("#catalog-pagination .ps1-pagination"),
  ).toBeVisible();
  expect(
    (await page.locator("#catalog-pagination .ps1-pagination").boundingBox()).y,
  ).toBeLessThan((await page.locator("#game-grid").boundingBox()).y);
});
test("both platforms fit FullHD with one selected save; Untested labels are unique and tabs support keyboard/deep links", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  for (const game of ["ntsc-u-npde", "ps1-final-fantasy-vii"]) {
    await page.goto(`/games/${game}/`);
    await page.locator(".save-tabs").waitFor();
    await expect(page.locator(".progress-card:visible")).toHaveCount(1);
    expect(
      await page.evaluate(() => document.documentElement.scrollHeight),
    ).toBeLessThanOrEqual(1080);
    const tabs = page.getByRole("tab");
    await tabs.nth(1).click();
    const save = await page
      .locator(".progress-card:visible")
      .getAttribute("data-save-id");
    expect(new URL(page.url()).searchParams.get("save")).toBe(save);
    await page.reload();
    await expect(page.locator(".progress-card:visible")).toHaveAttribute(
      "data-save-id",
      save,
    );
    await page.getByRole("tab", { selected: true }).press("Home");
    await expect(page.getByRole("tab").first()).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await page.getByRole("tab").first().press("ArrowRight");
    await expect(page.getByRole("tab").nth(1)).toHaveAttribute(
      "aria-selected",
      "true",
    );
    if (game.startsWith("ntsc"))
      await expect(tabs).toHaveText(["Untested #1", "Untested #2"]);
  }
});
test("Analogue SD installation uses the existing exact cartridge folder and backs up only after confirmation", async ({
  page,
}) => {
  await sdFixture(page);
  const game = catalog.games.find((g) => g.game_code === "NIVE");
  const save = catalog.saves.find(
    (s) => game.save_ids.includes(s.id) && s.distribution.mode === "bundled",
  );
  const d = save.downloads.find(
    (d) => d.device === "analogue3d-controller-pak",
  );
  const path = `System/Library/N64/Games/Console folder ${save.cartridge_id}/controller_pak.img`,
    old = new Uint8Array(32768).fill(77);
  await page.goto(`/games/${game.id}/?save=${save.id}`);
  await page.evaluate(
    async ({ path, old }) => window.testSdRoot.put(path, new Uint8Array(old)),
    { path, old: [...old] },
  );
  await page
    .locator(`.progress-card:visible [data-n64-sd="analogue3d-controller-pak"]`)
    .click();
  await page
    .getByRole("button", { name: "Choose SD Card", exact: true })
    .click();
  await expect(page.locator("#n64-sd-destination")).toContainText(path);
  await page.getByRole("button", { name: "Install save", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Back up & replace", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      async (path) => (await window.testSdRoot.read(path))[0],
      path,
    ),
  ).toBe(77);
  await page
    .getByRole("button", { name: "Keep existing save", exact: true })
    .click();
  await expect(page.locator("#n64-sd-status")).toContainText(
    "Existing save kept",
  );
  expect(
    await page.evaluate(
      async (path) => (await window.testSdRoot.read(path))[0],
      path,
    ),
  ).toBe(77);
  await page.getByRole("button", { name: "Install save", exact: true }).click();
  await page
    .getByRole("button", { name: "Back up & replace", exact: true })
    .click();
  await expect(page.locator("#n64-sd-status")).toContainText(
    "Installed and read-back verified",
  );
  const hash = await page.evaluate(async (path) => {
    const b = await window.testSdRoot.read(path);
    return Array.from(
      new Uint8Array(await crypto.subtle.digest("SHA-256", b)),
      (n) => n.toString(16).padStart(2, "0"),
    ).join("");
  }, path);
  expect(hash).toBe(save.artifact.sha256);
  expect(
    await page.evaluate(async (path) => {
      const backups =
        await window.testSdRoot.getDirectoryHandle("5GenSaves-backups");
      const session = [...backups.entries.keys()][0];
      return (
        await window.testSdRoot.read(
          "5GenSaves-backups/" + session + "/" + path,
        )
      )[0];
    }, path),
  ).toBe(77);
  expect(await page.evaluate(() => window.testPickerOptions.mode)).toBe(
    "readwrite",
  );
});
test("SummerCart64 and EverDrive installation use the selected game name, preserving exact cartridge-save bytes", async ({
  page,
}) => {
  await sdFixture(page);
  const game = catalog.games.find((g) => g.game_code === "NKTE");
  const save = catalog.saves.find(
    (s) => game.save_ids.includes(s.id) && s.distribution.mode === "bundled",
  );
  await page.goto(`/games/${game.id}/?save=${save.id}`);
  await page.evaluate(async () => {
    await window.testSdRoot.put("Games/My Kart USA.z64", new Uint8Array());
    await window.testSdRoot.getDirectoryHandle("ED64", { create: true });
  });
  for (const device of ["summercart64", "everdrive64"]) {
    await page
      .locator('.progress-card:visible [data-n64-sd="flashcarts"]')
      .click();
    await page.locator("#n64-sd-device").selectOption(device);
    await page
      .getByRole("button", { name: "Choose SD Card", exact: true })
      .click();
    await page.locator("#n64-sd-rom").selectOption("Games/My Kart USA.z64");
    const path =
      device === "summercart64"
        ? "Games/saves/My Kart USA.sav"
        : "ED64/gamedata/My Kart USA.eep";
    await expect(page.locator("#n64-sd-destination")).toContainText(path);
    await page
      .getByRole("button", { name: "Install save", exact: true })
      .click();
    await expect(page.locator("#n64-sd-status")).toContainText(
      "Installed and read-back verified",
    );
    const bytes = await page.evaluate(
      async (path) => [...(await window.testSdRoot.read(path))],
      path,
    );
    expect(digest(new Uint8Array(bytes))).toBe(save.artifact.sha256);
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Close", exact: true })
      .click();
  }
});
test("compact responsive layout and new banner work in both themes", async ({
  page,
}) => {
  for (const width of [1920, 390, 320]) {
    await page.setViewportSize({ width, height: 1080 });
    await page.goto("/?platform=playstation");
    await page.locator(".game-card").first().waitFor();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
    ).toBe(false);
    const artwork = page.locator(".hero-art");
    const image = artwork.locator("img");
    await expect(image).toHaveAttribute("src", /archive-hero\.webp\?v=/);
    expect(
      await image.evaluate(async (img) => {
        await img.decode();
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 1;
        const pixels = canvas.getContext("2d");
        pixels.drawImage(img, 0, 0);
        return pixels.getImageData(0, 0, 1, 1).data[3];
      }),
    ).toBe(0);
    await page.getByRole("button", { name: "Switch to light theme" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    const art = await artwork.boundingBox();
    const copy = await page.locator(".hero-copy").boundingBox();
    const stats = await page.locator("#hero-stats").boundingBox();
    expect(copy.x + copy.width <= art.x || copy.y + copy.height <= art.y).toBe(
      true,
    );
    expect(art.y + art.height).toBeLessThanOrEqual(stats.y);
    await page.getByRole("button", { name: "Switch to dark theme" }).click();
  }
});

test("Nintendo surfaces stay green and PlayStation surfaces turn blue in dark and light themes", async ({
  page,
}) => {
  const rgb = () =>
    page
      .locator("body")
      .evaluate((e) =>
        getComputedStyle(e).backgroundColor.match(/\d+/g).map(Number),
      );
  await page.goto("/");
  await page.locator(".game-card").first().waitFor();
  const green = await rgb();
  expect(green[1]).toBeGreaterThan(green[2]);
  await page
    .getByRole("navigation", { name: "Platform", exact: true })
    .getByRole("link", { name: "PlayStation", exact: true })
    .click();
  await page.locator(".ps1-game-row").first().waitFor();
  await expect(page.locator("html")).toHaveAttribute(
    "data-platform",
    "playstation",
  );
  const darkBlue = await rgb();
  expect(darkBlue[2]).toBeGreaterThan(darkBlue[1]);
  expect(darkBlue).not.toEqual(green);
  await page.getByRole("button", { name: "Switch to light theme" }).click();
  const lightBlue = await rgb();
  expect(lightBlue[2]).toBeGreaterThan(lightBlue[1]);
  await page.goto("/games/ps1-final-fantasy-vii/");
  await page.locator(".progress-card").first().waitFor();
  expect(await rgb()).toEqual(lightBlue);
  await page
    .getByRole("navigation", { name: "Platform", exact: true })
    .getByRole("link", { name: "Nintendo 64", exact: true })
    .click();
  await page.locator(".game-card").first().waitFor();
  await expect(page.locator("html")).toHaveAttribute(
    "data-platform",
    "nintendo-64",
  );
  expect(await rgb()).not.toEqual(lightBlue);
});

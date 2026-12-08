import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { MemoryDirectory, MemoryFile } from "../fixtures/ps1.mjs";

const catalogBytes = readFileSync("catalog.json");
const catalog = JSON.parse(catalogBytes);
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const externalSave = catalog.saves.find((save) => save.id === "gamefaqs-1100");
const file = Buffer.alloc(512, 42);
const exactTarget = externalSave.downloads.find(
  (target) => target.device === "summercart64",
);

test.beforeEach(async ({ page }) => {
  await page.route("https://raw.githubusercontent.com/**", (route) =>
    route.abort(),
  );
});

test("command shortcut, grid/list, manifest and language work across static pages", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await expect(page.getByRole("searchbox")).toHaveAttribute(
    "placeholder",
    /Search \d+ N64 games/,
  );
  await page.keyboard.press("Control+k");
  await expect(page.getByRole("searchbox")).toBeFocused();
  await page.getByRole("button", { name: "List", exact: true }).click();
  await expect(page.locator("#game-grid")).toHaveAttribute("data-view", "list");
  await page.getByRole("button", { name: "Language: Russian" }).click();
  await expect(
    page.getByRole("heading", { name: "Найди сейв. Играй." }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Руководство", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Пакетная установка" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Благодарности", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Авторы и источники" }),
  ).toBeVisible();
  const manifest = await (await request.get("/data/manifest.json")).json();
  expect(manifest.catalogSha256).toBe(hash(catalogBytes));
  expect(manifest.schemaVersion).toBe(catalog.schema_version);
  expect(manifest.counts.playstation.games).toBe(
    catalog.playstation.games.length,
  );
});

test("queue survives navigation, opens one picker and verifies an external file before a backed-up write", async ({
  page,
}) => {
  const destination = "Roms/saves/Mario Party (USA).sav";
  await page.addInitScript(`${MemoryFile.toString()}\n${MemoryDirectory.toString()}
    window.sd = new MemoryDirectory();
    const setup = Promise.all([sd.put('Roms/Mario Party (USA).z64', new Uint8Array(0)), sd.getDirectoryHandle("Library", { create: true }).then(l => l.getDirectoryHandle("N64", { create: true })).then(n => n.getDirectoryHandle("Games", { create: true })).then(g => g.getDirectoryHandle("Space Invaders 06f96131", { create: true })), sd.put(${JSON.stringify(destination)}, new Uint8Array(512).fill(11))]);
    window.pickers = 0;
    window.showDirectoryPicker = async () => { window.pickers++; await setup; return sd; };
  `);
  await page.route("**/data/browse-nintendo-64.json", (route) =>
    route.fulfill({
      json: {
        ...catalog,
        saves: catalog.saves.map((save) =>
          save.id === externalSave.id
            ? {
                ...save,
                downloads: save.downloads.map((target) => ({
                  ...target,
                  sha256: hash(file),
                })),
              }
            : save,
        ),
      },
    }),
  );
  await page.goto("/?q=Mario+Party&device=summercart64");
  await page
    .locator(".shelf-card")
    .filter({ has: page.locator('[data-game-id="ntsc-u-clbe"]') })
    .getByRole("button", { name: "+ SD Queue" })
    .click();
  await page.getByRole("button", { name: "Add to queue", exact: true }).click();
  await page.goto("/games/ntsc-u-nive/?save=community-nive-4d09e6c06ed1");
  await page
    .locator(".progress-card:visible")
    .getByRole("button", { name: "+ SD Queue" })
    .click();
  await page.getByRole("button", { name: "Add to queue", exact: true }).click();
  await page.getByRole("link", { name: "Guide", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "SD Queue (2)" }),
  ).toBeVisible();
  await page
    .locator(".queue-dock")
    .getByRole("button", { name: "Install to SD Card →" })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("link", { name: "Open direct download ↗" }),
  ).toHaveAttribute("href", exactTarget.url);
  const input = dialog.getByLabel("Choose downloaded save");
  await input.setInputFiles({
    name: "wrong.sav",
    mimeType: "application/octet-stream",
    buffer: Buffer.alloc(512, 7),
  });
  await expect(
    dialog.getByText("This file does not match the catalog.", { exact: false }),
  ).toBeVisible();
  const drop = await page.evaluateHandle(
    (bytes) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([new Uint8Array(bytes)], "source.sav"));
      return transfer;
    },
    [...file],
  );
  await dialog
    .locator(".file-drop")
    .dispatchEvent("drop", { dataTransfer: drop });
  await expect(dialog.getByText(destination, { exact: true })).toBeVisible();
  expect(
    await page.evaluate(
      (path) => sd.read(path).then((bytes) => bytes[0]),
      destination,
    ),
  ).toBe(11);
  await dialog
    .getByRole("button", { name: "Back up & replace", exact: true })
    .click();
  await expect(
    dialog.getByText("2 written · 1 backups · 0 skipped · 0 errors"),
  ).toBeVisible();
  expect(await page.evaluate(() => window.pickers)).toBe(1);
  expect(
    await page.evaluate(
      (path) => sd.read(path).then((bytes) => bytes[0]),
      destination,
    ),
  ).toBe(42);
  const installedPak = await page.evaluate(() =>
    sd
      .read("Library/N64/Games/Space Invaders 06f96131/controller_pak.img")
      .then((bytes) => [...bytes]),
  );
  expect(hash(Buffer.from(installedPak))).toBe(
    catalog.saves.find((item) => item.id === "community-nive-4d09e6c06ed1")
      .artifact.sha256,
  );
  const backups = await dialog.getByText(/^Backups:/).textContent();
  const backupPath = `${backups.replace(/^Backups: /, "")}/${destination}`;
  expect(
    await page.evaluate(
      (path) => sd.read(path).then((bytes) => bytes[0]),
      backupPath,
    ),
  ).toBe(11);
});

test("the Pak preview reads the catalog file on demand", async ({ page }) => {
  const save = catalog.saves.find(
    (save) => save.id === "community-nive-4d09e6c06ed1",
  );
  await page.goto(`/games/ntsc-u-nive/?save=${save.id}`);
  await page
    .locator(".progress-card:visible")
    .getByRole("button", { name: "Preview slots" })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(/\d+ \/ 16 notes · \d+ \/ 123 pages free/);
  await expect(dialog.locator(".preview-slots li").first()).toContainText(
    "NIVE",
  );
});

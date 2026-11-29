import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

const catalog = JSON.parse(readFileSync("catalog.json"));
const digest = (data) => createHash("sha256").update(data).digest("hex");

test("players can search, combine filters, recover empty results and use a keyboard", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator(".save-card")).toHaveCount(catalog.saves.length);
  await page.getByRole("searchbox").fill("Mario Party");
  await expect(page.locator(".save-card")).toHaveCount(3);
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  await page
    .getByLabel("Compatibility", { exact: true })
    .selectOption("hardware");
  await expect(page.getByText("No saves on this shelf yet.")).toBeVisible();
  await page.getByRole("button", { name: "Show all saves" }).click();
  await expect(page.locator(".save-card")).toHaveCount(catalog.saves.length);
  await page
    .getByLabel("Installation", { exact: true })
    .selectOption("browser");
  await expect(page.locator(".save-card")).toHaveCount(13);
  await page.getByRole("button", { name: "Clear filters" }).click();
  await page
    .getByLabel("Save type", { exact: true })
    .selectOption("controller-pak");
  await expect(page.locator(".save-card")).toHaveCount(13);
  await page.getByRole("button", { name: "Clear filters" }).click();
  await page.getByLabel("Installation", { exact: true }).selectOption("ready");
  await expect(page.getByText("No saves on this shelf yet.")).toBeVisible();
  await page.getByRole("button", { name: "Show all saves" }).click();
  await page.locator('[data-save-id="gamefaqs-1043"] .card-download').click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(
    page
      .getByRole("dialog")
      .getByText("Console test pending", { exact: false }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await expect(
    page.locator('[data-save-id="gamefaqs-1043"] .card-download'),
  ).toBeFocused();
});

test("a player can prepare a local original without uploading it", async ({
  page,
}) => {
  // Artificial conversion input exercises the browser workflow. It is never published as a save.
  const input = Buffer.from(Array.from({ length: 32768 }, (_, i) => i % 256));
  const save = structuredClone(
    catalog.saves.find((item) => item.type === "controller-pak"),
  );
  save.source = {
    ...save.source,
    format: "raw",
    sha256: digest(input),
    size_bytes: input.length,
  };
  save.artifact = {
    ...save.artifact,
    sha256: digest(input),
    size_bytes: input.length,
  };
  await page.route("**/data/catalog.json", (route) =>
    route.fulfill({ json: { ...catalog, saves: [save] } }),
  );
  const uploads = [];
  page.on("request", (request) => {
    if (request.method() === "POST" || request.method() === "PUT")
      uploads.push(request.url());
  });
  await page.goto("/");
  await page.locator(".card-download").click();
  await page.locator("#original-file").setInputFiles({
    name: "wrong.img",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("wrong"),
  });
  await expect(
    page.getByRole("status").filter({ hasText: "does not match" }),
  ).toBeVisible();
  const downloading = page.waitForEvent("download");
  await page.locator("#original-file").setInputFiles({
    name: "original.img",
    mimeType: "application/octet-stream",
    buffer: input,
  });
  const download = await downloading;
  expect(download.suggestedFilename()).toBe("controller_pak.img");
  const output = readFileSync(await download.path());
  expect(digest(output)).toBe(digest(input));
  await expect(page.locator("#download-status")).toContainText("ready to copy");
  expect(uploads).toEqual([]);
});

test("hardware requirements are visible before a download and mobile has no overflow", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?q=Mario+Party");
  await expect(page.locator(".save-card")).toHaveCount(3);
  await page.locator('[data-save-id="gamefaqs-1100"] .card-download').click();
  await expect(page.locator(".setup-notice")).toContainText(
    "programmer is required",
  );
  await expect(page.getByLabel("Prepare for")).toHaveValue("summercart");
  await page.getByRole("button", { name: "Close save details" }).click();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.goto("/guide.html");
  await expect(
    page.getByRole("heading", { name: "Share your save", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./web/tests/browser",
  fullyParallel: false,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: "http://127.0.0.1:3000",
    launchOptions: {
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
      args: ["--no-sandbox"],
    },
    trace: "retain-on-failure",
  },
  webServer: {
    command: "python3 -m http.server 3000 --bind 127.0.0.1 --directory _site",
    url: "http://127.0.0.1:3000",
    reuseExistingServer: !process.env.CI,
  },
});

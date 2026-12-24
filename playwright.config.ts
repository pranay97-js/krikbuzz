import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "e2e",
  timeout: 65000,
  workers: 1,
  use: {
    baseURL: "http://127.0.0.1:4173",
    channel: "chromium",
    launchOptions: { executablePath: process.env.BROWSER_EXE },
  },
  webServer: {
    command: "npm run preview",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: true,
  },
});

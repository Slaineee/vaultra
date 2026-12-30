import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";

const localChrome = existsSync("C:/Program Files/Google/Chrome/Application/chrome.exe");
export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.ts",
  // Separate Chromium workers compete for one physical GPU. Keep WebGL
  // startup and frame sampling independent of other tests' shader compiles.
  workers: 1,
  reporter: "list",
  timeout: 60_000,
  expect: { timeout: 5000 },
  use: {
    baseURL: process.env.VAULTRA_TEST_ORIGIN,
    channel: process.env.VAULTRA_BROWSER || (localChrome ? "chrome" : undefined),
    reducedMotion: "reduce",
    locale: "zh-CN",
    viewport: { width: 1440, height: 900 },
  },
  globalSetup: "./e2e/server.ts",
});

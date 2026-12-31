import { defineConfig, devices } from "@playwright/test";

/**
 * Runs the production build against an in-memory Supabase stand-in (e2e/support/fake-supabase.mjs).
 * Build first with `npm run test:e2e:build`. No real project, credentials or patient data are involved.
 */
const baseURL = "http://127.0.0.1:3100";
const phones = /workflows|a11y/;

export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/support/reset.mjs",
  outputDir: "e2e/test-results",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: 4,
  retries: 0,
  reporter: [["list"], ["html", { outputFolder: "e2e/report", open: "never" }]],
  use: { baseURL, contextOptions: { reducedMotion: "reduce" }, trace: "retain-on-failure" },
  projects: [
    { name: "i18n-unit", testMatch: /i18n-unit\.spec/ },
    { name: "language", testMatch: /language\.spec/, use: { ...devices["Pixel 7"] } },
    { name: "layout", testMatch: /layout\.spec/, use: { browserName: "chromium" } },
    {
      name: "dialogs",
      testMatch: /dialogs\.spec/,
      use: {
        browserName: "chromium",
        permissions: ["camera", "microphone"],
        launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
      },
    },
    { name: "android-chrome", testMatch: phones, use: { ...devices["Pixel 7"] } },
    { name: "samsung-size", testMatch: /workflows/, use: { ...devices["Galaxy S9+"] } },
    { name: "iphone-safari", workers: 1, testMatch: /workflows/, use: { ...devices["iPhone SE (3rd gen)"] } },
    { name: "firefox-narrow", testMatch: /workflows/, use: { browserName: "firefox", viewport: { width: 390, height: 780 } } },
    { name: "desktop-chrome", testMatch: /(desktop|failures|ui-fixes|high-fixes|medium-fixes|low-fixes)\.spec/, use: { ...devices["Desktop Chrome"] } },
    { name: "desktop-firefox", testMatch: /desktop\.spec/, use: { ...devices["Desktop Firefox"] } },
    { name: "desktop-safari", testMatch: /desktop\.spec/, use: { ...devices["Desktop Safari"] } },
  ],
  webServer: [
    { command: "node e2e/support/fake-supabase.mjs", port: 54321, reuseExistingServer: true },
    { command: "node e2e/start-app.mjs start 3100", url: `${baseURL}/login`, reuseExistingServer: true, timeout: 60_000 },
  ],
});

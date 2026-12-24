import { defineConfig } from "@playwright/test";

/** Rule checks that need no browser, build or server: npx playwright test -c playwright.unit.config.mjs */
export default defineConfig({ testDir: "e2e", testMatch: /safety-unit\.spec/, reporter: [["list"]], outputDir: "e2e/test-results/unit" });

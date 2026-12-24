import { expect, test } from "@playwright/test";
import { auditLayout } from "./support/layout-audit.mjs";
import { open } from "./support/open.mjs";
import { SCREENS } from "./support/screens.mjs";

/** body-explorer needs WebGL, which headless Firefox and WebKit do not provide here; Chromium covers it. */
for (const screen of SCREENS) {
  test(`${screen.name} fits at desktop size`, async ({ page, browserName }) => {
    test.skip(screen.name === "body-explorer" && browserName !== "chromium", "needs WebGL");
    await open(page, screen.path, screen.role);
    const result = await page.evaluate(auditLayout);
    expect.soft(result.pageScrollsX).toBe(false);
    expect.soft(result.overflow).toEqual([]);
    expect.soft(result.covered).toEqual([]);
  });
}

import { expect, test } from "@playwright/test";
import { auditLayout } from "./support/layout-audit.mjs";
import { open } from "./support/open.mjs";
import { SCREENS, VIEWPORTS } from "./support/screens.mjs";

/** Every screen at every breakpoint: no sideways scroll, nothing cut off, covered or too small to tap. */
for (const viewport of VIEWPORTS) {
  const touch = viewport.width < 1024;
  test.describe(`${viewport.name} (${viewport.width}x${viewport.height})`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height }, isMobile: touch, hasTouch: touch });
    for (const screen of SCREENS) {
      test(screen.name, async ({ page }) => {
        const errors = [];
        page.on("pageerror", (error) => errors.push(error.message));
        await open(page, screen.path, screen.role);
        await page.waitForTimeout(400);
        const result = await page.evaluate(auditLayout);
        expect.soft(errors, "uncaught errors").toEqual([]);
        expect.soft(result.pageScrollsX, "page scrolls sideways").toBe(false);
        expect.soft(result.shifted, "content shifted sideways").toEqual([]);
        expect.soft(result.overflow, "outside the viewport").toEqual([]);
        expect.soft(result.clipped, "cut off").toEqual([]);
        expect.soft(result.covered, "covered or unreachable").toEqual([]);
        if (touch) {
          expect.soft(result.tiny, "under 24px").toEqual([]);
          expect.soft(result.small, "under 44px").toEqual([]);
          expect.soft(result.zoom, "fields that make iOS zoom").toEqual([]);
        }
      });
    }
  });
}

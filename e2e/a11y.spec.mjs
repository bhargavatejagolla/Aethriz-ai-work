import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { open } from "./support/open.mjs";
import { SCREENS } from "./support/screens.mjs";

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

for (const screen of SCREENS) {
  test(`${screen.name} has no WCAG A/AA violations`, async ({ page }) => {
    await open(page, screen.path, screen.role);
    await page.waitForTimeout(400);
    const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    expect(violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.html.slice(0, 160)}`))).toEqual([]);
  });
}

import { expect, test } from "@playwright/test";
import { auditLayout } from "./support/layout-audit.mjs";
import { open } from "./support/open.mjs";

/** The AI drawer, upgrade dialog and video room, on portrait and landscape phones. */
const SIZES = [
  { name: "portrait", viewport: { width: 375, height: 667 } },
  { name: "small", viewport: { width: 320, height: 568 } },
  { name: "landscape", viewport: { width: 667, height: 375 } },
];

async function expectUsable(page, dialog) {
  await expect(dialog).toBeVisible();
  const size = page.viewportSize();
  await expect
    .poll(async () => {
      const box = await dialog.boundingBox();
      return box.x >= -1 && box.x + box.width <= size.width + 1 && box.y + box.height <= size.height + 1;
    })
    .toBe(true);
  for (const button of await dialog.getByRole("button").all()) {
    if (!(await button.isVisible()) || !(await button.isEnabled())) continue;
    await button.scrollIntoViewIfNeeded();
    await expect(button).toBeInViewport({ ratio: 0.9 });
    // Something else drawn on top would receive the tap instead.
    expect(
      await button.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return el.contains(hit) || `covered by ${hit?.outerHTML.slice(0, 120)}`;
      }),
      await button.innerText()
    ).toBe(true);
  }
  const { pageScrollsX, tiny, small, zoom } = await page.evaluate(auditLayout);
  expect(pageScrollsX).toBe(false);
  const inside = await dialog.evaluate((el) => el.innerText);
  const own = (list) => list.filter((item) => inside.includes((item.match(/"(.*)"/)?.[1] || "\u0000").slice(0, 20)));
  expect([...own(tiny), ...own(small), ...own(zoom)]).toEqual([]);
}

for (const { name, viewport } of SIZES) {
  test.describe(name, () => {
    test.use({ viewport, isMobile: true, hasTouch: true });

    test("AI assistant answers, fits and closes", async ({ page }) => {
      await page.route("**/api/ai-chat", (route) =>
        route.fulfill({ json: { success: true, reply: `Long answer. ${"Rest, hydrate and book a check-up. ".repeat(20)}` } })
      );
      // Hold back the 3D geometry: headless Chrome draws it on the CPU, and it is not under test here.
      await page.route("**/models/*.bin.gz", () => {});
      await open(page, "/body-explorer", "patient");
      await page.getByRole("button", { name: /^Heart Cardiovascular/ }).click();
      await page.getByRole("button", { name: "Ask AI about this organ" }).click();
      const drawer = page.getByRole("dialog", { name: /^Ask AI/ });
      await expectUsable(page, drawer);
      await page.keyboard.press("Escape");
      await expect(drawer).toBeHidden();
    });

    test("upgrade dialog fits and closes", async ({ page }) => {
      await page.route("**/api/patient/data*", async (route) => {
        const response = await route.fetch();
        const json = await response.json();
        await route.fulfill({ response, json: { ...json, health: { ...json.health, freeAnalysesUsed: 3 } } });
      });
      await open(page, "/health-analysis", "patient");
      await page.locator("form button[type=submit]").first().click();
      const dialog = page.getByRole("dialog");
      await expectUsable(page, dialog);
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
    });

    test("video room lobby fits and can be left", async ({ page }) => {
      // Make one of the patient's appointments start now, in the in-memory test database.
      await page.request.patch("http://127.0.0.1:54321/rest/v1/appointments?id=eq.00000000-0000-4000-8000-000000000706", {
        data: { appointment_date: new Date().toISOString(), status: "confirmed", type: "online", notes: "Follow-up" },
      });
      await open(page, "/dashboard", "patient");
      await page.getByRole("button", { name: "Join Video Call" }).first().click();
      const room = page.getByRole("dialog", { name: "Video consultation" });
      await expectUsable(page, room);
      await room.getByRole("button", { name: /Leave Lobby|End Call/ }).click();
      await expect(room).toBeHidden();
    });
  });
}

test.describe("phone downloads", () => {
  test.use({ viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true });

  test("home shows a still body until the visitor scrolls to it", async ({ page }) => {
    const models = [];
    page.on("request", (request) => request.url().includes("/models/") && models.push(request.url()));
    await open(page, "/");
    await expect(page.getByAltText(/Human anatomy model/)).toHaveJSProperty("complete", true);
    await page.waitForTimeout(1500);
    expect(models).toEqual([]);
    const model = page.waitForRequest(/\/models\/hero/);
    await page.mouse.wheel(0, 400);
    await model;
  });

  test("body explorer downloads the phone-sized model", async ({ page }) => {
    const model = page.waitForRequest(/\/models\/(female-)?atlas[\w-]*\.json/);
    await page.route("**/models/*.bin.gz", () => {});
    await open(page, "/body-explorer", "patient");
    expect((await model).url()).toMatch(/atlas-phone\.json$/);
  });
});

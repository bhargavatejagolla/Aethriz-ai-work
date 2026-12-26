import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { sessionFor } from "./support/fake-supabase.mjs";
import { ACCOUNTS } from "./support/fixtures.mjs";
import { AI_SENTENCES, analysisReply, answerInLanguage, openAsPatient, TRANSLATED, WEBSITE_LANGUAGES, wording } from "./support/i18n.mjs";
import { auditLayout } from "./support/layout-audit.mjs";
import { open } from "./support/open.mjs";

/** Language choice, and the core patient journeys in every website language. Gemini, SMS and Supabase are stand-ins. */

const picker = (page) => page.getByTestId("language-picker").filter({ visible: true }).first();
const documentLanguage = (page) => page.locator("html");
const cors = { "access-control-allow-origin": "*" };

/** Fails the test when a screen falls back to English because a message is missing. */
test.beforeEach(({ page }) => {
  page.on("console", (message) => {
    if (message.text().startsWith("[i18n]")) test.info().annotations.push({ type: "missing", description: message.text() });
  });
});
test.afterEach(() => {
  expect(test.info().annotations.filter((a) => a.type === "missing")).toEqual([]);
});

for (const code of WEBSITE_LANGUAGES) {
  const t = wording(code);

  test(`${code}: a guest chooses before signing in and keeps the language through registration`, async ({ page, context }) => {
    await open(page, "/");
    await picker(page).selectOption(code);
    await expect(documentLanguage(page)).toHaveAttribute("lang", code);

    await page.goto("/login");
    await expect(documentLanguage(page)).toHaveAttribute("lang", code);
    await expect(page.getByText(t("common.password"), { exact: true }).first()).toBeVisible();

    // A later visit in a new tab.
    const later = await context.newPage();
    await later.goto("http://127.0.0.1:3100/register");
    await expect(documentLanguage(later)).toHaveAttribute("lang", code);
    await later.close();

    const saved = [];
    await page.route("**/auth/v1/otp*", (route) => route.fulfill({ json: {}, headers: cors }));
    await page.route("**/auth/v1/verify*", (route) => route.fulfill({ json: sessionFor(ACCOUNTS.patient), headers: cors }));
    await page.route("**/api/auth/check-email", (route) => route.fulfill({ json: { exists: false } }));
    await page.route("**/api/auth/sync-credentials", (route) => {
      saved.push(route.request().postDataJSON());
      return route.fulfill({ json: { success: true } });
    });
    await page.route("**/api/patient/data*", async (route) => {
      if (route.request().method() !== "GET") return route.fulfill({ json: { success: true } });
      return answerInLanguage(route, code);
    });

    await page.goto("/register");
    const next = page.locator('button[type="submit"]');
    await expect(page.getByText(t("reg.create"), { exact: true })).toBeVisible();
    await next.click();
    if (code !== "en") {
      await expect(page.locator("#register-full-name")).toHaveJSProperty("validationMessage", t("common.v_required"));
    }
    await page.locator("#register-full-name").fill("Test Person");
    await page.locator("#register-email-address").fill("person@example.test");
    await page.locator("#register-password").fill("e2e-Passw0rd!");
    await page.locator('input[type="tel"]').first().fill("9000000000");
    await next.click();
    await expect(page.getByText(t("reg.personalize"), { exact: true })).toBeVisible();
    await next.click();
    await expect(page.getByText(t("reg.choose"), { exact: true })).toBeVisible();
    await page.locator("#terms").check();
    await next.click();
    const codeField = page.locator("#auth-mobileotpsection-enter-6-digit-sms-code");
    await codeField.fill("123456");
    await page.getByRole("button", { name: t("reg.verify_btn") }).click();
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 20_000 });
    await expect(documentLanguage(page)).toHaveAttribute("lang", code);
    expect(saved[0]?.profile.language).toBe(code);
  });

  test(`${code}: a patient checks in, asks the AI, finds a doctor and requests a booking`, async ({ page }) => {
    test.setTimeout(120_000);
    const saved = await openAsPatient(page, "/dashboard", code);
    await expect(documentLanguage(page)).toHaveAttribute("lang", code);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(t("dash.hello", { name: "Venkatanarasimharajuvaripeta" }));

    await test.step("check-in", async () => {
      await page.goto("/health-check-in");
      const analyse = page.getByRole("button", { name: t("checkin.analyse") });
      await analyse.click();
      await expect(page.getByText(t("checkin.e_required"))).toBeVisible();
      // Typing before the saved profile has arrived must not be overwritten by it.
      for (const [id, value] of [["age", "40"], ["height", "170"], ["weight", "70"]]) {
        await page.locator(`#health-check-in-${id}`).fill(value);
      }
      await page.getByLabel(t("checkin.sugar_level"), { exact: true }).fill("95");
      await page.getByLabel(t("checkin.sys")).fill("145");
      await page.getByLabel(t("checkin.dia")).fill("95");
      await analyse.click();
      await expect(page.getByText(t("checkin.ready"))).toBeVisible();
      await expect(page.getByText(/145\/95/).first()).toBeVisible();
      await expect(page.getByText(t("checkin.rule_badge")).first()).toBeVisible();
    });

    await test.step("AI analysis", async () => {
      const asked = [];
      let answer = { status: 502, json: { success: false, code: "AI_WRONG_LANGUAGE" } };
      await page.route("**/api/health-analysis", (route) => {
        asked.push(route.request().postDataJSON());
        return route.fulfill(answer);
      });
      await page.goto("/health-analysis");
      const submit = page.locator("form button[type=submit]").first();
      await page.waitForLoadState("networkidle").catch(() => {});
      const readings = {
        age: 40, height: 170, weight: 70, "daily-water": 2, "sleep-duration": 7,
        "systolic-bp": 145, "diastolic-bp": 95, "resting-heart-rate": 72,
      };
      for (const [id, value] of Object.entries(readings)) await page.locator(`#ai-healthlifestylepanel-${id}`).fill(String(value));
      const consent = page.locator("form input[type=checkbox]").last();
      if (!(await consent.isChecked())) await consent.check();
      await submit.click();
      await expect(page.getByText(t("ai.e_language"))).toBeVisible();
      expect(asked[0].language).toBe(code);

      answer = { status: 200, json: { success: true, data: { ...analysisReply(code), language: code, bmi: 24.2, bmiCategory: "Normal", recommendedDoctor: null } } };
      await submit.click();
      await expect(page.getByText(AI_SENTENCES[code]).first()).toBeVisible();
      // Safety wording is always there, whatever the AI returned.
      await expect(page.getByText(t("safety.ai_disclaimer")).filter({ visible: true }).first()).toBeVisible();
      await expect(page.getByText(t("safety.emergency")).filter({ visible: true }).first()).toBeVisible();
    });

    await test.step("AI chat fails, then answers", async () => {
      let answer = { status: 503, json: { code: "AI_UNAVAILABLE" } };
      const asked = [];
      await page.route("**/api/ai-chat", (route) => {
        asked.push(route.request().postDataJSON());
        return route.fulfill(answer);
      });
      await page.getByRole("button", { name: t("an.followup") }).first().click();
      const drawer = page.getByRole("dialog");
      await drawer.getByRole("button", { name: t("ai.q2") }).click();
      // The opening question and this one both failed, and neither got an invented answer.
      await expect(drawer.getByText(t("ai.e_unavailable"))).toHaveCount(2);
      await expect(drawer.getByText(t("safety.emergency"))).toBeVisible();
      answer = { status: 200, json: { reply: AI_SENTENCES[code], actionTips: [], language: code } };
      await drawer.getByRole("button", { name: t("common.retry") }).last().click();
      await expect(drawer.getByText(AI_SENTENCES[code])).toBeVisible();
      await expect(drawer.getByText(t("ai.e_unavailable"))).toHaveCount(1);
      expect(asked.at(-1)).toMatchObject({ language: code, message: t("ai.q2") });
      await page.unroute("**/api/ai-chat");
    });

    await test.step("doctors", async () => {
      await page.route("**/api/ai-chat", (route) =>
        route.fulfill({ json: { recommendedSpecialty: "Cardiology", reason: null, source: "rules" } })
      );
      await page.goto("/doctors");
      await expect(page.getByRole("heading", { name: t("doc.title") })).toBeVisible();
      // A suggestion made by simple rules must not be presented as AI.
      await expect(page.getByText(t("ai.basis_rules"))).toBeVisible();
      await page.getByPlaceholder(t("doc.search")).fill("zzzz-no-match");
      await expect(page.getByText(t("doc.none_d"))).toBeVisible();
    });

    await test.step("booking", async () => {
      await page.route("**/api/appointments", (route) =>
        route.request().method() === "POST"
          ? route.fulfill({ json: { success: true, appointment: { id: "e2e-booking-1", status: "pending" } } })
          : route.fallback()
      );
      await page.goto("/booking");
      const slot = page.locator("button:enabled", { hasText: /^\d{1,2}:\d\d [AP]M$/ }).first();
      const days = page.locator("button", { has: page.locator("span.uppercase.font-mono") });
      await expect(days.first()).toBeVisible();
      await days.last().click();
      await slot.click();
      await page.getByRole("button", { name: t("book.request") }).click();
      const dialog = page.getByRole("dialog", { name: t("book.ok_aria") });
      await expect(dialog).toContainText(t("book.ok_text"));
      await expect(dialog).toContainText("e2e-booking-1");
      await page.getByRole("button", { name: t("book.close") }).click();
    });

    await test.step("back to English", async () => {
      await page.goto("/profile");
      const select = page.locator("form select", { has: page.locator('option[value="hi"]') });
      await expect(select).toHaveValue(code);
      await select.selectOption(code === "en" ? "hi" : "en");
      await select.selectOption("en");
      await expect(documentLanguage(page)).toHaveAttribute("lang", "en");
      await expect(page.getByRole("heading", { name: "Profile Settings" })).toBeVisible();
      await expect.poll(() => saved.at(-1)?.language).toBe("en");
    });
  });
}

test.describe("order of preference", () => {
  test.describe("browser language", () => {
    test.use({ locale: "ta-IN" });
    test("a first visit follows the browser, and a saved choice beats it", async ({ page }) => {
      await open(page, "/login");
      await expect(documentLanguage(page)).toHaveAttribute("lang", "ta");
      await picker(page).selectOption("gu");
      await expect(documentLanguage(page)).toHaveAttribute("lang", "gu");
      await page.reload();
      await expect(documentLanguage(page)).toHaveAttribute("lang", "gu");
    });
  });

  test.describe("unsupported browser language", () => {
    test.use({ locale: "de-DE" });
    test("falls back to English without a notice", async ({ page }) => {
      await open(page, "/login");
      await expect(documentLanguage(page)).toHaveAttribute("lang", "en");
      await expect(page.getByTestId("language-notice")).toHaveCount(0);
    });
  });

  test("the account's language beats the one saved in the browser", async ({ page, context }) => {
    await context.addInitScript(() => {
      if (!localStorage.getItem("aethriz_preferred_language")) localStorage.setItem("aethriz_preferred_language", "bn");
    });
    await openAsPatient(page, "/dashboard", "te");
    await expect(documentLanguage(page)).toHaveAttribute("lang", "te");
  });

  test("a profile answer that arrives late does not undo a newer choice", async ({ page }) => {
    await openAsPatient(page, "/dashboard", "bn");
    let release;
    const held = new Promise((resolve) => (release = resolve));
    await page.route("**/api/patient/data*", async (route) => {
      if (route.request().method() !== "GET") return route.fulfill({ json: { success: true } });
      await held;
      await answerInLanguage(route, "bn");
    });
    const asked = page.waitForRequest((r) => r.url().includes("/api/patient/data") && r.method() === "GET");
    await page.reload();
    await asked;
    const answered = page.waitForResponse((r) => r.url().includes("/api/patient/data") && r.request().method() === "GET");
    await picker(page).selectOption("gu");
    await expect(documentLanguage(page)).toHaveAttribute("lang", "gu");
    release();
    await answered;
    await page.waitForLoadState("networkidle");
    await expect(documentLanguage(page)).toHaveAttribute("lang", "gu");
  });

  test("a damaged saved value is ignored", async ({ page, context }) => {
    await context.addInitScript(() => localStorage.setItem("aethriz_preferred_language", "xx"));
    await open(page, "/login");
    await expect(documentLanguage(page)).toHaveAttribute("lang", "en");
    await expect(page.getByRole("button", { name: /^Sign in/ })).toBeVisible();
  });
});

test("the picker works with the keyboard and says what is a draft", async ({ page }) => {
  await open(page, "/login");
  const select = picker(page);
  await expect(select).toHaveAccessibleName("Choose language");
  await select.focus();
  // Open the menu, move to the next language, choose it. Arrowing alone does not switch the page.
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(documentLanguage(page)).toHaveAttribute("lang", "en");
  await page.keyboard.press("Enter");
  await expect(documentLanguage(page)).toHaveAttribute("lang", "hi");
  await expect(page.getByTestId("language-notice")).toContainText(wording("hi")("lang.draft_note"));
});

const CORE = [
  ["home", "/"], ["login", "/login"], ["register", "/register"], ["contact", "/contact"],
  ["dashboard", "/dashboard", true], ["health-analysis", "/health-analysis", true], ["health-check-in", "/health-check-in", true],
  ["doctors", "/doctors", true], ["booking", "/booking", true], ["profile", "/profile", true],
];

async function openCore(page, path, code, patient) {
  await page.context().addInitScript((lang) => localStorage.setItem("aethriz_preferred_language", lang), code);
  if (patient) await openAsPatient(page, path, code);
  else await open(page, path);
  await expect(documentLanguage(page)).toHaveAttribute("lang", code);
  await page.waitForTimeout(400);
}

/** Translated text is longer and taller than English, so the narrowest phone gets the full layout check. */
for (const code of TRANSLATED) {
  test.describe(`layout ${code}`, () => {
    test.use({ viewport: { width: 320, height: 568 } });
    for (const [name, path, patient] of CORE) {
      test(name, async ({ page }) => {
        await openCore(page, path, code, patient);
        const result = await page.evaluate(auditLayout);
        for (const key of ["shifted", "overflow", "clipped", "covered", "tiny", "small", "zoom"]) expect.soft(result[key], key).toEqual([]);
        expect.soft(result.pageScrollsX, "page scrolls sideways").toBe(false);
      });
    }
  });
}

for (const [name, path, patient] of CORE) {
  test(`${name} in Hindi has no WCAG A/AA violations`, async ({ page }) => {
    await openCore(page, path, "hi", patient);
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.html.slice(0, 160)}`))).toEqual([]);
  });
}

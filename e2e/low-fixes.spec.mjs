import { expect, test } from "@playwright/test";
import { randomInt } from "node:crypto";
import { ACCOUNTS } from "./support/fixtures.mjs";
import { open } from "./support/open.mjs";
import { as, DB } from "./support/visits.mjs";

/** The low-severity bugs from the 30 December 2026 QA audit. */

/** A caller of its own, so one test never spends another's request limit. */
const from = () => ({ "x-real-ip": `198.51.${randomInt(256)}.${randomInt(256)}` });
const rows = async (request, query) => (await request.get(`${DB}/${query}`)).json();

/** Collects everything the browser says the security policy does not allow. */
const watchPolicy = (page) =>
  page.addInitScript(() => {
    window.__blocked = [];
    document.addEventListener("securitypolicyviolation", (e) => window.__blocked.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
const blocked = (page) => page.evaluate(() => [...new Set(window.__blocked)]);

test.describe("SEC-10: the security policy is enforced", () => {
  test("it is sent as a rule, not a report", async ({ request }) => {
    const headers = (await request.get("/login")).headers();
    expect(headers["content-security-policy-report-only"]).toBeUndefined();
    expect(headers["content-security-policy"]).toContain("object-src 'none'");
    expect(headers["content-security-policy"]).not.toContain("'unsafe-eval'");
  });

  for (const [role, paths] of [
    [undefined, ["/", "/login", "/register", "/contact", "/join-team", "/stories"]],
    ["patient", ["/dashboard", "/body-explorer", "/health-analysis", "/booking", "/profile", "/subscription", "/stories"]],
    ["doctor", ["/doctor-portal", "/doctor/appointments", "/doctor/profile", "/doctor/articles"]],
    ["admin", ["/admin"]],
  ]) {
    test(`${role || "guest"} pages load with nothing blocked`, async ({ page }) => {
      test.setTimeout(150_000);
      await watchPolicy(page);
      await open(page, paths[0], role);
      const found = [];
      for (const path of paths) {
        await page.goto(path, { waitUntil: "load" });
        await page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => {});
        if (path === "/body-explorer") await page.waitForTimeout(4_000);
        found.push(...(await blocked(page)).map((v) => `${path}: ${v}`));
      }
      expect(found).toEqual([]);
    });
  }

  test("the payment window is still allowed", async ({ page }) => {
    await page.route("https://*.razorpay.com/**", (route) =>
      route.fulfill({ contentType: "application/javascript", headers: { "access-control-allow-origin": "*" }, body: "window.__rzp = true;" }),
    );
    await watchPolicy(page);
    await open(page, "/subscription", "patient");
    await page.evaluate(async () => {
      const load = (tag, src) =>
        new Promise((done) => {
          const el = Object.assign(document.createElement(tag), { src, onload: done, onerror: done });
          document.body.append(el);
          setTimeout(done, 3_000);
        });
      await load("script", "https://checkout.razorpay.com/v1/checkout.js");
      await load("iframe", "https://api.razorpay.com/v1/checkout/public");
      await fetch("https://lumberjack.razorpay.com/v1/track").catch(() => {});
    });
    expect(await page.evaluate(() => window.__rzp)).toBe(true);
    expect(await blocked(page)).toEqual([]);
  });
});

test("SEC-11: a made-up forwarding address does not reset the limit", async ({ request }) => {
  const caller = from();
  const statuses = [];
  for (let i = 0; i < 21; i++) {
    const res = await request.post("/api/auth/check-email", {
      headers: { ...caller, "x-forwarded-for": `203.0.113.${i}` },
      data: { email: `nobody${i}@example.test` },
    });
    statuses.push(res.status());
  }
  expect(statuses.at(-1)).toBe(429);
});

test.describe("SEC-12: the contact form checks what it is sent", () => {
  const good = { name: "Priya Das", email: "priya.das@example.test", message: "Please call me back about a visit." };
  const send = (request, data) => request.post("/api/contact", { headers: { "content-type": "application/json", ...from() }, data });

  test("broken JSON is refused, not a server error", async ({ request }) => {
    expect((await send(request, Buffer.from("{oops"))).status()).toBe(400);
  });

  test("wrong types and very long text are refused", async ({ request }) => {
    for (const bad of [{ name: ["Priya", "Das"] }, { message: { text: "hello" } }, { phone: 9876543210 }, { message: "a".repeat(20_000) }]) {
      expect((await send(request, { ...good, ...bad })).status(), JSON.stringify(bad).slice(0, 60)).toBe(400);
    }
    expect((await send(request, good)).status()).toBe(200);
  });
});

test.describe("FUN-12: junk names and applications are refused", () => {
  const JUNK = "12345 🙂 <x>";
  const REAL_NAME = "Please enter your real name (letters only).";
  const message = { email: "someone@example.test", message: "Please call me back about a visit." };
  const application = {
    fullName: "Dr. Sarah Lin, MD (Cardiology)",
    email: "sarah.lin@example.test",
    phone: "+91 98765 43210",
    role: "Clinical Cardiologist",
    licenseNo: "MCI-49201",
    hospitalAffiliation: "Apollo Hospitals",
    yearsExperience: "8",
    statement: "Twelve years in preventive cardiology and video consultations.",
  };
  const post = (request, url, data) => request.post(url, { headers: from(), data });

  test("contact messages need a real name, in any script", async ({ request }) => {
    expect((await post(request, "/api/contact", { ...message, name: JUNK })).status()).toBe(400);
    expect((await post(request, "/api/contact", { ...message, name: "ପ୍ରିୟା ଦାସ" })).status()).toBe(200);
    expect((await post(request, "/api/contact", { ...message, name: "Mary-Anne O'Neil" })).status()).toBe(200);
  });

  test("a team application of single letters is refused", async ({ request }) => {
    const junk = Object.fromEntries(Object.keys(application).map((key) => [key, "a"]));
    expect((await post(request, "/api/join-team", { ...junk, email: "junk@example.test" })).status()).toBe(400);
    for (const bad of [{ fullName: JUNK }, { phone: "x" }, { licenseNo: "x" }, { hospitalAffiliation: "x" }, { statement: "x" }, { yearsExperience: "400" }]) {
      expect((await post(request, "/api/join-team", { ...application, ...bad })).status(), JSON.stringify(bad)).toBe(400);
    }
    expect((await post(request, "/api/join-team", application)).status()).toBe(200);
  });

  test("broken JSON on the application form is refused", async ({ request }) => {
    const res = await request.post("/api/join-team", { headers: { "content-type": "application/json", ...from() }, data: Buffer.from("{oops") });
    expect(res.status()).toBe(400);
  });

  test("patient sign-up asks for a real name", async ({ page }) => {
    await open(page, "/register");
    await page.getByLabel("Full name").fill(JUNK);
    await page.getByLabel("Email address").fill("new.person@example.test");
    await page.getByLabel("Password", { exact: true }).fill("Str0ng!pass");
    await page.getByLabel(/mobile/i).first().fill("9876543210");
    await page.getByRole("button", { name: /^(Next|Continue)/ }).first().click();
    await expect(page.getByText(REAL_NAME)).toBeVisible();
  });

  test("a saved profile cannot be renamed to junk, and an old name still saves", async ({ request }) => {
    const headers = as(ACCOUNTS.spareDoctor);
    const save = (data) => request.patch("/api/doctor/profile", { headers, data });
    const [before] = await rows(request, `doctor_profiles?user_id=eq.${ACCOUNTS.spareDoctor.id}`);
    expect((await save({ name: JUNK })).status()).toBe(400);
    // The seeded name has a digit in it, as some accounts made before this rule will.
    expect((await save({ name: before.name, bio: "Updated." })).status()).toBe(200);
    const patient = await request.patch("/api/patient/data", { headers: as(ACCOUNTS.sparePatient), data: { name: JUNK } });
    expect(patient.status()).toBe(400);
  });
});

test.describe("AUTH-03: a suspended user is signed out", () => {
  const NOTICE = "This account is suspended. Please contact us for help.";
  const setStatus = (request, status) => request.patch(`${DB}/users?id=eq.${ACCOUNTS.sparePatient.id}`, { data: { status } });
  const token = (page) => page.evaluate(() => localStorage.getItem("sb-127-auth-token"));
  test.describe.configure({ mode: "serial" });
  test.afterEach(async ({ request }) => {
    await setStatus(request, "active");
  });

  test("someone already signed in is sent to the sign-in page", async ({ page, request }) => {
    await open(page, "/dashboard", "sparePatient");
    await setStatus(request, "suspended");
    await page.reload();
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByText(NOTICE)).toBeVisible();
    expect(await token(page)).toBeNull();
  });

  test("a doctor is signed out too", async ({ page, request }) => {
    const set = (status) => request.patch(`${DB}/users?id=eq.${ACCOUNTS.leavingDoctor.id}`, { data: { status } });
    await open(page, "/doctor-portal", "leavingDoctor");
    await set("suspended");
    try {
      await page.reload();
      await expect(page).toHaveURL(/\/login/);
      await expect(page.getByText(NOTICE)).toBeVisible();
    } finally {
      await set("active");
    }
  });

  test("signing in says the account is suspended", async ({ page, request }) => {
    await setStatus(request, "suspended");
    await open(page, "/login");
    await page.getByLabel("Email address").fill(ACCOUNTS.sparePatient.email);
    await page.getByLabel("Password", { exact: true }).fill(ACCOUNTS.sparePatient.password);
    await page.getByRole("button", { name: /^Sign in/ }).click();
    await expect(page.getByText(NOTICE)).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
    expect(await token(page)).toBeNull();
  });
});

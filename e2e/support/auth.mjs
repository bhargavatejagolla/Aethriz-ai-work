import { ACCOUNTS, ADMIN } from "./fixtures.mjs";
import { sessionFor } from "./fake-supabase.mjs";

/** Signs a browser context in the way the app stores it: a Supabase session, or the httpOnly admin cookie. */
export async function signIn(context, role, baseURL) {
  if (!role) return;
  if (role === "admin") {
    const res = await context.request.post(`${baseURL}/api/auth/admin-login`, { data: ADMIN });
    if (!res.ok()) throw new Error(`admin sign-in failed: ${res.status()}`);
    // The cookie is Secure, which WebKit refuses on http://127.0.0.1. Re-add the same cookie without the flag for this local run.
    const [, name, value] = res.headers()["set-cookie"].match(/^([^=]+)=([^;]*)/);
    await context.addCookies([{ name, value: value, url: baseURL, httpOnly: true, sameSite: "Lax" }]);
    return;
  }
  const a = ACCOUNTS[role];
  await context.addInitScript(([session, user]) => {
    if (sessionStorage.getItem("e2e_seeded")) return;
    sessionStorage.setItem("e2e_seeded", "1");
    localStorage.setItem("sb-127-auth-token", session);
    localStorage.setItem("aethriz_session", user);
  }, [JSON.stringify(sessionFor(a)), JSON.stringify({ id: a.id, name: a.name, email: a.email, role: a.role, language: "en" })]);
}

/** Third-party requests make runs slow and flaky; nothing under test depends on them. */
export async function blockThirdParties(context) {
  await context.route((url) => !["127.0.0.1", "localhost"].includes(url.hostname), (route) => route.abort());
}

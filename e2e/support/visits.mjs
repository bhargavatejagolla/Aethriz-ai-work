import { sessionFor } from "./fake-supabase.mjs";
import { ACCOUNTS } from "./fixtures.mjs";

export const DB = "http://127.0.0.1:54321/rest/v1";
export const id = (n) => `00000000-0000-4000-8000-000000000${n}`;

export const bearer = (token) => ({ authorization: `Bearer ${token}` });
export const as = (account) => bearer(sessionFor(account).access_token);
export const asPatient = () => as(ACCOUNTS.patient);

/** A signed-in token that says how, and how long ago, the person proved who they are. */
export function tokenFor(account, method, ageSeconds = 0) {
  const b64 = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const claims = { sub: account.id, exp: now + 3600, role: "authenticated", amr: [{ method, timestamp: now - ageSeconds }] };
  return `${b64({ alg: "HS256", typ: "JWT" })}.${b64(claims)}.e2e`;
}

/** Runs `run` with a visit of its own, copied from one between the test patient and doctor, then removes it. */
export async function withVisit(request, visitId, fields, run) {
  const [source] = await (await request.get(`${DB}/appointments?id=eq.${id(706)}`)).json();
  await request.post(`${DB}/appointments`, { data: { ...source, id: visitId, ...fields } });
  try {
    await run();
  } finally {
    await request.delete(`${DB}/appointments?id=eq.${visitId}`);
  }
}
export const stored = async (request, visitId) => (await (await request.get(`${DB}/appointments?id=eq.${visitId}`)).json())[0];
export const inDays = (days, time) => `${new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)}T${time}:00.000Z`;

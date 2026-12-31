/**
 * In-memory stand-in for Supabase Auth + PostgREST, used only by the e2e suite.
 * The real Next.js API routes run against it, so tests exercise production code paths.
 */
import http from "node:http";
import { randomUUID } from "node:crypto";
import { ACCOUNTS, tables } from "./fixtures.mjs";

const PORT = Number(process.env.FAKE_SUPABASE_PORT || 54321);
let db = structuredClone(tables);

const b64 = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");
const authUser = (a) => ({
  id: a.id, aud: "authenticated", role: "authenticated", email: a.email, phone: a.phone || "",
  email_confirmed_at: "2026-01-01T00:00:00Z", app_metadata: {}, created_at: "2026-01-01T00:00:00Z",
  user_metadata: { full_name: a.name, role: a.role, anatomy_profile: "female", age_group: "adult" },
});
export function sessionFor(account) {
  const exp = Math.floor(Date.now() / 1000) + 86_400;
  return {
    access_token: `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: account.id, exp, role: "authenticated" })}.e2e`,
    refresh_token: `e2e-${account.id}`, token_type: "bearer", expires_in: 86_400, expires_at: exp, user: authUser(account),
  };
}

const splitTop = (s) => s.match(/(?:[^,(]|\([^)]*\))+/g) || [];
function test(row, column, expr) {
  const [, not, op, raw] = expr.match(/^(not\.)?(\w+)\.(.*)$/s) || [];
  const value = row[column];
  const text = value == null ? "null" : String(value);
  const like = () => new RegExp(`^${raw.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/[%*]/g, ".*")}$`, "i").test(text);
  const ops = {
    eq: () => text === raw, neq: () => text !== raw, is: () => text === raw, ilike: like, like,
    gt: () => text > raw, gte: () => text >= raw, lt: () => text < raw, lte: () => text <= raw,
    in: () => raw.slice(1, -1).split(",").map((v) => v.replace(/^"|"$/g, "")).includes(text),
  };
  const hit = ops[op] ? ops[op]() : true;
  return not ? !hit : hit;
}
const RESERVED = new Set(["select", "order", "limit", "offset", "on_conflict", "columns"]);
function matches(row, params) {
  for (const [key, expr] of params) {
    if (RESERVED.has(key)) continue;
    if (key === "or") {
      const any = splitTop(expr.slice(1, -1)).some((c) => { const i = c.indexOf("."); return test(row, c.slice(0, i), c.slice(i + 1)); });
      if (!any) return false;
    } else if (!test(row, key, expr)) return false;
  }
  return true;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const send = (status, body, headers = {}) => {
    res.writeHead(status, { "content-type": "application/json", "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "access-control-expose-headers": "*", ...headers });
    res.end(body === undefined || req.method === "HEAD" ? undefined : JSON.stringify(body));
  };
  if (req.method === "OPTIONS") return send(204);
  if (url.pathname === "/__reset") {
    db = structuredClone(tables);
    return send(204);
  }
  let raw = "";
  for await (const chunk of req) raw += chunk;
  let body = {};
  try { body = raw ? JSON.parse(raw) : {}; } catch { /* binary upload */ }

  const path = url.pathname;
  const accounts = Object.values(ACCOUNTS);
  if (path === "/health") return send(200, { ok: true });
  if (path === "/auth/v1/token") {
    const account = url.searchParams.get("grant_type") === "refresh_token"
      ? accounts.find((a) => body.refresh_token === `e2e-${a.id}`)
      : accounts.find((a) => a.email === body.email && a.password === body.password);
    return account ? send(200, sessionFor(account)) : send(400, { code: "invalid_credentials", msg: "Invalid login credentials" });
  }
  if (path === "/auth/v1/user") {
    try {
      const { sub } = JSON.parse(Buffer.from((req.headers.authorization || "").split(".")[1], "base64url"));
      const account = accounts.find((a) => a.id === sub);
      if (account) return send(200, authUser(account));
    } catch { /* fall through */ }
    return send(401, { code: "bad_jwt", msg: "invalid JWT" });
  }
  if (path === "/auth/v1/logout") return send(204);
  if (path === "/auth/v1/admin/users") return send(200, { users: accounts.map(authUser), aud: "authenticated" });
  if (path.startsWith("/auth/v1/admin/users/")) {
    const account = accounts.find((a) => path.endsWith(a.id));
    return account ? send(200, authUser(account)) : send(404, { msg: "User not found" });
  }

  const table = path.match(/^\/rest\/v1\/(\w+)$/)?.[1];
  if (!table || !db[table]) return send(404, { message: `No fake for ${req.method} ${path}` });
  const params = [...url.searchParams];
  const single = String(req.headers.accept).includes("vnd.pgrst.object");
  let rows;
  if (req.method === "POST") {
    const conflict = url.searchParams.get("on_conflict");
    rows = [body].flat().map((input) => {
      const old = conflict && db[table].find((r) => r[conflict] === input[conflict]);
      if (old) return Object.assign(old, input);
      const now = new Date().toISOString();
      const row = { id: randomUUID(), created_at: now, updated_at: now, ...input };
      db[table].push(row);
      return row;
    });
  } else {
    rows = db[table].filter((r) => matches(r, params));
    if (req.method === "PATCH") rows.forEach((r) => Object.assign(r, body));
    if (req.method === "DELETE") db[table] = db[table].filter((r) => !rows.includes(r));
  }
  const total = rows.length;
  const order = url.searchParams.get("order")?.split(",")[0].split(".");
  if (order) rows = [...rows].sort((a, b) => String(a[order[0]]).localeCompare(String(b[order[0]])) * (order[1] === "desc" ? -1 : 1));
  const limit = Number(url.searchParams.get("limit") || 0);
  if (limit) rows = rows.slice(0, limit);
  const range = { "content-range": `${total ? `0-${rows.length - 1}` : "*"}/${total}` };
  if (single) return rows.length === 1 ? send(200, rows[0], range) : send(406, { code: "PGRST116", details: `The result contains ${rows.length} rows`, message: "JSON object requested, multiple (or no) rows returned" });
  return send(req.method === "POST" ? 201 : 200, rows, range);
});

if (process.argv[1]?.endsWith("fake-supabase.mjs")) {
  server.listen(PORT, "127.0.0.1", () => console.log(`fake supabase on ${PORT}`));
}

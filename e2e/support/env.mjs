import { ADMIN } from "./fixtures.mjs";

/** Local-only values. The app talks to the in-memory fake server, never to a real project. */
export const E2E_ENV = {
  NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "e2e-placeholder-key",
  SUPABASE_SECRET_KEY: "e2e-placeholder",
  ADMIN_EMAIL: ADMIN.email,
  ADMIN_PASSWORD: ADMIN.password,
  ADMIN_SESSION_SECRET: "e2e-session-secret",
};

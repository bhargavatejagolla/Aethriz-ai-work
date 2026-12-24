import crypto from "crypto";
import { NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  WEBSITE_DB_SCHEMA,
  getSupabaseSecretKey,
  getSupabaseUrl,
} from "@backend/lib/supabase/config";

export const ADMIN_COOKIE_NAME = "aethriz_admin_session";

function constantTimeStringMatch(a: string, b: string): boolean {
  const hashA = crypto.createHash("sha256").update(a).digest();
  const hashB = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function getAdminCredentials(): { email: string; password: string } | null {
  const email = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || "";
  if (!email || !password) {
    return null;
  }
  return { email, password };
}

export function isAuthorizedAdminEmail(email: string): boolean {
  const creds = getAdminCredentials();
  if (!creds) return false;
  return constantTimeStringMatch(email.trim().toLowerCase(), creds.email);
}

export function isValidAdminCredentials(email: string, password: string): boolean {
  const creds = getAdminCredentials();
  if (!creds) return false;
  const cleanEmail = email.trim().toLowerCase();
  return (
    constantTimeStringMatch(cleanEmail, creds.email) &&
    constantTimeStringMatch(password, creds.password)
  );
}

function getSigningSecret(): string {
  const secret =
    process.env.ADMIN_SESSION_SECRET ||
    process.env.SUPABASE_SECRET_KEY ||
    "";
  if (!secret) {
    throw new Error(
      "Missing ADMIN_SESSION_SECRET or SUPABASE_SECRET_KEY in environment configuration."
    );
  }
  return secret;
}

export interface AdminTokenPayload {
  email: string;
  role: "admin";
  iat: number;
  exp: number;
}

export function createAdminToken(email: string): string {
  const now = Date.now();
  const payload: AdminTokenPayload = {
    email: email.trim().toLowerCase(),
    role: "admin",
    iat: now,
    exp: now + 24 * 60 * 60 * 1000, // 24 hours
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(encodedPayload)
    .digest("base64url");
  return `${encodedPayload}.${sig}`;
}

export function verifyAdminToken(token?: string | null): AdminTokenPayload | null {
  if (!token || !token.includes(".")) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;

  const [encodedPayload, providedSig] = parts;

  try {
    const expectedSig = crypto
      .createHmac("sha256", getSigningSecret())
      .update(encodedPayload)
      .digest("base64url");

    const a = Buffer.from(providedSig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }

    const parsed = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8")
    ) as AdminTokenPayload;

    if (
      parsed.role !== "admin" ||
      !isAuthorizedAdminEmail(parsed.email) ||
      typeof parsed.exp !== "number" ||
      parsed.exp < Date.now()
    ) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

export function verifyAdminRequest(req: NextRequest): AdminTokenPayload | null {
  const token = req.cookies.get(ADMIN_COOKIE_NAME)?.value;
  return verifyAdminToken(token);
}

export function getSupabaseAdminClient() {
  const supabaseUrl = getSupabaseUrl();
  const supabaseSecretKey = getSupabaseSecretKey();

  // The database has no generated types yet, so rows are untyped here.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return createClient<any, typeof WEBSITE_DB_SCHEMA>(
    supabaseUrl,
    supabaseSecretKey,
    {
      db: { schema: WEBSITE_DB_SCHEMA },
      auth: { persistSession: false, autoRefreshToken: false },
    }
  );
}

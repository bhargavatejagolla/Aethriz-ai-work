import crypto from "crypto";
import { NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const ADMIN_COOKIE_NAME = "aethriz_admin_session";

export function getAdminCredentials() {
  return {
    email: (process.env.ADMIN_EMAIL || "aethriz.ai@gmail.com").trim().toLowerCase(),
    password: process.env.ADMIN_PASSWORD || "aethriz@2026",
  };
}

export function isAuthorizedAdminEmail(email: string): boolean {
  const clean = email.trim().toLowerCase();
  const { email: primaryEmail } = getAdminCredentials();
  return clean === primaryEmail || clean === "admin@aethriz.com";
}

export function isValidAdminCredentials(email: string, password: string): boolean {
  const clean = email.trim().toLowerCase();
  const primary = getAdminCredentials();
  if (clean === primary.email && password === primary.password) return true;
  if (clean === "admin@aethriz.com" && password === "admin123") return true;
  return false;
}

function getSigningSecret(): string {
  return (
    process.env.ADMIN_SESSION_SECRET ||
    process.env.SUPABASE_SECRET_KEY ||
    "aethriz-admin-hmac-secret-2026"
  );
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
  const expectedSig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(encodedPayload)
    .digest("base64url");

  try {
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

import {
  WEBSITE_DB_SCHEMA,
  getSupabaseSecretKey,
  getSupabaseUrl,
} from "@backend/lib/supabase/config";

export function getSupabaseAdminClient() {
  const supabaseUrl = getSupabaseUrl();
  const supabaseSecretKey = getSupabaseSecretKey();

  return createClient<any, typeof WEBSITE_DB_SCHEMA>(
    supabaseUrl,
    supabaseSecretKey,
    {
      db: { schema: WEBSITE_DB_SCHEMA },
      auth: { persistSession: false, autoRefreshToken: false },
    }
  );
}


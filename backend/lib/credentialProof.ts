import { createClient } from "@supabase/supabase-js";
import { getSupabasePublishableKey, getSupabaseUrl } from "./supabase/config";

const PROOF_WINDOW_SECONDS = 60 * 60;
const PROVES_POSSESSION = new Set(["otp", "magiclink", "recovery"]);

/**
 * True when this sign-in came from a one-time code or link within the last hour.
 * It only reads the token, so call it after Supabase has verified that token.
 */
export function recentlyProvedIdentity(token: string, now = Date.now()): boolean {
  try {
    const claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8")) as {
      amr?: Array<{ method?: string; timestamp?: number }>;
    };
    return (claims.amr ?? []).some(
      (step) => PROVES_POSSESSION.has(step.method ?? "") && now / 1000 - (step.timestamp ?? 0) < PROOF_WINDOW_SECONDS
    );
  } catch {
    return false;
  }
}

/** Checked on a throwaway client, so the sign-in never attaches itself to the service-role one. */
export async function isCurrentPassword(email: string, password: string): Promise<boolean> {
  const client = createClient(getSupabaseUrl(), getSupabasePublishableKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await client.auth.signInWithPassword({ email, password });
  return !error;
}

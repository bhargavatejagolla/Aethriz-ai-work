"use client";

import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";
import { WEBSITE_DB_SCHEMA } from "@backend/lib/supabase/config";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type WebsiteBrowserClient = SupabaseClient<any, typeof WEBSITE_DB_SCHEMA>;

let browserClient: WebsiteBrowserClient | null = null;
const edgeCooldownUntil = new Map<string, number>();
const EDGE_UNREACHABLE_COOLDOWN_MS = 60_000;

export function isSupabaseConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = (
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  )?.trim();
  return Boolean(url && key);
}

export function createClient(): WebsiteBrowserClient | null {
  return getSupabaseClient();
}

export function getSupabaseClient(): WebsiteBrowserClient | null {
  if (browserClient) return browserClient;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = (
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  )?.trim();
  if (!url || !key) return null;

  const globalForSupabase = globalThis as unknown as {
    __aethrizSupabaseClient?: WebsiteBrowserClient;
  };
  if (typeof window !== "undefined" && globalForSupabase.__aethrizSupabaseClient) {
    browserClient = globalForSupabase.__aethrizSupabaseClient;
    return browserClient;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  browserClient = createSupabaseClient<any, typeof WEBSITE_DB_SCHEMA>(url, key, {
    db: { schema: WEBSITE_DB_SCHEMA },
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  if (typeof window !== "undefined") {
    globalForSupabase.__aethrizSupabaseClient = browserClient;
  }
  return browserClient;
}

export async function invokeEdgeFunction<T = Record<string, unknown>>(
  functionName: string,
  options: {
    method?: "GET" | "POST" | "DELETE" | "PATCH";
    body?: unknown;
    idempotencyKey?: string;
  } = {}
): Promise<{ status: number; ok: boolean; data: T | null; error?: string }> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = (
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  )?.trim();
  if (!supabaseUrl || !anonKey) {
    return {
      status: 503,
      ok: false,
      data: null,
      error: "Supabase environment variables are not configured.",
    };
  }

  const client = getSupabaseClient();
  const session = client ? (await client.auth.getSession()).data.session : null;

  const headers: Record<string, string> = {
    apikey: anonKey,
    "Content-Type": "application/json",
  };
  if (session?.access_token) {
    headers.Authorization = `Bearer ${session.access_token}`;
  }
  if (options.idempotencyKey) {
    headers["x-idempotency-key"] = options.idempotencyKey;
  }

  const blockedUntil = edgeCooldownUntil.get(functionName) || 0;
  if (Date.now() < blockedUntil) {
    return {
      status: 0,
      ok: false,
      data: null,
      error: `Edge function '${functionName}' temporarily skipped after network/CORS error.`,
    };
  }

  try {
    const method = options.method || "POST";
    const targetUrl =
      functionName === "check-user-credits" && (method === "GET" || method === "POST")
        ? "/api/edge/check-user-credits"
        : `${supabaseUrl}/functions/v1/${functionName}`;

    const res = await fetch(targetUrl, {
      method,
      headers,
      body:
        method === "GET" || method === "DELETE"
          ? undefined
          : JSON.stringify(options.body ?? {}),
    });

    edgeCooldownUntil.delete(functionName);
    const payload = (await res.json().catch(() => null)) as
      | (T & { error?: string; ok?: boolean })
      | null;

    const effectiveOk =
      res.ok && (payload === null || payload.ok !== false);

    return {
      status: res.status,
      ok: effectiveOk,
      data: payload,
      error: payload?.error,
    };
  } catch (err: unknown) {
    edgeCooldownUntil.set(functionName, Date.now() + EDGE_UNREACHABLE_COOLDOWN_MS);
    return {
      status: 0,
      ok: false,
      data: null,
      error:
        err instanceof Error
          ? err.message
          : `Unable to reach edge function '${functionName}'.`,
    };
  }
}

"use client";

import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";
import { WEBSITE_DB_SCHEMA } from "@backend/lib/supabase/config";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type WebsiteBrowserClient = SupabaseClient<any, typeof WEBSITE_DB_SCHEMA>;

let browserClient: WebsiteBrowserClient | null = null;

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

  try {
    const res = await fetch(`${supabaseUrl}/functions/v1/${functionName}`, {
      method: options.method || "POST",
      headers,
      body:
        options.method === "GET" || options.method === "DELETE"
          ? undefined
          : JSON.stringify(options.body ?? {}),
    });

    const payload = (await res.json().catch(() => null)) as
      | (T & { error?: string })
      | null;

    return {
      status: res.status,
      ok: res.ok,
      data: payload,
      error: payload?.error,
    };
  } catch (err: unknown) {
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

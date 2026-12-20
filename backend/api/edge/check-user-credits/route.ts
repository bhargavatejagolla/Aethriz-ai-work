import { NextRequest, NextResponse } from "next/server";
import { getSupabasePublishableKey, getSupabaseUrl } from "@backend/lib/supabase/config";

const COOLDOWN_MS = 60_000;

const globalForEdge = globalThis as unknown as {
  __aethrizCheckCreditsUnavailableUntil?: number;
};

async function forwardCheckCredits(req: NextRequest, method: "GET" | "POST") {
  const unavailableUntil = globalForEdge.__aethrizCheckCreditsUnavailableUntil || 0;
  if (Date.now() < unavailableUntil) {
    return NextResponse.json(
      { ok: false, deployed: false, credits: null },
      { status: 200 }
    );
  }

  let supabaseUrl = "";
  let publishableKey = "";
  try {
    supabaseUrl = getSupabaseUrl();
    publishableKey = getSupabasePublishableKey();
  } catch {
    return NextResponse.json(
      { ok: false, deployed: false, credits: null },
      { status: 200 }
    );
  }

  const headers: Record<string, string> = {
    apikey: publishableKey,
    "Content-Type": "application/json",
  };
  const authHeader = req.headers.get("authorization");
  if (authHeader) {
    headers.Authorization = authHeader;
  }

  let bodyText: string | undefined;
  if (method === "POST") {
    bodyText = await req.text().catch(() => "{}");
  }

  try {
    const res = await fetch(`${supabaseUrl}/functions/v1/check-user-credits`, {
      method,
      headers,
      body: method === "POST" ? bodyText || "{}" : undefined,
      signal: AbortSignal.timeout(4000),
      cache: "no-store",
    });

    if (!res.ok) {
      if (res.status === 404 || res.status >= 500) {
        globalForEdge.__aethrizCheckCreditsUnavailableUntil = Date.now() + COOLDOWN_MS;
      }
      const errJson = await res.json().catch(() => null);
      return NextResponse.json(
        errJson && typeof errJson === "object"
          ? { ok: false, ...errJson }
          : { ok: false, deployed: false, credits: null },
        { status: res.status === 401 ? 401 : 200 }
      );
    }

    globalForEdge.__aethrizCheckCreditsUnavailableUntil = 0;
    const data = await res.json().catch(() => ({ ok: false, credits: null }));
    return NextResponse.json(data, { status: 200 });
  } catch {
    globalForEdge.__aethrizCheckCreditsUnavailableUntil = Date.now() + COOLDOWN_MS;
    return NextResponse.json(
      { ok: false, deployed: false, credits: null },
      { status: 200 }
    );
  }
}

export async function GET(req: NextRequest) {
  return forwardCheckCredits(req, "GET");
}

export async function POST(req: NextRequest) {
  return forwardCheckCredits(req, "POST");
}

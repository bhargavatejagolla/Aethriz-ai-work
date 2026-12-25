import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@backend/lib/adminAuth";
import { WEBSITE_DB_SCHEMA } from "@backend/lib/supabase/config";
import { errorMessage } from "@backend/lib/errorMessage";

/**
 * Backend Health & Schema Verification Endpoint
 *
 * Verifies `.env` Supabase credentials and confirms whether the isolated
 * `website` schema has been created and exposed in Supabase Data API.
 */
export async function GET() {
  try {
    const supabaseAdmin = getSupabaseAdminClient();

    // Use GET (limit 1) first so PostgREST returns full error JSON (e.g., PGRST106)
    const probe = await supabaseAdmin.from("users").select("id").limit(1);

    if (probe.error) {
      console.error("[Health Check Error]:", probe.error.code, probe.error.message);
      return NextResponse.json({ ok: false }, { status: 503 });
    }

    // Public endpoint: report that the database answers, never how many people use it.
    return NextResponse.json({ ok: true, schema: WEBSITE_DB_SCHEMA });
  } catch (err) {
    console.error("[Health Check Exception]:", errorMessage(err, "Supabase configuration error"));
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}

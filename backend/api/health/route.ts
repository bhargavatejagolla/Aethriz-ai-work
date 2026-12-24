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
      const errMsg = probe.error.message || probe.error.code || "Schema probe failed";
      return NextResponse.json(
        {
          ok: false,
          schema: WEBSITE_DB_SCHEMA,
          code: probe.error.code || null,
          error: errMsg,
          hint:
            probe.error.code === "PGRST106" || errMsg.includes("Invalid schema")
              ? "Run supabase/website_schema.sql in Supabase SQL Editor and add 'website' to Project Settings -> Data API -> Exposed schemas."
              : "Ensure supabase/website_schema.sql has been executed in Supabase SQL Editor.",
        },
        { status: 503 }
      );
    }

    const [usersCheck, doctorsCheck, profilesCheck, appointmentsCheck] =
      await Promise.all([
        supabaseAdmin.from("users").select("id", { count: "exact", head: true }),
        supabaseAdmin.from("doctor_profiles").select("id", { count: "exact", head: true }),
        supabaseAdmin.from("user_profiles").select("id", { count: "exact", head: true }),
        supabaseAdmin.from("appointments").select("id", { count: "exact", head: true }),
      ]);

    return NextResponse.json({
      ok: true,
      schema: WEBSITE_DB_SCHEMA,
      counts: {
        users: usersCheck.count || 0,
        doctors: doctorsCheck.count || 0,
        patients: profilesCheck.count || 0,
        appointments: appointmentsCheck.count || 0,
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        schema: WEBSITE_DB_SCHEMA,
        error: errorMessage(err, "Supabase configuration error"),
      },
      { status: 500 }
    );
  }
}

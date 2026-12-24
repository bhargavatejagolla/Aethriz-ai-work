import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@backend/lib/adminAuth";
import { formatDoctorRecord } from "@backend/lib/data";

/**
 * The public directory. Stored rows also hold phone numbers and licence file paths, so browsers get
 * only the public fields from here instead of reading the table.
 */
export async function GET() {
  const { data, error } = await getSupabaseAdminClient()
    .from("doctor_profiles")
    .select("*")
    .eq("verification_status", "verified")
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ success: false, error: "Unable to load the clinician directory." }, { status: 500 });
  }
  return NextResponse.json({ success: true, doctors: (data || []).map(formatDoctorRecord) });
}

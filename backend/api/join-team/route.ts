import { clientIp, rateLimited } from "@backend/lib/rateLimit";
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@backend/lib/adminAuth";
import { getErrorMessage } from "@backend/lib/supabase/config";

export async function POST(req: NextRequest) {
  if (rateLimited(`join:${clientIp(req)}`, 3, 10 * 60_000)) {
    return NextResponse.json({ success: false, error: "Too many applications. Please try again later." }, { status: 429 });
  }

  try {
    const body = await req.json();
    const fullName = String(body?.fullName || "").trim();
    const email = String(body?.email || "").trim().toLowerCase();
    const phone = String(body?.phone || "").trim();
    const role = String(body?.role || "Clinical Specialist").trim();
    const licenseNo = String(body?.licenseNo || "").trim();
    const hospitalAffiliation = String(body?.hospitalAffiliation || "").trim();
    const yearsExperience = String(body?.yearsExperience || "").trim();
    const cvFileName = String(body?.cvFileName || "").trim();
    const statement = String(body?.statement || "").trim();

    if (!fullName || !email || !role) {
      return NextResponse.json(
        { success: false, error: "Full name, email, and clinical role are required." },
        { status: 400 }
      );
    }

    const supabaseAdmin = getSupabaseAdminClient();
    const { data, error } = await supabaseAdmin
      .from("audit_logs")
      .insert({
        actor_id: email,
        actor_role: "doctor_applicant",
        action: "team_application_submitted",
        target_table: "website.doctor_profiles",
        target_id: licenseNo || email,
        metadata: {
          fullName,
          email,
          phone,
          role,
          licenseNo,
          hospitalAffiliation,
          yearsExperience,
          cvFileName,
          statement,
          notifyEmail: "aethriz.careers@gmail.com",
          status: "pending",
        },
      })
      .select("id, created_at")
      .single();

    if (error) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      applicationId: data?.id,
      createdAt: data?.created_at,
    });
  } catch (err: unknown) {
    console.error("[Join Team API Error]:", err);
    return NextResponse.json(
      { success: false, error: getErrorMessage(err, "Failed to submit team application.") },
      { status: 500 }
    );
  }
}

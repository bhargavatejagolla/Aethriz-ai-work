import { clientIp, rateLimited } from "@backend/lib/rateLimit";
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@backend/lib/adminAuth";
import { isValidEmail, sanitizeMultilineText, stripControlChars } from "@backend/lib/security";

export async function POST(req: NextRequest) {
  if (rateLimited(`join:${clientIp(req)}`, 3, 10 * 60_000)) {
    return NextResponse.json({ success: false, error: "Too many applications. Please try again later." }, { status: 429 });
  }

  try {
    const body = await req.json();
    const fullName = stripControlChars(body?.fullName, 120);
    const email = stripControlChars(body?.email, 254).toLowerCase();
    const phone = stripControlChars(body?.phone, 30);
    const role = stripControlChars(body?.role || "Clinical Specialist", 120) || "Clinical Specialist";
    const licenseNo = stripControlChars(body?.licenseNo, 80);
    const hospitalAffiliation = stripControlChars(body?.hospitalAffiliation, 200);
    const yearsExperience = stripControlChars(body?.yearsExperience, 20);
    const cvFileName = stripControlChars(body?.cvFileName, 200);
    const statement = sanitizeMultilineText(body?.statement, 4000);

    if (!fullName || !email || !role) {
      return NextResponse.json(
        { success: false, error: "Full name, email, and clinical role are required." },
        { status: 400 }
      );
    }

    if (!isValidEmail(email)) {
      return NextResponse.json(
        { success: false, error: "Please enter a valid email address." },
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
      console.error("[Join Team API DB Error]:", error.message);
      return NextResponse.json(
        { success: false, error: "Failed to submit team application." },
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
      { success: false, error: "Failed to submit team application." },
      { status: 500 }
    );
  }
}

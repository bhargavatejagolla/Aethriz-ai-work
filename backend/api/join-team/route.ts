import { guestLimited } from "@backend/lib/rateLimit";
import { readForm, textFieldsError } from "@backend/lib/fieldChecks";
import { isPersonName, PERSON_NAME_ERROR } from "@/lib/nameRule";
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@backend/lib/adminAuth";
import { isValidEmail, sanitizeMultilineText, stripControlChars } from "@backend/lib/security";

/** Returns why an application is too thin to review, or null when it can be saved. */
function applicationError(a: Record<"fullName" | "phone" | "licenseNo" | "hospitalAffiliation" | "yearsExperience" | "statement", string>): string | null {
  if (!isPersonName(a.fullName)) return PERSON_NAME_ERROR;
  if (a.phone && (!/^\+?[\d\s().-]{7,25}$/.test(a.phone) || a.phone.replace(/\D/g, "").length > 15)) return "Please enter a valid phone number.";
  if (a.licenseNo.length < 4 || !/\d/.test(a.licenseNo)) return "Please enter your registration number.";
  if ((a.hospitalAffiliation.match(/\p{L}/gu)?.length ?? 0) < 3) return "Please enter your hospital or institution.";
  if (a.yearsExperience && !(Number(a.yearsExperience) >= 0 && Number(a.yearsExperience) <= 70)) return "Years of experience must be between 0 and 70.";
  if (a.statement.length < 20) return "Please tell us about your experience in at least 20 characters.";
  return null;
}

export async function POST(req: NextRequest) {
  if (guestLimited("join", req, 3, 30, 10 * 60_000)) {
    return NextResponse.json({ success: false, error: "Too many applications. Please try again later." }, { status: 429 });
  }

  try {
    const body = await readForm(req);
    const badFields = body
      ? textFieldsError(body, { fullName: 120, email: 254, phone: 30, role: 120, licenseNo: 80, hospitalAffiliation: 200, yearsExperience: 20, cvFileName: 200, statement: 4000 })
      : "The form could not be read.";
    if (!body || badFields) {
      return NextResponse.json({ success: false, error: badFields }, { status: 400 });
    }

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

    const junk = applicationError({ fullName, phone, licenseNo, hospitalAffiliation, yearsExperience, statement });
    if (junk) return NextResponse.json({ success: false, error: junk }, { status: 400 });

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

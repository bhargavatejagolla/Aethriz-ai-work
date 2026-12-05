import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@backend/lib/adminAuth";
import { getErrorMessage } from "@backend/lib/supabase/config";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const userIdParam = searchParams.get("userId")?.trim() || "";
    const authHeader = req.headers.get("authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();

    const supabaseAdmin = getSupabaseAdminClient();
    let targetUserId = userIdParam;

    if (token) {
      const { data: userData } = await supabaseAdmin.auth.getUser(token);
      if (userData?.user?.id) {
        targetUserId = userData.user.id;
      }
    }

    if (!targetUserId) {
      return NextResponse.json(
        { success: false, error: "Doctor userId or session is required." },
        { status: 400 }
      );
    }

    const { data, error } = await supabaseAdmin
      .from("doctor_profiles")
      .select("id, user_id, name, specialization, registration_no, verification_status")
      .or(`user_id.eq.${targetUserId},id.eq.${targetUserId}`)
      .maybeSingle();

    if (error) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 500 }
      );
    }

    if (!data) {
      return NextResponse.json({
        success: true,
        found: false,
        verificationStatus: "pending",
      });
    }

    return NextResponse.json({
      success: true,
      found: true,
      verificationStatus: data.verification_status || "pending",
      doctor: {
        id: data.id,
        name: data.name,
        specialization: data.specialization,
        registrationNo: data.registration_no,
      },
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: getErrorMessage(err, "Failed to verify doctor status.") },
      { status: 500 }
    );
  }
}

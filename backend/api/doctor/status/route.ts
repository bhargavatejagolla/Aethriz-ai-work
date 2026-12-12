import { NextRequest, NextResponse } from "next/server";
import { verifyAdminRequest } from "@backend/lib/adminAuth";
import { getErrorMessage } from "@backend/lib/supabase/config";
import { requireAuthUser } from "@backend/lib/authGuard";

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthUser(req);
    if ("error" in auth) return auth.error;

    const { searchParams } = new URL(req.url);
    const userIdParam = searchParams.get("userId")?.trim() || "";
    const isAdmin = Boolean(verifyAdminRequest(req));

    if (userIdParam && userIdParam !== auth.userId && !isAdmin) {
      return NextResponse.json(
        { success: false, error: "Forbidden: Cannot inspect another clinician's status." },
        { status: 403 }
      );
    }

    const targetUserId = isAdmin && userIdParam ? userIdParam : auth.userId;

    const { data, error } = await auth.supabaseAdmin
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

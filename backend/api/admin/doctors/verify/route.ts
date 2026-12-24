import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdminClient, verifyAdminRequest } from "@backend/lib/adminAuth";
import { getErrorMessage } from "@backend/lib/supabase/config";

export async function PATCH(req: NextRequest) {
  const admin = verifyAdminRequest(req);
  if (!admin) {
    return NextResponse.json(
      { success: false, error: "Unauthorized. Admin session required." },
      { status: 401 }
    );
  }

  try {
    const { doctorId, action } = await req.json();

    if (!doctorId || typeof doctorId !== "string") {
      return NextResponse.json(
        { success: false, error: "Valid doctorId is required." },
        { status: 400 }
      );
    }

    let nextStatus: "verified" | "rejected" | "pending";
    if (action === "accept" || action === "verify") {
      nextStatus = "verified";
    } else if (action === "decline" || action === "reject") {
      nextStatus = "rejected";
    } else if (action === "unverify" || action === "pending") {
      nextStatus = "pending";
    } else {
      return NextResponse.json(
        { success: false, error: "Invalid action. Use accept, decline, or unverify." },
        { status: 400 }
      );
    }

    const supabaseAdmin = getSupabaseAdminClient();

    // 72: nobody is marked verified without a document on file to check.
    if (nextStatus === "verified") {
      const { data: current } = await supabaseAdmin.from("doctor_profiles").select("availability").eq("id", doctorId).maybeSingle();
      const avail = (current?.availability ?? {}) as Record<string, unknown>;
      if (!avail.documentPath && !avail.documentUrl) {
        return NextResponse.json(
          { success: false, error: "This doctor has not uploaded a verification document yet." },
          { status: 409 }
        );
      }
    }

    const { data, error } = await supabaseAdmin
      .from("doctor_profiles")
      .update({ verification_status: nextStatus })
      .eq("id", doctorId)
      .select("id, user_id, name, verification_status")
      .single();

    if (error) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 500 }
      );
    }

    // Record governance audit log in website.audit_logs
    try {
      await supabaseAdmin.from("audit_logs").insert({
        actor_id: admin.email,
        actor_role: "admin",
        action: `doctor_verification_${nextStatus}`,
        target_table: "website.doctor_profiles",
        target_id: doctorId,
        metadata: { nextStatus, doctorName: data?.name || null },
      });
    } catch {
      // Audit insert should not block response if table has not been migrated yet
    }

    return NextResponse.json({
      success: true,
      doctor: data,
      verificationStatus: nextStatus,
    });
  } catch (err: unknown) {
    console.error("[Admin Verify Doctor API Error]:", err);
    return NextResponse.json(
      { success: false, error: getErrorMessage(err, "Failed to update doctor status.") },
      { status: 500 }
    );
  }
}


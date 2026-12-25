import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdminClient, verifyAdminRequest } from "@backend/lib/adminAuth";
import { getErrorMessage } from "@backend/lib/supabase/config";

/** Admin actions on a booking or a patient account. Every change is written to the audit log. */
export async function PATCH(req: NextRequest) {
  const admin = verifyAdminRequest(req);
  if (!admin) {
    return NextResponse.json({ success: false, error: "Unauthorized. Admin session required." }, { status: 401 });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const id = String(body?.id || "").trim();
    const change = `${body?.type}:${body?.action}`;
    if (!id || !["appointment:cancel", "user:suspend", "user:activate"].includes(change)) {
      return NextResponse.json({ success: false, error: "Unsupported request." }, { status: 400 });
    }

    const supabaseAdmin = getSupabaseAdminClient();
    const updated_at = new Date().toISOString();
    const { data, error } =
      body.type === "appointment"
        ? await supabaseAdmin
            .from("appointments")
            .update({ status: "cancelled", updated_at })
            .eq("id", id)
            .neq("status", "completed")
            .select("id")
        : await supabaseAdmin
            .from("users")
            .update({ status: body.action === "suspend" ? "suspended" : "active", updated_at })
            .eq("id", id)
            .select("id");

    if (error) {
      console.error("[Admin Manage DB Error]:", error.message);
      return NextResponse.json({ success: false, error: "Unable to make the change." }, { status: 500 });
    }
    if (!data?.length) {
      return NextResponse.json({ success: false, error: "Nothing was changed. The record may be closed or gone." }, { status: 409 });
    }

    await supabaseAdmin.from("audit_logs").insert({
      actor_id: admin.email,
      actor_role: "admin",
      action: change === "appointment:cancel" ? "appointment_cancelled_by_admin" : `user_${body.action}`,
      target_table: body.type === "appointment" ? "website.appointments" : "website.users",
      target_id: id,
      metadata: {},
    });

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    return NextResponse.json({ success: false, error: getErrorMessage(err, "Unable to make the change.") }, { status: 500 });
  }
}

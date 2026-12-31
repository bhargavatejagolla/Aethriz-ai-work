import { NextRequest, NextResponse } from "next/server";
import { requireDoctor } from "@backend/lib/authGuard";
import { getErrorMessage } from "@backend/lib/supabase/config";

/** Audit-log action used to remember which emergency readings a doctor has acknowledged. */
const ACTION = "triage_acknowledged";

/** The acknowledged readings for the signed-in doctor. */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireDoctor(req, { verifiedOnly: false });
    if ("error" in auth) return auth.error;

    const { supabaseAdmin, userId } = auth;
    const { data, error } = await supabaseAdmin
      .from("audit_logs")
      .select("metadata")
      .eq("actor_id", userId)
      .eq("action", ACTION)
      .order("created_at", { ascending: false })
      .limit(500);

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    const keys = (data || [])
      .map((row) => String((row.metadata as { key?: unknown } | null)?.key || ""))
      .filter(Boolean);
    return NextResponse.json({ success: true, keys });
  } catch (error) {
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

/** Records that the signed-in doctor has acknowledged one emergency reading. */
export async function POST(req: NextRequest) {
  try {
    const auth = await requireDoctor(req, { verifiedOnly: true });
    if ("error" in auth) return auth.error;

    const { supabaseAdmin, userId } = auth;
    const body = await req.json().catch(() => ({}));
    const patientId = typeof body.patientId === "string" ? body.patientId.trim() : "";
    const key = typeof body.key === "string" ? body.key.trim() : "";
    if (!patientId || !key || key.length > 200) {
      return NextResponse.json({ success: false, error: "Invalid acknowledgement." }, { status: 400 });
    }

    const { error } = await supabaseAdmin.from("audit_logs").insert({
      actor_id: userId,
      actor_role: "doctor",
      action: ACTION,
      target_table: "website.patients",
      target_id: patientId,
      metadata: { key },
    });

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ success: false, error: getErrorMessage(error) }, { status: 500 });
  }
}

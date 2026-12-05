import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@backend/lib/adminAuth";
import { getErrorMessage } from "@backend/lib/supabase/config";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const name = String(body?.name || "").trim();
    const email = String(body?.email || "").trim().toLowerCase();
    const phone = String(body?.phone || "").trim();
    const subject = String(body?.subject || "General Inquiry").trim();
    const message = String(body?.message || "").trim();

    if (!name || !email || !message) {
      return NextResponse.json(
        { success: false, error: "Name, email, and message are required." },
        { status: 400 }
      );
    }

    const supabaseAdmin = getSupabaseAdminClient();
    const { data, error } = await supabaseAdmin
      .from("audit_logs")
      .insert({
        actor_id: email,
        actor_role: "visitor",
        action: "contact_inquiry_submitted",
        target_table: "website.contact_inquiries",
        target_id: email,
        metadata: {
          name,
          email,
          phone,
          subject,
          message,
          status: "open",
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
      inquiryId: data?.id,
      createdAt: data?.created_at,
    });
  } catch (err: unknown) {
    console.error("[Contact API Error]:", err);
    return NextResponse.json(
      { success: false, error: getErrorMessage(err, "Failed to submit inquiry.") },
      { status: 500 }
    );
  }
}

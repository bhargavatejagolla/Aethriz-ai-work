import { clientIp, rateLimited } from "@backend/lib/rateLimit";
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@backend/lib/adminAuth";
import { getErrorMessage } from "@backend/lib/supabase/config";

export async function POST(req: NextRequest) {
  if (rateLimited(`contact:${clientIp(req)}`, 5, 10 * 60_000)) {
    return NextResponse.json(
      { success: false, error: "Too many messages. Please try again in a few minutes." },
      { status: 429 }
    );
  }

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
          notifyEmail: "aethriz.careers@gmail.com",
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

    // Attempt real email delivery via Resend when RESEND_API_KEY is configured
    const resendApiKey = process.env.RESEND_API_KEY?.trim();
    const toEmail = process.env.CONTACT_TO_EMAIL?.trim() || "aethriz.careers@gmail.com";
    const fromEmail = process.env.RESEND_FROM_EMAIL?.trim() || "AETHRIZ <onboarding@resend.dev>";
    let emailDelivered = false;
    let emailError: string | undefined;

    if (resendApiKey) {
      try {
        const mailRes = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${resendApiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: fromEmail,
            to: [toEmail],
            reply_to: email,
            subject: `[AETHRIZ] ${subject} — ${name}`,
            text: [
              `Name: ${name}`,
              `Email: ${email}`,
              `Phone: ${phone || "Not provided"}`,
              `Subject: ${subject}`,
              "",
              message,
            ].join("\n"),
          }),
        });
        if (mailRes.ok) {
          emailDelivered = true;
        } else {
          const mailErrText = await mailRes.text().catch(() => "");
          emailError = `Resend API error (${mailRes.status}): ${mailErrText}`;
          console.error("[Contact API Email Error]:", emailError);
        }
      } catch (mailErr: unknown) {
        emailError = getErrorMessage(mailErr, "Email delivery request failed.");
        console.error("[Contact API Email Error]:", emailError);
      }
    }

    return NextResponse.json({
      success: true,
      inquiryId: data?.id,
      createdAt: data?.created_at,
      emailDelivered,
      ...(emailError ? { emailWarning: emailError } : {}),
      ...(!resendApiKey
        ? { emailWarning: "RESEND_API_KEY is not configured in .env; inquiry was saved to Supabase only." }
        : {}),
    });
  } catch (err: unknown) {
    console.error("[Contact API Error]:", err);
    return NextResponse.json(
      { success: false, error: getErrorMessage(err, "Failed to submit inquiry.") },
      { status: 500 }
    );
  }
}

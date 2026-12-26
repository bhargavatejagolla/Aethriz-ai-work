import { clientIp, rateLimited } from "@backend/lib/rateLimit";
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@backend/lib/adminAuth";
import { isValidEmail, sanitizeMultilineText, stripControlChars } from "@backend/lib/security";

export async function POST(req: NextRequest) {
  if (rateLimited(`contact:${clientIp(req)}`, 5, 10 * 60_000)) {
    return NextResponse.json(
      { success: false, code: "RATE_LIMITED", error: "Too many messages. Please try again in a few minutes." },
      { status: 429 }
    );
  }

  try {
    const body = await req.json();
    const name = stripControlChars(body?.name, 120);
    const email = stripControlChars(body?.email, 254).toLowerCase();
    const phone = stripControlChars(body?.phone, 30);
    const subject = stripControlChars(body?.subject || "General Inquiry", 160) || "General Inquiry";
    const message = sanitizeMultilineText(body?.message, 4000);

    if (!name || !email || !message) {
      return NextResponse.json(
        { success: false, code: "FIELDS_MISSING", error: "Name, email, and message are required." },
        { status: 400 }
      );
    }

    if (!isValidEmail(email)) {
      return NextResponse.json(
        { success: false, code: "EMAIL_INVALID", error: "Please enter a valid email address." },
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
      console.error("[Contact API DB Error]:", error.message);
      return NextResponse.json(
        { success: false, error: "Failed to save inquiry. Please try again." },
        { status: 500 }
      );
    }

    // Attempt real email delivery via Resend when RESEND_API_KEY is configured
    const resendApiKey = process.env.RESEND_API_KEY?.trim();
    const toEmail = process.env.CONTACT_TO_EMAIL?.trim() || "aethriz.careers@gmail.com";
    const fromEmail = process.env.RESEND_FROM_EMAIL?.trim() || "AETHRIZ <onboarding@resend.dev>";
    let emailDelivered = false;

    if (!resendApiKey) {
      console.warn("[Contact API]: RESEND_API_KEY is not set. The message is saved for the admin panel; no email was sent.");
    } else {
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
          console.error(`[Contact API Email Error]: Resend API (${mailRes.status})`, mailErrText);
        }
      } catch (mailErr: unknown) {
        console.error("[Contact API Email Error]:", mailErr);
      }
    }

    return NextResponse.json({
      success: true,
      inquiryId: data?.id,
      createdAt: data?.created_at,
      emailDelivered,
      ...(!emailDelivered
        ? { emailWarning: "Your message was saved, but email notification could not be sent right now." }
        : {}),
    });
  } catch (err: unknown) {
    console.error("[Contact API Error]:", err);
    return NextResponse.json(
      { success: false, error: "Failed to submit inquiry." },
      { status: 500 }
    );
  }
}

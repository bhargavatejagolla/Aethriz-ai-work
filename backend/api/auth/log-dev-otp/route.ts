import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@backend/lib/adminAuth";
import { errorMessage } from "@backend/lib/errorMessage";

/**
 * Development-Only OTP Terminal Logger
 *
 * Reads recently recorded OTP entries from `website.dev_sms_logs`
 * and outputs them to the local dev server terminal.
 * Strictly disabled in production.
 */
function isDevOtpLoggingEnabled(): boolean {
  return (
    process.env.NODE_ENV === "development" &&
    process.env.ENABLE_DEV_OTP_LOGGING === "true"
  );
}

export async function POST(req: NextRequest) {
  if (!isDevOtpLoggingEnabled()) {
    return NextResponse.json({ error: "Disabled" }, { status: 403 });
  }

  try {
    const { phone } = await req.json();
    if (!phone) {
      return NextResponse.json({ error: "Phone number required" }, { status: 400 });
    }

    const supabaseAdmin = getSupabaseAdminClient();
    const digitsOnly = String(phone).replace(/\D/g, "");

    let attempts = 0;
    let foundEntry: { phone?: string; otp?: string; created_at?: string } | null = null;

    while (attempts < 4 && !foundEntry) {
      const { data, error } = await supabaseAdmin
        .from("dev_sms_logs")
        .select("phone, otp, created_at")
        .order("created_at", { ascending: false })
        .limit(5);

      if (error) {
        console.error("[DEV OTP Hook] Query error on website.dev_sms_logs:", error);
      } else if (data && data.length > 0) {
        const match = data.find((row: { phone?: string | null }) => {
          if (!row.phone) return false;
          const rowDigits = String(row.phone).replace(/\D/g, "");
          return (
            row.phone === phone ||
            rowDigits === digitsOnly ||
            rowDigits.endsWith(digitsOnly.slice(-10))
          );
        });

        if (match?.otp) {
          foundEntry = match;
          break;
        } else if (data[0]?.otp) {
          const rowTime = new Date(data[0].created_at).getTime();
          if (Date.now() - rowTime < 60000) {
            foundEntry = data[0];
            break;
          }
        }
      }

      attempts++;
      if (attempts < 4) {
        await new Promise((resolve) => setTimeout(resolve, 400));
      }
    }

    if (foundEntry?.otp) {
      console.log(`\n========================================`);
      console.log(`[DEV OTP] Phone: ${foundEntry.phone || phone}`);
      console.log(`[DEV OTP] Code: ${foundEntry.otp}`);
      console.log(`[DEV OTP] Provider: Development SMS Logger`);
      console.log(`========================================\n`);

      return NextResponse.json({
        success: true,
        phone: foundEntry.phone || phone,
        otp: foundEntry.otp,
      });
    }

    console.warn(`[DEV OTP Hook] No matching OTP found in website.dev_sms_logs for phone: ${phone}`);
    return NextResponse.json(
      { success: false, message: "No OTP recorded in website.dev_sms_logs" },
      { status: 404 }
    );
  } catch (err) {
    console.error("[DEV OTP Logger Error]", err);
    return NextResponse.json(
      { error: errorMessage(err, "Internal server error") },
      { status: 500 }
    );
  }
}

/**
 * Health check & diagnostic query (dev only)
 */
export async function GET() {
  if (!isDevOtpLoggingEnabled()) {
    return NextResponse.json({ error: "Disabled" }, { status: 403 });
  }

  try {
    const supabaseAdmin = getSupabaseAdminClient();
    const { data, error } = await supabaseAdmin
      .from("dev_sms_logs")
      .select("id, phone, otp, created_at")
      .order("created_at", { ascending: false })
      .limit(10);

    return NextResponse.json({
      status: "active",
      logsCount: data?.length || 0,
      recentLogs: data || [],
      queryError: error || null,
    });
  } catch (err) {
    return NextResponse.json(
      { status: "error", error: errorMessage(err, "Failed to query dev_sms_logs") },
      { status: 500 }
    );
  }
}

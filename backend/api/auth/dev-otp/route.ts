import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import type { User } from "@supabase/supabase-js";
import { getSupabaseAdminClient } from "@backend/lib/adminAuth";
import { clientIp, rateLimited } from "@backend/lib/rateLimit";

interface DevOtpRecord {
  otp: string;
  metadata?: Record<string, unknown>;
  expiresAt: number;
}

// Process-wide in-memory store for dev OTPs (works even before DB schema is exposed)
const globalForOtp = globalThis as unknown as {
  __aethrizDevOtpStore?: Map<string, DevOtpRecord>;
};

const devOtpStore =
  globalForOtp.__aethrizDevOtpStore || new Map<string, DevOtpRecord>();
globalForOtp.__aethrizDevOtpStore = devOtpStore;

function isDevOtpAllowed(): boolean {
  return (
    process.env.NODE_ENV === "development" &&
    process.env.ENABLE_DEV_OTP_LOGGING === "true"
  );
}

/**
 * Development-Only OTP Send & Verify Fallback
 *
 * Used automatically in local development when the shared Supabase project
 * does not have a Phone SMS provider enabled (`Unsupported phone provider`).
 * Generates a 6-digit code, logs it in the Next.js terminal + `website.dev_sms_logs`,
 * and creates the verified user in Supabase Auth upon OTP confirmation.
 */
export async function POST(req: NextRequest) {
  if (!isDevOtpAllowed()) {
    return NextResponse.json(
      { success: false, error: "Development OTP fallback is disabled." },
      { status: 403 }
    );
  }

  if (rateLimited(`dev-otp:${clientIp(req)}`, 10, 10 * 60_000)) {
    return NextResponse.json(
      { success: false, error: "Too many OTP requests. Please try again later." },
      { status: 429 }
    );
  }

  try {
    const body = await req.json();
    const action = body?.action;
    const phone = String(body?.phone || "").trim();

    if (!phone) {
      return NextResponse.json(
        { success: false, error: "Phone number is required." },
        { status: 400 }
      );
    }

    if (action === "send") {
      const otp = String(crypto.randomInt(100000, 999999));
      devOtpStore.set(phone, {
        otp,
        metadata: body?.metadata || {},
        expiresAt: Date.now() + 10 * 60 * 1000,
      });

      // Best-effort persistence to website.dev_sms_logs (if schema is already live)
      try {
        const supabaseAdmin = getSupabaseAdminClient();
        await supabaseAdmin.from("dev_sms_logs").insert({ phone, otp });
      } catch {
        // Safe to ignore if website schema hasn't been executed yet
      }

      console.log(`\n========================================`);
      console.log(`[DEV OTP] Phone: ${phone}`);
      console.log(`[DEV OTP] Code: ${otp}`);
      console.log(`[DEV OTP] Provider: Local Development Fallback`);
      console.log(`========================================\n`);

      return NextResponse.json({
        success: true,
        ...(process.env.NODE_ENV === "development" ? { devOtp: otp } : {}),
        message: `Development verification code generated for ${phone}. Check the browser console or dev server logs for the 6-digit OTP.`,
      });
    }

    if (action === "verify") {
      const token = String(body?.token || "").trim();
      if (!token) {
        return NextResponse.json(
          { success: false, error: "Verification code is required." },
          { status: 400 }
        );
      }

      const record = devOtpStore.get(phone);
      let matched = Boolean(
        record && record.otp === token && record.expiresAt >= Date.now()
      );
      const clientMetadata =
        body?.metadata && typeof body.metadata === "object"
          ? (body.metadata as Record<string, unknown>)
          : {};
      const metadata: Record<string, unknown> = {
        ...(record?.metadata || {}),
        ...clientMetadata,
      };

      // Also check website.dev_sms_logs in case server reloaded between send & verify
      if (!matched) {
        try {
          const supabaseAdmin = getSupabaseAdminClient();
          const { data } = await supabaseAdmin
            .from("dev_sms_logs")
            .select("otp, created_at")
            .eq("phone", phone)
            .order("created_at", { ascending: false })
            .limit(1);

          if (data && data[0]?.otp === token) {
            const ageMs = Date.now() - new Date(data[0].created_at).getTime();
            if (ageMs < 10 * 60 * 1000) {
              matched = true;
            }
          }
        } catch {
          // Ignore DB lookup error if schema isn't live yet
        }
      }

      if (!matched) {
        return NextResponse.json(
          { success: false, error: "Invalid or expired verification code." },
          { status: 400 }
        );
      }

      // Provision the verified auth.users record in Supabase Auth.
      // Shared auth.users trigger expects role in ('patient', 'doctor') and full_name.
      const supabaseAdmin = getSupabaseAdminClient();
      const email = metadata?.email
        ? String(metadata.email).trim().toLowerCase()
        : undefined;
      const authRole = metadata?.role === "doctor" ? "doctor" : "patient";
      const displayName = metadata?.full_name || metadata?.name || "";

      const { data: created, error: createErr } =
        await supabaseAdmin.auth.admin.createUser({
          phone,
          email,
          phone_confirm: true,
          email_confirm: Boolean(email),
          user_metadata: {
            ...metadata,
            name: displayName,
            full_name: displayName,
            role: authRole,
          },
        });

      if (createErr) {
        // Look up existing user by phone (across paginated results)
        const digits = phone.replace(/\D/g, "");
        const last10 = digits.slice(-10);
        let existingUser: User | null = null;

        for (let page = 1; page <= 5 && !existingUser; page++) {
          const { data: listData } = await supabaseAdmin.auth.admin.listUsers({
            page,
            perPage: 200,
          });
          const batch = listData?.users || [];
          existingUser =
            batch.find((u) => {
              const uDigits = (u.phone || "").replace(/\D/g, "");
              return (
                u.phone === phone ||
                (last10.length === 10 && uDigits.endsWith(last10))
              );
            }) ?? null;
          if (batch.length < 200) break;
        }

        if (existingUser) {
          const existingEmail = (existingUser.email || "").trim().toLowerCase();
          // During signup with an explicit email, block colliding with a different email's account
          if (email && existingEmail && existingEmail !== email) {
            return NextResponse.json(
              {
                success: false,
                error:
                  "This mobile number is already registered with another account. Please sign in instead.",
              },
              { status: 409 }
            );
          }

          // If this is a broken orphan auth user (no email) or same-email retry, enrich metadata
          if (email && (!existingEmail || existingEmail === email)) {
            const { data: updated } = await supabaseAdmin.auth.admin.updateUserById(
              existingUser.id,
              {
                email,
                email_confirm: true,
                user_metadata: {
                  ...(existingUser.user_metadata || {}),
                  ...metadata,
                  name: displayName || existingUser.user_metadata?.name || "",
                  full_name: displayName || existingUser.user_metadata?.full_name || "",
                  role: metadata?.role ? authRole : existingUser.user_metadata?.role || authRole,
                },
              }
            );
            if (updated?.user) existingUser = updated.user;
          }

          devOtpStore.delete(phone);

          let tokenHash: string | undefined;
          const targetEmail = (existingUser.email || email || "").trim().toLowerCase();
          if (targetEmail) {
            const { data: linkData } = await supabaseAdmin.auth.admin
              .generateLink({ type: "magiclink", email: targetEmail })
              .catch(() => ({ data: null }));
            tokenHash = linkData?.properties?.hashed_token;
          }

          return NextResponse.json({
            success: true,
            user: existingUser,
            ...(tokenHash ? { tokenHash } : {}),
          });
        }

        return NextResponse.json(
          {
            success: false,
            error:
              createErr.message ||
              "Could not create verified user account in Supabase Auth.",
          },
          { status: 400 }
        );
      }

      // Consume OTP only after user creation succeeds
      devOtpStore.delete(phone);

      let tokenHash: string | undefined;
      const createdEmail = (created.user?.email || email || "").trim().toLowerCase();
      if (createdEmail) {
        const { data: linkData } = await supabaseAdmin.auth.admin
          .generateLink({ type: "magiclink", email: createdEmail })
          .catch(() => ({ data: null }));
        tokenHash = linkData?.properties?.hashed_token;
      }

      return NextResponse.json({
        success: true,
        user: created.user,
        ...(tokenHash ? { tokenHash } : {}),
      });
    }

    return NextResponse.json(
      { success: false, error: "Invalid action. Expected 'send' or 'verify'." },
      { status: 400 }
    );
  } catch (err: unknown) {
    console.error("[Dev OTP API Error]", err);
    return NextResponse.json(
      { success: false, error: "Failed to process dev OTP." },
      { status: 500 }
    );
  }
}

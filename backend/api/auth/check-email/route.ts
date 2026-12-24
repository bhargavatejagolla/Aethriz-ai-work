import { NextRequest, NextResponse } from "next/server";
import {
  getSupabaseAdminClient,
  isAuthorizedAdminEmail,
} from "@backend/lib/adminAuth";

const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 20;

const globalForRate = globalThis as unknown as {
  __aethrizCheckEmailRate?: Map<string, number[]>;
};
const rateMap =
  globalForRate.__aethrizCheckEmailRate || new Map<string, number[]>();
globalForRate.__aethrizCheckEmailRate = rateMap;

function isRateLimited(req: NextRequest): boolean {
  const forwarded = req.headers.get("x-forwarded-for") || "";
  const ip =
    forwarded.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "unknown";
  const now = Date.now();
  const timestamps = (rateMap.get(ip) || []).filter(
    (ts) => now - ts < RATE_WINDOW_MS
  );
  if (timestamps.length >= RATE_MAX_REQUESTS) {
    rateMap.set(ip, timestamps);
    return true;
  }
  timestamps.push(now);
  rateMap.set(ip, timestamps);
  return false;
}

/**
 * Check if an email or phone number is already registered across `website.users` and Supabase Auth.
 * Enforces the "One Email One User" constraint without disclosing user roles.
 */
export async function POST(req: NextRequest) {
  if (isRateLimited(req)) {
    return NextResponse.json(
      { exists: false, error: "Too many verification checks. Please wait a minute and try again." },
      { status: 429 }
    );
  }

  try {
    const body = await req.json();
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const rawPhone = typeof body?.phone === "string" ? body.phone.trim() : "";
    const phoneDigits = rawPhone.replace(/\D/g, "");
    const phoneLast10 = phoneDigits.length >= 10 ? phoneDigits.slice(-10) : "";

    if (!email && !phoneLast10) {
      return NextResponse.json(
        { exists: false, error: "Valid email or mobile number is required." },
        { status: 400 }
      );
    }

    if (email && isAuthorizedAdminEmail(email)) {
      return NextResponse.json(
        {
          exists: true,
          message: "This email is reserved for platform administration.",
        },
        { status: 200 }
      );
    }

    const supabaseAdmin = getSupabaseAdminClient();
    let lookupFailed = false;

    // 1. Check website.users by email (and cleanup orphan rows whose auth user was deleted)
    if (email) {
      try {
        const { data: existingUser } = await supabaseAdmin
          .from("users")
          .select("id")
          .ilike("email", email)
          .limit(1);

        if (existingUser && existingUser.length > 0) {
          const row = existingUser[0];
          const { data: authCheck, error: authError } = await supabaseAdmin.auth.admin.getUserById(row.id);

          if (authCheck?.user) {
            return NextResponse.json({
              exists: true,
              conflictField: "email",
              message: "An account with this email is already registered.",
            });
          }

          // Delete only when the login service says the account is gone, never on a failed lookup.
          if (authError && authError.status !== 404) throw authError;
          await supabaseAdmin.from("users").delete().eq("id", row.id);
        }
      } catch (dbErr) {
        console.warn("[Check Account] website.users query warning:", dbErr);
        lookupFailed = true;
      }
    }

    // 2. Check website.user_profiles, website.patients, and website.doctor_profiles by phone
    if (phoneLast10) {
      try {
        const [{ data: phoneProfiles }, { data: patientPhoneProfiles }, { data: docProfiles }] =
          await Promise.all([
            supabaseAdmin
              .from("user_profiles")
              .select("user_id")
              .ilike("phone", `%${phoneLast10}`)
              .limit(1),
            supabaseAdmin
              .from("patients")
              .select("user_id")
              .ilike("phone", `%${phoneLast10}`)
              .limit(1)
              .then((r) => r, () => ({ data: [] })),
            supabaseAdmin
              .from("doctor_profiles")
              .select("user_id")
              .ilike("availability->>phone", `%${phoneLast10}`)
              .limit(1),
          ]);

        const matchedPatient =
          (phoneProfiles && phoneProfiles.length > 0 ? phoneProfiles[0] : null) ||
          (patientPhoneProfiles && patientPhoneProfiles.length > 0
            ? patientPhoneProfiles[0]
            : null);

        if (matchedPatient) {
          const { data: authCheck, error: authError } = await supabaseAdmin.auth.admin.getUserById(matchedPatient.user_id);

          if (authCheck?.user) {
            return NextResponse.json({
              exists: true,
              conflictField: "phone",
              message:
                "An account with this mobile number is already registered. Please sign in instead.",
            });
          }

          if (authError && authError.status !== 404) throw authError;
          await supabaseAdmin
            .from("user_profiles")
            .delete()
            .eq("user_id", matchedPatient.user_id);
          await supabaseAdmin
            .from("patients")
            .delete()
            .eq("user_id", matchedPatient.user_id);
        }

        if (docProfiles && docProfiles.length > 0) {
          const doc = docProfiles[0];
          const { data: authCheck } = await supabaseAdmin.auth.admin
            .getUserById(doc.user_id)
            .catch(() => ({ data: { user: null } }));

          if (authCheck?.user) {
            return NextResponse.json({
              exists: true,
              conflictField: "phone",
              message:
                "An account with this mobile number is already registered. Please sign in instead.",
            });
          }
        }
      } catch (dbErr) {
        console.warn("[Check Account] phone query warning:", dbErr);
        lookupFailed = true;
      }
    }

    // 3. Check Auth users via Admin API (paginated)
    try {
      let page = 1;
      const perPage = 200;
      while (page <= 5) {
        const { data: authData, error: authErr } =
          await supabaseAdmin.auth.admin.listUsers({ page, perPage });

        if (authErr) lookupFailed = true;
        if (authErr || !authData?.users?.length) {
          break;
        }

        const found = authData.users.find((u) => {
          if (email) {
            const metaEmail = u.user_metadata?.email
              ? String(u.user_metadata.email).toLowerCase()
              : "";
            if (u.email?.toLowerCase() === email || metaEmail === email) {
              return true;
            }
          }
          if (phoneLast10) {
            const uDigits = (u.phone || "").replace(/\D/g, "");
            const metaDigits = String(u.user_metadata?.phone || "").replace(/\D/g, "");
            if (uDigits.endsWith(phoneLast10) || metaDigits.endsWith(phoneLast10)) {
              return true;
            }
          }
          return false;
        });

        if (found) {
          const matchedByEmail =
            Boolean(email) &&
            (found.email?.toLowerCase() === email ||
              String(found.user_metadata?.email || "").toLowerCase() === email);
          return NextResponse.json({
            exists: true,
            conflictField: matchedByEmail ? "email" : "phone",
            message: matchedByEmail
              ? "An account with this email is already registered."
              : "An account with this mobile number is already registered.",
          });
        }

        if (authData.users.length < perPage) {
          break;
        }
        page++;
      }
    } catch (adminErr) {
      console.warn("[Check Account] auth.admin.listUsers warning:", adminErr);
      lookupFailed = true;
    }

    // "No account" may only be answered when every lookup really ran.
    if (lookupFailed) {
      return NextResponse.json(
        { exists: false, error: "Unable to check the account right now. Please try again." },
        { status: 503 }
      );
    }
    return NextResponse.json({ exists: false });
  } catch (err: unknown) {
    console.error("[Check Email Exception]", err);
    return NextResponse.json(
      { exists: false, error: err instanceof Error ? err.message : "Server error checking email" },
      { status: 500 }
    );
  }
}

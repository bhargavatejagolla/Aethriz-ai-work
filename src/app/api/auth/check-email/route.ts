import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@/lib/adminAuth";

/**
 * Check if an email is already registered across `website.users` and Supabase Auth.
 * Enforces the "One Email One User" constraint without touching the mobile app's `public` schema.
 */
export async function POST(req: NextRequest) {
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

    if (email === "aethriz.ai@gmail.com") {
      return NextResponse.json(
        {
          exists: true,
          role: "admin",
          message: "This email is reserved for platform administration.",
        },
        { status: 200 }
      );
    }

    const supabaseAdmin = getSupabaseAdminClient();

    // 1. Check website.users by email (and ignore/cleanup orphan rows whose auth user was deleted)
    if (email) {
      try {
        const { data: existingUser } = await supabaseAdmin
          .from("users")
          .select("id, email, role")
          .ilike("email", email)
          .limit(1);

        if (existingUser && existingUser.length > 0) {
          const row = existingUser[0];
          const { data: authCheck } = await supabaseAdmin.auth.admin
            .getUserById(row.id)
            .catch(() => ({ data: { user: null } }));

          if (authCheck?.user) {
            return NextResponse.json({
              exists: true,
              role: row.role,
              message: "An account with this email is already registered.",
            });
          }

          // Auth user was deleted — clean up orphan row so email can re-register
          await supabaseAdmin.from("users").delete().eq("id", row.id);
        }
      } catch (dbErr) {
        console.warn("[Check Account] website.users query warning:", dbErr);
      }
    }

    // 2. Check website.user_profiles by phone (and ignore/cleanup orphan rows whose auth user was deleted)
    if (phoneLast10) {
      try {
        const { data: phoneProfiles } = await supabaseAdmin
          .from("user_profiles")
          .select("user_id, phone")
          .ilike("phone", `%${phoneLast10}`)
          .limit(1);

        if (phoneProfiles && phoneProfiles.length > 0) {
          const prof = phoneProfiles[0];
          const { data: authCheck } = await supabaseAdmin.auth.admin
            .getUserById(prof.user_id)
            .catch(() => ({ data: { user: null } }));

          if (authCheck?.user) {
            return NextResponse.json({
              exists: true,
              role: "patient",
              message: "An account with this mobile number is already registered.",
            });
          }

          await supabaseAdmin.from("user_profiles").delete().eq("user_id", prof.user_id);
        }
      } catch (dbErr) {
        console.warn("[Check Account] user_profiles phone query warning:", dbErr);
      }
    }

    // 3. Check Auth users via Admin API (paginated)
    try {
      let page = 1;
      const perPage = 200;
      while (page <= 5) {
        const { data: authData, error: authErr } =
          await supabaseAdmin.auth.admin.listUsers({ page, perPage });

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
          const role = (found.user_metadata?.role as string) || "user";
          return NextResponse.json({
            exists: true,
            role,
            message: phoneLast10
              ? "An account with this mobile number is already registered."
              : "An account with this email is already registered.",
          });
        }

        if (authData.users.length < perPage) {
          break;
        }
        page++;
      }
    } catch (adminErr) {
      console.warn("[Check Account] auth.admin.listUsers warning:", adminErr);
    }

    return NextResponse.json({ exists: false });
  } catch (err: any) {
    console.error("[Check Email Exception]", err);
    return NextResponse.json(
      { exists: false, error: err?.message || "Server error checking email" },
      { status: 500 }
    );
  }
}

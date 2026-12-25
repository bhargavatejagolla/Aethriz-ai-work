import { NextRequest, NextResponse } from "next/server";
import {
  getSupabaseAdminClient,
  isAuthorizedAdminEmail,
} from "@backend/lib/adminAuth";
import { getErrorMessage } from "@backend/lib/supabase/config";

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get("authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();

    if (!token) {
      return NextResponse.json(
        { success: false, error: "Missing authentication token." },
        { status: 401 }
      );
    }

    const supabaseAdmin = getSupabaseAdminClient();
    const { data: userRes, error: authErr } = await supabaseAdmin.auth.getUser(token);
    if (authErr || !userRes?.user) {
      return NextResponse.json(
        { success: false, error: "Invalid or expired session." },
        { status: 401 }
      );
    }

    const authUser = userRes.user;
    if (authUser.banned_until && new Date(authUser.banned_until).getTime() > Date.now()) {
      return NextResponse.json(
        { success: false, error: "This account is currently suspended." },
        { status: 403 }
      );
    }

    const email = (authUser.email || "").trim().toLowerCase();
    const meta = (authUser.user_metadata || {}) as Record<string, unknown>;
    const fullName =
      (typeof meta.full_name === "string" && meta.full_name) ||
      (typeof meta.name === "string" && meta.name) ||
      (email ? email.split("@")[0] : "AETHRIZ User");

    if (email && isAuthorizedAdminEmail(email)) {
      return NextResponse.json({
        success: true,
        user: {
          id: authUser.id,
          name: "AETHRIZ Administrator",
          email,
          role: "admin",
        },
      });
    }

    // Check if already a registered doctor or patient
    const [{ data: existingDoc }, { data: existingDbUser }] = await Promise.all([
      supabaseAdmin
        .from("doctor_profiles")
        .select("id, name, specialization, registration_no, bio, verification_status")
        .eq("user_id", authUser.id)
        .maybeSingle(),
      supabaseAdmin
        .from("users")
        .select("id, email, role, status")
        .eq("id", authUser.id)
        .maybeSingle(),
    ]);

    if (
      existingDbUser?.status === "suspended" ||
      existingDbUser?.status === "banned"
    ) {
      return NextResponse.json(
        { success: false, error: "This account is currently suspended." },
        { status: 403 }
      );
    }

    if (existingDoc || existingDbUser?.role === "doctor" || (!existingDbUser && meta.role === "doctor")) {
      await supabaseAdmin.from("users").upsert(
        {
          id: authUser.id,
          email: email || existingDbUser?.email || "",
          role: "doctor",
          status: "active",
        },
        { onConflict: "id" }
      );

      return NextResponse.json({
        success: true,
        user: {
          id: authUser.id,
          name: existingDoc?.name || fullName,
          email,
          phone: authUser.phone || "",
          role: "doctor",
          specialty: existingDoc?.specialization || "",
          medicalRegNo: existingDoc?.registration_no || "",
        },
      });
    }

    // Ensure patient records exist in website.users & website.user_profiles
    await supabaseAdmin.from("users").upsert(
      {
        id: authUser.id,
        email,
        role: "user",
        status: "active",
      },
      { onConflict: "id" }
    );

    const { data: existingProfile } = await supabaseAdmin
      .from("user_profiles")
      .select("name, phone, gender")
      .eq("user_id", authUser.id)
      .maybeSingle();

    if (!existingProfile) {
      await supabaseAdmin.from("user_profiles").insert({
        user_id: authUser.id,
        name: fullName,
        phone: authUser.phone || "",
      });
    }

    return NextResponse.json({
      success: true,
      user: {
        id: authUser.id,
        name: existingProfile?.name || fullName,
        email,
        phone: existingProfile?.phone || authUser.phone || "",
        gender: existingProfile?.gender || undefined,
        role: "patient",
      },
    });
  } catch (err: unknown) {
    console.error("[OAuth Sync Error]:", err);
    return NextResponse.json(
      { success: false, error: getErrorMessage(err, "Unable to complete Google sign-in.") },
      { status: 500 }
    );
  }
}

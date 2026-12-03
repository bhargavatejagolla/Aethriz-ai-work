import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@/lib/adminAuth";

/**
 * Server-side Credential & Profile Sync Endpoint
 *
 * Updates the user's email/password in Supabase Auth (`auth.users`) and persists
 * their website-scoped records strictly inside the isolated `website` schema:
 * - `website.users` (stores both patients and doctors)
 * - `website.user_profiles` + `website.health_details` (patients ONLY)
 * - `website.doctor_profiles` (doctors ONLY, initialized as `pending` / Unverified)
 */
export async function POST(req: NextRequest) {
  try {
    const {
      userId,
      email,
      password,
      role,
      name,
      phone,
      profile,
      doctorProfile,
    } = await req.json();

    if (!userId || !email) {
      return NextResponse.json(
        { error: "userId and email are required" },
        { status: 400 }
      );
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const localPart = cleanEmail.split("@")[0] || "";
    const userRole =
      role === "doctor" || localPart === "doctor" || localPart.endsWith(".doctor")
        ? "doctor"
        : "patient";

    if (
      cleanEmail === "aethriz.ai@gmail.com" ||
      localPart === "admin" ||
      localPart.endsWith(".admin") ||
      role === "admin"
    ) {
      return NextResponse.json(
        { error: "Admin accounts cannot be created or modified via registration." },
        { status: 403 }
      );
    }

    const supabaseAdmin = getSupabaseAdminClient();

    // 1. Update Supabase Auth user record with email, phone, password (if provided) & pre-confirm
    const cleanPhone = typeof phone === "string" ? phone.trim() : "";
    const e164Phone =
      cleanPhone && /^\+\d{10,15}$/.test(cleanPhone.replace(/\s+/g, ""))
        ? cleanPhone.replace(/\s+/g, "")
        : "";

    try {
      const authPayload: Record<string, any> = {
        email: cleanEmail,
        email_confirm: true,
        user_metadata: {
          name: name || "",
          full_name: name || "",
          role: userRole,
          phone: e164Phone || cleanPhone,
          email: cleanEmail,
        },
      };
      if (e164Phone) {
        authPayload.phone = e164Phone;
        authPayload.phone_confirm = true;
      }
      if (password && typeof password === "string") {
        authPayload.password = password;
      }

      const { error: authUpdateErr } =
        await supabaseAdmin.auth.admin.updateUserById(userId, authPayload);

      if (authUpdateErr) {
        console.warn("[Sync Credentials] updateUserById warning:", authUpdateErr);
      }
    } catch (authErr) {
      console.warn("[Sync Credentials] Auth update exception:", authErr);
    }

    // 2. Synchronize website.users row
    const { error: usersErr } = await supabaseAdmin.from("users").upsert(
      {
        id: userId,
        email: cleanEmail,
        role: userRole === "doctor" ? "doctor" : "user",
        status: "active",
      },
      { onConflict: "id" }
    );

    if (usersErr) {
      console.warn("[Sync Credentials] website.users upsert error:", usersErr);
      return NextResponse.json(
        { success: false, error: usersErr.message },
        { status: 500 }
      );
    }

    // 3. Enforce strict separation: doctors in doctor_profiles ONLY, patients in user_profiles ONLY
    if (userRole === "doctor") {
      await supabaseAdmin.from("user_profiles").delete().eq("user_id", userId);

      if (doctorProfile && typeof doctorProfile === "object") {
        const { data: existingDoc } = await supabaseAdmin
          .from("doctor_profiles")
          .select("verification_status, availability")
          .eq("user_id", userId)
          .maybeSingle();

        const preservedStatus =
          existingDoc?.verification_status === "verified" ||
          existingDoc?.verification_status === "rejected"
            ? existingDoc.verification_status
            : "pending";

        const existingAvail =
          typeof existingDoc?.availability === "object" &&
          existingDoc?.availability !== null &&
          !Array.isArray(existingDoc.availability)
            ? (existingDoc.availability as Record<string, unknown>)
            : {};

        const { error: dpErr } = await supabaseAdmin
          .from("doctor_profiles")
          .upsert(
            {
              user_id: userId,
              name: name || "Doctor",
              specialization: doctorProfile.specialization || "General Medicine",
              qualification: doctorProfile.qualification || "",
              experience: Number(doctorProfile.experience) || 0,
              registration_no: doctorProfile.registrationNo || "",
              bio: doctorProfile.bio || "",
              availability: {
                ...existingAvail,
                hospital: doctorProfile.hospital || existingAvail.hospital || "",
                phone: e164Phone || cleanPhone || existingAvail.phone || "",
                languages: Array.isArray(doctorProfile.languages)
                  ? doctorProfile.languages
                  : Array.isArray(existingAvail.languages)
                  ? existingAvail.languages
                  : [],
              },
              verification_status: preservedStatus,
            },
            { onConflict: "user_id" }
          );

        if (dpErr) {
          return NextResponse.json(
            { success: false, error: dpErr.message },
            { status: 500 }
          );
        }
      }
    } else {
      await supabaseAdmin.from("doctor_profiles").delete().eq("user_id", userId);

      if (profile && typeof profile === "object") {
        const userProfilePayload: Record<string, any> = {
          user_id: userId,
          name: name || "Patient",
          phone: phone || "",
        };
        if (profile.gender) userProfilePayload.gender = profile.gender;
        if (profile.dob) userProfilePayload.dob = profile.dob;
        if (profile.address) userProfilePayload.address = profile.address;

        const { error: upErr } = await supabaseAdmin
          .from("user_profiles")
          .upsert(userProfilePayload, { onConflict: "user_id" });

        if (upErr) {
          return NextResponse.json(
            { success: false, error: upErr.message },
            { status: 500 }
          );
        }

        const otherDetailsObj = {
          diet: profile.diet || "",
          goals: Array.isArray(profile.goals) ? profile.goals : [],
          ageGroup: profile.ageGroup || "",
          sleepHours: Number(profile.sleepHours) || 7,
          language: profile.language || "",
        };

        const { error: hdErr } = await supabaseAdmin
          .from("health_details")
          .upsert(
            {
              user_id: userId,
              height: profile.height ?? null,
              weight: profile.weight ?? null,
              bp: profile.bp ?? null,
              medical_history:
                profile.medicalHistory ||
                (otherDetailsObj.goals.length > 0
                  ? otherDetailsObj.goals.join(", ")
                  : null),
              allergies: profile.allergies ?? null,
              other_details: JSON.stringify(otherDetailsObj),
              updated_at: new Date().toISOString(),
            },
            { onConflict: "user_id" }
          );

        if (hdErr) {
          console.warn("[Sync Credentials] website.health_details warning:", hdErr);
        }
      }
    }

    return NextResponse.json({
      success: true,
      message: "Credentials and website profile synchronized successfully",
    });
  } catch (err: any) {
    console.error("[Sync Credentials Error]", err);
    return NextResponse.json(
      { error: err?.message || "Internal server error" },
      { status: 500 }
    );
  }
}

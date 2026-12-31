import { changesVerifiedIdentity, VERIFIED_IDENTITY_ERROR } from "@backend/lib/safety";
import { validateReadings } from "@backend/lib/safety";
import { NextRequest, NextResponse } from "next/server";
import { isAuthorizedAdminEmail } from "@backend/lib/adminAuth";
import { extractBearerToken, requireAuthUser } from "@backend/lib/authGuard";
import { isCurrentPassword, recentlyProvedIdentity } from "@backend/lib/credentialProof";
import { isAcceptablePassword, MIN_PASSWORD_LENGTH } from "@/lib/passwordRule";
import { rateLimited } from "@backend/lib/rateLimit";

/**
 * Server-side Credential & Profile Sync Endpoint
 *
 * Updates the user's email/password in Supabase Auth (`auth.users`) and persists
 * their website-scoped records strictly inside the isolated `website` schema:
 * - `website.users` (stores both patients and doctors)
 * - `website.user_profiles` + `website.health_details` (patients ONLY)
 * - `website.doctor_profiles` (doctors ONLY, initialized as `pending` / Unverified)
 */
function parseExperienceYears(raw: unknown): number {
  if (typeof raw === "number" && Number.isFinite(raw)) return Math.max(0, Math.round(raw));
  const str = String(raw || "").trim();
  if (!str) return 0;
  if (str.includes("1-3") || str.includes("1–3")) return 2;
  if (str.includes("4-7") || str.includes("4–7")) return 5;
  if (str.includes("8-12") || str.includes("8–12")) return 10;
  if (str.includes("12+")) return 12;
  const match = str.match(/\d+/);
  return match ? Math.max(0, parseInt(match[0], 10)) : 0;
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuthUser(req);
    if ("error" in auth) return auth.error;

    const { supabaseAdmin } = auth;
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

    if (String(userId).trim() !== auth.userId) {
      return NextResponse.json(
        { error: "Forbidden: You can only synchronize your own account credentials." },
        { status: 403 }
      );
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const localPart = cleanEmail.split("@")[0] || "";
    const userRole =
      role === "doctor" || localPart === "doctor" || localPart.endsWith(".doctor")
        ? "doctor"
        : "patient";

    if (
      isAuthorizedAdminEmail(cleanEmail) ||
      localPart === "admin" ||
      localPart.endsWith(".admin") ||
      role === "admin"
    ) {
      return NextResponse.json(
        { error: "Admin accounts cannot be created or modified via registration." },
        { status: 403 }
      );
    }

    // Prevent role-escalation switching on an already provisioned account
    const [{ data: existingDbUser }, { data: existingDocCheck }] = await Promise.all([
      supabaseAdmin.from("users").select("role, status").eq("id", auth.userId).maybeSingle(),
      supabaseAdmin.from("doctor_profiles").select("id").eq("user_id", auth.userId).maybeSingle(),
    ]);

    if (existingDbUser?.role === "admin") {
      return NextResponse.json(
        { error: "Admin accounts cannot be modified via registration." },
        { status: 403 }
      );
    }
    if (
      (existingDbUser?.role === "user" && userRole === "doctor") ||
      ((existingDbUser?.role === "doctor" || existingDocCheck?.id) && userRole === "patient")
    ) {
      return NextResponse.json(
        { error: "Account role cannot be switched after registration." },
        { status: 403 }
      );
    }

    // An address already on the account cannot be swapped here: nothing proves the caller owns the new one.
    const currentEmail = auth.user.email?.toLowerCase();
    if (currentEmail && currentEmail !== cleanEmail) {
      return NextResponse.json({ error: "The email on this account cannot be changed here." }, { status: 403 });
    }

    const cleanPhone = typeof phone === "string" ? phone.trim() : "";
    const e164Phone =
      cleanPhone && /^\+\d{10,15}$/.test(cleanPhone.replace(/\s+/g, ""))
        ? cleanPhone.replace(/\s+/g, "")
        : "";

    // A number is only ever verified by the code sent to it, which puts it on the sign-in record.
    const digits = (value: unknown) => String(value ?? "").replace(/\D/g, "");
    if (cleanPhone && digits(cleanPhone) !== digits(auth.user.phone)) {
      return NextResponse.json(
        { success: false, error: "Verify this mobile number with a code before adding it to your account." },
        { status: 403 }
      );
    }

    // A new password needs a code sent within the last hour; a signed-in session alone is not enough.
    let newPassword = typeof password === "string" ? password : "";
    if (newPassword && !recentlyProvedIdentity(extractBearerToken(req))) {
      if (rateLimited(`sync-password:${auth.userId}`, 10, 10 * 60_000)) {
        return NextResponse.json(
          { success: false, error: "Too many attempts. Please wait a few minutes." },
          { status: 429 }
        );
      }
      // Retrying sign-up sends the password that is already set, which changes nothing.
      if (!currentEmail || !(await isCurrentPassword(currentEmail, newPassword))) {
        return NextResponse.json(
          { success: false, error: "To set a new password, first sign in with a code sent to your mobile." },
          { status: 403 }
        );
      }
      newPassword = "";
    }
    if (newPassword && !isAcceptablePassword(newPassword)) {
      return NextResponse.json(
        { success: false, error: `Use ${MIN_PASSWORD_LENGTH}+ characters with a number and a symbol.` },
        { status: 400 }
      );
    }

    // 1. Update the Supabase Auth user record with email and password (if provided)

    try {
      const metadataPayload: Record<string, unknown> = {
        name: name || "",
        full_name: name || "",
        role: userRole,
        phone: e164Phone || cleanPhone,
        email: cleanEmail,
      };
      if (userRole === "patient" && profile && typeof profile === "object") {
        if (profile.gender) {
          metadataPayload.gender = profile.gender;
          metadataPayload.gender_identity = profile.gender;
        }
        if (profile.dob) metadataPayload.dob = profile.dob;
        if (profile.diet) metadataPayload.diet = profile.diet;
        if (Array.isArray(profile.goals)) metadataPayload.goals = profile.goals;
        if (profile.ageGroup) metadataPayload.age_group = profile.ageGroup;
        if (profile.language) metadataPayload.preferred_language = profile.language;
        if (profile.sleepHours !== undefined && profile.sleepHours !== null) {
          metadataPayload.sleep_hours = Number(profile.sleepHours);
        }
        if (profile.activity) metadataPayload.activity = profile.activity;
        if (profile.height !== undefined && profile.height !== null) {
          metadataPayload.height = Number(profile.height);
        }
        if (profile.weight !== undefined && profile.weight !== null) {
          metadataPayload.weight = Number(profile.weight);
        }
      } else if (userRole === "doctor" && doctorProfile && typeof doctorProfile === "object") {
        if (doctorProfile.specialization) metadataPayload.specialty = doctorProfile.specialization;
        if (doctorProfile.registrationNo) metadataPayload.medicalRegNo = doctorProfile.registrationNo;
        if (doctorProfile.qualification) metadataPayload.qualification = doctorProfile.qualification;
        if (doctorProfile.experienceLabel || doctorProfile.experience !== undefined) {
          metadataPayload.experience = doctorProfile.experienceLabel || doctorProfile.experience;
        }
        if (doctorProfile.hospital) metadataPayload.hospital = doctorProfile.hospital;
        if (Array.isArray(doctorProfile.languages)) metadataPayload.languages = doctorProfile.languages;
      }

      const authPayload: Record<string, unknown> = {
        email: cleanEmail,
        email_confirm: true,
        user_metadata: metadataPayload,
      };
      if (newPassword) {
        authPayload.password = newPassword;
      }

      const { error: authUpdateErr } =
        await supabaseAdmin.auth.admin.updateUserById(userId, authPayload);

      if (authUpdateErr) {
        console.warn("[Sync Credentials] updateUserById warning:", authUpdateErr.code);
        return NextResponse.json(
          { success: false, error: "Your email or password could not be saved. Please try again." },
          { status: 500 }
        );
      }
    } catch (authErr) {
      console.warn("[Sync Credentials] Auth update exception:", authErr);
      return NextResponse.json(
        { success: false, error: "Your email or password could not be saved. Please try again." },
        { status: 500 }
      );
    }

    // A deleted account can leave its row behind, holding this email. It goes only once the login service confirms that.
    const { data: sameEmail } = await supabaseAdmin.from("users").select("id").eq("email", cleanEmail).neq("id", userId);
    for (const row of sameEmail || []) {
      const { error: lookupErr } = await supabaseAdmin.auth.admin.getUserById(row.id);
      if (lookupErr?.status === 404) await supabaseAdmin.from("users").delete().eq("id", row.id);
    }

    // 2. Synchronize website.users row
    const { error: usersErr } = await supabaseAdmin.from("users").upsert(
      {
        id: userId,
        email: cleanEmail,
        role: userRole === "doctor" ? "doctor" : "user",
        status: existingDbUser?.status || "active",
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
      await supabaseAdmin.from("patients").delete().eq("user_id", userId);

      if (doctorProfile && typeof doctorProfile === "object") {
        const { data: existingDoc } = await supabaseAdmin
          .from("doctor_profiles")
          .select("verification_status, availability, name, specialization, registration_no")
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

        if (
          changesVerifiedIdentity(existingDoc, {
            name,
            specialization: doctorProfile.specialization,
            registration_no: doctorProfile.registrationNo,
          })
        ) {
          return NextResponse.json({ success: false, error: VERIFIED_IDENTITY_ERROR }, { status: 409 });
        }

        const experienceYears = parseExperienceYears(
          doctorProfile.experienceLabel || doctorProfile.experience
        );
        const experienceLabel =
          typeof doctorProfile.experienceLabel === "string" && doctorProfile.experienceLabel.trim()
            ? doctorProfile.experienceLabel.trim()
            : typeof doctorProfile.experience === "string" && doctorProfile.experience.trim()
            ? doctorProfile.experience.trim()
            : String(existingAvail.experienceLabel || "");

        const { error: dpErr } = await supabaseAdmin
          .from("doctor_profiles")
          .upsert(
            {
              user_id: userId,
              name: name || "Doctor",
              specialization: doctorProfile.specialization || "General Medicine",
              qualification: doctorProfile.qualification || "",
              experience: experienceYears,
              registration_no: doctorProfile.registrationNo || "",
              bio: doctorProfile.bio || "",
              availability: {
                ...existingAvail,
                hospital: doctorProfile.hospital || existingAvail.hospital || "",
                phone: e164Phone || cleanPhone || existingAvail.phone || "",
                ...(experienceLabel ? { experienceLabel } : {}),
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
        const userProfilePayload: Record<string, unknown> = {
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

        const parsedHeight =
          profile.height !== undefined && profile.height !== null && profile.height !== ""
            ? Number(profile.height)
            : null;
        const parsedWeight =
          profile.weight !== undefined && profile.weight !== null && profile.weight !== ""
            ? Number(profile.weight)
            : null;

        const invalid = validateReadings(profile);
        if (invalid) return NextResponse.json({ success: false, error: invalid }, { status: 400 });

        const otherDetailsObj = {
          diet: profile.diet || "",
          goals: Array.isArray(profile.goals) ? profile.goals : [],
          ageGroup: profile.ageGroup || "",
          ...(profile.ageCohort ? { ageCohort: profile.ageCohort } : {}),
          sleepHours:
            profile.sleepHours !== undefined && profile.sleepHours !== null
              ? Number(profile.sleepHours)
              : 7,
          language: profile.language || "",
          activity: profile.activity || "",
        };

        const { error: hdErr } = await supabaseAdmin
          .from("health_details")
          .upsert(
            {
              user_id: userId,
              height: parsedHeight && Number.isFinite(parsedHeight) ? parsedHeight : null,
              weight: parsedWeight && Number.isFinite(parsedWeight) ? parsedWeight : null,
              bp: profile.bp ?? null,
              medical_history: profile.medicalHistory || null,
              allergies: profile.allergies ?? null,
              other_details: JSON.stringify(otherDetailsObj),
              updated_at: new Date().toISOString(),
            },
            { onConflict: "user_id" }
          );

        if (hdErr) {
          console.warn("[Sync Credentials] website.health_details error:", hdErr);
          return NextResponse.json(
            { success: false, error: hdErr.message },
            { status: 500 }
          );
        }

        const { error: patErr } = await supabaseAdmin
          .from("patients")
          .upsert(
            {
              user_id: userId,
              full_name: name || "Patient",
              email: cleanEmail,
              phone: e164Phone || cleanPhone || "",
              dob: profile.dob || null,
              gender: profile.gender || "",
              address: profile.address || "",
              age_group: profile.ageGroup || "",
              age_cohort: profile.ageCohort || "",
              diet: profile.diet || "",
              goals: Array.isArray(profile.goals) ? profile.goals : [],
              activity: profile.activity || "",
              sleep_hours:
                profile.sleepHours !== undefined && profile.sleepHours !== null
                  ? Number(profile.sleepHours)
                  : 7,
              preferred_language: profile.language || "English",
              height: parsedHeight && Number.isFinite(parsedHeight) ? parsedHeight : null,
              weight: parsedWeight && Number.isFinite(parsedWeight) ? parsedWeight : null,
              bp: profile.bp ?? null,
              medical_history: profile.medicalHistory || null,
              allergies: profile.allergies ?? null,
              other_details: otherDetailsObj,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "user_id" }
          );

        if (patErr) {
          console.warn("[Sync Credentials] website.patients upsert warning:", patErr);
          if (patErr.code !== "42P01") {
            return NextResponse.json(
              { success: false, error: patErr.message },
              { status: 500 }
            );
          }
        }
      }
    }

    return NextResponse.json({
      success: true,
      message: "Credentials and website profile synchronized successfully",
    });
  } catch (err: unknown) {
    console.error("[Sync Credentials Error]", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Internal server error" },
      { status: 500 }
    );
  }
}

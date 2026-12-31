import { NextRequest, NextResponse } from "next/server";
import { getErrorMessage } from "@backend/lib/supabase/config";
import {
  doctorHasPatientRelationship,
  getDoctorProfileByUserId,
  requireAuthUser,
} from "@backend/lib/authGuard";
import { validateReadings } from "@backend/lib/safety";
import { detailsError } from "@backend/lib/fieldChecks";
import { isPersonName, PERSON_NAME_ERROR } from "@/lib/nameRule";
import { notesForPatient } from "@/lib/appointmentAttendance";

interface ParsedOtherDetails {
  diet?: string;
  goals?: string[];
  ageGroup?: string;
  sleepHours?: number;
  language?: string;
  activity?: string;
  age?: number | string;
  bloodSugar?: number;
  sugarType?: string;
  vitalityScore?: number;
  bmi?: string;
  bpCategory?: string;
  sugarCategory?: string;
  summary?: string;
  recommendations?: string[];
  generatedAt?: string;
  personalSuggestion?: string;
  followedDoctors?: string[];
  freeAnalysesUsed?: number;
  lastAnalysisResult?: Record<string, unknown> | null;
  heartRate?: number;
  dailyWaterLiters?: number;
  exerciseFrequencyPerWeek?: number;
  foodPreferences?: string;
  lifestyleHabits?: string;
  [key: string]: unknown;
}

function parseOtherDetails(raw: string | null | undefined): ParsedOtherDetails {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return typeof parsed === "object" && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthUser(req);
    if ("error" in auth) return auth.error;

    const { supabaseAdmin } = auth;
    const { searchParams } = new URL(req.url);
    const requestedUserId = (searchParams.get("userId") || "").trim();
    const userId = requestedUserId || auth.userId;

    if (userId !== auth.userId) {
      const doctor = await getDoctorProfileByUserId(supabaseAdmin, auth.userId);
      const isVerifiedDoctor = doctor?.verification_status === "verified";
      const hasCareRelation =
        isVerifiedDoctor &&
        (await doctorHasPatientRelationship(
          supabaseAdmin,
          [doctor.id, doctor.user_id],
          userId
        ));

      if (!hasCareRelation) {
        return NextResponse.json(
          { success: false, error: "Forbidden: You can only view your own medical records." },
          { status: 403 }
        );
      }
    }

    const [userRes, profileRes, healthRes, patientRes, apptsRes, authRes, docRes] = await Promise.all([
      supabaseAdmin
        .from("users")
        .select("id, email, role, status, created_at")
        .eq("id", userId)
        .maybeSingle(),
      supabaseAdmin
        .from("user_profiles")
        .select("id, user_id, name, phone, dob, gender, address, profile_image, created_at, updated_at")
        .eq("user_id", userId)
        .maybeSingle(),
      supabaseAdmin
        .from("health_details")
        .select("id, user_id, height, weight, bp, medical_history, allergies, other_details, created_at, updated_at")
        .eq("user_id", userId)
        .maybeSingle(),
      supabaseAdmin
        .from("patients")
        .select("*")
        .eq("user_id", userId)
        .maybeSingle()
        .then((r) => r, () => ({ data: null })),
      supabaseAdmin
        .from("appointments")
        .select("id, patient_id, doctor_id, appointment_date, status, type, notes, created_at")
        .eq("patient_id", userId)
        .order("appointment_date", { ascending: false }),
      supabaseAdmin.auth.admin.getUserById(userId).catch(() => ({ data: { user: null } })),
      supabaseAdmin
        .from("doctor_profiles")
        .select("id")
        .eq("user_id", userId)
        .maybeSingle(),
    ]);

    const authUser = authRes?.data?.user || null;
    const authMeta = (authUser?.user_metadata || {}) as Record<string, unknown>;
    const patientRow = (patientRes?.data || null) as Record<string, unknown> | null;
    const other = parseOtherDetails(healthRes.data?.other_details);

    const docIds = Array.from(
      new Set((apptsRes.data || []).map((a) => a.doctor_id).filter(Boolean) as string[])
    );
    const { data: docsData } =
      docIds.length > 0
        ? await supabaseAdmin
            .from("doctor_profiles")
            .select("id, user_id, name, specialization, availability")
            .or(`id.in.(${docIds.join(",")}),user_id.in.(${docIds.join(",")})`)
        : { data: [] };

    const docMap = new Map<string, { name: string; specialization: string }>();
    (docsData || []).forEach((d) => {
      docMap.set(d.id, { name: d.name, specialization: d.specialization });
      if (d.user_id) docMap.set(d.user_id, { name: d.name, specialization: d.specialization });
    });

    const appointments = (apptsRes.data || []).map((a) => {
      const doc = a.doctor_id ? docMap.get(a.doctor_id) : undefined;
      return {
        id: a.id,
        doctorId: a.doctor_id || "",
        doctorName: doc?.name || "AETHRIZ Clinician",
        doctorSpecialization: doc?.specialization || "Specialist",
        scheduledAt: a.appointment_date,
        appointmentDate: a.appointment_date,
        type: a.type || "online",
        status: a.status || "pending",
        notes: notesForPatient(a.notes),
        createdAt: a.created_at,
      };
    });

    const goalsFromDb =
      Array.isArray(patientRow?.goals) && (patientRow.goals as string[]).length > 0
        ? (patientRow.goals as string[])
        : Array.isArray(other.goals)
        ? other.goals
        : Array.isArray(authMeta.goals)
        ? (authMeta.goals as string[])
        : [];

    const heightVal =
      (typeof patientRow?.height === "number" ? patientRow.height : null) ??
      healthRes.data?.height ??
      null;
    const weightVal =
      (typeof patientRow?.weight === "number" ? patientRow.weight : null) ??
      healthRes.data?.weight ??
      null;
    const computedBmi =
      heightVal && weightVal && heightVal > 0
        ? (weightVal / Math.pow(heightVal / 100, 2)).toFixed(1)
        : other.bmi || null;

    // The column defaults to "English" when nobody has chosen; the website itself saves language codes.
    const rowLanguage = typeof patientRow?.preferred_language === "string" ? patientRow.preferred_language : "";
    const chosenLanguage =
      (rowLanguage !== "English" && rowLanguage) ||
      (typeof other.language === "string" && other.language) ||
      (typeof authMeta.preferred_language === "string" && authMeta.preferred_language) ||
      "";

    const resolvedRole =
      userRes.data?.role === "doctor" || docRes?.data?.id || authMeta.role === "doctor"
        ? "doctor"
        : userRes.data?.role === "admin" || authMeta.role === "admin"
        ? "admin"
        : "patient";

    return NextResponse.json({
      success: true,
      userId,
      role: resolvedRole,
      profile: {
        name:
          (typeof patientRow?.full_name === "string" && patientRow.full_name) ||
          profileRes.data?.name ||
          (typeof authMeta.full_name === "string" && authMeta.full_name) ||
          (typeof authMeta.name === "string" && authMeta.name) ||
          userRes.data?.email?.split("@")[0] ||
          "Member",
        email:
          (typeof patientRow?.email === "string" && patientRow.email) ||
          userRes.data?.email ||
          authUser?.email ||
          "",
        phone:
          (typeof patientRow?.phone === "string" && patientRow.phone) ||
          profileRes.data?.phone ||
          authUser?.phone ||
          (typeof authMeta.phone === "string" ? authMeta.phone : "") ||
          "",
        dob:
          (typeof patientRow?.dob === "string" ? patientRow.dob : null) ||
          profileRes.data?.dob ||
          (typeof authMeta.dob === "string" ? authMeta.dob : null),
        gender:
          (typeof patientRow?.gender === "string" && patientRow.gender) ||
          profileRes.data?.gender ||
          (typeof authMeta.gender_identity === "string" ? authMeta.gender_identity : "") ||
          (typeof authMeta.gender === "string" ? authMeta.gender : "") ||
          "",
        address:
          (typeof patientRow?.address === "string" && patientRow.address) ||
          profileRes.data?.address ||
          "",
        profileImage:
          (typeof patientRow?.profile_image === "string" ? patientRow.profile_image : null) ||
          profileRes.data?.profile_image ||
          null,
        role: resolvedRole,
        createdAt:
          (typeof patientRow?.created_at === "string" ? patientRow.created_at : null) ||
          profileRes.data?.created_at ||
          userRes.data?.created_at ||
          null,
        updatedAt:
          (typeof patientRow?.updated_at === "string" ? patientRow.updated_at : null) ||
          profileRes.data?.updated_at ||
          null,
      },
      health: {
        height: heightVal,
        weight: weightVal,
        bmi: computedBmi,
        bp: (typeof patientRow?.bp === "string" ? patientRow.bp : null) || healthRes.data?.bp || null,
        medicalHistory:
          (typeof patientRow?.medical_history === "string" ? patientRow.medical_history : "") ||
          healthRes.data?.medical_history ||
          "",
        allergies:
          (typeof patientRow?.allergies === "string" ? patientRow.allergies : "") ||
          healthRes.data?.allergies ||
          "",
        diet:
          (typeof patientRow?.diet === "string" && patientRow.diet) ||
          other.diet ||
          (typeof authMeta.diet === "string" ? authMeta.diet : "") ||
          "",
        goals: goalsFromDb,
        ageGroup:
          (typeof patientRow?.age_group === "string" && patientRow.age_group) ||
          other.ageGroup ||
          (typeof authMeta.age_group === "string" ? authMeta.age_group : "") ||
          "",
        sleepHours:
          typeof patientRow?.sleep_hours === "number"
            ? patientRow.sleep_hours
            : typeof other.sleepHours === "number"
            ? other.sleepHours
            : null,
        language: chosenLanguage || "English",
        languageIsSet: Boolean(chosenLanguage),
        activity:
          (typeof patientRow?.activity === "string" && patientRow.activity) ||
          other.activity ||
          "",
        age: other.age ?? null,
        bloodSugar: typeof other.bloodSugar === "number" ? other.bloodSugar : null,
        sugarType: other.sugarType || "",
        vitalityScore: typeof other.vitalityScore === "number" ? other.vitalityScore : null,
        bpCategory: other.bpCategory || "",
        sugarCategory: other.sugarCategory || "",
        summary: other.summary || "",
        recommendations: Array.isArray(other.recommendations) ? other.recommendations : [],
        generatedAt: other.generatedAt || null,
        personalSuggestion:
          typeof other.personalSuggestion === "string" ? other.personalSuggestion : "",
        followedDoctors: Array.isArray(other.followedDoctors)
          ? (other.followedDoctors as string[])
          : [],
        freeAnalysesUsed:
          typeof other.freeAnalysesUsed === "number" && Number.isFinite(other.freeAnalysesUsed)
            ? Math.max(0, Math.floor(other.freeAnalysesUsed))
            : 0,
        lastAnalysisResult:
          other.lastAnalysisResult && typeof other.lastAnalysisResult === "object"
            ? other.lastAnalysisResult
            : null,
        heartRate: typeof other.heartRate === "number" ? other.heartRate : null,
        dailyWaterLiters: typeof other.dailyWaterLiters === "number" ? other.dailyWaterLiters : null,
        exerciseFrequencyPerWeek:
          typeof other.exerciseFrequencyPerWeek === "number"
            ? other.exerciseFrequencyPerWeek
            : null,
        foodPreferences: typeof other.foodPreferences === "string" ? other.foodPreferences : "",
        lifestyleHabits: typeof other.lifestyleHabits === "string" ? other.lifestyleHabits : "",
        updatedAt: healthRes.data?.updated_at || null,
      },
      appointments,
    });
  } catch (err: unknown) {
    console.error("[Patient Data GET Error]:", err);
    return NextResponse.json(
      { success: false, error: getErrorMessage(err, "Failed to load patient database records.") },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const auth = await requireAuthUser(req);
    if ("error" in auth) return auth.error;

    const { supabaseAdmin } = auth;
    const body = (await req.json()) as Record<string, unknown>;
    const requestedUserId =
      typeof body.userId === "string" ? body.userId.trim() : "";

    if (requestedUserId && requestedUserId !== auth.userId) {
      return NextResponse.json(
        { success: false, error: "Forbidden: You can only modify your own patient profile." },
        { status: 403 }
      );
    }

    const userId = auth.userId;

    const invalid = detailsError(body) || validateReadings(body);
    if (invalid) return NextResponse.json({ success: false, error: invalid }, { status: 400 });

    // A name already stored is left alone, so older accounts can still save their details.
    const newName = typeof body.name === "string" ? body.name.trim() : "";
    if (newName && !isPersonName(newName)) {
      const [patient, profile] = await Promise.all([
        supabaseAdmin.from("patients").select("full_name").eq("user_id", userId).maybeSingle(),
        supabaseAdmin.from("user_profiles").select("name").eq("user_id", userId).maybeSingle(),
      ]);
      if (newName !== patient.data?.full_name && newName !== profile.data?.name) {
        return NextResponse.json({ success: false, error: PERSON_NAME_ERROR }, { status: 400 });
      }
    }

    // Ensure parent website.users row exists
    const { data: existingUser } = await supabaseAdmin
      .from("users")
      .select("id, email, role")
      .eq("id", userId)
      .maybeSingle();

    const authUserRes = await supabaseAdmin.auth.admin
      .getUserById(userId)
      .catch(() => ({ data: { user: null } }));
    const authUser = authUserRes?.data?.user || null;

    if (!existingUser) {
      const fallbackEmail =
        (typeof body.email === "string" && body.email.trim().toLowerCase()) ||
        authUser?.email ||
        `${userId}@aethriz.local`;
      await supabaseAdmin.from("users").upsert(
        {
          id: userId,
          email: fallbackEmail,
          role: "user",
          status: "active",
        },
        { onConflict: "id" }
      );
    }

    // 1. Update website.user_profiles
    const profileUpdates: Record<string, unknown> = { user_id: userId };
    if (typeof body.name === "string" && body.name.trim()) {
      profileUpdates.name = body.name.trim();
    }
    if (typeof body.phone === "string") profileUpdates.phone = body.phone.trim();
    if (typeof body.dob === "string") profileUpdates.dob = body.dob.trim() || null;
    if (typeof body.gender === "string") profileUpdates.gender = body.gender.trim();
    if (typeof body.address === "string") profileUpdates.address = body.address.trim();
    if (body.profileImage !== undefined) {
      profileUpdates.profile_image =
        typeof body.profileImage === "string" && body.profileImage.trim()
          ? body.profileImage.trim()
          : null;
    }

    if (Object.keys(profileUpdates).length > 1) {
      const { error: profErr } = await supabaseAdmin
        .from("user_profiles")
        .upsert(profileUpdates, { onConflict: "user_id" });
      if (profErr) {
        return NextResponse.json(
          { success: false, error: profErr.message },
          { status: 500 }
        );
      }
    }

    // 2. Merge & upsert website.health_details
    const { data: existingHealth } = await supabaseAdmin
      .from("health_details")
      .select("height, weight, bp, medical_history, allergies, other_details")
      .eq("user_id", userId)
      .maybeSingle();

    const currentOther = parseOtherDetails(existingHealth?.other_details);
    const incomingOther =
      typeof body.otherDetails === "object" &&
      body.otherDetails !== null &&
      !Array.isArray(body.otherDetails)
        ? (body.otherDetails as Record<string, unknown>)
        : {};

    const directOtherKeys = [
      "diet",
      "goals",
      "ageGroup",
      "sleepHours",
      "language",
      "activity",
      "age",
      "bloodSugar",
      "sugarType",
      "vitalityScore",
      "bmi",
      "bpCategory",
      "sugarCategory",
      "summary",
      "recommendations",
      "generatedAt",
      "personalSuggestion",
      "followedDoctors",
      "freeAnalysesUsed",
      "lastAnalysisResult",
      "heartRate",
      "dailyWaterLiters",
      "exerciseFrequencyPerWeek",
      "foodPreferences",
      "lifestyleHabits",
    ];
    const directOtherUpdates: Record<string, unknown> = {};
    directOtherKeys.forEach((k) => {
      if (body[k] !== undefined) directOtherUpdates[k] = body[k];
    });

    const mergedOther = {
      ...currentOther,
      ...incomingOther,
      ...directOtherUpdates,
    };

    const healthPayload: Record<string, unknown> = {
      user_id: userId,
      height:
        body.height !== undefined
          ? body.height === null || body.height === ""
            ? null
            : Number(body.height)
          : existingHealth?.height ?? null,
      weight:
        body.weight !== undefined
          ? body.weight === null || body.weight === ""
            ? null
            : Number(body.weight)
          : existingHealth?.weight ?? null,
      bp:
        body.bp !== undefined
          ? typeof body.bp === "string"
            ? body.bp.trim() || null
            : null
          : existingHealth?.bp ?? null,
      medical_history:
        typeof body.medicalHistory === "string"
          ? body.medicalHistory.trim() || null
          : existingHealth?.medical_history ?? null,
      allergies:
        typeof body.allergies === "string"
          ? body.allergies.trim() || null
          : existingHealth?.allergies ?? null,
      other_details: JSON.stringify(mergedOther),
      updated_at: new Date().toISOString(),
    };

    const { error: healthErr } = await supabaseAdmin
      .from("health_details")
      .upsert(healthPayload, { onConflict: "user_id" });

    if (healthErr) {
      return NextResponse.json(
        { success: false, error: healthErr.message },
        { status: 500 }
      );
    }

    // 2b. Sync consolidated website.patients record
    const patientPayload: Record<string, unknown> = {
      user_id: userId,
      height: healthPayload.height,
      weight: healthPayload.weight,
      bp: healthPayload.bp,
      medical_history: healthPayload.medical_history,
      allergies: healthPayload.allergies,
      other_details: mergedOther,
      updated_at: new Date().toISOString(),
    };
    if (typeof body.name === "string" && body.name.trim()) {
      patientPayload.full_name = body.name.trim();
    }
    if (typeof body.email === "string" && body.email.trim()) {
      patientPayload.email = body.email.trim().toLowerCase();
    } else if (existingUser?.email || authUser?.email) {
      patientPayload.email = existingUser?.email || authUser?.email;
    }
    if (typeof body.phone === "string") patientPayload.phone = body.phone.trim();
    if (typeof body.dob === "string") patientPayload.dob = body.dob.trim() || null;
    if (typeof body.gender === "string") patientPayload.gender = body.gender.trim();
    if (typeof body.address === "string") patientPayload.address = body.address.trim();
    if (body.profileImage !== undefined) {
      patientPayload.profile_image =
        typeof body.profileImage === "string" && body.profileImage.trim()
          ? body.profileImage.trim()
          : null;
    }
    if (typeof mergedOther.ageGroup === "string") patientPayload.age_group = mergedOther.ageGroup;
    if (typeof mergedOther.diet === "string") patientPayload.diet = mergedOther.diet;
    if (Array.isArray(mergedOther.goals)) patientPayload.goals = mergedOther.goals;
    if (typeof mergedOther.activity === "string") patientPayload.activity = mergedOther.activity;
    if (typeof mergedOther.sleepHours === "number") patientPayload.sleep_hours = mergedOther.sleepHours;
    if (typeof mergedOther.language === "string") patientPayload.preferred_language = mergedOther.language;

    // Doctors read this copy, so a failed write must not be reported as saved. 42P01: table not created yet.
    const { error: patientErr } = await supabaseAdmin
      .from("patients")
      .upsert(patientPayload, { onConflict: "user_id" });
    if (patientErr && patientErr.code !== "42P01" && patientErr.code !== "PGRST205") {
      console.error("[Patient Data PATCH] patients sync failed:", patientErr.code);
      return NextResponse.json(
        { success: false, error: "Your details were not fully saved. Please try again." },
        { status: 500 }
      );
    }

    // 3. Best-effort sync to auth.users.user_metadata
    if (authUser) {
      await supabaseAdmin.auth.admin
        .updateUserById(userId, {
          user_metadata: {
            ...(authUser.user_metadata || {}),
            ...(typeof body.name === "string" && body.name.trim()
              ? { name: body.name.trim(), full_name: body.name.trim() }
              : {}),
            ...(typeof body.phone === "string" ? { phone: body.phone.trim() } : {}),
            ...(typeof body.dob === "string" ? { dob: body.dob.trim() || undefined } : {}),
            ...(typeof body.gender === "string" ? { gender_identity: body.gender.trim() } : {}),
            ...(typeof mergedOther.language === "string"
              ? { preferred_language: mergedOther.language }
              : {}),
            ...(Array.isArray(mergedOther.goals) ? { goals: mergedOther.goals } : {}),
          },
        })
        .catch(() => {});
    }

    return NextResponse.json({
      success: true,
      message: "Patient profile and health details synchronized to Supabase.",
    });
  } catch (err: unknown) {
    console.error("[Patient Data PATCH Error]:", err);
    return NextResponse.json(
      { success: false, error: getErrorMessage(err, "Failed to save patient records.") },
      { status: 500 }
    );
  }
}

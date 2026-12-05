import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@backend/lib/adminAuth";
import { getErrorMessage } from "@backend/lib/supabase/config";

type AppointmentStatus = "pending" | "confirmed" | "completed" | "cancelled";

interface PatientRow {
  id: string;
  user_id: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  dob: string | null;
  gender: string | null;
  address: string | null;
  age_group: string | null;
  age_cohort: string | null;
  diet: string | null;
  goals: string[] | null;
  activity: string | null;
  sleep_hours: number | null;
  preferred_language: string | null;
  height: number | null;
  weight: number | null;
  bp: string | null;
  medical_history: string | null;
  allergies: string | null;
  profile_image: string | null;
  other_details: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

function calcAge(dob?: string | null): number | null {
  if (!dob) return null;
  const d = new Date(dob);
  if (Number.isNaN(d.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age--;
  return age >= 0 && age < 130 ? age : null;
}

function calcBmi(heightCm?: number | null, weightKg?: number | null): number | null {
  if (!heightCm || !weightKg || heightCm <= 0 || weightKg <= 0) return null;
  const m = heightCm / 100;
  return Number((weightKg / (m * m)).toFixed(1));
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "PT";
  return parts.map((p) => p[0]).join("").toUpperCase().slice(0, 2);
}

function deriveSeverity(p: PatientRow): "Attention" | "Watch" | "Optimal" {
  const bpStr = String(p.bp || "");
  const bpMatch = bpStr.match(/(\d{2,3})\s*\/\s*(\d{2,3})/);
  const sys = bpMatch ? parseInt(bpMatch[1], 10) : 0;
  const dia = bpMatch ? parseInt(bpMatch[2], 10) : 0;
  const other = (p.other_details && typeof p.other_details === "object" ? p.other_details : {}) as Record<string, unknown>;
  const hba1c = Number(other.hba1c || 0);

  if (sys >= 140 || dia >= 90 || hba1c >= 6.5) return "Attention";
  if (sys >= 130 || dia >= 85 || hba1c >= 5.7 || (p.medical_history && p.medical_history.trim().length > 0)) {
    return "Watch";
  }
  return "Optimal";
}

function formatPatient(p: PatientRow, appointmentCount = 0, lastAppointmentAt: string | null = null) {
  const name = (p.full_name || p.email?.split("@")[0] || "Aethriz Patient").trim();
  const bmi = calcBmi(p.height, p.weight);
  const age = calcAge(p.dob);
  const severity = deriveSeverity(p);
  const other = (p.other_details && typeof p.other_details === "object" ? p.other_details : {}) as Record<string, unknown>;

  return {
    id: p.id,
    userId: p.user_id,
    code: `AE-${p.user_id.slice(0, 5).toUpperCase()}`,
    name,
    initials: getInitials(name),
    email: p.email || "",
    phone: p.phone || "",
    dob: p.dob || "",
    age,
    gender: p.gender || "",
    address: p.address || "",
    ageGroup: p.age_group || "",
    ageCohort: p.age_cohort || "",
    diet: p.diet || "",
    goals: Array.isArray(p.goals) ? p.goals : [],
    activity: p.activity || "",
    sleepHours: p.sleep_hours ?? null,
    preferredLanguage: p.preferred_language || "English",
    height: p.height ?? null,
    weight: p.weight ?? null,
    bmi,
    bp: p.bp || "",
    medicalHistory: p.medical_history || "",
    allergies: p.allergies || "",
    otherDetails: other,
    severity,
    appointmentCount,
    lastAppointmentAt,
    createdAt: p.created_at,
    updatedAt: p.updated_at,
  };
}

async function resolveDoctor(req: NextRequest, explicitId?: string) {
  const supabaseAdmin = getSupabaseAdminClient();
  const authHeader = req.headers.get("authorization") || "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  let authUserId = "";

  if (token) {
    try {
      const { data } = await supabaseAdmin.auth.getUser(token);
      if (data?.user?.id) authUserId = data.user.id;
    } catch {
      // ignore invalid token
    }
  }

  const lookupId = (authUserId || explicitId || "").trim();
  if (!lookupId) {
    return { supabaseAdmin, lookupId: "", doctor: null };
  }

  const { data: doctor } = await supabaseAdmin
    .from("doctor_profiles")
    .select(
      "id, user_id, name, specialization, qualification, experience, registration_no, bio, availability, profile_image, verification_status, created_at, updated_at"
    )
    .or(`id.eq.${lookupId},user_id.eq.${lookupId}`)
    .maybeSingle();

  return { supabaseAdmin, lookupId, doctor };
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const idParam = searchParams.get("userId") || searchParams.get("id") || "";
    const { supabaseAdmin, lookupId, doctor } = await resolveDoctor(req, idParam);

    if (!lookupId) {
      return NextResponse.json(
        { success: false, error: "Doctor id or session is required." },
        { status: 400 }
      );
    }

    const doctorIds = Array.from(
      new Set([doctor?.id, doctor?.user_id, lookupId].filter(Boolean) as string[])
    );

    const [apptsRes, patientsRes, articlesRes] = await Promise.all([
      doctorIds.length > 0
        ? supabaseAdmin
            .from("appointments")
            .select("*")
            .in("doctor_id", doctorIds)
        : Promise.resolve({ data: [], error: null }),
      supabaseAdmin
        .from("patients")
        .select("*")
        .order("updated_at", { ascending: false }),
      doctorIds.length > 0
        ? supabaseAdmin
            .from("articles")
            .select("id, doctor_id, title, category, status, created_at, updated_at")
            .in("doctor_id", doctorIds)
            .order("created_at", { ascending: false })
        : Promise.resolve({ data: [], error: null }),
    ]);

    const rawAppts = ((apptsRes.data || []) as Array<Record<string, unknown>>).map((a) => ({
      id: String(a.id || ""),
      patient_id: String(a.patient_id || a.user_id || ""),
      doctor_id: String(a.doctor_id || ""),
      appointment_date: String(a.appointment_date || a.scheduled_at || a.created_at || ""),
      status: String(a.status || "confirmed"),
      type:
        a.type === "offline" || String(a.notes || "").toLowerCase().includes("in-clinic")
          ? "offline"
          : "online",
      notes: String(a.notes || ""),
      created_at: String(a.created_at || ""),
      updated_at: String(a.updated_at || a.created_at || ""),
    })).sort((a, b) => a.appointment_date.localeCompare(b.appointment_date));
    const rawPatients = (patientsRes.data || []) as PatientRow[];
    const rawArticles = articlesRes.data || [];

    // Fallback: if any booked patient is not yet in website.patients, look up website.user_profiles
    const patientByUserId = new Map<string, PatientRow>();
    const patientById = new Map<string, PatientRow>();
    rawPatients.forEach((p) => {
      if (p.user_id) patientByUserId.set(p.user_id, p);
      patientById.set(p.id, p);
    });

    const missingPatientIds = Array.from(
      new Set(
        rawAppts
          .map((a) => a.patient_id as string)
          .filter((pid) => pid && !patientByUserId.has(pid) && !patientById.has(pid))
      )
    );

    if (missingPatientIds.length > 0) {
      const { data: fallbackProfiles } = await supabaseAdmin
        .from("user_profiles")
        .select("user_id, name, phone, dob, gender, address, age_group, diet, goals, activity, sleep_hours, preferred_language, created_at, updated_at")
        .in("user_id", missingPatientIds);

      (fallbackProfiles || []).forEach((up) => {
        const synthesized: PatientRow = {
          id: up.user_id,
          user_id: up.user_id,
          full_name: up.name || "Patient",
          email: "",
          phone: up.phone || "",
          dob: up.dob || null,
          gender: up.gender || "",
          address: up.address || "",
          age_group: up.age_group || "",
          age_cohort: "",
          diet: up.diet || "",
          goals: Array.isArray(up.goals) ? up.goals : [],
          activity: up.activity || "",
          sleep_hours: up.sleep_hours ?? null,
          preferred_language: up.preferred_language || "English",
          height: null,
          weight: null,
          bp: "",
          medical_history: "",
          allergies: "",
          profile_image: null,
          other_details: {},
          created_at: up.created_at,
          updated_at: up.updated_at,
        };
        patientByUserId.set(up.user_id, synthesized);
      });
    }

    // Track appointment counts per patient
    const apptStatsByPatient = new Map<string, { count: number; latest: string | null }>();
    const appointments = rawAppts.map((a) => {
      const p = patientByUserId.get(a.patient_id) || patientById.get(a.patient_id) || null;
      const key = p?.user_id || a.patient_id;
      const prev = apptStatsByPatient.get(key) || { count: 0, latest: null };
      apptStatsByPatient.set(key, {
        count: prev.count + 1,
        latest: a.appointment_date,
      });

      const formattedPatient = p ? formatPatient(p, prev.count + 1, a.appointment_date) : null;

      return {
        id: a.id,
        patientId: a.patient_id,
        doctorId: a.doctor_id,
        appointmentDate: a.appointment_date,
        status: (a.status || "confirmed") as AppointmentStatus,
        type: (a.type === "offline" ? "offline" : "online") as "online" | "offline",
        notes: a.notes || "",
        createdAt: a.created_at,
        updatedAt: a.updated_at,
        patient: formattedPatient || {
          id: a.patient_id,
          userId: a.patient_id,
          code: `AE-${String(a.patient_id).slice(0, 5).toUpperCase()}`,
          name: "Aethriz Patient",
          initials: "AP",
          email: "",
          phone: "",
          age: null,
          gender: "",
          diet: "",
          goals: [] as string[],
          preferredLanguage: "English",
          height: null,
          weight: null,
          bmi: null,
          bp: "",
          medicalHistory: "",
          allergies: "",
          severity: "Optimal" as const,
        },
      };
    });

    // Patients who have booked with this doctor
    const consultPatientIds = new Set(Array.from(apptStatsByPatient.keys()));
    const consultPatients = Array.from(consultPatientIds)
      .map((uid) => {
        const p = patientByUserId.get(uid) || patientById.get(uid);
        if (!p) return null;
        const st = apptStatsByPatient.get(uid);
        return formatPatient(p, st?.count || 0, st?.latest || null);
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    // All registered patients in website.patients
    const allPatients = rawPatients.map((p) => {
      const st = apptStatsByPatient.get(p.user_id) || apptStatsByPatient.get(p.id);
      return formatPatient(p, st?.count || 0, st?.latest || null);
    });

    // Real dynamic metrics (all start at 0!)
    const todayKey = new Date().toISOString().slice(0, 10);
    const todaysAppts = appointments.filter(
      (a) => a.appointmentDate.slice(0, 10) === todayKey && a.status !== "cancelled"
    );
    const activeAppts = appointments.filter(
      (a) => a.status === "pending" || a.status === "confirmed"
    );
    const completedAppts = appointments.filter((a) => a.status === "completed");
    const flaggedPatients = consultPatients.filter(
      (p) => p.severity === "Attention" || p.severity === "Watch"
    );

    return NextResponse.json({
      success: true,
      doctor: doctor
        ? {
            id: doctor.id,
            userId: doctor.user_id,
            name: doctor.name,
            specialization: doctor.specialization,
            qualification: doctor.qualification || "",
            experience: doctor.experience || 0,
            registrationNo: doctor.registration_no || "",
            bio: doctor.bio || "",
            verificationStatus: doctor.verification_status,
          }
        : null,
      metrics: {
        activePatients: consultPatients.length,
        platformPatients: allPatients.length,
        consultsToday: todaysAppts.length,
        videoConsultsToday: todaysAppts.filter((a) => a.type === "online").length,
        pendingConsults: activeAppts.length,
        completedConsults: completedAppts.length,
        totalConsults: appointments.length,
        flaggedTriage: flaggedPatients.length,
        articlesTotal: rawArticles.length,
        articlesPublished: rawArticles.filter((a) => a.status === "published").length,
        articlesPending: rawArticles.filter((a) => a.status === "pending").length,
      },
      appointments,
      consultPatients,
      allPatients,
      articles: rawArticles,
    });
  } catch (err: unknown) {
    console.error("[Doctor Workspace GET Error]:", err);
    return NextResponse.json(
      { success: false, error: getErrorMessage(err, "Failed to load doctor workspace.") },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = (await req.json()) as Record<string, unknown>;
    const appointmentId = typeof body.appointmentId === "string" ? body.appointmentId.trim() : "";
    const status = typeof body.status === "string" ? body.status.trim() : undefined;
    const notes = typeof body.notes === "string" ? body.notes : undefined;
    const explicitUserId = typeof body.userId === "string" ? body.userId.trim() : "";

    if (!appointmentId) {
      return NextResponse.json(
        { success: false, error: "appointmentId is required." },
        { status: 400 }
      );
    }

    const { supabaseAdmin, lookupId, doctor } = await resolveDoctor(req, explicitUserId);
    if (!lookupId) {
      return NextResponse.json(
        { success: false, error: "Doctor session is required." },
        { status: 401 }
      );
    }

    const doctorIds = Array.from(
      new Set([doctor?.id, doctor?.user_id, lookupId].filter(Boolean) as string[])
    );

    const updates: Record<string, unknown> = {};
    if (status && ["pending", "confirmed", "completed", "cancelled"].includes(status)) {
      updates.status = status;
    }
    if (typeof notes === "string") {
      updates.notes = notes;
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json(
        { success: false, error: "No valid appointment updates provided." },
        { status: 400 }
      );
    }

    const { data: updated, error } = await supabaseAdmin
      .from("appointments")
      .update(updates)
      .eq("id", appointmentId)
      .in("doctor_id", doctorIds)
      .select("id, status, notes, updated_at")
      .maybeSingle();

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }
    if (!updated) {
      return NextResponse.json(
        { success: false, error: "Appointment not found for this doctor." },
        { status: 404 }
      );
    }

    try {
      await supabaseAdmin.from("audit_logs").insert({
        actor_id: doctor?.user_id || lookupId,
        actor_role: "doctor",
        action: status ? `appointment_status_${status}` : "appointment_notes_updated",
        target_table: "website.appointments",
        target_id: appointmentId,
        metadata: { status: updated.status, doctorId: doctor?.id || lookupId },
      });
    } catch {
      // ignore if audit_logs unavailable
    }

    return NextResponse.json({ success: true, appointment: updated });
  } catch (err: unknown) {
    console.error("[Doctor Workspace PATCH Error]:", err);
    return NextResponse.json(
      { success: false, error: getErrorMessage(err, "Failed to update appointment.") },
      { status: 500 }
    );
  }
}

import { vitalsSeverity } from "@backend/lib/safety";
import { NextRequest, NextResponse } from "next/server";
import { getErrorMessage } from "@backend/lib/supabase/config";
import { requireDoctor } from "@backend/lib/authGuard";
import {
  parseAppointmentNotes,
  serializeAppointmentNotes,
  shouldAutoMarkRescheduled,
  withCancelReason,
  withVisitNotes,
  RESCHEDULED_NOTIFICATION_MESSAGE,
} from "@/lib/appointmentAttendance";
import { createConsultationNotification, processDueWaitingAlerts } from "@backend/lib/consultationNotifications";
import { statusChangeError } from "@backend/lib/booking";
import { MAX_VISIT_NOTE_CHARS } from "@backend/lib/fieldChecks";
import { stripControlChars } from "@backend/lib/security";

type AppointmentStatus =
  | "pending"
  | "confirmed"
  | "waiting_for_doctor"
  | "in_progress"
  | "temporarily_disconnected"
  | "reschedule_requested"
  | "rescheduled"
  | "completed"
  | "cancelled";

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

function deriveSeverity(p: PatientRow) {
  const other = (p.other_details && typeof p.other_details === "object" ? p.other_details : {}) as Record<string, unknown>;
  return vitalsSeverity({ bp: p.bp, bloodSugar: other.bloodSugar, hba1c: other.hba1c, medicalHistory: p.medical_history });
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

export async function GET(req: NextRequest) {
  try {
    const auth = await requireDoctor(req, { verifiedOnly: false });
    if ("error" in auth) return auth.error;

    const { supabaseAdmin, userId, doctorProfile } = auth;
    const { searchParams } = new URL(req.url);
    const idParam = (searchParams.get("userId") || searchParams.get("id") || "").trim();

    if (idParam && idParam !== userId && idParam !== doctorProfile.id) {
      return NextResponse.json(
        { success: false, error: "Forbidden: Cannot view another clinician's workspace." },
        { status: 403 }
      );
    }

    const { data: doctor } = await supabaseAdmin
      .from("doctor_profiles")
      .select(
        "id, user_id, name, specialization, qualification, experience, registration_no, bio, availability, profile_image, verification_status, created_at, updated_at"
      )
      .eq("id", doctorProfile.id)
      .maybeSingle();

    const doctorIds = Array.from(
      new Set([doctorProfile.id, userId].filter(Boolean))
    );

    if (doctor?.verification_status !== "verified") {
      const { data: ownArticles } = await supabaseAdmin
        .from("articles")
        .select("id, doctor_id, title, category, status, created_at, updated_at")
        .in("doctor_id", doctorIds)
        .order("created_at", { ascending: false });

      const unverifiedAvail =
        doctor?.availability && typeof doctor.availability === "object" && !Array.isArray(doctor.availability)
          ? (doctor.availability as Record<string, unknown>)
          : {};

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
              videoFee: typeof unverifiedAvail.videoFee === "number" ? unverifiedAvail.videoFee : 800,
              clinicFee: typeof unverifiedAvail.clinicFee === "number" ? unverifiedAvail.clinicFee : 1000,
              daysOff: Array.isArray(unverifiedAvail.daysOff) ? unverifiedAvail.daysOff : [],
              scheduleSlots: Array.isArray(unverifiedAvail.scheduleSlots)
                ? unverifiedAvail.scheduleSlots.map(String)
                : [],
            }
          : null,
        metrics: {
          activePatients: 0,
          platformPatients: 0,
          consultsToday: 0,
          videoConsultsToday: 0,
          pendingConsults: 0,
          completedConsults: 0,
          totalConsults: 0,
          flaggedTriage: 0,
          articlesTotal: (ownArticles || []).length,
          articlesPublished: (ownArticles || []).filter((a) => a.status === "published").length,
          articlesPending: (ownArticles || []).filter((a) => a.status === "pending").length,
        },
        appointments: [],
        consultPatients: [],
        allPatients: [],
        articles: ownArticles || [],
      });
    }

    const [apptsRes, articlesRes] = await Promise.all([
      supabaseAdmin
        .from("appointments")
        .select("*")
        .in("doctor_id", doctorIds),
      supabaseAdmin
        .from("articles")
        .select("id, doctor_id, title, category, status, created_at, updated_at")
        .in("doctor_id", doctorIds)
        .order("created_at", { ascending: false }),
    ]);

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const syncedRawAppts = await Promise.all(
      ((apptsRes.data || []) as Array<Record<string, unknown>>).map(async (a) => {
        const mapped = {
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
          cancel_reason: typeof a.cancel_reason === "string" ? a.cancel_reason : null,
          cancelled_at: typeof a.cancelled_at === "string" ? a.cancelled_at : null,
          cancelled_by: typeof a.cancelled_by === "string" ? a.cancelled_by : null,
          created_at: String(a.created_at || ""),
          updated_at: String(a.updated_at || a.created_at || ""),
        };

        if (
          mapped.id &&
          shouldAutoMarkRescheduled({
            scheduledAt: mapped.appointment_date,
            status: mapped.status,
            notes: mapped.notes,
            nowMs,
          })
        ) {
          const { cleanNotes, meta } = parseAppointmentNotes(mapped.notes);
          const nextNotes = serializeAppointmentNotes(cleanNotes, {
            ...meta,
            autoRescheduledAt: meta.autoRescheduledAt || nowIso,
            rescheduledMessage: RESCHEDULED_NOTIFICATION_MESSAGE,
            missedBy:
              meta.missedBy ||
              (meta.doctorJoinedAt && !meta.patientJoinedAt ? "patient" : "doctor"),
          });
          await supabaseAdmin
            .from("appointments")
            .update({ status: "rescheduled", notes: nextNotes, updated_at: nowIso })
            .eq("id", mapped.id);
          return { ...mapped, status: "rescheduled", notes: nextNotes };
        }
        return mapped;
      })
    );

    // Run server-side 10-min waiting alert check whenever doctor workspace loads
    await processDueWaitingAlerts(supabaseAdmin, nowMs).catch(() => {});

    const rawAppts = syncedRawAppts.sort((a, b) =>
      a.appointment_date.localeCompare(b.appointment_date)
    );

    const consultedPatientIds = Array.from(
      new Set(rawAppts.map((a) => a.patient_id).filter(Boolean))
    );

    // Scope patient clinical lookup strictly to patients with appointments for this doctor
    const patientsRes =
      consultedPatientIds.length > 0
        ? await supabaseAdmin
            .from("patients")
            .select("*")
            .or(
              `user_id.in.(${consultedPatientIds.join(",")}),id.in.(${consultedPatientIds.join(",")})`
            )
            .order("updated_at", { ascending: false })
        : { data: [], error: null };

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
      const [{ data: fallbackProfiles }, { data: fallbackHealth }] = await Promise.all([
        supabaseAdmin
          .from("user_profiles")
          .select("user_id, name, phone, dob, gender, address, profile_image, created_at, updated_at")
          .in("user_id", missingPatientIds),
        supabaseAdmin
          .from("health_details")
          .select("user_id, height, weight, bp, medical_history, allergies, other_details")
          .in("user_id", missingPatientIds),
      ]);

      const healthByUserId = new Map<string, (typeof fallbackHealth extends (infer T)[] | null ? T : never)>();
      (fallbackHealth || []).forEach((hd) => {
        if (hd.user_id) healthByUserId.set(hd.user_id, hd);
      });

      (fallbackProfiles || []).forEach((up) => {
        const hd = healthByUserId.get(up.user_id);
        let parsedOther: Record<string, unknown> = {};
        if (hd?.other_details && typeof hd.other_details === "object" && !Array.isArray(hd.other_details)) {
          parsedOther = hd.other_details as Record<string, unknown>;
        } else if (typeof hd?.other_details === "string") {
          try {
            const parsed = JSON.parse(hd.other_details);
            if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
              parsedOther = parsed as Record<string, unknown>;
            }
          } catch {
            // ignore non-JSON other_details
          }
        }

        const rawGoals = parsedOther.goals;
        const goals = Array.isArray(rawGoals) ? rawGoals.map(String) : [];
        const rawSleep = parsedOther.sleepHours ?? parsedOther.sleep_hours;
        const sleepHours =
          typeof rawSleep === "number"
            ? rawSleep
            : typeof rawSleep === "string" && rawSleep.trim() !== "" && !Number.isNaN(Number(rawSleep))
              ? Number(rawSleep)
              : null;

        const synthesized: PatientRow = {
          id: up.user_id,
          user_id: up.user_id,
          full_name: up.name || "Patient",
          email: "",
          phone: up.phone || "",
          dob: up.dob || null,
          gender: up.gender || "",
          address: up.address || "",
          age_group: typeof parsedOther.ageGroup === "string" ? parsedOther.ageGroup : "",
          age_cohort: typeof parsedOther.ageCohort === "string" ? parsedOther.ageCohort : "",
          diet: typeof parsedOther.diet === "string" ? parsedOther.diet : "",
          goals,
          activity: typeof parsedOther.activity === "string" ? parsedOther.activity : "",
          sleep_hours: sleepHours,
          preferred_language:
            typeof parsedOther.preferredLanguage === "string"
              ? parsedOther.preferredLanguage
              : typeof parsedOther.language === "string"
                ? parsedOther.language
                : "English",
          height: hd?.height ?? null,
          weight: hd?.weight ?? null,
          bp: hd?.bp || "",
          medical_history: hd?.medical_history || "",
          allergies: hd?.allergies || "",
          profile_image: up.profile_image || null,
          other_details: parsedOther,
          created_at: up.created_at,
          updated_at: up.updated_at,
        };
        patientByUserId.set(up.user_id, synthesized);
      });
    }

    // Track appointment counts per patient
    const apptStatsByPatient = new Map<string, { count: number; latest: string | null }>();
    // A cancelled booking alone gives a doctor no access to the patient's record.
    const activeIds = new Set(rawAppts.filter((a) => a.status !== "cancelled").map((a) => a.patient_id));
    const appointments = rawAppts.map((a) => {
      const p = activeIds.has(a.patient_id)
        ? patientByUserId.get(a.patient_id) || patientById.get(a.patient_id) || null
        : null;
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
        cancelReason: a.cancel_reason || undefined,
        cancelledAt: a.cancelled_at || undefined,
        cancelledBy: a.cancelled_by || undefined,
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
          severity: "Unknown" as const,
        },
      };
    });

    // Patients who have booked with this doctor
    const consultPatientIds = new Set(
      Array.from(apptStatsByPatient.keys()).filter((key) => {
        const userId = patientByUserId.get(key)?.user_id ?? patientById.get(key)?.user_id ?? key;
        return activeIds.has(userId) || activeIds.has(key);
      })
    );
    const consultPatients = Array.from(consultPatientIds)
      .map((uid) => {
        const p = patientByUserId.get(uid) || patientById.get(uid);
        if (!p) return null;
        const st = apptStatsByPatient.get(uid);
        return formatPatient(p, st?.count || 0, st?.latest || null);
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    // Only return patients tied to this doctor's consultations (never expose unrelated patients)
    const allPatients = consultPatients;

    // Real dynamic metrics (all start at 0!)
    const todayKey = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    const todaysAppts = appointments.filter((a) => {
      if (a.status === "cancelled") return false;
      const dt = new Date(a.appointmentDate);
      const apptDay = Number.isNaN(dt.getTime())
        ? a.appointmentDate.slice(0, 10)
        : dt.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
      return apptDay === todayKey;
    });
    const activeAppts = appointments.filter(
      (a) => a.status === "pending" || a.status === "confirmed"
    );
    const completedAppts = appointments.filter((a) => a.status === "completed");
    const flaggedPatients = consultPatients.filter(
      (p) => p.severity === "Attention" || p.severity === "Watch"
    );

    const verifiedAvail =
      doctor?.availability && typeof doctor.availability === "object" && !Array.isArray(doctor.availability)
        ? (doctor.availability as Record<string, unknown>)
        : {};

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
            videoFee: typeof verifiedAvail.videoFee === "number" ? verifiedAvail.videoFee : 800,
            clinicFee: typeof verifiedAvail.clinicFee === "number" ? verifiedAvail.clinicFee : 1000,
            daysOff: Array.isArray(verifiedAvail.daysOff) ? verifiedAvail.daysOff : [],
            scheduleSlots: Array.isArray(verifiedAvail.scheduleSlots)
              ? verifiedAvail.scheduleSlots.map(String)
              : [],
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
    const auth = await requireDoctor(req, { verifiedOnly: true });
    if ("error" in auth) return auth.error;

    const { supabaseAdmin, userId, doctorProfile } = auth;
    const body = (await req.json()) as Record<string, unknown>;
    const appointmentId = typeof body.appointmentId === "string" ? body.appointmentId.trim() : "";
    const status = typeof body.status === "string" ? body.status.trim() : undefined;
    const notes = typeof body.notes === "string" ? body.notes : undefined;
    if (body.cancelReason !== undefined && typeof body.cancelReason !== "string") {
      return NextResponse.json(
        { success: false, error: "Cancellation reason must be text." },
        { status: 400 }
      );
    }
    const rawCancelReason = typeof body.cancelReason === "string" ? body.cancelReason : "";
    const cancelReason =
      status === "cancelled"
        ? stripControlChars(rawCancelReason, rawCancelReason.length)
        : "";
    if (status === "cancelled" && cancelReason.length > 500) {
      return NextResponse.json(
        { success: false, error: "Cancellation reason can be at most 500 characters." },
        { status: 400 }
      );
    }
    const explicitUserId = typeof body.userId === "string" ? body.userId.trim() : "";

    if (!appointmentId) {
      return NextResponse.json(
        { success: false, error: "appointmentId is required." },
        { status: 400 }
      );
    }

    if (explicitUserId && explicitUserId !== userId && explicitUserId !== doctorProfile.id) {
      return NextResponse.json(
        { success: false, error: "Forbidden: Clinician ownership mismatch." },
        { status: 403 }
      );
    }

    const doctorIds = Array.from(
      new Set([doctorProfile.id, userId].filter(Boolean))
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

    // What the visit was before this change: needed to keep its notes and to tell the patient what changed.
    let before: { status: string; notes: string | null; patient_id: string; appointment_date: string } | null = null;
    const noLongerWaiting = () =>
      NextResponse.json(
        { success: false, error: "This request is no longer waiting for your answer. Please refresh the list." },
        { status: 409 }
      );

    if (typeof notes === "string" && notes.length > MAX_VISIT_NOTE_CHARS) {
      return NextResponse.json(
        { success: false, error: `Visit notes can be at most ${MAX_VISIT_NOTE_CHARS} characters.` },
        { status: 400 }
      );
    }

    if (typeof notes === "string" || updates.status) {
      const { data: current, error: readErr } = await supabaseAdmin
        .from("appointments")
        .select("status, notes, patient_id, appointment_date")
        .eq("id", appointmentId)
        .in("doctor_id", doctorIds)
        .maybeSingle();
      if (readErr) {
        return NextResponse.json({ success: false, error: "Unable to save notes. Please try again." }, { status: 500 });
      }
      before = current;
      // Only a waiting request can be confirmed: the patient may have withdrawn it since the list was loaded.
      if (updates.status === "confirmed" && current && current.status !== "pending") return noLongerWaiting();
      const refused = current && updates.status ? statusChangeError(current, String(updates.status)) : null;
      if (refused) return NextResponse.json({ success: false, error: refused }, { status: 409 });
      if (updates.status === "cancelled" && !cancelReason) {
        return NextResponse.json(
          { success: false, error: "Please provide a reason for cancelling." },
          { status: 400 }
        );
      }
      if (typeof notes === "string") {
        // Visit notes go in their own field; the booking note the patient reads is left alone.
        updates.notes = withVisitNotes(current?.notes ?? null, notes);
      }
      if (updates.status === "cancelled") {
        const cancelledAtIso = new Date().toISOString();
        updates.cancel_reason = cancelReason;
        updates.cancelled_at = cancelledAtIso;
        updates.cancelled_by = userId;
        // The patient reads this on their booking page, so it is kept with the booking note for backward compatibility.
        updates.notes = withCancelReason(
          (updates.notes as string | undefined) ?? current?.notes ?? null,
          cancelReason,
          cancelledAtIso
        );
      }
    }

    let change = supabaseAdmin.from("appointments").update(updates).eq("id", appointmentId).in("doctor_id", doctorIds);
    if (updates.status === "confirmed") change = change.eq("status", "pending");
    const { data: updated, error } = await change
      .select("id, status, notes, cancel_reason, cancelled_at, cancelled_by, updated_at")
      .maybeSingle();

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }
    if (!updated) {
      if (updates.status === "confirmed" && before) return noLongerWaiting();
      return NextResponse.json(
        { success: false, error: "Appointment not found for this doctor." },
        { status: 404 }
      );
    }

    try {
      await supabaseAdmin.from("audit_logs").insert({
        actor_id: userId,
        actor_role: "doctor",
        action: status ? `appointment_status_${status}` : "appointment_notes_updated",
        target_table: "website.appointments",
        target_id: appointmentId,
        metadata: { status: updated.status, doctorId: doctorProfile.id },
      });
    } catch {
      // ignore if audit_logs unavailable
    }

    const answered = updates.status === "confirmed" || updates.status === "cancelled";
    if (before && answered && updates.status !== before.status) {
      const when = new Date(before.appointment_date).toLocaleString("en-IN", {
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
        timeZone: "Asia/Kolkata",
      });
      const doctor = doctorProfile.name || "Your doctor";
      const confirmed = updates.status === "confirmed";
      const declined = !confirmed && before.status === "pending";
      await createConsultationNotification(supabaseAdmin, {
        appointmentId,
        recipientUserId: before.patient_id,
        recipientRole: "patient",
        type: confirmed ? "appointment_confirmed" : "appointment_cancelled",
        priority: confirmed ? "normal" : "high",
        title: confirmed ? "Booking Confirmed" : declined ? "Booking Request Declined" : "Consultation Cancelled",
        message: confirmed
          ? `${doctor} confirmed your consultation on ${when}.`
          : `${doctor} ${declined ? "could not accept" : "cancelled"} your consultation on ${when}.${cancelReason ? ` ${cancelReason}` : ""}`,
        dedupeKey: `status:${appointmentId}:${updates.status}`,
        actionUrl: "/booking",
      }).catch(() => {});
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

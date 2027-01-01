import { availabilityError, offeredSlotError, overlaps, slotError } from "@backend/lib/booking";
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@backend/lib/adminAuth";
import { getErrorMessage } from "@backend/lib/supabase/config";
import { getDoctorProfileByUserId, requireAuthUser } from "@backend/lib/authGuard";
import { rateLimited } from "@backend/lib/rateLimit";
import { isUuid, sanitizeMultilineText } from "@backend/lib/security";
import {
  notesForPatient,
  parseAppointmentNotes,
  serializeAppointmentNotes,
  shouldAutoMarkRescheduled,
  withoutHiddenMarkers,
  RESCHEDULED_NOTIFICATION_MESSAGE,
} from "@/lib/appointmentAttendance";
import {
  createConsultationNotification,
  processDueWaitingAlerts,
  resolveNotificationsForAppointment,
} from "@backend/lib/consultationNotifications";

/** An updated booking as sent back to the browser, without the doctor's visit notes. */
function withoutVisitNotes<T extends { notes?: string | null }>(row: T): T {
  return { ...row, notes: notesForPatient(row.notes) };
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const doctorId = (searchParams.get("doctorId") || "").trim();
    const requestedPatientId = (searchParams.get("patientId") || searchParams.get("userId") || "").trim();

    if (doctorId) {
      if (!isUuid(doctorId)) {
        return NextResponse.json({ success: false, error: "Invalid doctor identifier." }, { status: 400 });
      }
      const supabaseAdmin = getSupabaseAdminClient();
      const { data: docRow } = await supabaseAdmin
        .from("doctor_profiles")
        .select("id, user_id")
        .or(`id.eq.${doctorId},user_id.eq.${doctorId}`)
        .maybeSingle();

      const ids = Array.from(
        new Set([doctorId, docRow?.id, docRow?.user_id].filter((id): id is string => typeof id === "string" && isUuid(id)))
      );

      const { data: docAppts, error: docErr } = await supabaseAdmin
        .from("appointments")
        .select("appointment_date")
        .in("doctor_id", ids)
        .neq("status", "cancelled");

      if (docErr) {
        console.error("[Appointments Slots DB Error]:", docErr.message);
        return NextResponse.json({ success: false, error: "Failed to load booked slots." }, { status: 500 });
      }

      return NextResponse.json({
        success: true,
        bookedSlots: (docAppts || []).map((a) => a.appointment_date).filter(Boolean),
      });
    }

    const auth = await requireAuthUser(req);
    if ("error" in auth) return auth.error;

    if (requestedPatientId && requestedPatientId !== auth.userId) {
      return NextResponse.json(
        { success: false, error: "Forbidden: You can only view your own appointments." },
        { status: 403 }
      );
    }

    const { supabaseAdmin } = auth;
    const patientId = auth.userId;

    const { data: appts, error } = await supabaseAdmin
      .from("appointments")
      .select("id, patient_id, doctor_id, appointment_date, status, type, notes, cancel_reason, cancelled_at, cancelled_by, created_at")
      .eq("patient_id", patientId)
      .order("appointment_date", { ascending: false });

    if (error) {
      console.error("[Appointments GET DB Error]:", error.message);
      return NextResponse.json(
        { success: false, error: "Failed to load appointments." },
        { status: 500 }
      );
    }

    // Auto-mark appointments >= 1 hour past scheduled time without both joined as 'rescheduled'
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const syncedAppts = await Promise.all(
      (appts || []).map(async (a) => {
        if (
          shouldAutoMarkRescheduled({
            scheduledAt: a.appointment_date,
            status: a.status,
            notes: a.notes,
            nowMs,
          })
        ) {
          const { cleanNotes, meta } = parseAppointmentNotes(a.notes);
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
            .update({
              status: "rescheduled",
              notes: nextNotes,
              updated_at: nowIso,
            })
            .eq("id", a.id);
          return { ...a, status: "rescheduled", notes: nextNotes };
        }
        return a;
      })
    );

    const docIds = Array.from(
      new Set(
        syncedAppts
          .map((a) => a.doctor_id)
          .filter((id): id is string => typeof id === "string" && isUuid(id))
      )
    );
    const { data: docs } =
      docIds.length > 0
        ? await supabaseAdmin
            .from("doctor_profiles")
            .select("id, user_id, name, specialization")
            .or(`id.in.(${docIds.join(",")}),user_id.in.(${docIds.join(",")})`)
        : { data: [] };

    const docMap = new Map<string, { name: string; specialization: string }>();
    (docs || []).forEach((d) => {
      docMap.set(d.id, { name: d.name, specialization: d.specialization });
      if (d.user_id) docMap.set(d.user_id, { name: d.name, specialization: d.specialization });
    });

    // Run server-side 10-min waiting alert check whenever appointments are loaded
    await processDueWaitingAlerts(supabaseAdmin, nowMs).catch(() => {});

    return NextResponse.json({
      success: true,
      serverNow: nowIso,
      appointments: syncedAppts.map((a) => {
        const d = a.doctor_id ? docMap.get(a.doctor_id) : undefined;
        return {
          id: a.id,
          userId: a.patient_id,
          patientId: a.patient_id,
          doctorId: a.doctor_id,
          doctorName: d?.name || "AETHRIZ Clinician",
          doctorSpecialty: d?.specialization || "Specialist",
          scheduledAt: a.appointment_date,
          appointmentDate: a.appointment_date,
          type: a.type || "online",
          status: a.status,
          notes: notesForPatient(a.notes),
          cancelReason: typeof a.cancel_reason === "string" ? a.cancel_reason : undefined,
          cancelledAt: typeof a.cancelled_at === "string" ? a.cancelled_at : undefined,
          createdAt: a.created_at,
        };
      }),
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: getErrorMessage(err, "Failed to load appointments.") },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuthUser(req);
    if ("error" in auth) return auth.error;

    if (rateLimited(`appt-create:${auth.userId}`, 20, 10 * 60_000)) {
      return NextResponse.json(
        { success: false, error: "Too many booking requests. Please wait a few minutes." },
        { status: 429 }
      );
    }

    const { supabaseAdmin } = auth;
    const body = (await req.json()) as Record<string, unknown>;
    const requestedUserId = typeof body.userId === "string" ? body.userId.trim() : "";

    if (requestedUserId && requestedUserId !== auth.userId) {
      return NextResponse.json(
        { success: false, error: "Forbidden: Cannot book an appointment for another user." },
        { status: 403 }
      );
    }

    const userId = auth.userId;
    const rawDoctorId = typeof body.doctorId === "string" ? body.doctorId.trim() : "";
    const scheduledAt =
      typeof body.scheduledAt === "string" && body.scheduledAt.trim()
        ? body.scheduledAt.trim()
        : "";
    const badSlot = slotError(scheduledAt);
    if (badSlot) {
      return NextResponse.json({ success: false, error: badSlot }, { status: 400 });
    }
    const notes = typeof body.notes === "string" ? withoutHiddenMarkers(sanitizeMultilineText(body.notes, 2000)) : "";

    // Resolve UUID doctor_profiles.id and enforce verified status
    let resolvedDoctor: { id: string; verification_status: string | null; availability?: unknown } | null = null;
    if (isUuid(rawDoctorId)) {
      const { data: docById } = await supabaseAdmin
        .from("doctor_profiles")
        .select("id, verification_status, availability")
        .or(`id.eq.${rawDoctorId},user_id.eq.${rawDoctorId}`)
        .maybeSingle();
      if (docById?.id) resolvedDoctor = docById;
    }

    if (!resolvedDoctor?.id) {
      return NextResponse.json(
        { success: false, error: "Selected clinician was not found." },
        { status: 404 }
      );
    }

    if (resolvedDoctor.verification_status !== "verified") {
      return NextResponse.json(
        { success: false, error: "Only verified clinicians can accept consultation bookings." },
        { status: 403 }
      );
    }

    const resolvedDoctorId = resolvedDoctor.id;

    const unavailable =
      availabilityError(scheduledAt, resolvedDoctor.availability) ||
      offeredSlotError(scheduledAt, resolvedDoctor.availability);
    if (unavailable) {
      return NextResponse.json({ success: false, error: unavailable }, { status: 409 });
    }

    // Refuse any time that overlaps another active visit with the same clinician.
    const { data: active } = await supabaseAdmin
      .from("appointments")
      .select("appointment_date")
      .eq("doctor_id", resolvedDoctorId)
      .neq("status", "cancelled");

    if (overlaps(scheduledAt, (active || []).map((a) => a.appointment_date))) {
      return NextResponse.json(
        { success: false, error: "This consultation slot is already booked. Please choose another time." },
        { status: 409 }
      );
    }

    const rawType = String(body.type || body.consultType || "").trim().toLowerCase();
    const consultType: "online" | "offline" =
      rawType === "offline" || rawType === "clinic" || rawType === "in-clinic" || notes.toLowerCase().includes("in-clinic")
        ? "offline"
        : "online";

    const { data: inserted, error: insertErr } = await supabaseAdmin
      .from("appointments")
      .insert({
        patient_id: userId,
        doctor_id: resolvedDoctorId,
        appointment_date: scheduledAt,
        status: "pending",
        type: consultType,
        notes,
      })
      .select("id, patient_id, doctor_id, appointment_date, status, type, notes, created_at")
      .single();

    if (insertErr) {
      if (insertErr.code === "23505") {
        return NextResponse.json(
          { success: false, error: "This consultation slot is already booked. Please choose another time." },
          { status: 409 }
        );
      }
      return NextResponse.json(
        { success: false, error: insertErr.message },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      appointment: {
        ...inserted,
        userId: inserted.patient_id,
        scheduledAt: inserted.appointment_date,
      },
    });
  } catch (err: unknown) {
    console.error("[Appointments POST Error]:", err);
    return NextResponse.json(
      { success: false, error: getErrorMessage(err, "Failed to book appointment.") },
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
    const appointmentId = typeof body.appointmentId === "string" ? body.appointmentId.trim() : "";
    const action = typeof body.action === "string" ? body.action.trim() : "";

    if (!appointmentId || !action) {
      return NextResponse.json(
        { success: false, error: "appointmentId and action are required." },
        { status: 400 }
      );
    }

    // Every action has a list saying who may do it; anything else is refused before the visit is read.
    const patientOnlyActions = new Set([
      "join_patient",
      "patient_leave_call",
      "cancel",
      "submit_feedback",
      "patient_missed_reason",
    ]);
    const doctorOnlyActions = new Set([
      "join_doctor",
      "doctor_missed_reason",
      "mark_patient_missed",
      "doctor_end_call",
      "doctor_end_meeting",
      "doctor_request_reschedule",
    ]);
    const participantActions = new Set(["call_connected", "end_call", "reschedule"]);

    if (![patientOnlyActions, doctorOnlyActions, participantActions].some((set) => set.has(action))) {
      return NextResponse.json({ success: false, error: `Unsupported action: ${action}` }, { status: 400 });
    }

    const { data: existing, error: fetchErr } = await supabaseAdmin
      .from("appointments")
      .select("id, patient_id, doctor_id, appointment_date, status, type, notes")
      .eq("id", appointmentId)
      .maybeSingle();

    if (fetchErr || !existing) {
      return NextResponse.json(
        { success: false, error: fetchErr?.message || "Appointment not found." },
        { status: 404 }
      );
    }

    const doctorProfile = await getDoctorProfileByUserId(supabaseAdmin, auth.userId);
    const isAppointmentPatient = existing.patient_id === auth.userId;
    const isAssignedVerifiedDoctor =
      doctorProfile?.verification_status === "verified" &&
      (existing.doctor_id === doctorProfile.id || existing.doctor_id === doctorProfile.user_id);

    if (patientOnlyActions.has(action) && !isAppointmentPatient) {
      return NextResponse.json(
        { success: false, error: "Forbidden: Only the booking patient can perform this action." },
        { status: 403 }
      );
    }

    if (doctorOnlyActions.has(action) && !isAssignedVerifiedDoctor) {
      return NextResponse.json(
        { success: false, error: "Forbidden: Only the assigned verified doctor can perform this action." },
        { status: 403 }
      );
    }

    if (participantActions.has(action) && !isAppointmentPatient && !isAssignedVerifiedDoctor) {
      return NextResponse.json(
        { success: false, error: "Forbidden: Only consultation participants can update call state." },
        { status: 403 }
      );
    }

    const { cleanNotes, meta } = parseAppointmentNotes(existing.notes);
    const nowIso = new Date().toISOString();
    let nextStatus: string | null = null;

    if (action === "join_patient") {
      meta.patientJoinedAt = meta.patientJoinedAt || nowIso;
      if (!meta.doctorJoinedAt) {
        meta.waitingStartedAt = meta.waitingStartedAt || nowIso;
        if (existing.status === "pending" || existing.status === "confirmed") {
          nextStatus = "waiting_for_doctor";
        }
      }
    } else if (action === "join_doctor") {
      meta.doctorJoinedAt = meta.doctorJoinedAt || nowIso;
      delete meta.doctorTemporarilyLeftAt;
      if (meta.patientJoinedAt) {
        nextStatus = "in_progress";
        meta.callStartedAt = meta.callStartedAt || nowIso;
        await resolveNotificationsForAppointment(supabaseAdmin, appointmentId, [
          "patient_waiting",
        ]).catch(() => {});
      }
    } else if (action === "patient_leave_call") {
      meta.patientLeftAt = nowIso;
      if (existing.status === "waiting_for_doctor" && !meta.doctorJoinedAt) {
        nextStatus = "confirmed";
        delete meta.waitingStartedAt;
        await resolveNotificationsForAppointment(supabaseAdmin, appointmentId, [
          "patient_waiting",
        ]).catch(() => {});
      }
    } else if (action === "call_connected") {
      // Until the doctor admits the patient there is no call to record.
      if (!meta.roomApprovedAt) {
        return NextResponse.json({ success: false, error: "The doctor has not admitted you yet." }, { status: 409 });
      }
      meta.callStartedAt = meta.callStartedAt || nowIso;
      if (isAppointmentPatient) meta.patientJoinedAt = meta.patientJoinedAt || nowIso;
      if (isAssignedVerifiedDoctor) {
        meta.doctorJoinedAt = meta.doctorJoinedAt || nowIso;
        delete meta.doctorTemporarilyLeftAt;
      }
      if (meta.patientJoinedAt && meta.doctorJoinedAt) {
        nextStatus = "in_progress";
        await resolveNotificationsForAppointment(supabaseAdmin, appointmentId, [
          "patient_waiting",
        ]).catch(() => {});
      } else if (existing.status === "pending") {
        nextStatus = "confirmed";
      }
    } else if (action === "doctor_end_call") {
      // Option 1: Temporary exit — keep consultation room open & allow doctor to rejoin
      if (existing.status === "completed" || existing.status === "cancelled") {
        return NextResponse.json(
          { success: true, appointment: withoutVisitNotes(existing), alreadyFinalized: true }
        );
      }
      meta.doctorTemporarilyLeftAt = nowIso;
      nextStatus = "temporarily_disconnected";
    } else if (action === "doctor_end_meeting") {
      // Option 2: Permanent completion — idempotent, requires both participants attended
      if (existing.status === "completed") {
        return NextResponse.json({
          success: true,
          appointment: withoutVisitNotes(existing),
          alreadyCompleted: true,
        });
      }
      if (existing.status === "cancelled") {
        return NextResponse.json(
          { success: false, error: "Cancelled appointments cannot be marked completed." },
          { status: 400 }
        );
      }
      if (!meta.patientJoinedAt || !meta.doctorJoinedAt) {
        return NextResponse.json(
          {
            success: false,
            error:
              "A consultation can only be completed after both the patient and doctor have attended.",
          },
          { status: 400 }
        );
      }
      meta.callEndedAt = meta.callEndedAt || nowIso;
      const clientDuration =
        typeof body.durationSec === "number" && Number.isFinite(body.durationSec)
          ? Math.max(0, Math.round(body.durationSec))
          : null;
      const startedMs = meta.callStartedAt ? new Date(meta.callStartedAt).getTime() : NaN;
      const derivedDuration =
        Number.isFinite(startedMs) && startedMs <= Date.now()
          ? Math.max(0, Math.round((Date.now() - startedMs) / 1000))
          : 0;
      const resolvedDuration = Math.max(
        meta.callDurationSec ?? 0,
        clientDuration ?? derivedDuration
      );
      if (resolvedDuration > 0) meta.callDurationSec = resolvedDuration;
      meta.meetingInvalidatedAt = nowIso;
      delete meta.videoSignaling;
      delete meta.doctorTemporarilyLeftAt;
      nextStatus = "completed";
      await resolveNotificationsForAppointment(supabaseAdmin, appointmentId).catch(() => {});
    } else if (action === "doctor_request_reschedule") {
      const reason = typeof body.reason === "string" ? body.reason.trim() : "";
      const category =
        typeof body.reasonCategory === "string" ? body.reasonCategory.trim() : "Medical Emergency";
      if (!reason) {
        return NextResponse.json(
          { success: false, error: "Please enter a reason for rescheduling." },
          { status: 400 }
        );
      }
      if (existing.status === "completed" || existing.status === "cancelled") {
        return NextResponse.json(
          { success: false, error: "Completed or cancelled consultations cannot be rescheduled." },
          { status: 400 }
        );
      }
      if (existing.status === "reschedule_requested") {
        return NextResponse.json({
          success: true,
          appointment: withoutVisitNotes(existing),
          alreadyRequested: true,
        });
      }
      meta.rescheduleReason = reason;
      meta.rescheduleReasonCategory = category;
      meta.rescheduleRequestedAt = nowIso;
      meta.rescheduleRequestedBy = auth.userId;
      meta.doctorReason = reason;
      meta.doctorNotifiedAt = nowIso;
      meta.missedBy = "doctor";
      meta.meetingInvalidatedAt = nowIso;
      delete meta.waitingStartedAt;
      delete meta.videoSignaling;
      delete meta.doctorTemporarilyLeftAt;
      nextStatus = "reschedule_requested";

      await resolveNotificationsForAppointment(supabaseAdmin, appointmentId, [
        "patient_waiting",
      ]).catch(() => {});
      await createConsultationNotification(supabaseAdmin, {
        appointmentId,
        recipientUserId: existing.patient_id,
        recipientRole: "patient",
        type: "reschedule_requested",
        priority: "high",
        title: "Your Doctor Has Requested a Reschedule",
        message: `${reason}`,
        dedupeKey: `resched-req:${appointmentId}:${nowIso.slice(0, 16)}`,
        actionUrl: "/booking",
        metadata: {
          appointmentId,
          reasonCategory: category,
          reason,
        },
      }).catch(() => {});
    } else if (action === "end_call") {
      meta.callEndedAt = nowIso;
      const clientDuration =
        typeof body.durationSec === "number" && Number.isFinite(body.durationSec)
          ? Math.max(0, Math.round(body.durationSec))
          : null;
      const startedMs = meta.callStartedAt ? new Date(meta.callStartedAt).getTime() : NaN;
      const derivedDuration =
        Number.isFinite(startedMs) && startedMs <= Date.now()
          ? Math.max(0, Math.round((Date.now() - startedMs) / 1000))
          : 0;
      const resolvedDuration = Math.max(meta.callDurationSec ?? 0, clientDuration ?? derivedDuration);
      if (resolvedDuration > 0) {
        meta.callDurationSec = resolvedDuration;
      }
      if (
        existing.status !== "cancelled" &&
        Boolean(meta.patientJoinedAt) &&
        Boolean(meta.doctorJoinedAt)
      ) {
        nextStatus = "completed";
        delete meta.videoSignaling;
      }
    } else if (action === "submit_feedback") {
      if (existing.status === "cancelled") {
        return NextResponse.json(
          { success: false, error: "Feedback cannot be submitted for a cancelled appointment." },
          { status: 400 }
        );
      }
      const isMeetingDone =
        existing.status === "completed" || Boolean(meta.roomApprovedAt && meta.callStartedAt);
      if (!isMeetingDone) {
        return NextResponse.json(
          {
            success: false,
            error: "Feedback can be shared once your consultation has been completed.",
          },
          { status: 400 }
        );
      }

      const rawRating = Number(body.rating);
      if (!Number.isInteger(rawRating) || rawRating < 1 || rawRating > 5) {
        return NextResponse.json(
          { success: false, error: "Please select a star rating between 1 and 5." },
          { status: 400 }
        );
      }

      const feedbackText =
        typeof body.feedback === "string" ? body.feedback.trim().slice(0, 1000) : "";
      const sharePublicly = body.sharePublicly !== false;

      meta.patientRating = rawRating;
      meta.patientFeedback = feedbackText;
      meta.patientFeedbackAt = nowIso;
      meta.patientFeedbackPublic = sharePublicly;
    } else if (action === "doctor_missed_reason") {
      const reason = typeof body.reason === "string" ? body.reason.trim() : "";
      if (!reason) {
        return NextResponse.json(
          { success: false, error: "Please select or enter a reason." },
          { status: 400 }
        );
      }
      meta.missedBy = "doctor";
      meta.doctorReason = reason;
      meta.doctorNotifiedAt = nowIso;
    } else if (action === "patient_missed_reason") {
      const reason = typeof body.reason === "string" ? body.reason.trim() : "";
      if (!reason) {
        return NextResponse.json(
          { success: false, error: "Please select or enter a reason." },
          { status: 400 }
        );
      }
      meta.missedBy = "patient";
      meta.patientReason = reason;
      meta.patientNotifiedAt = nowIso;
    } else if (action === "mark_patient_missed") {
      meta.missedBy = "patient";
    } else if (action === "cancel") {
      const { data: cancelled, error: cancelErr } = await supabaseAdmin
        .from("appointments")
        .update({
          status: "cancelled",
          updated_at: nowIso,
        })
        .eq("id", appointmentId)
        .select("id, patient_id, doctor_id, appointment_date, status, type, notes")
        .single();

      if (cancelErr) {
        return NextResponse.json(
          { success: false, error: cancelErr.message },
          { status: 500 }
        );
      }

      return NextResponse.json({
        success: true,
        appointment: withoutVisitNotes(cancelled),
      });
    } else if (action === "reschedule") {
      const newScheduledAt =
        typeof body.newScheduledAt === "string" ? body.newScheduledAt.trim() : "";
      if (existing.status === "cancelled" || existing.status === "completed") {
        return NextResponse.json(
          { success: false, error: "This visit is closed. Please book a new consultation." },
          { status: 409 }
        );
      }
      const badSlot = slotError(newScheduledAt);
      if (badSlot) {
        return NextResponse.json({ success: false, error: badSlot }, { status: 400 });
      }

      const { data: visitDoctor } = await supabaseAdmin
        .from("doctor_profiles")
        .select("availability")
        .or(`id.eq.${existing.doctor_id},user_id.eq.${existing.doctor_id}`)
        .maybeSingle();
      // A pause stops new bookings; existing visits can still move to a working day.
      const dayOff =
        availabilityError(newScheduledAt, { ...(visitDoctor?.availability as object), isAvailable: true, doctorPaused: false }) ||
        // Patients pick from the clinician's listed times; the clinician may choose any time.
        (isAppointmentPatient ? offeredSlotError(newScheduledAt, visitDoctor?.availability) : null);
      if (dayOff) {
        return NextResponse.json({ success: false, error: dayOff }, { status: 409 });
      }

      const { data: active } = await supabaseAdmin
        .from("appointments")
        .select("appointment_date")
        .eq("doctor_id", existing.doctor_id)
        .neq("id", appointmentId)
        .neq("status", "cancelled");

      if (overlaps(newScheduledAt, (active || []).map((a) => a.appointment_date))) {
        return NextResponse.json(
          { success: false, error: "This slot is already booked. Please choose another time." },
          { status: 409 }
        );
      }

      const nextNotes = serializeAppointmentNotes(cleanNotes, {
        rescheduledFrom: existing.appointment_date,
        originalAppointmentId: meta.originalAppointmentId || existing.id,
        paymentReference: meta.paymentReference,
        // The doctor's visit notes move with the visit.
        visitNotes: meta.visitNotes,
        rescheduledMessage: RESCHEDULED_NOTIFICATION_MESSAGE,
      });

      const { data: updated, error: updateErr } = await supabaseAdmin
        .from("appointments")
        .update({
          appointment_date: newScheduledAt,
          // Moving a request the doctor has not answered does not answer it for them.
          status: isAppointmentPatient && existing.status === "pending" ? "pending" : "confirmed",
          notes: nextNotes,
          updated_at: nowIso,
        })
        .eq("id", appointmentId)
        .select("id, patient_id, doctor_id, appointment_date, status, type, notes")
        .single();

      if (updateErr) {
        if (updateErr.code === "23505") {
          return NextResponse.json(
            { success: false, error: "This slot is already booked. Please choose another time." },
            { status: 409 }
          );
        }
        return NextResponse.json(
          { success: false, error: updateErr.message },
          { status: 500 }
        );
      }

      // Resolve old waiting/reschedule_requested alerts and notify both sides
      await resolveNotificationsForAppointment(supabaseAdmin, appointmentId).catch(() => {});
      const { data: docProf } = await supabaseAdmin
        .from("doctor_profiles")
        .select("user_id")
        .or(`id.eq.${existing.doctor_id},user_id.eq.${existing.doctor_id}`)
        .maybeSingle();
      const timeLabel = new Date(newScheduledAt).toLocaleString("en-IN", {
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      });
      await Promise.all([
        createConsultationNotification(supabaseAdmin, {
          appointmentId,
          recipientUserId: existing.patient_id,
          recipientRole: "patient",
          type: "appointment_rescheduled",
          priority: "normal",
          title: "Appointment Rescheduled",
          message: `The meeting has been rescheduled to ${timeLabel}.`,
          actionUrl: "/booking",
          dedupeKey: `resched-done-pat:${appointmentId}:${newScheduledAt}`,
        }).catch(() => {}),
        docProf?.user_id
          ? createConsultationNotification(supabaseAdmin, {
              appointmentId,
              recipientUserId: docProf.user_id,
              recipientRole: "doctor",
              type: "appointment_rescheduled",
              priority: "normal",
              title: "Appointment Rescheduled",
              message: `The meeting has been rescheduled to ${timeLabel}.`,
              actionUrl: "/doctor/appointments",
              dedupeKey: `resched-done-doc:${appointmentId}:${newScheduledAt}`,
            }).catch(() => {})
          : Promise.resolve(null),
      ]);

      return NextResponse.json({
        success: true,
        finePaidInr: 0,
        fineDueInr: 0,
        appointment: withoutVisitNotes(updated),
      });
    } else {
      return NextResponse.json(
        { success: false, error: `Unsupported action: ${action}` },
        { status: 400 }
      );
    }

    const updatedNotes = serializeAppointmentNotes(cleanNotes, meta);
    const updatePayload: Record<string, unknown> = {
      notes: updatedNotes,
      updated_at: nowIso,
    };
    if (nextStatus) {
      updatePayload.status = nextStatus;
    }
    const { data: updated, error: saveErr } = await supabaseAdmin
      .from("appointments")
      .update(updatePayload)
      .eq("id", appointmentId)
      .select("id, patient_id, doctor_id, appointment_date, status, type, notes")
      .single();

    if (saveErr) {
      return NextResponse.json(
        { success: false, error: saveErr.message },
        { status: 500 }
      );
    }

    if (action === "submit_feedback") {
      try {
        const { data: docRow } = await supabaseAdmin
          .from("doctor_profiles")
          .select("id, user_id, availability")
          .or(`id.eq.${existing.doctor_id},user_id.eq.${existing.doctor_id}`)
          .maybeSingle();

        if (docRow) {
          const docFilterIds = Array.from(
            new Set([existing.doctor_id, docRow.id, docRow.user_id].filter(Boolean) as string[])
          );
          const { data: docAppts } = await supabaseAdmin
            .from("appointments")
            .select("id, patient_id, notes, updated_at")
            .in("doctor_id", docFilterIds)
            .neq("status", "cancelled")
            .order("updated_at", { ascending: false });

          const ratedEntries: Array<{
            id: string;
            patientId: string;
            rating: number;
            feedback: string;
            sharePublicly: boolean;
            createdAt: string;
          }> = [];

          (docAppts || []).forEach((row) => {
            const parsed = parseAppointmentNotes(row.notes).meta;
            if (
              typeof parsed.patientRating === "number" &&
              parsed.patientRating >= 1 &&
              parsed.patientRating <= 5
            ) {
              ratedEntries.push({
                id: row.id,
                patientId: row.patient_id,
                rating: parsed.patientRating,
                feedback: (parsed.patientFeedback || "").trim(),
                sharePublicly: parsed.patientFeedbackPublic !== false,
                createdAt: parsed.patientFeedbackAt || row.updated_at || nowIso,
              });
            }
          });

          const reviewCount = ratedEntries.length;
          const averageRating =
            reviewCount > 0
              ? Number(
                  (
                    ratedEntries.reduce((acc, item) => acc + item.rating, 0) /
                    reviewCount
                  ).toFixed(1)
                )
              : 0;

          const publicEntries = ratedEntries
            .filter((item) => item.sharePublicly && item.feedback.length > 0)
            .slice(0, 10);

          const patientNames = new Map<string, string>();
          if (publicEntries.length > 0) {
            const pIds = Array.from(new Set(publicEntries.map((e) => e.patientId)));
            const { data: pProfs } = await supabaseAdmin
              .from("user_profiles")
              .select("user_id, name")
              .in("user_id", pIds);
            (pProfs || []).forEach((p) => {
              const first = (p.name || "").trim().split(/\s+/)[0];
              if (first) patientNames.set(p.user_id, first);
            });
          }

          const reviews = publicEntries.map((item) => ({
            id: item.id,
            rating: item.rating,
            feedback: item.feedback,
            patientLabel: patientNames.get(item.patientId) || "Verified Patient",
            createdAt: item.createdAt,
          }));

          const existingAvail =
            typeof docRow.availability === "object" &&
            docRow.availability !== null &&
            !Array.isArray(docRow.availability)
              ? (docRow.availability as Record<string, unknown>)
              : {};

          await supabaseAdmin
            .from("doctor_profiles")
            .update({
              availability: {
                ...existingAvail,
                rating: averageRating,
                reviewCount,
                reviews,
              },
            })
            .eq("id", docRow.id);
        }

        await supabaseAdmin.from("audit_logs").insert({
          actor_id: auth.userId,
          actor_role: "patient",
          action: "doctor_feedback_submitted",
          target_table: "website.appointments",
          target_id: appointmentId,
          metadata: {
            doctorId: existing.doctor_id,
            rating: meta.patientRating,
            sharePublicly: meta.patientFeedbackPublic !== false,
          },
        });
      } catch (aggErr) {
        console.warn("[Feedback Aggregate Warning]:", aggErr);
      }
    }

    return NextResponse.json({
      success: true,
      appointment: withoutVisitNotes(updated),
      meta: { ...meta, visitNotes: undefined },
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: getErrorMessage(err, "Failed to update appointment.") },
      { status: 500 }
    );
  }
}

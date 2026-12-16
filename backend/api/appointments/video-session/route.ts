import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getDoctorProfileByUserId, requireAuthUser } from "@backend/lib/authGuard";
import { getErrorMessage, getSupabaseSecretKey } from "@backend/lib/supabase/config";
import {
  parseAppointmentNotes,
  serializeAppointmentNotes,
} from "@/lib/appointmentAttendance";

interface IceServerConfig {
  urls: string | string[];
  username?: string;
  credential?: string;
}

function buildIceServers(): IceServerConfig[] {
  const servers: IceServerConfig[] = [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
  ];

  const turnUrl = (process.env.TURN_SERVER_URL || "").trim();
  if (turnUrl) {
    const turnUser = (process.env.TURN_USERNAME || "").trim();
    const turnPass = (process.env.TURN_CREDENTIAL || "").trim();
    servers.push({
      urls: turnUrl,
      ...(turnUser ? { username: turnUser } : {}),
      ...(turnPass ? { credential: turnPass } : {}),
    });
  }

  return servers;
}

function deriveSignedRoomChannel(appointmentId: string): string {
  const secret =
    (process.env.ADMIN_SESSION_SECRET || "").trim() || getSupabaseSecretKey();
  const digest = crypto
    .createHmac("sha256", secret)
    .update(`aethriz-video-room:${appointmentId}`)
    .digest("hex")
    .slice(0, 16);
  const safeId = appointmentId.replace(/[^a-zA-Z0-9_-]/g, "");
  return `aethriz-consult-${safeId}-${digest}`;
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuthUser(req);
    if ("error" in auth) return auth.error;

    const { supabaseAdmin } = auth;
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const appointmentId =
      typeof body.appointmentId === "string" ? body.appointmentId.trim() : "";

    if (!appointmentId) {
      return NextResponse.json(
        { success: false, error: "appointmentId is required." },
        { status: 400 }
      );
    }

    const { data: appointment, error: fetchErr } = await supabaseAdmin
      .from("appointments")
      .select("id, patient_id, doctor_id, appointment_date, status, type, notes")
      .eq("id", appointmentId)
      .maybeSingle();

    if (fetchErr || !appointment) {
      return NextResponse.json(
        { success: false, error: fetchErr?.message || "Appointment not found." },
        { status: 404 }
      );
    }

    const doctorProfile = await getDoctorProfileByUserId(supabaseAdmin, auth.userId);
    const isAppointmentPatient = appointment.patient_id === auth.userId;
    const isAssignedVerifiedDoctor =
      doctorProfile?.verification_status === "verified" &&
      (appointment.doctor_id === doctorProfile.id ||
        appointment.doctor_id === doctorProfile.user_id);

    if (!isAppointmentPatient && !isAssignedVerifiedDoctor) {
      return NextResponse.json(
        {
          success: false,
          error: "Forbidden: Only the booking patient or assigned verified doctor can join this consultation room.",
        },
        { status: 403 }
      );
    }

    if (appointment.status === "cancelled") {
      return NextResponse.json(
        { success: false, error: "This consultation was cancelled and cannot be joined." },
        { status: 400 }
      );
    }

    if (appointment.type === "offline") {
      return NextResponse.json(
        {
          success: false,
          error: "This appointment is scheduled as an in-clinic visit rather than a video consultation.",
        },
        { status: 400 }
      );
    }

    const participantRole: "patient" | "doctor" = isAssignedVerifiedDoctor
      ? "doctor"
      : "patient";

    const { cleanNotes, meta } = parseAppointmentNotes(appointment.notes);
    const nowIso = new Date().toISOString();

    if (participantRole === "patient") {
      meta.patientJoinedAt = meta.patientJoinedAt || nowIso;
    } else {
      meta.doctorJoinedAt = meta.doctorJoinedAt || nowIso;
    }

    const updatedNotes = serializeAppointmentNotes(cleanNotes, meta);
    await supabaseAdmin
      .from("appointments")
      .update({
        notes: updatedNotes,
        updated_at: nowIso,
      })
      .eq("id", appointmentId);

    // Fetch verified participant names for display in room
    const [{ data: patientProf }, { data: apptDoctor }] = await Promise.all([
      supabaseAdmin
        .from("user_profiles")
        .select("name")
        .eq("user_id", appointment.patient_id)
        .maybeSingle(),
      supabaseAdmin
        .from("doctor_profiles")
        .select("name, specialization")
        .or(`id.eq.${appointment.doctor_id},user_id.eq.${appointment.doctor_id}`)
        .maybeSingle(),
    ]);

    const patientName = patientProf?.name || "Patient";
    const doctorName = apptDoctor?.name || "AETHRIZ Clinician";

    return NextResponse.json({
      success: true,
      appointmentId: appointment.id,
      role: participantRole,
      roomChannel: deriveSignedRoomChannel(appointment.id),
      scheduledAt: appointment.appointment_date,
      status: appointment.status,
      localDisplayName: participantRole === "doctor" ? doctorName : patientName,
      remoteDisplayName: participantRole === "doctor" ? patientName : doctorName,
      remoteSpecialty: apptDoctor?.specialization || null,
      iceServers: buildIceServers(),
      meta,
    });
  } catch (err: unknown) {
    console.error("[Video Session POST Error]:", err);
    return NextResponse.json(
      {
        success: false,
        error: getErrorMessage(err, "Failed to authorize video consultation session."),
      },
      { status: 500 }
    );
  }
}

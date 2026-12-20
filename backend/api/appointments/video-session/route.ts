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
    { urls: "stun:stun2.l.google.com:19302" },
    { urls: "stun:stun.cloudflare.com:3478" },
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
  const secret = getSupabaseSecretKey();
  const digest = crypto
    .createHmac("sha256", secret)
    .update(`aethriz-video-room:${appointmentId}`)
    .digest("hex")
    .slice(0, 16);
  const safeId = appointmentId.replace(/[^a-zA-Z0-9_-]/g, "");
  return `aethriz-consult-${safeId}-${digest}`;
}

async function authorizeAppointmentParticipant(
  req: NextRequest,
  appointmentId: string
) {
  const auth = await requireAuthUser(req);
  if ("error" in auth) return { error: auth.error };

  const { supabaseAdmin } = auth;
  const { data: appointment, error: fetchErr } = await supabaseAdmin
    .from("appointments")
    .select("id, patient_id, doctor_id, appointment_date, status, type, notes")
    .eq("id", appointmentId)
    .maybeSingle();

  if (fetchErr || !appointment) {
    return {
      error: NextResponse.json(
        { success: false, error: fetchErr?.message || "Appointment not found." },
        { status: 404 }
      ),
    };
  }

  const doctorProfile = await getDoctorProfileByUserId(supabaseAdmin, auth.userId);
  const isAppointmentPatient = appointment.patient_id === auth.userId;
  const isAssignedVerifiedDoctor =
    doctorProfile?.verification_status === "verified" &&
    (appointment.doctor_id === doctorProfile.id ||
      appointment.doctor_id === doctorProfile.user_id);

  if (!isAppointmentPatient && !isAssignedVerifiedDoctor) {
    return {
      error: NextResponse.json(
        {
          success: false,
          error: "Forbidden: Only the booking patient or assigned verified doctor can access this consultation room.",
        },
        { status: 403 }
      ),
    };
  }

  const role: "patient" | "doctor" = isAssignedVerifiedDoctor ? "doctor" : "patient";
  return { auth, supabaseAdmin, appointment, role };
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const appointmentId = (searchParams.get("appointmentId") || "").trim();
    if (!appointmentId) {
      return NextResponse.json(
        { success: false, error: "appointmentId is required." },
        { status: 400 }
      );
    }

    const access = await authorizeAppointmentParticipant(req, appointmentId);
    if ("error" in access) return access.error;

    const { appointment, role } = access;
    const { meta } = parseAppointmentNotes(appointment.notes);

    return NextResponse.json({
      success: true,
      appointmentId: appointment.id,
      role,
      status: appointment.status,
      approved: Boolean(meta.roomApprovedAt),
      patientJoined: Boolean(meta.patientJoinedAt),
      doctorJoined: Boolean(meta.doctorJoinedAt),
      videoSignaling: meta.videoSignaling || null,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        error: getErrorMessage(err, "Failed to read video session state."),
      },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const appointmentId =
      typeof body.appointmentId === "string" ? body.appointmentId.trim() : "";

    if (!appointmentId) {
      return NextResponse.json(
        { success: false, error: "appointmentId is required." },
        { status: 400 }
      );
    }

    const access = await authorizeAppointmentParticipant(req, appointmentId);
    if ("error" in access) return access.error;

    const { supabaseAdmin, appointment, role } = access;

    if (appointment.status === "cancelled") {
      return NextResponse.json(
        { success: false, error: "This consultation was cancelled and cannot be joined." },
        { status: 400 }
      );
    }

    if (appointment.status === "completed") {
      return NextResponse.json(
        { success: false, error: "This consultation has already been completed." },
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

    const { cleanNotes, meta } = parseAppointmentNotes(appointment.notes);
    const nowIso = new Date().toISOString();
    const roomChannel = meta.roomChannel || deriveSignedRoomChannel(appointment.id);
    meta.roomChannel = roomChannel;

    if (role === "patient") {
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
      role,
      roomChannel,
      scheduledAt: appointment.appointment_date,
      status: appointment.status,
      approved: Boolean(meta.roomApprovedAt),
      patientJoined: Boolean(meta.patientJoinedAt),
      doctorJoined: Boolean(meta.doctorJoinedAt),
      localDisplayName: role === "doctor" ? doctorName : patientName,
      remoteDisplayName: role === "doctor" ? patientName : doctorName,
      remoteSpecialty: apptDoctor?.specialization || null,
      iceServers: buildIceServers(),
      videoSignaling: meta.videoSignaling || null,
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

export async function PATCH(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const appointmentId =
      typeof body.appointmentId === "string" ? body.appointmentId.trim() : "";
    const action = typeof body.action === "string" ? body.action.trim() : "";

    if (!appointmentId || !action) {
      return NextResponse.json(
        { success: false, error: "appointmentId and action are required." },
        { status: 400 }
      );
    }

    const access = await authorizeAppointmentParticipant(req, appointmentId);
    if ("error" in access) return access.error;

    const { supabaseAdmin, appointment, role } = access;
    const { cleanNotes, meta } = parseAppointmentNotes(appointment.notes);
    const nowIso = new Date().toISOString();

    if (action === "approve_patient") {
      if (role !== "doctor") {
        return NextResponse.json(
          { success: false, error: "Forbidden: Only the assigned verified doctor can approve entry." },
          { status: 403 }
        );
      }
      meta.roomApprovedAt = meta.roomApprovedAt || nowIso;
      meta.doctorJoinedAt = meta.doctorJoinedAt || nowIso;
      meta.videoSignaling = {
        nonce: crypto.randomUUID(),
        offer: null,
        answer: null,
        doctorIce: [],
        patientIce: [],
      };
    } else if (action === "signal") {
      const signalType =
        typeof body.signalType === "string" ? body.signalType.trim() : "";
      const nonce = typeof body.nonce === "string" ? body.nonce.trim() : "";
      const current = meta.videoSignaling || {
        nonce: nonce || crypto.randomUUID(),
        doctorIce: [],
        patientIce: [],
      };

      if (signalType === "offer") {
        if (role !== "doctor") {
          return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
        }
        const sdp = body.sdp as { type: string; sdp?: string } | null;
        if (!sdp?.type) {
          return NextResponse.json({ success: false, error: "Valid offer SDP required." }, { status: 400 });
        }
        meta.videoSignaling = {
          nonce: nonce || crypto.randomUUID(),
          offer: sdp,
          answer: null,
          doctorIce: [],
          patientIce: [],
        };
      } else if (signalType === "answer") {
        if (role !== "patient") {
          return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
        }
        const sdp = body.sdp as { type: string; sdp?: string } | null;
        if (!sdp?.type) {
          return NextResponse.json({ success: false, error: "Valid answer SDP required." }, { status: 400 });
        }
        meta.videoSignaling = {
          ...current,
          nonce: nonce || current.nonce,
          answer: sdp,
        };
      } else if (signalType === "ice") {
        const candidate = body.candidate as Record<string, unknown> | null;
        if (!candidate) {
          return NextResponse.json({ success: false, error: "Valid ICE candidate required." }, { status: 400 });
        }
        if (role === "doctor") {
          const list = Array.isArray(current.doctorIce) ? [...current.doctorIce] : [];
          if (list.length < 25) list.push(candidate);
          meta.videoSignaling = { ...current, doctorIce: list };
        } else {
          const list = Array.isArray(current.patientIce) ? [...current.patientIce] : [];
          if (list.length < 25) list.push(candidate);
          meta.videoSignaling = { ...current, patientIce: list };
        }
      } else {
        return NextResponse.json(
          { success: false, error: `Unsupported signalType: ${signalType}` },
          { status: 400 }
        );
      }
    } else {
      return NextResponse.json(
        { success: false, error: `Unsupported action: ${action}` },
        { status: 400 }
      );
    }

    const updatedNotes = serializeAppointmentNotes(cleanNotes, meta);
    const { error: saveErr } = await supabaseAdmin
      .from("appointments")
      .update({
        notes: updatedNotes,
        updated_at: nowIso,
      })
      .eq("id", appointmentId);

    if (saveErr) {
      return NextResponse.json(
        { success: false, error: saveErr.message },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      approved: Boolean(meta.roomApprovedAt),
      videoSignaling: meta.videoSignaling || null,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        error: getErrorMessage(err, "Failed to update video session state."),
      },
      { status: 500 }
    );
  }
}

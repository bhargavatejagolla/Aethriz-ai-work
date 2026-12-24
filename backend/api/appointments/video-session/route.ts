import { updateWithRetry } from "@backend/lib/updateWithRetry";
import { getSupabaseAdminClient } from "@backend/lib/adminAuth";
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

class SignalError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/** Both sides write call setup into the same field, so each save is checked against the copy it read. */
function saveNotes(
  supabaseAdmin: ReturnType<typeof getSupabaseAdminClient>,
  appointmentId: string,
  change: (notes: string | null) => string
) {
  return updateWithRetry<string | null>(
    async () => {
      const { data, error } = await supabaseAdmin
        .from("appointments")
        .select("notes, updated_at")
        .eq("id", appointmentId)
        .single();
      if (error) throw new Error(error.message);
      return { value: data.notes, version: data.updated_at };
    },
    change,
    async (notes, expected) => {
      const query = supabaseAdmin
        .from("appointments")
        .update({ notes, updated_at: new Date().toISOString() })
        .eq("id", appointmentId);
      const { data, error } = await (expected ? query.eq("updated_at", expected) : query.is("updated_at", null)).select("id");
      if (error) throw new Error(error.message);
      return (data?.length ?? 0) > 0;
    }
  );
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

    const nowIso = new Date().toISOString();
    const roomChannel =
      parseAppointmentNotes(appointment.notes).meta.roomChannel || deriveSignedRoomChannel(appointment.id);
    const saved = await saveNotes(supabaseAdmin, appointmentId, (notes) => {
      const current = parseAppointmentNotes(notes);
      current.meta.roomChannel = roomChannel;
      if (role === "patient") {
        current.meta.patientJoinedAt = current.meta.patientJoinedAt || nowIso;
      } else {
        current.meta.doctorJoinedAt = current.meta.doctorJoinedAt || nowIso;
      }
      return serializeAppointmentNotes(current.cleanNotes, current.meta);
    });
    const { meta } = parseAppointmentNotes(saved);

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

    const { supabaseAdmin, role } = access;
    const nowIso = new Date().toISOString();

    const applyAction = (notes: string | null): string => {
      const { cleanNotes, meta } = parseAppointmentNotes(notes);

      if (action === "approve_patient") {
        if (role !== "doctor") {
          throw new SignalError("Forbidden: Only the assigned verified doctor can approve entry.", 403);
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
        if (role === "patient" && !meta.roomApprovedAt) {
          throw new SignalError("The doctor has not admitted you yet.", 409);
        }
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
            throw new SignalError("Forbidden", 403);
          }
          const sdp = body.sdp as { type: string; sdp?: string } | null;
          if (!sdp?.type) {
            throw new SignalError("Valid offer SDP required.", 400);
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
            throw new SignalError("Forbidden", 403);
          }
          const sdp = body.sdp as { type: string; sdp?: string } | null;
          if (!sdp?.type) {
            throw new SignalError("Valid answer SDP required.", 400);
          }
          meta.videoSignaling = {
            ...current,
            nonce: nonce || current.nonce,
            answer: sdp,
          };
        } else if (signalType === "ice") {
          const candidate = body.candidate as Record<string, unknown> | null;
          if (!candidate) {
            throw new SignalError("Valid ICE candidate required.", 400);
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
          throw new SignalError(`Unsupported signalType: ${signalType}`, 400);
        }
      } else {
        throw new SignalError(`Unsupported action: ${action}`, 400);
      }

      return serializeAppointmentNotes(cleanNotes, meta);
    };

    const saved = await saveNotes(supabaseAdmin, appointmentId, applyAction);
    const { meta } = parseAppointmentNotes(saved);

    return NextResponse.json({
      success: true,
      approved: Boolean(meta.roomApprovedAt),
      videoSignaling: meta.videoSignaling || null,
    });
  } catch (err: unknown) {
    if (err instanceof SignalError) {
      return NextResponse.json({ success: false, error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      {
        success: false,
        error: getErrorMessage(err, "Failed to update video session state."),
      },
      { status: 500 }
    );
  }
}

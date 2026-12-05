import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@backend/lib/adminAuth";
import { getErrorMessage } from "@backend/lib/supabase/config";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const doctorId = (searchParams.get("doctorId") || "").trim();
    const patientId = (searchParams.get("patientId") || searchParams.get("userId") || "").trim();

    const supabaseAdmin = getSupabaseAdminClient();

    if (doctorId) {
      const { data: docRow } = await supabaseAdmin
        .from("doctor_profiles")
        .select("id, user_id")
        .or(`id.eq.${doctorId},user_id.eq.${doctorId}`)
        .maybeSingle();

      const ids = Array.from(
        new Set([doctorId, docRow?.id, docRow?.user_id].filter(Boolean) as string[])
      );

      const { data: docAppts, error: docErr } = await supabaseAdmin
        .from("appointments")
        .select("id, appointment_date, status")
        .in("doctor_id", ids)
        .neq("status", "cancelled");

      if (docErr) {
        return NextResponse.json({ success: false, error: docErr.message }, { status: 500 });
      }

      return NextResponse.json({
        success: true,
        bookedSlots: (docAppts || []).map((a) => a.appointment_date).filter(Boolean),
      });
    }

    if (!patientId) {
      return NextResponse.json(
        { success: false, error: "patientId or doctorId is required." },
        { status: 400 }
      );
    }

    const { data: appts, error } = await supabaseAdmin
      .from("appointments")
      .select("id, patient_id, doctor_id, appointment_date, status, type, notes, created_at")
      .eq("patient_id", patientId)
      .order("appointment_date", { ascending: false });

    if (error) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 500 }
      );
    }

    const docIds = Array.from(
      new Set((appts || []).map((a) => a.doctor_id).filter(Boolean) as string[])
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

    return NextResponse.json({
      success: true,
      appointments: (appts || []).map((a) => {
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
          notes: a.notes || "",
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
    const body = (await req.json()) as Record<string, unknown>;
    const supabaseAdmin = getSupabaseAdminClient();

    let userId = typeof body.userId === "string" ? body.userId.trim() : "";
    const authHeader = req.headers.get("authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (token) {
      const { data: authData } = await supabaseAdmin.auth.getUser(token);
      if (authData?.user?.id) userId = authData.user.id;
    }

    if (!userId) {
      return NextResponse.json(
        { success: false, error: "Please sign in with a patient account to book." },
        { status: 401 }
      );
    }

    const rawDoctorId = typeof body.doctorId === "string" ? body.doctorId.trim() : "";
    const doctorName = typeof body.doctorName === "string" ? body.doctorName.trim() : "";
    const scheduledAt =
      typeof body.scheduledAt === "string" && body.scheduledAt.trim()
        ? body.scheduledAt.trim()
        : new Date().toISOString();
    const notes = typeof body.notes === "string" ? body.notes.trim() : "";

    // Resolve UUID doctor_profiles.id
    let resolvedDoctorId: string | null = null;
    if (/^[0-9a-f-]{36}$/i.test(rawDoctorId)) {
      const { data: docById } = await supabaseAdmin
        .from("doctor_profiles")
        .select("id")
        .or(`id.eq.${rawDoctorId},user_id.eq.${rawDoctorId}`)
        .maybeSingle();
      if (docById?.id) resolvedDoctorId = docById.id;
    }

    if (!resolvedDoctorId && doctorName) {
      const { data: docByName } = await supabaseAdmin
        .from("doctor_profiles")
        .select("id")
        .ilike("name", doctorName)
        .limit(1)
        .maybeSingle();
      if (docByName?.id) resolvedDoctorId = docByName.id;
    }

    // Check duplicate active slot for the same doctor & scheduled time
    if (resolvedDoctorId) {
      const { data: conflict } = await supabaseAdmin
        .from("appointments")
        .select("id, status")
        .eq("doctor_id", resolvedDoctorId)
        .eq("appointment_date", scheduledAt)
        .neq("status", "cancelled")
        .limit(1);

      if (conflict && conflict.length > 0) {
        return NextResponse.json(
          { success: false, error: "This consultation slot is already booked. Please choose another time." },
          { status: 409 }
        );
      }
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

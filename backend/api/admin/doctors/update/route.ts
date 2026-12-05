import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdminClient, verifyAdminRequest } from "@backend/lib/adminAuth";
import { getErrorMessage } from "@backend/lib/supabase/config";
import type { DoctorAvailability, Json } from "@backend/lib/supabase/database.types";

export async function PATCH(req: NextRequest) {
  const admin = verifyAdminRequest(req);
  if (!admin) {
    return NextResponse.json(
      { success: false, error: "Unauthorized. Admin session required." },
      { status: 401 }
    );
  }

  try {
    const body = await req.json();
    const doctorId = String(body?.doctorId || "").trim();
    if (!doctorId) {
      return NextResponse.json(
        { success: false, error: "Valid doctorId is required." },
        { status: 400 }
      );
    }

    const supabaseAdmin = getSupabaseAdminClient();
    const { data: existing, error: fetchErr } = await supabaseAdmin
      .from("doctor_profiles")
      .select("id, name, specialization, qualification, experience, registration_no, bio, availability")
      .eq("id", doctorId)
      .single();

    if (fetchErr || !existing) {
      return NextResponse.json(
        { success: false, error: "Doctor profile not found." },
        { status: 404 }
      );
    }

    const existingAvail =
      typeof existing.availability === "object" &&
      existing.availability !== null &&
      !Array.isArray(existing.availability)
        ? (existing.availability as DoctorAvailability & Record<string, unknown>)
        : {};

    const nextAvail: Record<string, unknown> = {
      ...existingAvail,
    };

    if (typeof body.hospital === "string") nextAvail.hospital = body.hospital.trim();
    if (typeof body.location === "string") nextAvail.location = body.location.trim();
    if (typeof body.videoFee === "number" && Number.isFinite(body.videoFee)) {
      nextAvail.videoFee = body.videoFee;
    }
    if (typeof body.clinicFee === "number" && Number.isFinite(body.clinicFee)) {
      nextAvail.clinicFee = body.clinicFee;
    }
    if (typeof body.isAvailable === "boolean") {
      nextAvail.isAvailable = body.isAvailable;
    }

    const updates: Record<string, unknown> = {
      availability: nextAvail as Json,
    };
    if (typeof body.name === "string" && body.name.trim()) updates.name = body.name.trim();
    if (typeof body.specialization === "string" && body.specialization.trim()) {
      updates.specialization = body.specialization.trim();
    }
    if (typeof body.qualification === "string" && body.qualification.trim()) {
      updates.qualification = body.qualification.trim();
    }
    if (typeof body.experience === "number" && Number.isFinite(body.experience)) {
      updates.experience = body.experience;
    }
    if (typeof body.registrationNo === "string" && body.registrationNo.trim()) {
      updates.registration_no = body.registrationNo.trim();
    }
    if (typeof body.bio === "string") updates.bio = body.bio.trim();

    const { data: updated, error: updateErr } = await supabaseAdmin
      .from("doctor_profiles")
      .update(updates)
      .eq("id", doctorId)
      .select("id, name, specialization, qualification, experience, registration_no, bio, availability, verification_status")
      .single();

    if (updateErr) {
      return NextResponse.json(
        { success: false, error: updateErr.message },
        { status: 500 }
      );
    }

    try {
      await supabaseAdmin.from("audit_logs").insert({
        actor_id: admin.email,
        actor_role: "admin",
        action:
          typeof body.isAvailable === "boolean" && Object.keys(body).length <= 2
            ? `doctor_availability_${body.isAvailable ? "enabled" : "paused"}`
            : "doctor_profile_edited",
        target_table: "website.doctor_profiles",
        target_id: doctorId,
        metadata: {
          doctorName: updated?.name || existing.name,
          isAvailable: nextAvail.isAvailable ?? true,
        },
      });
    } catch {
      // Non-blocking audit log
    }

    return NextResponse.json({
      success: true,
      doctor: updated,
    });
  } catch (err: unknown) {
    console.error("[Admin Update Doctor API Error]:", err);
    return NextResponse.json(
      { success: false, error: getErrorMessage(err, "Failed to update doctor profile.") },
      { status: 500 }
    );
  }
}

import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@backend/lib/adminAuth";
import { getErrorMessage } from "@backend/lib/supabase/config";
import type { DoctorAvailability, Json } from "@backend/lib/supabase/database.types";

function parseAvailability(avail: DoctorAvailability | Json | null | undefined): DoctorAvailability {
  if (typeof avail === "object" && avail !== null && !Array.isArray(avail)) {
    return { ...(avail as DoctorAvailability) };
  }
  return {};
}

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

async function resolveDoctorIdentity(req: NextRequest, explicitId?: string) {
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

  return {
    supabaseAdmin,
    lookupId: (explicitId || authUserId || "").trim(),
    authUserId,
  };
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const idParam = searchParams.get("id") || searchParams.get("userId") || "";
    const { supabaseAdmin, lookupId } = await resolveDoctorIdentity(req, idParam);

    if (!lookupId) {
      return NextResponse.json(
        { success: false, error: "Doctor id or authenticated session is required." },
        { status: 400 }
      );
    }

    const { data: doc, error } = await supabaseAdmin
      .from("doctor_profiles")
      .select(
        "id, user_id, name, specialization, qualification, experience, registration_no, bio, availability, profile_image, verification_status, created_at, updated_at"
      )
      .or(`id.eq.${lookupId},user_id.eq.${lookupId}`)
      .maybeSingle();

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    if (!doc) {
      return NextResponse.json({ success: true, found: false, doctor: null });
    }

    const [userRes, authRes] = await Promise.all([
      supabaseAdmin
        .from("users")
        .select("email, role, status")
        .eq("id", doc.user_id)
        .maybeSingle(),
      supabaseAdmin.auth.admin.getUserById(doc.user_id).catch(() => ({ data: { user: null } })),
    ]);

    const avail = parseAvailability(doc.availability);
    const authUser = authRes?.data?.user || null;
    const authMeta = (authUser?.user_metadata || {}) as Record<string, unknown>;

    const hospital = String(avail.hospital || authMeta.hospital || "");
    const rawBio = doc.bio || "";
    const cleanBio =
      hospital && rawBio.startsWith(`${hospital} | `)
        ? rawBio.slice(`${hospital} | `.length)
        : rawBio;

    return NextResponse.json({
      success: true,
      found: true,
      doctor: {
        id: doc.id,
        userId: doc.user_id,
        name: doc.name || "Clinician",
        email: userRes.data?.email || authUser?.email || "",
        phone:
          String(avail.phone || "") ||
          authUser?.phone ||
          (typeof authMeta.phone === "string" ? authMeta.phone : ""),
        specialization: doc.specialization || "General Medicine",
        qualification: doc.qualification || (typeof authMeta.qualification === "string" ? authMeta.qualification : ""),
        experience: doc.experience ?? 0,
        experienceLabel:
          String(avail.experienceLabel || "") ||
          (typeof authMeta.experience === "string" ? authMeta.experience : "") ||
          `${doc.experience ?? 0} years`,
        registrationNo: doc.registration_no || "",
        bio: cleanBio,
        hospital,
        location: String(avail.location || hospital || "Teleconsult & Clinic"),
        languages: Array.isArray(avail.languages) ? avail.languages : ["English"],
        videoFee: typeof avail.videoFee === "number" ? avail.videoFee : 800,
        clinicFee: typeof avail.clinicFee === "number" ? avail.clinicFee : 1000,
        documentName: String(avail.document || ""),
        documentPath: String(avail.documentPath || ""),
        verificationStatus: doc.verification_status || "pending",
        profileImage: doc.profile_image || null,
        createdAt: doc.created_at,
        updatedAt: doc.updated_at,
      },
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: getErrorMessage(err, "Failed to load doctor profile.") },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const { supabaseAdmin, lookupId } = await resolveDoctorIdentity(req, body?.userId || body?.id);

    if (!lookupId) {
      return NextResponse.json(
        { success: false, error: "Doctor id or authenticated session is required." },
        { status: 400 }
      );
    }

    const { data: existingDoc } = await supabaseAdmin
      .from("doctor_profiles")
      .select("*")
      .or(`id.eq.${lookupId},user_id.eq.${lookupId}`)
      .maybeSingle();

    const targetUserId = existingDoc?.user_id || lookupId;
    const existingAvail = parseAvailability(existingDoc?.availability);

    const updatedAvail: DoctorAvailability = {
      ...existingAvail,
      ...(body.hospital !== undefined ? { hospital: String(body.hospital || "") } : {}),
      ...(body.location !== undefined ? { location: String(body.location || "") } : {}),
      ...(body.phone !== undefined ? { phone: String(body.phone || "") } : {}),
      ...(Array.isArray(body.languages) ? { languages: body.languages } : {}),
      ...(body.experienceLabel !== undefined
        ? { experienceLabel: String(body.experienceLabel || "") }
        : typeof body.experience === "string" && body.experience.trim()
        ? { experienceLabel: body.experience.trim() }
        : {}),
      ...(body.videoFee !== undefined ? { videoFee: Number(body.videoFee) || 800 } : {}),
      ...(body.clinicFee !== undefined ? { clinicFee: Number(body.clinicFee) || 1000 } : {}),
    };

    const experienceNum =
      body.experience !== undefined || body.experienceLabel !== undefined
        ? parseExperienceYears(body.experienceLabel ?? body.experience)
        : existingDoc?.experience ?? 0;

    const payload = {
      user_id: targetUserId,
      name:
        typeof body.name === "string" && body.name.trim()
          ? body.name.trim()
          : existingDoc?.name || "Doctor",
      specialization:
        typeof body.specialization === "string" && body.specialization.trim()
          ? body.specialization.trim()
          : existingDoc?.specialization || "General Medicine",
      qualification:
        typeof body.qualification === "string"
          ? body.qualification.trim()
          : existingDoc?.qualification || "",
      experience: experienceNum,
      registration_no:
        typeof body.registrationNo === "string"
          ? body.registrationNo.trim()
          : existingDoc?.registration_no || "",
      bio: typeof body.bio === "string" ? body.bio.trim() : existingDoc?.bio || "",
      availability: updatedAvail as Json,
      verification_status:
        existingDoc?.verification_status === "verified" ||
        existingDoc?.verification_status === "rejected"
          ? existingDoc.verification_status
          : "pending",
    };

    const { data: savedDoc, error: saveErr } = await supabaseAdmin
      .from("doctor_profiles")
      .upsert(payload, { onConflict: "user_id" })
      .select()
      .single();

    if (saveErr) {
      return NextResponse.json({ success: false, error: saveErr.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, doctor: savedDoc });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: getErrorMessage(err, "Failed to update doctor profile.") },
      { status: 500 }
    );
  }
}

import { detailsError } from "@backend/lib/fieldChecks";
import { isPersonName, PERSON_NAME_ERROR } from "@/lib/nameRule";
import { changesVerifiedIdentity, VERIFIED_IDENTITY_ERROR } from "@backend/lib/safety";
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdminClient, verifyAdminRequest } from "@backend/lib/adminAuth";
import { getErrorMessage } from "@backend/lib/supabase/config";
import type { DoctorAvailability, Json } from "@backend/lib/supabase/database.types";
import { requireAuthUser, resolveOptionalAuthUser } from "@backend/lib/authGuard";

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

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const idParam = (searchParams.get("id") || searchParams.get("userId") || "").trim();
    const auth = await resolveOptionalAuthUser(req);
    const isAdmin = Boolean(verifyAdminRequest(req));
    const supabaseAdmin = auth?.supabaseAdmin || getSupabaseAdminClient();
    const lookupId = idParam || auth?.userId || "";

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

    const isOwnerOrAdmin = isAdmin || (auth !== null && auth.userId === doc.user_id);

    // Public/non-owner callers cannot view unverified/rejected doctors
    if (!isOwnerOrAdmin && doc.verification_status !== "verified") {
      return NextResponse.json({ success: true, found: false, doctor: null });
    }

    const avail = parseAvailability(doc.availability);
    let resolvedEmail = "";
    let resolvedPhone = "";
    let authMeta: Record<string, unknown> = {};

    if (isOwnerOrAdmin) {
      const [userRes, authRes] = await Promise.all([
        supabaseAdmin
          .from("users")
          .select("email, role, status")
          .eq("id", doc.user_id)
          .maybeSingle(),
        supabaseAdmin.auth.admin.getUserById(doc.user_id).catch(() => ({ data: { user: null } })),
      ]);

      const authUser = authRes?.data?.user || null;
      authMeta = (authUser?.user_metadata || {}) as Record<string, unknown>;
      resolvedEmail = userRes.data?.email || authUser?.email || "";
      resolvedPhone =
        String(avail.phone || "") ||
        authUser?.phone ||
        (typeof authMeta.phone === "string" ? authMeta.phone : "");
    }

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
        ...(isOwnerOrAdmin
          ? {
              email: resolvedEmail,
              phone: resolvedPhone,
              documentName: String(avail.document || ""),
              documentPath: String(avail.documentPath || ""),
            }
          : {
              email: "",
              phone: "",
              documentName: "",
              documentPath: "",
            }),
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
        scheduleSlots: Array.isArray(avail.scheduleSlots)
          ? avail.scheduleSlots.map(String).filter(Boolean)
          : [],
        rating: typeof avail.rating === "number" && Number(avail.reviewCount) > 0 ? avail.rating : null,
        daysOff: Array.isArray(avail.daysOff) ? avail.daysOff : [],
        reviewCount: typeof avail.reviewCount === "number" ? avail.reviewCount : 0,
        reviews: Array.isArray(avail.reviews) ? avail.reviews : [],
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
    const auth = await requireAuthUser(req);
    if ("error" in auth) return auth.error;

    const { supabaseAdmin, userId } = auth;
    const body = await req.json();
    const requestedUserId = typeof body?.userId === "string" ? body.userId.trim() : "";

    if (requestedUserId && requestedUserId !== userId) {
      return NextResponse.json(
        { success: false, error: "Forbidden: You can only update your own doctor profile." },
        { status: 403 }
      );
    }

    const { data: existingDoc } = await supabaseAdmin
      .from("doctor_profiles")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();

    if (typeof body?.id === "string" && body.id.trim() && existingDoc && body.id.trim() !== existingDoc.id && body.id.trim() !== userId) {
      return NextResponse.json(
        { success: false, error: "Forbidden: Doctor profile ownership mismatch." },
        { status: 403 }
      );
    }

    // Only an account that registered as a doctor may start a doctor profile.
    if (!existingDoc) {
      const { data: account } = await supabaseAdmin.from("users").select("role").eq("id", userId).maybeSingle();
      if (account?.role !== "doctor") {
        return NextResponse.json(
          { success: false, error: "Only doctor accounts can create a doctor profile. Please register as a doctor." },
          { status: 403 }
        );
      }
    }

    const newName = typeof body.name === "string" ? body.name.trim() : "";
    const invalid =
      detailsError(body) || (newName && newName !== existingDoc?.name && !isPersonName(newName) ? PERSON_NAME_ERROR : null);
    if (invalid) return NextResponse.json({ success: false, error: invalid }, { status: 400 });

    const targetUserId = userId;
    const existingAvail = parseAvailability(existingDoc?.availability);

    const updatedAvail: DoctorAvailability = {
      ...existingAvail,
      ...(body.hospital !== undefined ? { hospital: String(body.hospital || "") } : {}),
      ...(body.location !== undefined ? { location: String(body.location || "") } : {}),
      ...(body.phone !== undefined ? { phone: String(body.phone || "") } : {}),
      ...(Array.isArray(body.languages) ? { languages: body.languages } : {}),
      ...(typeof body.acceptingBookings === "boolean" ? { doctorPaused: !body.acceptingBookings } : {}),
      ...(body.experienceLabel !== undefined
        ? { experienceLabel: String(body.experienceLabel || "") }
        : typeof body.experience === "string" && body.experience.trim()
        ? { experienceLabel: body.experience.trim() }
        : {}),
      ...(body.videoFee !== undefined
        ? {
            videoFee: Number.isFinite(Number(body.videoFee))
              ? Math.max(0, Math.round(Number(body.videoFee)))
              : 800,
          }
        : {}),
      ...(body.clinicFee !== undefined
        ? {
            clinicFee: Number.isFinite(Number(body.clinicFee))
              ? Math.max(0, Math.round(Number(body.clinicFee)))
              : 1000,
          }
        : {}),
      ...(Array.isArray(body.daysOff)
        ? {
            daysOff: Array.from(new Set<number>(body.daysOff.map(Number))).filter(
              (day) => Number.isInteger(day) && day >= 0 && day <= 6
            ),
          }
        : {}),
      ...(Array.isArray(body.scheduleSlots)
        ? {
            scheduleSlots: Array.from(
              new Set(
                body.scheduleSlots
                  .map((s: unknown) => String(s || "").trim())
                  .filter((s: string) => /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.test(s))
              )
            ),
          }
        : {}),
    };

    const experienceNum =
      body.experience !== undefined || body.experienceLabel !== undefined
        ? parseExperienceYears(body.experienceLabel ?? body.experience)
        : existingDoc?.experience ?? 0;

    if (changesVerifiedIdentity(existingDoc, { name: body.name, specialization: body.specialization, registration_no: body.registrationNo })) {
      return NextResponse.json({ success: false, error: VERIFIED_IDENTITY_ERROR }, { status: 409 });
    }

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
      ...(body.profileImage !== undefined
        ? {
            profile_image:
              typeof body.profileImage === "string" && body.profileImage.trim()
                ? body.profileImage.trim()
                : null,
          }
        : {}),
      availability: updatedAvail as Json,
      // A declined clinician can ask for another review after correcting their details.
      verification_status:
        existingDoc?.verification_status === "rejected" && body.reapply === true
          ? "pending"
          : existingDoc?.verification_status === "verified" || existingDoc?.verification_status === "rejected"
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

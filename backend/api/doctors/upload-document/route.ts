import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@backend/lib/adminAuth";
import { getErrorMessage } from "@backend/lib/supabase/config";
import type { DoctorAvailability, Json } from "@backend/lib/supabase/database.types";

const MAX_DOC_BYTES = 10 * 1024 * 1024;
const ALLOWED_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
]);

function parseAvailability(avail: DoctorAvailability | Json | null | undefined): DoctorAvailability {
  if (typeof avail === "object" && avail !== null && !Array.isArray(avail)) {
    return { ...(avail as DoctorAvailability) };
  }
  return {};
}

export async function POST(req: NextRequest) {
  try {
    const supabaseAdmin = getSupabaseAdminClient();
    const formData = await req.formData();
    const file = formData.get("file");
    const fallbackUserId = String(formData.get("userId") || "").trim();

    if (!(file instanceof File)) {
      return NextResponse.json(
        { success: false, error: "Please attach a verification document (PDF, JPG, PNG, or WEBP)." },
        { status: 400 }
      );
    }

    if (file.size > MAX_DOC_BYTES) {
      return NextResponse.json(
        { success: false, error: "Document size must be 10 MB or smaller." },
        { status: 400 }
      );
    }

    const mimeType = file.type || "application/octet-stream";
    if (!ALLOWED_TYPES.has(mimeType)) {
      return NextResponse.json(
        { success: false, error: "Only PDF, JPG, PNG, and WEBP verification files are supported." },
        { status: 400 }
      );
    }

    // Resolve authenticated user from Bearer token or verified userId matching doctor_profiles
    let resolvedUserId = "";
    const authHeader = req.headers.get("authorization");
    if (authHeader?.startsWith("Bearer ")) {
      const token = authHeader.slice(7).trim();
      if (token) {
        const { data: userData } = await supabaseAdmin.auth.getUser(token);
        if (userData?.user?.id) {
          resolvedUserId = userData.user.id;
        }
      }
    }

    if (!resolvedUserId && fallbackUserId) {
      const { data: docRow } = await supabaseAdmin
        .from("doctor_profiles")
        .select("user_id")
        .eq("user_id", fallbackUserId)
        .maybeSingle();
      if (docRow?.user_id) {
        resolvedUserId = docRow.user_id;
      }
    }

    if (!resolvedUserId) {
      return NextResponse.json(
        { success: false, error: "Authenticated doctor account is required to upload verification documents." },
        { status: 401 }
      );
    }

    // Ensure private bucket exists
    const { data: existingBuckets } = await supabaseAdmin.storage.listBuckets();
    const hasBucket = (existingBuckets || []).some((b) => b.id === "doctor-documents");
    if (!hasBucket) {
      await supabaseAdmin.storage.createBucket("doctor-documents", {
        public: false,
        fileSizeLimit: MAX_DOC_BYTES,
        allowedMimeTypes: Array.from(ALLOWED_TYPES),
      });
    }

    const safeFileName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const storagePath = `${resolvedUserId}/${Date.now()}-${safeFileName}`;
    const arrayBuffer = await file.arrayBuffer();

    const { error: uploadError } = await supabaseAdmin.storage
      .from("doctor-documents")
      .upload(storagePath, Buffer.from(arrayBuffer), {
        contentType: mimeType,
        upsert: false,
      });

    if (uploadError) {
      return NextResponse.json(
        { success: false, error: `Storage upload failed: ${uploadError.message}` },
        { status: 500 }
      );
    }

    // Merge into doctor_profiles.availability
    const { data: existingProfile } = await supabaseAdmin
      .from("doctor_profiles")
      .select("id, availability")
      .eq("user_id", resolvedUserId)
      .maybeSingle();

    const mergedAvailability: DoctorAvailability = {
      ...parseAvailability(existingProfile?.availability),
      document: file.name,
      documentPath: storagePath,
      documentMime: mimeType,
      documentUploadedAt: new Date().toISOString(),
    };

    if (existingProfile?.id) {
      const { error: updateErr } = await supabaseAdmin
        .from("doctor_profiles")
        .update({ availability: mergedAvailability as Json })
        .eq("id", existingProfile.id);

      if (updateErr) {
        return NextResponse.json(
          { success: false, error: updateErr.message },
          { status: 500 }
        );
      }
    }

    return NextResponse.json({
      success: true,
      document: file.name,
      documentPath: storagePath,
      documentMime: mimeType,
    });
  } catch (err: unknown) {
    console.error("[Doctor Document Upload Error]:", err);
    return NextResponse.json(
      { success: false, error: getErrorMessage(err, "Failed to upload verification document.") },
      { status: 500 }
    );
  }
}

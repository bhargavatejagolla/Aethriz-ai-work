import { NextRequest, NextResponse } from "next/server";
import type { DoctorAvailability, Json } from "@backend/lib/supabase/database.types";
import { requireAuthUser } from "@backend/lib/authGuard";
import { rateLimited } from "@backend/lib/rateLimit";
import { matchesAllowedMagicBytes, stripControlChars } from "@backend/lib/security";

const MAX_DOC_BYTES = 10 * 1024 * 1024;
const ALLOWED_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
]);
const EXT_BY_DOC_MIME: Record<string, string> = {
  "application/pdf": "pdf",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

function parseAvailability(avail: DoctorAvailability | Json | null | undefined): DoctorAvailability {
  if (typeof avail === "object" && avail !== null && !Array.isArray(avail)) {
    return { ...(avail as DoctorAvailability) };
  }
  return {};
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuthUser(req);
    if ("error" in auth) return auth.error;

    const { supabaseAdmin, userId } = auth;
    if (rateLimited(`doc-upload:${userId}`, 10, 10 * 60_000)) {
      return NextResponse.json(
        { success: false, error: "Too many uploads. Please wait a few minutes." },
        { status: 429 }
      );
    }

    const formData = await req.formData();
    const file = formData.get("file");
    const submittedUserId = String(formData.get("userId") || "").trim();

    if (submittedUserId && submittedUserId !== userId) {
      return NextResponse.json(
        { success: false, error: "Forbidden: Cannot upload documents for another clinician." },
        { status: 403 }
      );
    }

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

    const buffer = Buffer.from(await file.arrayBuffer());
    if (!matchesAllowedMagicBytes(buffer, mimeType)) {
      return NextResponse.json(
        { success: false, error: "The uploaded file content does not match a valid PDF, JPG, PNG, or WEBP file." },
        { status: 400 }
      );
    }

    const resolvedUserId = userId;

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

    const ext = EXT_BY_DOC_MIME[mimeType] || "bin";
    const displayDocName = stripControlChars(file.name, 160) || `credential.${ext}`;
    const storagePath = `${resolvedUserId}/${Date.now()}-credential.${ext}`;

    const { error: uploadError } = await supabaseAdmin.storage
      .from("doctor-documents")
      .upload(storagePath, buffer, {
        contentType: mimeType,
        upsert: false,
      });

    if (uploadError) {
      console.error("[Doctor Document Storage Error]:", uploadError.message);
      return NextResponse.json(
        { success: false, error: "Storage upload failed." },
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
      document: displayDocName,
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
        console.error("[Doctor Document DB Update Error]:", updateErr.message);
        return NextResponse.json(
          { success: false, error: "Failed to save uploaded document metadata." },
          { status: 500 }
        );
      }
    }

    return NextResponse.json({
      success: true,
      document: displayDocName,
      documentPath: storagePath,
      documentMime: mimeType,
    });
  } catch (err: unknown) {
    console.error("[Doctor Document Upload Error]:", err);
    return NextResponse.json(
      { success: false, error: "Failed to upload verification document." },
      { status: 500 }
    );
  }
}

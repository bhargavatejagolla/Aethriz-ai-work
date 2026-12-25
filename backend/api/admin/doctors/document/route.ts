import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdminClient, verifyAdminRequest } from "@backend/lib/adminAuth";
import { sanitizeSafeHttpUrl } from "@backend/lib/security";
import type { DoctorAvailability, Json } from "@backend/lib/supabase/database.types";

function parseAvailability(avail: DoctorAvailability | Json | null | undefined): DoctorAvailability {
  if (typeof avail === "object" && avail !== null && !Array.isArray(avail)) {
    return avail as DoctorAvailability;
  }
  return {};
}

export async function GET(req: NextRequest) {
  const admin = verifyAdminRequest(req);
  if (!admin) {
    return NextResponse.json(
      { success: false, error: "Unauthorized. Admin session required." },
      { status: 401 }
    );
  }

  try {
    const doctorId = req.nextUrl.searchParams.get("doctorId")?.trim();
    if (!doctorId) {
      return NextResponse.json(
        { success: false, error: "Missing doctorId query parameter." },
        { status: 400 }
      );
    }

    const supabaseAdmin = getSupabaseAdminClient();
    const { data: doc, error } = await supabaseAdmin
      .from("doctor_profiles")
      .select("id, user_id, name, registration_no, availability")
      .eq("id", doctorId)
      .maybeSingle();

    if (error || !doc) {
      return NextResponse.json(
        { success: false, error: "Doctor profile not found." },
        { status: 404 }
      );
    }

    const avail = parseAvailability(doc.availability);
    const fileName = avail.document || "";
    const documentPath = avail.documentPath || "";
    const mimeType = avail.documentMime || "";
    const directUrl = sanitizeSafeHttpUrl(avail.documentUrl) || "";

    if (!documentPath && !directUrl) {
      return NextResponse.json({
        success: true,
        hasFile: false,
        fileName: fileName || null,
        mimeType: mimeType || null,
        signedUrl: null,
        uploadedAt: avail.documentUploadedAt || null,
        message: fileName
          ? `Doctor recorded "${fileName}", but no binary file is stored in Supabase Storage yet.`
          : "No verification document uploaded by this doctor yet.",
      });
    }

    if (directUrl && !documentPath) {
      return NextResponse.json({
        success: true,
        hasFile: true,
        fileName: fileName || "verification-document",
        mimeType: mimeType || null,
        signedUrl: directUrl,
        uploadedAt: avail.documentUploadedAt || null,
      });
    }

    const { data: signedData, error: signedErr } = await supabaseAdmin.storage
      .from("doctor-documents")
      .createSignedUrl(documentPath, 900);

    if (signedErr || !signedData?.signedUrl) {
      console.error("[Admin Doctor Document Signed URL Error]:", signedErr?.message);
      return NextResponse.json(
        {
          success: false,
          error: "Failed to generate signed document URL.",
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      hasFile: true,
      fileName: fileName || documentPath.split("/").pop() || "verification-document",
      mimeType: mimeType || null,
      signedUrl: signedData.signedUrl,
      uploadedAt: avail.documentUploadedAt || null,
    });
  } catch (err: unknown) {
    console.error("[Admin Doctor Document API Error]:", err);
    return NextResponse.json(
      { success: false, error: "Unable to retrieve verification document." },
      { status: 500 }
    );
  }
}

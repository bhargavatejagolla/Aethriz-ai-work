import { isUploadedImage } from "@backend/lib/fieldChecks";
import { guestLimited } from "@backend/lib/rateLimit";
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@backend/lib/adminAuth";
import {
  isUuid,
  sanitizeMultilineText,

  stripControlChars,
} from "@backend/lib/security";

export async function GET() {
  try {
    const supabaseAdmin = getSupabaseAdminClient();
    const { data: articles, error } = await supabaseAdmin
      .from("articles")
      .select("id, doctor_id, title, content, category, status, cover_image, created_at, updated_at")
      .eq("status", "published")
      .order("created_at", { ascending: false });

    if (error) {
      console.error("[Articles GET DB Error]:", error.message);
      return NextResponse.json({ success: false, error: "Failed to load published articles." }, { status: 500 });
    }

    const docIds = Array.from(
      new Set((articles || []).map((a) => a.doctor_id).filter((id): id is string => typeof id === "string" && isUuid(id)))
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

    const formatted = (articles || []).map((a) => {
      const doc = a.doctor_id ? docMap.get(a.doctor_id) : undefined;
      const words = (a.content || "").trim().split(/\s+/).filter(Boolean).length;
      const readMinutes = Math.max(2, Math.ceil(words / 180));
      return {
        id: a.id,
        doctorId: a.doctor_id,
        title: a.title,
        content: a.content,
        category: a.category || "General health",
        status: a.status,
        coverImage: a.cover_image || null,
        authorName: doc?.name || (a.doctor_id ? "AETHRIZ Clinician" : "Community member"),
        authorSpecialization: doc?.specialization || (a.doctor_id ? "Clinical Specialist" : "Personal story, not medical advice"),
        readTime: `${readMinutes} min`,
        createdAt: a.created_at,
        updatedAt: a.updated_at,
      };
    });

    return NextResponse.json({ success: true, articles: formatted });
  } catch (err: unknown) {
    console.error("[Articles GET Error]:", err);
    return NextResponse.json(
      { success: false, error: "Failed to load published articles." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  if (guestLimited("story", req, 3, 30, 10 * 60_000)) {
    return NextResponse.json({ success: false, error: "Too many submissions. Please try again later." }, { status: 429 });
  }

  try {
    const body = await req.json();
    const title = stripControlChars(body?.title, 200);
    const category = stripControlChars(body?.category || "General health", 80) || "General health";
    const content = sanitizeMultilineText(body?.content, 15000);
    const rawCoverImage = typeof body?.coverImage === "string" ? body.coverImage.trim() : "";
    // An uploaded photo only: a link would make every reader's browser, the admin's included, call that server.
    const coverImage = isUploadedImage(rawCoverImage) ? rawCoverImage : null;

    if (rawCoverImage && !coverImage) {
      return NextResponse.json(
        { success: false, error: "Please upload a PNG, JPG, WEBP or GIF photo under 3 MB." },
        { status: 400 }
      );
    }

    if (title.length < 4 || content.length < 20) {
      return NextResponse.json(
        { success: false, error: "Title (4+ chars) and story content (20+ chars) are required." },
        { status: 400 }
      );
    }

    const supabaseAdmin = getSupabaseAdminClient();
    const { data: created, error } = await supabaseAdmin
      .from("articles")
      .insert({
        doctor_id: null,
        title,
        category,
        content,
        cover_image: coverImage,
        status: "pending",
      })
      .select("id, title, category, status, created_at")
      .single();

    if (error) {
      console.error("[Articles POST DB Error]:", error.message);
      return NextResponse.json(
        { success: false, error: "Failed to submit story for moderation." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      article: created,
    });
  } catch (err: unknown) {
    console.error("[Articles POST Error]:", err);
    return NextResponse.json(
      { success: false, error: "Failed to submit story for moderation." },
      { status: 500 }
    );
  }
}

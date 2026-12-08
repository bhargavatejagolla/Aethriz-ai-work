import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@backend/lib/adminAuth";
import { getErrorMessage } from "@backend/lib/supabase/config";

export async function GET() {
  try {
    const supabaseAdmin = getSupabaseAdminClient();
    const { data: articles, error } = await supabaseAdmin
      .from("articles")
      .select("id, doctor_id, title, content, category, status, cover_image, created_at, updated_at")
      .eq("status", "published")
      .order("created_at", { ascending: false });

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    const docIds = Array.from(
      new Set((articles || []).map((a) => a.doctor_id).filter(Boolean) as string[])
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
        authorName: doc?.name || "AETHRIZ Clinician",
        authorSpecialization: doc?.specialization || "Clinical Specialist",
        readTime: `${readMinutes} min`,
        createdAt: a.created_at,
        updatedAt: a.updated_at,
      };
    });

    return NextResponse.json({ success: true, articles: formatted });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: getErrorMessage(err, "Failed to load published articles.") },
      { status: 500 }
    );
  }
}

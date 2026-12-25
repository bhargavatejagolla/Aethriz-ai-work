import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@backend/lib/adminAuth";
import { rateLimited } from "@backend/lib/rateLimit";
import {
  matchesAllowedMagicBytes,
  sanitizeMultilineText,
  sanitizeSafeHttpUrl,
  stripControlChars,
} from "@backend/lib/security";

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const EXT_BY_IMAGE_MIME: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

async function resolveAuthenticatedDoctor(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";

  if (!token) {
    return { error: "Missing authorization token. Please sign in again.", status: 401 as const };
  }

  const supabaseAdmin = getSupabaseAdminClient();
  const { data: userData, error: userErr } = await supabaseAdmin.auth.getUser(token);

  if (userErr || !userData?.user) {
    return { error: "Invalid or expired session. Please sign in again.", status: 401 as const };
  }

  const authUser = userData.user;
  if (authUser.banned_until && new Date(authUser.banned_until).getTime() > Date.now()) {
    return { error: "This account is currently suspended.", status: 403 as const };
  }

  const userId = authUser.id;
  const [{ data: dbUser }, { data: doctorProfile, error: docErr }] = await Promise.all([
    supabaseAdmin.from("users").select("status").eq("id", userId).maybeSingle(),
    supabaseAdmin
      .from("doctor_profiles")
      .select("id, user_id, name, specialization, verification_status")
      .eq("user_id", userId)
      .maybeSingle(),
  ]);

  if (dbUser?.status === "suspended" || dbUser?.status === "banned") {
    return { error: "This account is currently suspended.", status: 403 as const };
  }

  if (docErr || !doctorProfile) {
    return { error: "Doctor profile not found for this account.", status: 403 as const };
  }

  return { supabaseAdmin, userId, doctorProfile };
}

export async function GET(req: NextRequest) {
  try {
    const auth = await resolveAuthenticatedDoctor(req);
    if ("error" in auth) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }

    const { supabaseAdmin, userId, doctorProfile } = auth;

    const { data: articlesData, error: artErr } = await supabaseAdmin
      .from("articles")
      .select("id, doctor_id, title, content, category, status, cover_image, created_at, updated_at")
      .in("doctor_id", [doctorProfile.id, userId])
      .order("created_at", { ascending: false });

    if (artErr) {
      console.error("[Doctor Articles DB Error]:", artErr.message);
      return NextResponse.json({ success: false, error: "Failed to load doctor articles." }, { status: 500 });
    }

    const articleIds = (articlesData || []).map((a) => a.id);
    const { data: reviewsData } =
      articleIds.length > 0
        ? await supabaseAdmin
            .from("article_reviews")
            .select("article_id, decision, notes, created_at")
            .in("article_id", articleIds)
            .order("created_at", { ascending: false })
        : { data: [] };

    const latestReviewByArticle = new Map<
      string,
      { decision: string | null; notes: string | null; createdAt: string }
    >();
    (reviewsData || []).forEach((rev) => {
      if (!latestReviewByArticle.has(rev.article_id)) {
        latestReviewByArticle.set(rev.article_id, {
          decision: rev.decision,
          notes: rev.notes,
          createdAt: rev.created_at,
        });
      }
    });

    const formattedArticles = (articlesData || []).map((art) => ({
      id: art.id,
      title: art.title,
      content: art.content,
      category: art.category,
      status: art.status,
      coverImage: art.cover_image,
      createdAt: art.created_at,
      updatedAt: art.updated_at,
      authorName: doctorProfile.name,
      authorSpecialization: doctorProfile.specialization,
      review: latestReviewByArticle.get(art.id) || null,
    }));

    return NextResponse.json({
      success: true,
      doctor: {
        id: doctorProfile.id,
        name: doctorProfile.name,
        specialization: doctorProfile.specialization,
        verificationStatus: doctorProfile.verification_status,
      },
      articles: formattedArticles,
    });
  } catch (err: unknown) {
    console.error("[Doctor Articles GET Error]:", err);
    return NextResponse.json(
      { success: false, error: "Failed to load doctor articles." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await resolveAuthenticatedDoctor(req);
    if ("error" in auth) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }

    const { supabaseAdmin, userId, doctorProfile } = auth;

    if (rateLimited(`doctor-articles:${userId}`, 10, 10 * 60_000)) {
      return NextResponse.json(
        { success: false, error: "Too many article submissions. Please try again later." },
        { status: 429 }
      );
    }

    if (doctorProfile.verification_status !== "verified") {
      return NextResponse.json(
        {
          success: false,
          error:
            "Your medical credentials must be approved by an Administrator before you can submit articles.",
        },
        { status: 403 }
      );
    }

    const formData = await req.formData();
    const title = stripControlChars(formData.get("title"), 200);
    const category = stripControlChars(formData.get("category") || "General health", 80) || "General health";
    const content = sanitizeMultilineText(formData.get("content"), 25000);
    const rawCoverImageUrl = String(formData.get("coverImageUrl") || "").trim();
    const imageFile = formData.get("image");

    if (title.length < 5) {
      return NextResponse.json(
        { success: false, error: "Article title must be at least 5 characters." },
        { status: 400 }
      );
    }

    if (content.length < 40) {
      return NextResponse.json(
        { success: false, error: "Article body must be at least 40 characters." },
        { status: 400 }
      );
    }

    let finalCoverImage: string | null = null;
    if (rawCoverImageUrl) {
      const safeUrl = sanitizeSafeHttpUrl(rawCoverImageUrl);
      if (!safeUrl) {
        return NextResponse.json(
          { success: false, error: "Cover image URL must be a valid http(s) link." },
          { status: 400 }
        );
      }
      finalCoverImage = safeUrl;
    }

    if (imageFile instanceof File && imageFile.size > 0) {
      if (imageFile.size > MAX_IMAGE_BYTES) {
        return NextResponse.json(
          { success: false, error: "Cover image must be 10 MB or smaller." },
          { status: 400 }
        );
      }
      if (!ALLOWED_IMAGE_TYPES.has(imageFile.type)) {
        return NextResponse.json(
          { success: false, error: "Only JPG, PNG, and WEBP cover images are supported." },
          { status: 400 }
        );
      }

      const buf = Buffer.from(await imageFile.arrayBuffer());
      if (!matchesAllowedMagicBytes(buf, imageFile.type)) {
        return NextResponse.json(
          { success: false, error: "The uploaded file does not match a valid JPG, PNG, or WEBP image." },
          { status: 400 }
        );
      }

      const { data: buckets } = await supabaseAdmin.storage.listBuckets();
      const hasBucket = (buckets || []).some((b) => b.id === "article-images");
      if (!hasBucket) {
        await supabaseAdmin.storage.createBucket("article-images", {
          public: true,
          fileSizeLimit: MAX_IMAGE_BYTES,
          allowedMimeTypes: Array.from(ALLOWED_IMAGE_TYPES),
        });
      }

      const ext = EXT_BY_IMAGE_MIME[imageFile.type] || "jpg";
      const storagePath = `${userId}/${Date.now()}-cover.${ext}`;

      const { error: uploadErr } = await supabaseAdmin.storage
        .from("article-images")
        .upload(storagePath, buf, {
          contentType: imageFile.type,
          upsert: false,
        });

      if (uploadErr) {
        console.error("[Doctor Articles Upload Error]:", uploadErr.message);
        return NextResponse.json(
          { success: false, error: "Cover image upload failed." },
          { status: 500 }
        );
      }

      const { data: publicUrlData } = supabaseAdmin.storage
        .from("article-images")
        .getPublicUrl(storagePath);
      finalCoverImage = publicUrlData?.publicUrl || null;
    }

    const { data: createdArticle, error: insertErr } = await supabaseAdmin
      .from("articles")
      .insert({
        doctor_id: doctorProfile.id,
        title,
        category: category || "General health",
        content,
        cover_image: finalCoverImage,
        status: "pending",
      })
      .select("id, doctor_id, title, content, category, status, cover_image, created_at")
      .single();

    if (insertErr) {
      console.error("[Doctor Articles Insert Error]:", insertErr.message);
      return NextResponse.json(
        { success: false, error: "Failed to submit article." },
        { status: 500 }
      );
    }

    try {
      await supabaseAdmin.from("audit_logs").insert({
        actor_id: userId,
        actor_role: "doctor",
        action: "article_submitted",
        target_table: "website.articles",
        target_id: createdArticle.id,
        metadata: {
          title,
          category,
          doctorName: doctorProfile.name,
        },
      });
    } catch {
      // Non-fatal
    }

    return NextResponse.json({
      success: true,
      article: {
        id: createdArticle.id,
        title: createdArticle.title,
        content: createdArticle.content,
        category: createdArticle.category,
        status: createdArticle.status,
        coverImage: createdArticle.cover_image,
        createdAt: createdArticle.created_at,
        authorName: doctorProfile.name,
        authorSpecialization: doctorProfile.specialization,
      },
    });
  } catch (err: unknown) {
    console.error("[Doctor Articles POST Error]:", err);
    return NextResponse.json(
      { success: false, error: "Failed to submit article." },
      { status: 500 }
    );
  }
}

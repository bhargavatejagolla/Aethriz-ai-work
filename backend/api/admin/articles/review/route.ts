import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdminClient, verifyAdminRequest } from "@backend/lib/adminAuth";
import { getErrorMessage } from "@backend/lib/supabase/config";

export async function PATCH(req: NextRequest) {
  const admin = verifyAdminRequest(req);
  if (!admin) {
    return NextResponse.json(
      { success: false, error: "Unauthorized. Admin session required." },
      { status: 401 }
    );
  }

  try {
    const body = (await req.json()) as {
      articleId?: unknown;
      action?: unknown;
      notes?: unknown;
      title?: unknown;
      category?: unknown;
      content?: unknown;
    };

    const articleId = typeof body.articleId === "string" ? body.articleId.trim() : "";
    const action = typeof body.action === "string" ? body.action.trim() : "";
    const notes = typeof body.notes === "string" ? body.notes.trim() : "";
    const titleEdit = typeof body.title === "string" ? body.title.trim() : "";
    const categoryEdit = typeof body.category === "string" ? body.category.trim() : "";
    const contentEdit = typeof body.content === "string" ? body.content.trim() : "";

    if (!articleId) {
      return NextResponse.json(
        { success: false, error: "Valid articleId is required." },
        { status: 400 }
      );
    }

    let nextStatus: "published" | "rejected" | "pending";
    if (action === "approve" || action === "publish") {
      nextStatus = "published";
    } else if (action === "reject" || action === "decline") {
      nextStatus = "rejected";
    } else if (action === "pending" || action === "unpublish") {
      nextStatus = "pending";
    } else {
      return NextResponse.json(
        { success: false, error: "Invalid action. Use approve, reject, or pending." },
        { status: 400 }
      );
    }

    const supabaseAdmin = getSupabaseAdminClient();

    const articleUpdatePayload: Record<string, unknown> = {
      status: nextStatus,
      updated_at: new Date().toISOString(),
    };
    if (titleEdit) articleUpdatePayload.title = titleEdit;
    if (categoryEdit) articleUpdatePayload.category = categoryEdit;
    if (contentEdit) articleUpdatePayload.content = contentEdit;

    const { data: updatedArticle, error: updateError } = await supabaseAdmin
      .from("articles")
      .update(articleUpdatePayload)
      .eq("id", articleId)
      .select("id, doctor_id, title, category, content, status, cover_image, created_at, updated_at")
      .single();

    if (updateError) {
      return NextResponse.json(
        { success: false, error: updateError.message },
        { status: 500 }
      );
    }

    // Record review decision in website.article_reviews
    try {
      await supabaseAdmin.from("article_reviews").insert({
        article_id: articleId,
        reviewer_id: null,
        decision: nextStatus,
        notes:
          notes ||
          (nextStatus === "published"
            ? `Approved and published by ${admin.email}`
            : nextStatus === "rejected"
            ? `Declined by ${admin.email}`
            : `Moved back to pending review by ${admin.email}`),
      });
    } catch {
      // Non-fatal if article_reviews is unavailable
    }

    // Record audit log
    try {
      await supabaseAdmin.from("audit_logs").insert({
        actor_id: admin.email,
        actor_role: "admin",
        action: `article_${nextStatus}`,
        target_table: "website.articles",
        target_id: articleId,
        metadata: {
          nextStatus,
          title: updatedArticle?.title || null,
          notes: notes || null,
        },
      });
    } catch {
      // Non-fatal
    }

    return NextResponse.json({
      success: true,
      article: updatedArticle,
      status: nextStatus,
    });
  } catch (err: unknown) {
    console.error("[Admin Review Article API Error]:", err);
    return NextResponse.json(
      { success: false, error: getErrorMessage(err, "Failed to update article review status.") },
      { status: 500 }
    );
  }
}

import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdminClient, verifyAdminRequest } from "@backend/lib/adminAuth";
import { errorMessage } from "@backend/lib/errorMessage";

export async function PATCH(req: NextRequest) {
  const admin = verifyAdminRequest(req);
  if (!admin) {
    return NextResponse.json(
      { error: "Unauthorized. Admin authentication required." },
      { status: 401 }
    );
  }

  try {
    const { articleId, action } = await req.json();

    if (!articleId || (action !== "accept" && action !== "decline")) {
      return NextResponse.json(
        { error: "articleId and action ('accept' or 'decline') are required." },
        { status: 400 }
      );
    }

    const nextStatus = action === "accept" ? "published" : "rejected";
    const supabaseAdmin = getSupabaseAdminClient();

    const { data, error } = await supabaseAdmin
      .from("articles")
      .update({ status: nextStatus })
      .eq("id", articleId)
      .select("id, title, category, status, cover_image, created_at")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      article: data,
      message: `Article ${nextStatus === "published" ? "approved & published" : "rejected"} successfully.`,
    });
  } catch (err) {
    return NextResponse.json(
      { error: errorMessage(err, "Failed to update article status") },
      { status: 500 }
    );
  }
}

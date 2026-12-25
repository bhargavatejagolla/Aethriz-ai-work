import { NextRequest, NextResponse } from "next/server";
import { requireAuthUser } from "@backend/lib/authGuard";
import { rateLimited } from "@backend/lib/rateLimit";
import { matchesAllowedMagicBytes } from "@backend/lib/security";
import type { getSupabaseAdminClient } from "@backend/lib/adminAuth";

type SupabaseAdmin = ReturnType<typeof getSupabaseAdminClient>;

const BUCKET_NAME = "profile-avatars";
const MAX_AVATAR_BYTES = 4 * 1024 * 1024; // 4 MB
const ALLOWED_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

const EXT_BY_MIME: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

async function syncProfileImage(
  supabaseAdmin: SupabaseAdmin,
  userId: string,
  imageUrl: string | null
) {
  const [docRes, profRes, patRes, authRes] = await Promise.all([
    supabaseAdmin
      .from("doctor_profiles")
      .select("id")
      .eq("user_id", userId)
      .maybeSingle(),
    supabaseAdmin
      .from("user_profiles")
      .select("id")
      .eq("user_id", userId)
      .maybeSingle(),
    supabaseAdmin
      .from("patients")
      .select("id")
      .eq("user_id", userId)
      .maybeSingle()
      .then((r) => r, () => ({ data: null })),
    supabaseAdmin.auth.admin.getUserById(userId).catch(() => ({ data: { user: null } })),
  ]);

  const nowIso = new Date().toISOString();
  const updates: PromiseLike<unknown>[] = [];

  if (docRes?.data?.id) {
    updates.push(
      supabaseAdmin
        .from("doctor_profiles")
        .update({ profile_image: imageUrl, updated_at: nowIso })
        .eq("user_id", userId)
    );
  }

  if (profRes?.data?.id) {
    updates.push(
      supabaseAdmin
        .from("user_profiles")
        .update({ profile_image: imageUrl, updated_at: nowIso })
        .eq("user_id", userId)
    );
  } else if (!docRes?.data?.id) {
    updates.push(
      supabaseAdmin
        .from("user_profiles")
        .upsert({ user_id: userId, profile_image: imageUrl, updated_at: nowIso }, { onConflict: "user_id" })
    );
  }

  if (patRes?.data?.id) {
    updates.push(
      supabaseAdmin
        .from("patients")
        .update({ profile_image: imageUrl, updated_at: nowIso })
        .eq("user_id", userId)
        .then(() => {}, () => {})
    );
  }

  const authUser = authRes?.data?.user || null;
  if (authUser) {
    updates.push(
      supabaseAdmin.auth.admin
        .updateUserById(userId, {
          user_metadata: {
            ...(authUser.user_metadata || {}),
            avatar_url: imageUrl,
          },
        })
        .catch(() => {})
    );
  }

  await Promise.all(updates);
}

/** The bucket is public, so a replaced or removed photo has to be deleted, not just unlinked. */
async function removeStoredAvatars(
  supabaseAdmin: ReturnType<typeof import("@backend/lib/adminAuth").getSupabaseAdminClient>,
  userId: string,
  keep?: string
) {
  const bucket = supabaseAdmin.storage.from(BUCKET_NAME);
  const { data: files } = await bucket.list(userId);
  const stale = (files || []).map((f) => `${userId}/${f.name}`).filter((path) => path !== keep);
  if (stale.length === 0) return;
  const { error } = await bucket.remove(stale);
  if (error) throw error;
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuthUser(req);
    if ("error" in auth) return auth.error;

    const { supabaseAdmin, userId } = auth;
    if (rateLimited(`avatar:${userId}`, 15, 10 * 60_000)) {
      return NextResponse.json(
        { success: false, error: "Too many photo uploads. Please wait a few minutes." },
        { status: 429 }
      );
    }

    const formData = await req.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { success: false, error: "Please select an image file (JPG, PNG, or WEBP)." },
        { status: 400 }
      );
    }

    if (file.size > MAX_AVATAR_BYTES) {
      return NextResponse.json(
        { success: false, error: "Profile photo must be 4 MB or smaller." },
        { status: 400 }
      );
    }

    const mimeType = file.type || "";
    if (!ALLOWED_TYPES.has(mimeType)) {
      return NextResponse.json(
        { success: false, error: "Only JPG, PNG, and WEBP images are supported." },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    if (!matchesAllowedMagicBytes(buffer, mimeType)) {
      return NextResponse.json(
        { success: false, error: "The uploaded file does not match a valid JPG, PNG, or WEBP image." },
        { status: 400 }
      );
    }

    // Ensure public avatars bucket exists
    const { data: existingBuckets } = await supabaseAdmin.storage.listBuckets();
    const hasBucket = (existingBuckets || []).some((b) => b.id === BUCKET_NAME);
    if (!hasBucket) {
      await supabaseAdmin.storage.createBucket(BUCKET_NAME, {
        public: true,
        fileSizeLimit: MAX_AVATAR_BYTES,
        allowedMimeTypes: Array.from(ALLOWED_TYPES),
      });
    }

    const ext = EXT_BY_MIME[mimeType] || "jpg";
    const storagePath = `${userId}/avatar-${Date.now()}.${ext}`;

    const { error: uploadError } = await supabaseAdmin.storage
      .from(BUCKET_NAME)
      .upload(storagePath, buffer, {
        contentType: mimeType,
        upsert: true,
      });

    if (uploadError) {
      console.error("[Profile Avatar Storage Error]:", uploadError.message);
      return NextResponse.json(
        { success: false, error: "Failed to upload profile photo." },
        { status: 500 }
      );
    }

    const { data: publicData } = supabaseAdmin.storage.from(BUCKET_NAME).getPublicUrl(storagePath);
    const publicUrl = publicData?.publicUrl || "";

    await syncProfileImage(supabaseAdmin, userId, publicUrl);
    await removeStoredAvatars(supabaseAdmin, userId, storagePath).catch((err) =>
      console.warn("[Profile Avatar] old photo not deleted:", err)
    );

    return NextResponse.json({
      success: true,
      profileImage: publicUrl,
      storagePath,
    });
  } catch (err: unknown) {
    console.error("[Profile Avatar Upload Error]:", err);
    return NextResponse.json(
      { success: false, error: "Failed to upload profile photo." },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const auth = await requireAuthUser(req);
    if ("error" in auth) return auth.error;

    const { supabaseAdmin, userId } = auth;
    await syncProfileImage(supabaseAdmin, userId, null);
    await removeStoredAvatars(supabaseAdmin, userId);

    return NextResponse.json({
      success: true,
      profileImage: null,
    });
  } catch (err: unknown) {
    console.error("[Profile Avatar Delete Error]:", err);
    return NextResponse.json(
      { success: false, error: "Failed to remove profile photo." },
      { status: 500 }
    );
  }
}

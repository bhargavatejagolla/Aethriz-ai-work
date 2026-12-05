import { NextRequest, NextResponse } from "next/server";
import { createServerSideClient, isSupabaseConfigured } from "@backend/lib/supabase/server";

export interface AnatomyProfileResponse {
  authenticated: boolean;
  userId?: string;
  role: "patient" | "doctor" | "admin";
  genderIdentity?: string | null;
  anatomyProfile: "male" | "female" | null;
  ageGroup: "child" | "young" | "adult" | "senior";
  anatomyPreferences: Record<string, unknown>;
}

export async function GET(req: NextRequest) {
  try {
    if (!isSupabaseConfigured) {
      return NextResponse.json<AnatomyProfileResponse>({
        authenticated: false,
        role: "patient",
        anatomyProfile: null,
        ageGroup: "young",
        anatomyPreferences: {},
      });
    }

    const supabase = await createServerSideClient();
    if (!supabase) {
      return NextResponse.json<AnatomyProfileResponse>({
        authenticated: false,
        role: "patient",
        anatomyProfile: null,
        ageGroup: "young",
        anatomyPreferences: {},
      });
    }

    const authHeader = req.headers.get("authorization");
    const bearer = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : undefined;
    const { data: userRes } = bearer
      ? await supabase.auth.getUser(bearer)
      : await supabase.auth.getUser();

    const user = userRes?.user;
    if (!user) {
      return NextResponse.json<AnatomyProfileResponse>({
        authenticated: false,
        role: "patient",
        anatomyProfile: null,
        ageGroup: "young",
        anatomyPreferences: {},
      });
    }

    const meta = user.user_metadata || {};
    const { data: row } = await supabase
      .from("user_anatomy_profiles")
      .select("role, gender_identity, anatomy_profile, age_group, anatomy_preferences")
      .eq("user_id", user.id)
      .maybeSingle();

    const genderStr = String(row?.gender_identity ?? meta.gender_identity ?? meta.gender ?? "").toLowerCase();
    const rawProfile =
      row?.anatomy_profile ??
      meta.anatomy_profile ??
      (genderStr === "female" ? "female" : genderStr === "male" ? "male" : null);
    const anatomyProfile =
      rawProfile === "male" || rawProfile === "female" ? rawProfile : null;
    const rawAgeGroup = row?.age_group ?? meta.age_group ?? "young";
    const ageGroup =
      rawAgeGroup === "child" ||
      rawAgeGroup === "young" ||
      rawAgeGroup === "adult" ||
      rawAgeGroup === "senior"
        ? rawAgeGroup
        : "young";
    const rawRole = row?.role ?? meta.role ?? "patient";
    const role = rawRole === "doctor" || rawRole === "admin" ? rawRole : "patient";

    return NextResponse.json<AnatomyProfileResponse>({
      authenticated: true,
      userId: user.id,
      role,
      genderIdentity: row?.gender_identity ?? meta.gender_identity ?? null,
      anatomyProfile,
      ageGroup,
      anatomyPreferences: (row?.anatomy_preferences as Record<string, unknown>) || {},
    });
  } catch {
    return NextResponse.json<AnatomyProfileResponse>({
      authenticated: false,
      role: "patient",
      anatomyProfile: null,
      ageGroup: "young",
      anatomyPreferences: {},
    });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    if (!isSupabaseConfigured) {
      return NextResponse.json({ ok: false, error: "Supabase not configured." }, { status: 503 });
    }

    const supabase = await createServerSideClient();
    if (!supabase) {
      return NextResponse.json({ ok: false, error: "Supabase client unavailable." }, { status: 503 });
    }

    const authHeader = req.headers.get("authorization");
    const bearer = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : undefined;
    const { data: userRes } = bearer
      ? await supabase.auth.getUser(bearer)
      : await supabase.auth.getUser();

    const user = userRes?.user;
    if (!user) {
      return NextResponse.json({ ok: false, error: "Authentication required." }, { status: 401 });
    }

    const body = await req.json();
    const anatomyProfile =
      body?.anatomyProfile === "male" || body?.anatomyProfile === "female"
        ? body.anatomyProfile
        : undefined;
    const ageGroup =
      body?.ageGroup === "child" ||
      body?.ageGroup === "young" ||
      body?.ageGroup === "adult" ||
      body?.ageGroup === "senior"
        ? body.ageGroup
        : undefined;
    const genderIdentity =
      typeof body?.genderIdentity === "string" ? body.genderIdentity.slice(0, 64) : undefined;
    const anatomyPreferences =
      body?.anatomyPreferences && typeof body.anatomyPreferences === "object"
        ? body.anatomyPreferences
        : undefined;

    const meta = user.user_metadata || {};
    const role = meta.role === "doctor" || meta.role === "admin" ? meta.role : "patient";

    // Persist in user_anatomy_profiles (when migration is applied) and Auth user_metadata
    await supabase
      .from("user_anatomy_profiles")
      .upsert(
        {
          user_id: user.id,
          role,
          ...(anatomyProfile ? { anatomy_profile: anatomyProfile } : {}),
          ...(ageGroup ? { age_group: ageGroup } : {}),
          ...(genderIdentity !== undefined ? { gender_identity: genderIdentity } : {}),
          ...(anatomyPreferences ? { anatomy_preferences: anatomyPreferences } : {}),
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" }
      );

    await supabase.auth.updateUser({
      data: {
        ...(anatomyProfile ? { anatomy_profile: anatomyProfile } : {}),
        ...(ageGroup ? { age_group: ageGroup } : {}),
        ...(genderIdentity !== undefined ? { gender_identity: genderIdentity } : {}),
      },
    });

    return NextResponse.json({
      ok: true,
      userId: user.id,
      anatomyProfile: anatomyProfile ?? meta.anatomy_profile ?? null,
      ageGroup: ageGroup ?? meta.age_group ?? "young",
    });
  } catch {
    return NextResponse.json({ ok: false, error: "Failed to update anatomy profile." }, { status: 500 });
  }
}

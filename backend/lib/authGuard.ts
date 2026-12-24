import { NextRequest, NextResponse } from "next/server";
import type { User } from "@supabase/supabase-js";
import { getSupabaseAdminClient } from "@backend/lib/adminAuth";
import { createServerSideClient } from "@backend/lib/supabase/server";

export type SupabaseAdminClient = ReturnType<typeof getSupabaseAdminClient>;

export interface AuthenticatedContext {
  user: User;
  userId: string;
  supabaseAdmin: SupabaseAdminClient;
}

export interface DoctorProfileSummary {
  id: string;
  user_id: string;
  name: string;
  specialization: string;
  registration_no: string | null;
  verification_status: string | null;
}

/**
 * Extracts a Bearer JWT from the Authorization header.
 */
export function extractBearerToken(req: NextRequest): string {
  const authHeader = req.headers.get("authorization") || "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : "";
}

/** True when an administrator has suspended the account. */
async function isSuspended(supabaseAdmin: SupabaseAdminClient, userId: string): Promise<boolean> {
  const { data } = await supabaseAdmin.from("users").select("status").eq("id", userId).maybeSingle();
  return ["suspended", "banned", "blocked", "inactive"].includes(String(data?.status ?? "").toLowerCase());
}

const suspended = () => ({
  error: NextResponse.json({ success: false, error: "This account is suspended." }, { status: 403 }),
});

/**
 * Verifies the caller's Supabase Auth JWT (from Authorization: Bearer header
 * or SSR Supabase cookie session). Fails closed with HTTP 401 when missing or invalid.
 */
export async function requireAuthUser(
  req: NextRequest
): Promise<AuthenticatedContext | { error: NextResponse }> {
  const supabaseAdmin = getSupabaseAdminClient();
  const token = extractBearerToken(req);

  if (token) {
    try {
      const { data, error } = await supabaseAdmin.auth.getUser(token);
      if (!error && data?.user) {
        if (await isSuspended(supabaseAdmin, data.user.id)) return suspended();
        return {
          user: data.user,
          userId: data.user.id,
          supabaseAdmin,
        };
      }
    } catch {
      // Fall through to cookie / 401
    }
    return {
      error: NextResponse.json(
        { success: false, error: "Invalid or expired authentication session." },
        { status: 401 }
      ),
    };
  }

  // Fallback to Supabase SSR cookies when present
  try {
    const serverClient = await createServerSideClient();
    if (serverClient) {
      const { data, error } = await serverClient.auth.getUser();
      if (!error && data?.user) {
        if (await isSuspended(supabaseAdmin, data.user.id)) return suspended();
        return {
          user: data.user,
          userId: data.user.id,
          supabaseAdmin,
        };
      }
    }
  } catch {
    // Ignore cookie errors and return 401 below
  }

  return {
    error: NextResponse.json(
      { success: false, error: "Authentication required. Please sign in." },
      { status: 401 }
    ),
  };
}

/**
 * Optional auth helper for routes that serve public anonymized data to guests
 * and richer owned data to authenticated callers. Never trusts query/body IDs.
 */
export async function resolveOptionalAuthUser(
  req: NextRequest
): Promise<AuthenticatedContext | null> {
  const token = extractBearerToken(req);
  const supabaseAdmin = getSupabaseAdminClient();

  if (token) {
    try {
      const { data, error } = await supabaseAdmin.auth.getUser(token);
      if (!error && data?.user) {
        return {
          user: data.user,
          userId: data.user.id,
          supabaseAdmin,
        };
      }
    } catch {
      return null;
    }
    return null;
  }

  try {
    const serverClient = await createServerSideClient();
    if (serverClient) {
      const { data, error } = await serverClient.auth.getUser();
      if (!error && data?.user) {
        return {
          user: data.user,
          userId: data.user.id,
          supabaseAdmin,
        };
      }
    }
  } catch {
    // ignore
  }

  return null;
}

/**
 * Loads the doctor_profiles row owned by a given auth user ID.
 */
export async function getDoctorProfileByUserId(
  supabaseAdmin: SupabaseAdminClient,
  userId: string
): Promise<DoctorProfileSummary | null> {
  const { data } = await supabaseAdmin
    .from("doctor_profiles")
    .select("id, user_id, name, specialization, registration_no, verification_status")
    .eq("user_id", userId)
    .maybeSingle();

  return (data as DoctorProfileSummary | null) || null;
}

/**
 * Verifies the caller is authenticated AND holds a doctor_profiles record.
 * When `verifiedOnly` is true, requires `verification_status === "verified"`.
 */
export async function requireDoctor(
  req: NextRequest,
  options?: { verifiedOnly?: boolean }
): Promise<
  | (AuthenticatedContext & { doctorProfile: DoctorProfileSummary })
  | { error: NextResponse }
> {
  const auth = await requireAuthUser(req);
  if ("error" in auth) return auth;

  const doctorProfile = await getDoctorProfileByUserId(
    auth.supabaseAdmin,
    auth.userId
  );

  if (!doctorProfile) {
    return {
      error: NextResponse.json(
        { success: false, error: "Doctor profile required for this resource." },
        { status: 403 }
      ),
    };
  }

  if (options?.verifiedOnly && doctorProfile.verification_status !== "verified") {
    return {
      error: NextResponse.json(
        {
          success: false,
          error:
            "Verified clinician approval is required to access clinical patient data.",
        },
        { status: 403 }
      ),
    };
  }

  return {
    ...auth,
    doctorProfile,
  };
}

/**
 * Checks whether a doctor has an active or completed consultation relationship
 * with the specified patient user ID.
 */
export async function doctorHasPatientRelationship(
  supabaseAdmin: SupabaseAdminClient,
  doctorIds: string[],
  patientUserId: string
): Promise<boolean> {
  const cleanDoctorIds = doctorIds.filter(Boolean);
  if (cleanDoctorIds.length === 0 || !patientUserId) return false;

  const { data } = await supabaseAdmin
    .from("appointments")
    .select("id")
    .eq("patient_id", patientUserId)
    .in("doctor_id", cleanDoctorIds)
    .neq("status", "cancelled")
    .limit(1);

  return Boolean(data && data.length > 0);
}

import { applyAccountLanguage, currentChoice } from "@/lib/languageAccount";
import { getSupabaseClient, invokeEdgeFunction } from "./supabase/client";
import { isSuspendedStatus, setSuspendedNotice } from "@/lib/accountStatus";

export type UserRole = "patient" | "doctor" | "admin" | "nurse";

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role: UserRole;
  avatar?: string;
  specialty?: string;
  medicalRegNo?: string;
  hospital?: string;
  experience?: string;
  qualification?: string;
  bio?: string;
  diet?: string;
  goals?: string[];
  language?: string;
  dob?: string;
  gender?: string;
  anatomyProfile?: "male" | "female";
  ageGroup?: "child" | "young" | "adult" | "senior";
  emailVerified?: boolean;
}

export interface ClientCreditStatus {
  userId: string;
  availableCredits: number;
  totalCredits: number;
  usedCredits: number;
  accountType: "free" | "paid";
  trialGranted: boolean;
  trialStatus: string;
  subscription: {
    id: string;
    planId: string;
    planName: string;
    status: string;
    startDate: string;
    endDate: string;
    nextRenewalDate: string | null;
    monthlyCreditLimit: number;
  } | null;
}

export function parseAethrizEmailIdentity(email: string): {
  role: "patient" | "doctor" | "admin";
  displayName: string;
  redirect: string;
} {
  const clean = email.trim().toLowerCase();
  const [localPart = ""] = clean.split("@");
  const segments = localPart.split(".").filter(Boolean);
  const lastSeg = segments[segments.length - 1] || "";

  let role: "patient" | "doctor" | "admin" = "patient";
  if (lastSeg === "doctor" || localPart === "doctor" || localPart.startsWith("dr.")) {
    role = "doctor";
  } else if (lastSeg === "admin" || localPart === "admin") {
    role = "admin";
  } else if (lastSeg === "patient" || localPart === "patient") {
    role = "patient";
  }

  const nameParts =
    segments.length > 1 && ["patient", "doctor", "admin"].includes(lastSeg)
      ? segments.slice(0, -1)
      : segments;
  const formattedBase =
    nameParts
      .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
      .join(" ") || (role === "doctor" ? "Clinician" : role === "admin" ? "Admin" : "Member");

  const displayName =
    role === "doctor" && !/^Dr\.?\s/i.test(formattedBase)
      ? `Dr. ${formattedBase}`
      : formattedBase;

  const redirect =
    role === "doctor" ? "/doctor-portal" : role === "admin" ? "/admin" : "/dashboard";

  return { role, displayName, redirect };
}

export function getRoleHomePath(role?: UserRole | null): string {
  switch (role) {
    case "admin":
      return "/admin";
    case "doctor":
      return "/doctor-portal";
    case "patient":
      return "/dashboard";
    default:
      return "/";
  }
}

export function getSession(): UserProfile | null {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem("aethriz_session");
  if (!raw) return null;
  try {
    return JSON.parse(raw) as UserProfile;
  } catch {
    return null;
  }
}

export async function getAuthHeaders(
  extra?: Record<string, string>
): Promise<Record<string, string>> {
  const headers: Record<string, string> = { ...(extra || {}) };
  try {
    const sb = getSupabaseClient();
    if (sb) {
      const { data } = await sb.auth.getSession();
      const token = data?.session?.access_token;
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    }
  } catch {
    // ignore storage/session read error
  }
  return headers;
}

export function saveSession(user: UserProfile) {
  if (typeof window === "undefined") return;
  const serialized = JSON.stringify(user);
  if (localStorage.getItem("aethriz_session") === serialized) {
    return;
  }
  localStorage.setItem("aethriz_session", serialized);
  recentSession = null;
  window.dispatchEvent(new Event("aethriz-session-change"));
}

export function clearSession() {
  if (typeof window === "undefined") return;
  pendingSession = null;
  recentSession = null;
  const hadSession =
    localStorage.getItem("aethriz_session") !== null || localStorage.getItem("aethriz_auth_user") !== null;
  localStorage.removeItem("aethriz_session");
  localStorage.removeItem("aethriz_auth_user");
  localStorage.removeItem("aethriz_personal_suggestion");
  localStorage.removeItem("aethriz_latest_health_report");
  localStorage.removeItem("aethriz_patient_bookings");
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (
        k &&
        (k.startsWith("aethriz_personal_suggestion_") ||
          k.startsWith("aethriz_latest_health_report_") ||
          k.startsWith("aethriz_patient_bookings_"))
      ) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore
  }
  // AuthRouteGuard re-verifies on this event and clears again when signed out, so firing it
  // with nothing to clear would loop forever and freeze the tab.
  if (hadSession) window.dispatchEvent(new Event("aethriz-session-change"));
}

export async function logoutSession(): Promise<void> {
  clearSession();
  const supabase = getSupabaseClient();
  if (supabase) {
    await supabase.auth.signOut().catch(() => {});
  }
  if (typeof window !== "undefined") {
    await fetch("/api/auth/admin-login", { method: "DELETE" }).catch(() => {});
  }
}

interface CurrentSession {
  user: UserProfile | null;
  credits: ClientCreditStatus | null;
  /** The account is suspended and has just been signed out. */
  suspended?: boolean;
}

/** The request in progress, if any. Tied to its access token so a new sign-in never receives an older answer. */
let pendingSession: { token: string; includeCredits: boolean; request: Promise<CurrentSession> } | null = null;
/** The last finished answer, only for callers that accept one a few seconds old. */
let recentSession: { token: string; hasCredits: boolean; at: number; result: CurrentSession } | null = null;

/**
 * Loads the signed-in user from the server. The route guard, navbar and page all ask for this while a page
 * opens, so callers that overlap share one request. A finished answer is reused only when the caller
 * passes `maxAgeMs`; that is for display, never for access checks.
 */
export async function fetchCurrentSession({
  maxAgeMs = 0,
  includeCredits = false,
}: { maxAgeMs?: number; includeCredits?: boolean } = {}): Promise<CurrentSession> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { user: getSession(), credits: null };
  }

  const token = await supabase.auth
    .getSession()
    .then(({ data }) => data.session?.access_token)
    .catch(() => undefined);
  if (!token) return { user: null, credits: null };
  if (
    pendingSession?.token === token &&
    (!includeCredits || pendingSession.includeCredits)
  ) {
    return pendingSession.request;
  }
  if (
    recentSession?.token === token &&
    (!includeCredits || recentSession.hasCredits) &&
    Date.now() - recentSession.at < maxAgeMs
  ) {
    return recentSession.result;
  }

  const request = loadCurrentSession(supabase, token, { includeCredits })
    .then((result) => {
      if (result.user && pendingSession?.request === request) {
        recentSession = { token, hasCredits: includeCredits, at: Date.now(), result };
      }
      return result;
    })
    .finally(() => {
      if (pendingSession?.request === request) pendingSession = null;
    });
  pendingSession = { token, includeCredits, request };
  return request;
}

async function loadCurrentSession(
  supabase: NonNullable<ReturnType<typeof getSupabaseClient>>,
  accessToken: string,
  options: { includeCredits: boolean }
): Promise<CurrentSession> {

  try {
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();
    // A dropped connection says nothing about whether the sign-in is still good: keep the current session.
    if (userError && (userError.name === "AuthRetryableFetchError" || (userError.status ?? 0) >= 500)) {
      // Never for admin: that access is proven only by the server's cookie.
      const cached = getSession();
      return { user: cached?.role === "admin" ? null : cached, credits: null };
    }
    if (!user) {
      return { user: null, credits: null };
    }

    const meta = user.user_metadata || {};

    // Check role from website.users + doctor_profiles / patient API so doctor and patient fields load accurately
    const [{ data: dbUserRow }, docApiRes] = await Promise.all([
      supabase.from("users").select("role, email, status").eq("id", user.id).maybeSingle(),
      fetch(`/api/doctor/profile?userId=${encodeURIComponent(user.id)}`, {
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
        cache: "no-store",
      })
        .then((r) => r.json().catch(() => null))
        .catch(() => null),
    ]);

    // The server refuses a suspended account everything, so staying signed in only shows broken pages.
    if (isSuspendedStatus(dbUserRow?.status)) {
      setSuspendedNotice(true);
      await supabase.auth.signOut().catch(() => {});
      clearSession();
      return { user: null, credits: null, suspended: true };
    }

    const isDoctor =
      dbUserRow?.role === "doctor" ||
      Boolean(docApiRes?.found && docApiRes?.doctor) ||
      meta.role === "doctor";

    if (isDoctor) {
      const doc = docApiRes?.doctor;
      const mappedDoctor: UserProfile = {
        id: user.id,
        name: doc?.name || (meta.full_name as string) || (meta.name as string) || user.email || "Doctor",
        email: doc?.email || dbUserRow?.email || user.email || "",
        phone: doc?.phone || user.phone || (meta.phone as string) || undefined,
        role: "doctor",
        avatar: doc?.profileImage || (meta.avatar_url as string) || undefined,
        specialty: doc?.specialization || (meta.specialty as string) || undefined,
        medicalRegNo: doc?.registrationNo || (meta.medicalRegNo as string) || undefined,
        hospital: doc?.hospital || (meta.hospital as string) || undefined,
        experience: doc?.experienceLabel || (meta.experience as string) || undefined,
        qualification: doc?.qualification || (meta.qualification as string) || undefined,
        bio: doc?.bio || undefined,
        language:
          Array.isArray(doc?.languages) && doc.languages.length > 0
            ? doc.languages.join(", ")
            : (meta.preferred_language as string) || "en",
        emailVerified: Boolean(user.email_confirmed_at),
      };
      saveSession(mappedDoctor);
      return { user: mappedDoctor, credits: null };
    }

    const languageChoice = currentChoice();
    const creditsPromise: Promise<ClientCreditStatus | null> = options.includeCredits
      ? invokeEdgeFunction<{ credits?: ClientCreditStatus }>("check-user-credits", { method: "GET" })
          .then((res) => (res.ok ? res.data?.credits || null : null))
          .catch(() => null)
      : Promise.resolve(null);

    const [patientApiRes, credits] = await Promise.all([
      fetch(`/api/patient/data?userId=${encodeURIComponent(user.id)}`, {
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
        cache: "no-store",
      })
        .then((r) => r.json().catch(() => null))
        .catch(() => null),
      creditsPromise,
    ]);

    const pProf = patientApiRes?.profile;
    const pHealth = patientApiRes?.health;
    const resolvedGender =
      pProf?.gender || (meta.gender_identity as string) || (meta.gender as string) || undefined;
    const resolvedProfile =
      meta.anatomy_profile === "female" || meta.anatomy_profile === "male"
        ? meta.anatomy_profile
        : resolvedGender?.toLowerCase() === "female"
        ? "female"
        : resolvedGender?.toLowerCase() === "male"
        ? "male"
        : undefined;

    const resolvedRole: UserRole =
      dbUserRow?.role === "admin" || meta.role === "admin" ? "admin" : "patient";

    const mappedUser: UserProfile = {
      id: user.id,
      name: pProf?.name || meta.full_name || meta.name || user.email || "User",
      email: pProf?.email || user.email || "",
      phone: pProf?.phone || user.phone || undefined,
      role: resolvedRole,
      avatar: pProf?.profileImage || (meta.avatar_url as string) || undefined,
      diet: pHealth?.diet || (meta.diet as string) || undefined,
      goals: Array.isArray(pHealth?.goals)
        ? pHealth.goals
        : Array.isArray(meta.goals)
        ? meta.goals
        : [],
      language: pHealth?.language || (meta.preferred_language as string) || "en",
      dob: pProf?.dob || (meta.dob as string) || undefined,
      gender: resolvedGender,
      anatomyProfile: resolvedProfile,
      ageGroup: meta.age_group,
      emailVerified: Boolean(user.email_confirmed_at),
    };
    saveSession(mappedUser);
    // Only when the profile really answered: a failed request says nothing about the preference.
    if (resolvedRole === "patient" && patientApiRes?.success) {
      applyAccountLanguage(user.id, pHealth?.languageIsSet ? pHealth.language : null, languageChoice);
    }

    return {
      user: mappedUser,
      credits,
    };
  } catch {
    return { user: null, credits: null };
  }
}

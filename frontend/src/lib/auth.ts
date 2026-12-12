import { getSupabaseClient, invokeEdgeFunction } from "./supabase/client";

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

export const MOCK_USERS: Record<string, { user: UserProfile; password: string; redirect: string }> = {
  "patient@aethriz.com": {
    user: {
      id: "usr-pat-01",
      name: "Priyadarshini Rao",
      email: "patient@aethriz.com",
      phone: "+91 98765 43210",
      role: "patient",
      diet: "Vegetarian",
      goals: ["Blood sugar", "Heart health"],
      language: "en",
      gender: "Female",
      anatomyProfile: "female",
      ageGroup: "young",
    },
    password: "patient123",
    redirect: "/dashboard",
  },
  "doctor@aethriz.com": {
    user: {
      id: "doc-ananya-01",
      name: "Dr. Ananya Rao",
      email: "doctor@aethriz.com",
      phone: "+91 98111 22334",
      role: "doctor",
      specialty: "Endocrinology & Metabolic Health",
      language: "en",
      gender: "Female",
      anatomyProfile: "female",
      ageGroup: "adult",
    },
    password: "doctor123",
    redirect: "/doctor-portal",
  },
  "admin@aethriz.com": {
    user: {
      id: "adm-aeth-01",
      name: "AETHRIZ Clinical Operations",
      email: "admin@aethriz.com",
      phone: "+91 99000 11223",
      role: "admin",
      language: "en",
      gender: "Male",
      anatomyProfile: "male",
      ageGroup: "young",
    },
    password: "admin123",
    redirect: "/admin",
  },
};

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
  } else if (lastSeg === "admin" || localPart === "admin" || clean === "aethriz.ai@gmail.com") {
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

export function saveSession(user: UserProfile) {
  if (typeof window === "undefined") return;
  localStorage.setItem("aethriz_session", JSON.stringify(user));
  window.dispatchEvent(new Event("aethriz-session-change"));
}

export function clearSession() {
  if (typeof window === "undefined") return;
  localStorage.removeItem("aethriz_session");
  localStorage.removeItem("aethriz_auth_user");
  window.dispatchEvent(new Event("aethriz-session-change"));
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

export async function fetchCurrentSession(): Promise<{
  user: UserProfile | null;
  credits: ClientCreditStatus | null;
}> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { user: getSession(), credits: null };
  }

  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return { user: null, credits: null };
    }

    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData?.session?.access_token;

    const meta = user.user_metadata || {};

    // Check role from website.users + doctor_profiles / patient API so doctor and patient fields load accurately
    const [{ data: dbUserRow }, docApiRes] = await Promise.all([
      supabase.from("users").select("role, email").eq("id", user.id).maybeSingle(),
      fetch(`/api/doctor/profile?userId=${encodeURIComponent(user.id)}`, {
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
        cache: "no-store",
      })
        .then((r) => r.json().catch(() => null))
        .catch(() => null),
    ]);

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

    const patientApiRes = await fetch(`/api/patient/data?userId=${encodeURIComponent(user.id)}`, {
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
      cache: "no-store",
    })
      .then((r) => r.json().catch(() => null))
      .catch(() => null);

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

    const creditsRes = await invokeEdgeFunction<{
      credits?: ClientCreditStatus;
    }>("check-user-credits", { method: "GET" });

    return {
      user: mappedUser,
      credits: creditsRes.data?.credits || null,
    };
  } catch {
    return { user: null, credits: null };
  }
}

export function isDemoSession(user: UserProfile | null | undefined): boolean {
  if (!user?.email) return false;
  return Boolean(MOCK_USERS[user.email.trim().toLowerCase()]);
}

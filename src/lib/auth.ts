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
}

export function clearSession() {
  if (typeof window === "undefined") return;
  localStorage.removeItem("aethriz_session");
}

export async function logoutSession(): Promise<void> {
  clearSession();
  const supabase = getSupabaseClient();
  if (supabase) {
    await supabase.auth.signOut().catch(() => {});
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

    const { data: profile } = await supabase
      .from("user_profiles")
      .select("*")
      .eq("id", user.id)
      .maybeSingle();

    const meta = user.user_metadata || {};
    const metaGender = (meta.gender_identity as string) || (meta.gender as string) || undefined;
    const metaProfile =
      meta.anatomy_profile === "female" || meta.anatomy_profile === "male"
        ? meta.anatomy_profile
        : metaGender?.toLowerCase() === "female"
        ? "female"
        : metaGender?.toLowerCase() === "male"
        ? "male"
        : undefined;

    const mappedUser: UserProfile = {
      id: user.id,
      name: profile?.full_name || meta.full_name || user.email || "User",
      email: user.email || "",
      phone: profile?.phone || user.phone || undefined,
      role: (profile?.role as UserRole) || (meta.role as UserRole) || "patient",
      diet: profile?.diet || (meta.diet as string) || undefined,
      goals: Array.isArray(profile?.goals) ? profile.goals : Array.isArray(meta.goals) ? meta.goals : [],
      language: profile?.preferred_language || (meta.preferred_language as string) || "en",
      dob: (meta.dob as string) || undefined,
      gender: metaGender,
      anatomyProfile: metaProfile,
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

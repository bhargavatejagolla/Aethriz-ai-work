import { createClient } from "@supabase/supabase-js";
import {
  WEBSITE_DB_SCHEMA,
  getSupabasePublishableKey,
  getSupabaseUrl,
} from "@backend/lib/supabase/config";

const supabaseUrl = getSupabaseUrl();
const supabasePublishableKey = getSupabasePublishableKey();

const globalForSupabase = globalThis as unknown as {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  __aethrizSupabaseClient?: ReturnType<typeof createClient<any, typeof WEBSITE_DB_SCHEMA>>;
};

export const supabase =
  globalForSupabase.__aethrizSupabaseClient ??
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  createClient<any, typeof WEBSITE_DB_SCHEMA>(
    supabaseUrl,
    supabasePublishableKey,
    {
      db: { schema: WEBSITE_DB_SCHEMA },
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    }
  );

if (typeof window !== "undefined") {
  globalForSupabase.__aethrizSupabaseClient = supabase;
}

/**
 * Standard E.164 phone number formatting
 * Converts:
 *  - '8956639598' -> '+918956639598'
 *  - '+918956639598' -> '+918956639598'
 *  - '+91 89566 39598' -> '+918956639598'
 *  - '08956639598' -> '+918956639598'
 *  - '918956639598' -> '+918956639598'
 */
export function formatToE164(phone: string): string {
  if (!phone) return "";
  let cleaned = phone.trim().replace(/[^\d+]/g, "");

  // If starts with 0 and followed by 10 digits (e.g. 08956639598), strip leading 0
  if (cleaned.startsWith("0") && cleaned.length === 11) {
    cleaned = cleaned.slice(1);
  }

  // If already starts with +
  if (cleaned.startsWith("+")) {
    return cleaned;
  }

  // If starts with 91 and has 12 digits (e.g. 918956639598)
  if (cleaned.startsWith("91") && cleaned.length === 12) {
    return `+${cleaned}`;
  }

  // If standard 10-digit Indian number (e.g. 8956639598)
  if (cleaned.length === 10) {
    return `+91${cleaned}`;
  }

  return `+${cleaned}`;
}

const devOtpFallbackPhones = new Set<string>();

function isUnsupportedPhoneProviderError(err: unknown): boolean {
  const errObj = typeof err === "object" && err !== null ? (err as { message?: unknown; code?: unknown }) : {};
  const msg = String(errObj.message || "").toLowerCase();
  const code = String(errObj.code || "").toLowerCase();
  return (
    msg.includes("unsupported phone provider") ||
    msg.includes("phone signups are disabled") ||
    code === "phone_provider_disabled" ||
    code === "sms_send_failed"
  );
}

/**
 * Send SMS OTP via Supabase Auth signInWithOtp.
 * In development, automatically falls back to `/api/auth/dev-otp` if the shared
 * Supabase project does not have an SMS provider configured.
 */
export async function sendPhoneOtp(
  phone: string,
  metadata?: Record<string, unknown>
) {
  const formattedPhone = formatToE164(phone);

  if (!formattedPhone) {
    return {
      success: false,
      formattedPhone: "",
      error: "Phone number is required",
    };
  }

  try {
    console.log(`[Supabase Auth] Requesting OTP for phone: ${formattedPhone}`);
    const { data, error } = await supabase.auth.signInWithOtp({
      phone: formattedPhone,
      options: metadata
        ? {
            data: metadata,
          }
        : undefined,
    });

    if (error) {
      // Development fallback when shared Supabase project has Phone provider disabled
      if (
        process.env.NODE_ENV !== "production" &&
        isUnsupportedPhoneProviderError(error)
      ) {
        try {
          const devRes = await fetch("/api/auth/dev-otp", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "send",
              phone: formattedPhone,
              metadata,
            }),
          });
          const devJson = await devRes.json();
          if (devRes.ok && devJson.success) {
            devOtpFallbackPhones.add(formattedPhone);
            if (devJson.devOtp) {
              console.info(`[DEV OTP] Verification code for ${formattedPhone}: ${devJson.devOtp}`);
            }
            return {
              success: true,
              formattedPhone,
              message: devJson.message || `Development OTP sent for ${formattedPhone}`,
            };
          }
        } catch {
          // Fall through to standard error message
        }
      }

      console.warn(`[Supabase Auth] signInWithOtp error:`, error);
      let friendlyError = error.message;
      if (
        error.message?.includes("does not exist") ||
        (error as { code?: string }).code === "sms_send_failed"
      ) {
        friendlyError = `Unable to send verification SMS to ${formattedPhone}. Please try again shortly.`;
      }
      return {
        success: false,
        formattedPhone,
        error: friendlyError,
      };
    }

    devOtpFallbackPhones.delete(formattedPhone);
    console.log(`[Supabase Auth] OTP request succeeded for: ${formattedPhone}`);

    // Development only: Trigger terminal logging for Postgres hook
    if (process.env.NODE_ENV !== "production") {
      try {
        await fetch("/api/auth/log-dev-otp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ phone: formattedPhone }),
        });
      } catch {
        // Dev logging helper, ignore error
      }
    }

    return {
      success: true,
      formattedPhone,
      data,
      message: `Verification code sent to ${formattedPhone}`,
    };
  } catch (err: unknown) {
    console.error(`[Supabase Auth] signInWithOtp exception:`, err);
    return {
      success: false,
      formattedPhone,
      error: err instanceof Error ? err.message : "Network error while requesting OTP",
    };
  }
}

/**
 * Verify SMS OTP via Supabase Auth verifyOtp (or dev fallback when active).
 */
export async function verifyPhoneOtp(
  phone: string,
  token: string,
  metadata?: Record<string, unknown>
) {
  const formattedPhone = formatToE164(phone);
  const cleanToken = token.trim();

  if (!formattedPhone) {
    return {
      success: false,
      formattedPhone: "",
      error: "Phone number is required",
    };
  }

  if (!cleanToken) {
    return {
      success: false,
      formattedPhone,
      error: "Verification code is required",
    };
  }

  try {
    if (
      process.env.NODE_ENV !== "production" &&
      devOtpFallbackPhones.has(formattedPhone)
    ) {
      const devRes = await fetch("/api/auth/dev-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "verify",
          phone: formattedPhone,
          token: cleanToken,
          ...(metadata ? { metadata } : {}),
        }),
      });
      const devJson = await devRes.json();
      if (!devRes.ok || !devJson.success) {
        return {
          success: false,
          formattedPhone,
          error: devJson.error || "Invalid or expired verification code",
        };
      }
      devOtpFallbackPhones.delete(formattedPhone);

      let verifiedSession = null;
      let verifiedUser = devJson.user;
      if (devJson.tokenHash) {
        const { data: linkSession } = await supabase.auth
          .verifyOtp({ token_hash: devJson.tokenHash, type: "magiclink" })
          .catch(() => ({ data: null }));
        if (linkSession?.session) {
          verifiedSession = linkSession.session;
          verifiedUser = linkSession.user || verifiedUser;
        }
      }

      return {
        success: true,
        formattedPhone,
        user: verifiedUser,
        session: verifiedSession,
      };
    }

    console.log(`[Supabase Auth] Verifying OTP token for: ${formattedPhone}`);
    const { data, error } = await supabase.auth.verifyOtp({
      phone: formattedPhone,
      token: cleanToken,
      type: "sms",
    });

    if (error) {
      console.warn(`[Supabase Auth] verifyOtp error:`, error);
      return {
        success: false,
        formattedPhone,
        error: error.message || "Invalid or expired verification code",
      };
    }

    console.log(`[Supabase Auth] verifyOtp verified successfully! User:`, data.user?.id);
    return {
      success: true,
      formattedPhone,
      user: data.user,
      session: data.session,
    };
  } catch (err: unknown) {
    console.error(`[Supabase Auth] verifyOtp exception:`, err);
    return {
      success: false,
      formattedPhone,
      error:
        err instanceof Error
          ? err.message
          : "An unexpected error occurred during verification",
    };
  }
}

/**
 * Pure Supabase Passwordless Phone Authentication:
 * Sends a 6-digit SMS OTP via `supabase.auth.signInWithOtp`.
 */
export async function sendOTP(phoneNumber: string) {
  const formattedPhone = formatToE164(phoneNumber);
  if (!formattedPhone) {
    return { success: false, formattedPhone: "", error: "Phone number is required." };
  }

  const { data, error } = await supabase.auth.signInWithOtp({
    phone: formattedPhone,
  });

  if (error) {
    return { success: false, formattedPhone, error: error.message };
  }

  return { success: true, formattedPhone, data };
}

/**
 * Pure Supabase Passwordless Phone Authentication:
 * Verifies the 6-digit SMS OTP via `supabase.auth.verifyOtp` (`type: "sms"`).
 */
export async function verifyOTP(phoneNumber: string, token: string) {
  const formattedPhone = formatToE164(phoneNumber);
  const cleanToken = token.trim();

  if (!formattedPhone || !cleanToken) {
    return {
      success: false,
      formattedPhone,
      error: "Phone number and 6-digit OTP token are required.",
    };
  }

  const { data, error } = await supabase.auth.verifyOtp({
    phone: formattedPhone,
    token: cleanToken,
    type: "sms",
  });

  if (error) {
    return { success: false, formattedPhone, error: error.message };
  }

  return {
    success: true,
    formattedPhone,
    user: data.user,
    session: data.session,
  };
}

async function ensureBrowserSessionAndMetadata(
  userId: string,
  email: string,
  password: string | undefined,
  metadata: Record<string, unknown>,
  alreadySyncedOnServer = false
) {
  try {
    const cleanEmail = email.trim().toLowerCase();
    const { data: sessionData } = await supabase.auth.getSession();
    const currentUserId = sessionData?.session?.user?.id;

    if (currentUserId && currentUserId !== userId) {
      await supabase.auth.signOut({ scope: "local" });
    }

    // Setting password via auth.admin.updateUserById revokes existing server sessions,
    // so re-authenticate with signInWithPassword to establish a fresh, valid browser JWT.
    let hasFreshPasswordSession = false;
    if (password && (alreadySyncedOnServer || currentUserId !== userId)) {
      const { data: signInData, error: signInErr } =
        await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
      hasFreshPasswordSession = Boolean(!signInErr && signInData?.session);
    }

    if (!alreadySyncedOnServer && !hasFreshPasswordSession) {
      const { data: userRes, error: userErr } = await supabase.auth.getUser();
      if (!userErr && userRes?.user?.id === userId) {
        await supabase.auth.updateUser({
          data: {
            ...metadata,
            full_name: metadata.full_name || metadata.name,
          },
        });
      }
    }
  } catch (e) {
    console.warn("[Database] auth session/metadata warning:", e);
  }
}

/**
 * Patient Registration Data
 */
export interface PatientRegistrationData {
  fullName: string;
  email: string;
  phone: string;
  password?: string;
  gender?: string;
  dob?: string | null;
  address?: string | null;
  diet?: string;
  goals?: string[];
  ageGroup?: string;
  ageCohort?: string;
  activity?: string;
  sleepHours?: number;
  language?: string;
  height?: number | null;
  weight?: number | null;
  bp?: string | null;
  medicalHistory?: string | null;
  allergies?: string | null;
}

function parseDoctorExperienceYears(raw: unknown): number {
  if (typeof raw === "number" && Number.isFinite(raw)) return Math.max(0, Math.round(raw));
  const str = String(raw || "").trim();
  if (!str) return 0;
  if (str.includes("1-3") || str.includes("1–3")) return 2;
  if (str.includes("4-7") || str.includes("4–7")) return 5;
  if (str.includes("8-12") || str.includes("8–12")) return 10;
  if (str.includes("12+")) return 12;
  const match = str.match(/\d+/);
  return match ? Math.max(0, parseInt(match[0], 10)) : 0;
}

/**
 * Explicitly save Patient Profile and Health Details to Supabase Database
 * Updates: website.user_profiles, website.health_details, and website.users
 */
export async function savePatientDatabaseProfile(
  userId: string,
  data: PatientRegistrationData
) {
  const formattedPhone = formatToE164(data.phone);

  try {
    // 1. Sync credentials + website DB tables server-side via admin API
    let syncedOnServer = false;
    let serverError = "";
    if (typeof window !== "undefined") {
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        const accessToken = sessionData?.session?.access_token;
        const syncRes = await fetch("/api/auth/sync-credentials", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
          },
          body: JSON.stringify({
            userId,
            email: data.email,
            password: data.password,
            role: "patient",
            name: data.fullName,
            phone: formattedPhone || data.phone,
            profile: {
              gender: data.gender || "",
              dob: data.dob || null,
              address: data.address || "",
              diet: data.diet || "",
              goals: data.goals || [],
              ageGroup: data.ageGroup || "",
              ageCohort: data.ageCohort || "",
              activity: data.activity || "",
              sleepHours: data.sleepHours ?? 7,
              language: data.language || "",
              height: data.height ?? null,
              weight: data.weight ?? null,
              bp: data.bp ?? null,
              medicalHistory: data.medicalHistory ?? null,
              allergies: data.allergies ?? null,
            },
          }),
        });
        syncedOnServer = syncRes.ok;
        if (!syncRes.ok) {
          const errJson = await syncRes.json().catch(() => ({}));
          serverError = errJson.error || "Failed to save patient profile.";
          if ([400, 401, 403, 429].includes(syncRes.status)) return { success: false, error: serverError };
        }
      } catch (e: unknown) {
        syncedOnServer = false;
        serverError = e instanceof Error ? e.message : "Network error saving patient profile.";
      }
    }

    // 2. Client-side upsert fallback / session sync into website.* tables
    if (!syncedOnServer) {
      try {
        await supabase.from("users").upsert(
          {
            id: userId,
            email: data.email.trim().toLowerCase(),
            role: "user",
            status: "active",
          },
          { onConflict: "id" }
        );
      } catch (e) {
        console.warn("[Database] users update warning:", e);
      }

      try {
        await supabase.from("doctor_profiles").delete().eq("user_id", userId);
      } catch {
        // ignore
      }

      const userProfilePayload: Record<string, unknown> = {
        user_id: userId,
        name: data.fullName,
        phone: formattedPhone || data.phone,
      };
      if (data.gender) userProfilePayload.gender = data.gender;
      if (data.dob) userProfilePayload.dob = data.dob;
      if (data.address) userProfilePayload.address = data.address;

      const upRes = await supabase.from("user_profiles").upsert(
        userProfilePayload,
        { onConflict: "user_id" }
      );
      if (upRes.error) {
        console.warn("[Database] user_profiles update error:", upRes.error);
      }

      const otherDetailsObj = {
        diet: data.diet || "",
        goals: data.goals || [],
        ageGroup: data.ageGroup || "",
        ...(data.ageCohort ? { ageCohort: data.ageCohort } : {}),
        activity: data.activity || "",
        sleepHours: data.sleepHours || 7,
        language: data.language || "",
      };

      const healthPayload: Record<string, unknown> = {
        user_id: userId,
        height: data.height || null,
        weight: data.weight || null,
        bp: data.bp || null,
        medical_history: data.medicalHistory || null,
        allergies: data.allergies || null,
        other_details: JSON.stringify(otherDetailsObj),
        updated_at: new Date().toISOString(),
      };

      const hdRes = await supabase.from("health_details").upsert(
        healthPayload,
        { onConflict: "user_id" }
      );
      try {
        await supabase.from("patients").upsert(
          {
            user_id: userId,
            full_name: data.fullName,
            email: data.email.trim().toLowerCase(),
            phone: formattedPhone || data.phone,
            dob: data.dob || null,
            gender: data.gender || "",
            address: data.address || "",
            age_group: data.ageGroup || "",
            age_cohort: data.ageCohort || "",
            diet: data.diet || "",
            goals: data.goals || [],
            activity: data.activity || "",
            sleep_hours: data.sleepHours ?? 7,
            preferred_language: data.language || "English",
            height: data.height || null,
            weight: data.weight || null,
            bp: data.bp || null,
            medical_history: data.medicalHistory || null,
            allergies: data.allergies || null,
            other_details: otherDetailsObj,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id" }
        );
      } catch {
        // ignore if website.patients migration has not been applied yet
      }
      if (hdRes.error || upRes.error) {
        const fallbackErr = upRes.error?.message || hdRes.error?.message || serverError;
        console.warn("[Database] patient fallback update error:", fallbackErr);
        return { success: false, error: fallbackErr || "Unable to store patient profile in database." };
      }
    }

    // 3. Establish browser Supabase session & refresh user metadata
    await ensureBrowserSessionAndMetadata(
      userId,
      data.email,
      data.password,
      {
        name: data.fullName,
        full_name: data.fullName,
        email: data.email.trim().toLowerCase(),
        role: "patient",
        gender: data.gender,
        age_group: data.ageGroup,
        diet: data.diet,
        goals: data.goals,
        language: data.language,
        sleep_hours: data.sleepHours,
        activity: data.activity,
        height: data.height ?? undefined,
        weight: data.weight ?? undefined,
      },
      syncedOnServer
    );

    return { success: true };
  } catch (err: unknown) {
    console.error("[Database] savePatientDatabaseProfile exception:", err);
    return { success: false, error: err instanceof Error ? err.message : "Database error" };
  }
}

/**
 * Doctor Registration Data
 */
export interface DoctorRegistrationData {
  fullName: string;
  email: string;
  phone: string;
  password?: string;
  medicalRegNo: string;
  specialty: string;
  hospital?: string;
  experience?: string;
  qualification?: string;
  languages?: string[];
  bio?: string;
}

/**
 * Explicitly save Doctor Profile to Supabase Database
 * Updates: website.doctor_profiles and website.users (Doctors are NOT stored in user_profiles)
 */
export async function saveDoctorDatabaseProfile(
  userId: string,
  data: DoctorRegistrationData
) {
  const formattedPhone = formatToE164(data.phone);
  const doctorName = data.fullName.trim().startsWith("Dr.")
    ? data.fullName.trim()
    : `Dr. ${data.fullName.trim()}`;
  const experienceYears = parseDoctorExperienceYears(data.experience);
  const experienceLabel = typeof data.experience === "string" ? data.experience.trim() : "";

  const bioText = data.bio ? data.bio.trim() : data.hospital || "";

  try {
    // 1. Sync credentials + website DB tables server-side via admin API
    let syncedOnServer = false;
    let serverError = "";
    if (typeof window !== "undefined") {
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        const accessToken = sessionData?.session?.access_token;
        const syncRes = await fetch("/api/auth/sync-credentials", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
          },
          body: JSON.stringify({
            userId,
            email: data.email,
            password: data.password,
            role: "doctor",
            name: doctorName,
            phone: formattedPhone || data.phone,
            doctorProfile: {
              specialization: data.specialty,
              qualification: data.qualification || "",
              experience: experienceYears,
              experienceLabel,
              registrationNo: data.medicalRegNo,
              bio: bioText,
              hospital: data.hospital || "",
              languages: data.languages || [],
            },
          }),
        });
        syncedOnServer = syncRes.ok;
        if (!syncRes.ok) {
          const errJson = await syncRes.json().catch(() => ({}));
          serverError = errJson.error || "Failed to save doctor profile.";
          if ([400, 401, 403, 429].includes(syncRes.status)) return { success: false, error: serverError };
        }
      } catch (e: unknown) {
        syncedOnServer = false;
        serverError = e instanceof Error ? e.message : "Network error saving doctor profile.";
      }
    }

    // 2. Client-side upsert fallback into website.* tables
    if (!syncedOnServer) {
      try {
        await supabase.from("users").upsert(
          {
            id: userId,
            email: data.email.trim().toLowerCase(),
            role: "doctor",
            status: "active",
          },
          { onConflict: "id" }
        );
      } catch (e) {
        console.warn("[Database] users update warning:", e);
      }

      try {
        await supabase.from("user_profiles").delete().eq("user_id", userId);
      } catch {
        // ignore
      }

      const dpRes = await supabase.from("doctor_profiles").upsert(
        {
          user_id: userId,
          name: doctorName,
          specialization: data.specialty,
          qualification: data.qualification || "",
          experience: experienceYears,
          registration_no: data.medicalRegNo,
          bio: bioText,
          availability: {
            hospital: data.hospital || "",
            phone: formattedPhone || data.phone,
            ...(experienceLabel ? { experienceLabel } : {}),
            languages: data.languages || [],
          },
          verification_status: "pending",
        },
        { onConflict: "user_id" }
      );
      if (dpRes.error) {
        console.warn("[Database] doctor_profiles update error:", dpRes.error);
        return {
          success: false,
          error: dpRes.error.message || serverError || "Unable to store doctor profile in database.",
        };
      }
    }

    // 3. Establish browser Supabase session & refresh user metadata
    await ensureBrowserSessionAndMetadata(
      userId,
      data.email,
      data.password,
      {
        name: doctorName,
        full_name: doctorName,
        email: data.email.trim().toLowerCase(),
        role: "doctor",
        specialty: data.specialty,
        medicalRegNo: data.medicalRegNo,
        qualification: data.qualification,
        experience: data.experience,
        hospital: data.hospital,
        languages: data.languages,
      },
      syncedOnServer
    );

    return { success: true };
  } catch (err: unknown) {
    console.error("[Database] saveDoctorDatabaseProfile exception:", err);
    return { success: false, error: err instanceof Error ? err.message : "Database error" };
  }
}

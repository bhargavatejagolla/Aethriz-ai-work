"use client";

import { getSession } from "@/lib/auth";
import { getSupabaseClient } from "@/lib/supabase/client";

export type DoctorAppointmentStatus =
  | "pending"
  | "confirmed"
  | "waiting_for_doctor"
  | "in_progress"
  | "temporarily_disconnected"
  | "reschedule_requested"
  | "rescheduled"
  | "completed"
  | "cancelled";

export interface WorkspacePatient {
  id: string;
  userId: string;
  code: string;
  name: string;
  initials: string;
  email: string;
  phone: string;
  dob: string;
  age: number | null;
  gender: string;
  address: string;
  ageGroup: string;
  ageCohort: string;
  diet: string;
  goals: string[];
  activity: string;
  sleepHours: number | null;
  preferredLanguage: string;
  height: number | null;
  weight: number | null;
  bmi: number | null;
  bp: string;
  medicalHistory: string;
  allergies: string;
  otherDetails: Record<string, unknown>;
  severity: "Attention" | "Watch" | "Optimal" | "Unknown";
  appointmentCount: number;
  lastAppointmentAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceAppointment {
  id: string;
  patientId: string;
  doctorId: string;
  appointmentDate: string;
  status: DoctorAppointmentStatus;
  type: "online" | "offline";
  notes: string;
  cancelReason?: string;
  cancelledAt?: string;
  cancelledBy?: string;
  createdAt: string;
  updatedAt: string;
  patient: WorkspacePatient;
}

export interface WorkspaceArticle {
  id: string;
  doctor_id: string | null;
  title: string;
  category: string;
  status: "pending" | "published" | "rejected";
  created_at: string;
  updated_at: string;
}

export interface DoctorWorkspaceMetrics {
  activePatients: number;
  platformPatients: number;
  consultsToday: number;
  videoConsultsToday: number;
  pendingConsults: number;
  completedConsults: number;
  totalConsults: number;
  flaggedTriage: number;
  articlesTotal: number;
  articlesPublished: number;
  articlesPending: number;
}

export interface DoctorWorkspaceData {
  doctor: {
    id: string;
    userId: string;
    name: string;
    specialization: string;
    qualification: string;
    experience: number;
    registrationNo: string;
    bio: string;
    verificationStatus: string;
    videoFee?: number;
    clinicFee?: number;
    scheduleSlots?: string[];
    daysOff?: number[];
  } | null;
  metrics: DoctorWorkspaceMetrics;
  appointments: WorkspaceAppointment[];
  consultPatients: WorkspacePatient[];
  allPatients: WorkspacePatient[];
  articles: WorkspaceArticle[];
}

export const EMPTY_WORKSPACE: DoctorWorkspaceData = {
  doctor: null,
  metrics: {
    activePatients: 0,
    platformPatients: 0,
    consultsToday: 0,
    videoConsultsToday: 0,
    pendingConsults: 0,
    completedConsults: 0,
    totalConsults: 0,
    flaggedTriage: 0,
    articlesTotal: 0,
    articlesPublished: 0,
    articlesPending: 0,
  },
  appointments: [],
  consultPatients: [],
  allPatients: [],
  articles: [],
};

async function getAccessToken(): Promise<string | undefined> {
  try {
    const sb = getSupabaseClient();
    if (!sb) return undefined;
    const { data } = await sb.auth.getSession();
    return data?.session?.access_token;
  } catch {
    return undefined;
  }
}

export async function fetchDoctorWorkspace(): Promise<DoctorWorkspaceData> {
  const session = getSession();
  const token = await getAccessToken();

  let userId = session?.id || "";
  if (!userId) {
    try {
      const sb = getSupabaseClient();
      const { data } = sb ? await sb.auth.getUser() : { data: { user: null } };
      if (data?.user?.id) userId = data.user.id;
    } catch {
      // ignore
    }
  }

  if (!userId && !token) return EMPTY_WORKSPACE;

  const qs = userId ? `?userId=${encodeURIComponent(userId)}` : "";
  const res = await fetch(`/api/doctor/workspace${qs}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    cache: "no-store",
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.success) {
    throw new Error(json.error || "Unable to load your records.");
  }

  return {
    doctor: json.doctor || null,
    metrics: json.metrics || EMPTY_WORKSPACE.metrics,
    appointments: Array.isArray(json.appointments) ? json.appointments : [],
    consultPatients: Array.isArray(json.consultPatients) ? json.consultPatients : [],
    allPatients: Array.isArray(json.allPatients) ? json.allPatients : [],
    articles: Array.isArray(json.articles) ? json.articles : [],
  };
}

export async function updateDoctorAppointment(payload: {
  appointmentId: string;
  status?: DoctorAppointmentStatus;
  notes?: string;
  /** Shown to the patient when the status is "cancelled". */
  cancelReason?: string;
}): Promise<{ success: boolean; error?: string }> {
  const session = getSession();
  const token = await getAccessToken();

  // A dropped connection resolves as a failed save, so the page can report it.
  const res = await fetch("/api/doctor/workspace", {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({
      ...payload,
      userId: session?.id || undefined,
    }),
  }).catch(() => null);
  if (!res) return { success: false };
  const json = await res.json().catch(() => ({}));
  return {
    success: Boolean(res.ok && json.success),
    error: json.error,
  };
}

export async function updateDoctorSettings(payload: {
  videoFee?: number;
  clinicFee?: number;
  scheduleSlots?: string[];
  daysOff?: number[];
  reapply?: boolean;
  acceptingBookings?: boolean;
}): Promise<{ success: boolean; error?: string }> {
  const session = getSession();
  const token = await getAccessToken();

  const res = await fetch("/api/doctor/profile", {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({
      ...payload,
      userId: session?.id || undefined,
    }),
  });
  const json = await res.json().catch(() => ({}));
  return {
    success: Boolean(res.ok && json.success),
    error: json.error,
  };
}

/** Keys of the emergency readings this doctor has already acknowledged. */
export async function fetchTriageAcks(): Promise<string[]> {
  const token = await getAccessToken();
  const res = await fetch("/api/doctor/triage-ack", {
    cache: "no-store",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  }).catch(() => null);
  if (!res) return [];
  const json = await res.json().catch(() => ({}));
  return Array.isArray(json.keys) ? json.keys.filter((k: unknown) => typeof k === "string") : [];
}

/** Saves one acknowledgement. Returns false when the server did not record it. */
export async function saveTriageAck(patientId: string, key: string): Promise<boolean> {
  const token = await getAccessToken();
  const res = await fetch("/api/doctor/triage-ack", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ patientId, key }),
  }).catch(() => null);
  if (!res) return false;
  const json = await res.json().catch(() => ({}));
  return Boolean(res.ok && json.success);
}

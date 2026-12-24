export interface PatientHealthReport {
  id: string;
  generatedAt: string;
  age: number;
  heightCm: number;
  weightKg: number;
  bmi: string;
  systolicBp: number;
  diastolicBp: number;
  bpCategory: "Normal" | "Elevated" | "High (Stage 1)" | "High (Stage 2)" | "Low";
  /** Missing when the person has not entered a sugar reading. */
  bloodSugar?: number;
  sugarType?: "Fasting" | "Post-meal" | "Random";
  sugarCategory?: "Normal" | "Borderline" | "Elevated" | "Low";
  activityLevel: "Sedentary" | "Light" | "Moderate" | "Active";
  sleepHours: number;
  dietPreference: "Vegetarian" | "Eggetarian" | "Non-vegetarian" | "Vegan" | "Jain";
  healthGoal: string;
  vitalityScore: number;
  summary: string;
  recommendations: string[];
}

export interface PatientBookingRecord {
  id: string;
  doctorId: string;
  doctorName: string;
  doctorSpecialty: string;
  patientName: string;
  patientEmail?: string;
  patientPhone?: string;
  patientAge?: number;
  patientDiet?: string;
  consultType: "video" | "clinic";
  dateLabel: string;
  timeSlot: string;
  fee: number;
  notes: string;
  healthReport?: PatientHealthReport | null;
  createdAt: string;
}

const LEGACY_REPORT_KEY = "aethriz_latest_health_report";
const LEGACY_BOOKINGS_KEY = "aethriz_patient_bookings";

function getActiveUserId(): string {
  if (typeof window === "undefined") return "";
  try {
    const raw = localStorage.getItem("aethriz_session");
    if (!raw) return "";
    const parsed = JSON.parse(raw) as { id?: unknown };
    return typeof parsed?.id === "string" ? parsed.id : "";
  } catch {
    return "";
  }
}

export function saveLatestHealthReport(report: PatientHealthReport): void {
  if (typeof window === "undefined") return;
  try {
    const uid = getActiveUserId();
    localStorage.removeItem(LEGACY_REPORT_KEY);
    if (!uid) return;
    localStorage.setItem(`${LEGACY_REPORT_KEY}_${uid}`, JSON.stringify(report));
  } catch {
    // ignore storage quota errors
  }
}

export function getLatestHealthReport(): PatientHealthReport | null {
  if (typeof window === "undefined") return null;
  try {
    const uid = getActiveUserId();
    if (!uid) return null;
    const raw = localStorage.getItem(`${LEGACY_REPORT_KEY}_${uid}`);
    return raw ? (JSON.parse(raw) as PatientHealthReport) : null;
  } catch {
    return null;
  }
}

export function savePatientBooking(booking: PatientBookingRecord): void {
  if (typeof window === "undefined") return;
  try {
    const uid = getActiveUserId();
    localStorage.removeItem(LEGACY_BOOKINGS_KEY);
    if (!uid) return;
    const existing = getPatientBookings();
    localStorage.setItem(`${LEGACY_BOOKINGS_KEY}_${uid}`, JSON.stringify([booking, ...existing]));
  } catch {
    // ignore storage quota errors
  }
}

export function getPatientBookings(): PatientBookingRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const uid = getActiveUserId();
    if (!uid) return [];
    const raw = localStorage.getItem(`${LEGACY_BOOKINGS_KEY}_${uid}`);
    return raw ? (JSON.parse(raw) as PatientBookingRecord[]) : [];
  } catch {
    return [];
  }
}

export interface TeamApplicationRecord {
  id: string;
  fullName: string;
  email: string;
  specialty: string;
  regNo: string;
  languages: string[];
  bio: string;
  documentName: string;
  status: "pending" | "approved" | "rejected";
  createdAt: string;
}

export interface ArticleSubmissionRecord {
  id: string;
  title: string;
  category:
    | "General health"
    | "Nutrition"
    | "Fitness"
    | "Mental wellbeing"
    | "ICU Experience"
    | "Surgery Experience"
    | "Illness Recovery"
    | "Near-Death Experience";
  excerpt: string;
  content: string;
  author: string;
  authorRole: string;
  photoUrl: string;
  status: "pending" | "published" | "rejected";
  createdAt: string;
}

const TEAM_APPS_KEY = "aethriz_team_applications";
const ARTICLES_SUB_KEY = "aethriz_article_submissions";

export function saveTeamApplication(app: TeamApplicationRecord): void {
  if (typeof window === "undefined") return;
  try {
    const existing = getTeamApplications();
    localStorage.setItem(TEAM_APPS_KEY, JSON.stringify([app, ...existing]));
  } catch {
    // ignore storage errors
  }
}

export function getTeamApplications(): TeamApplicationRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(TEAM_APPS_KEY);
    return raw ? (JSON.parse(raw) as TeamApplicationRecord[]) : [];
  } catch {
    return [];
  }
}

export function updateTeamApplicationStatus(
  id: string,
  status: "approved" | "rejected"
): TeamApplicationRecord[] {
  const updated = getTeamApplications().map((a) => (a.id === id ? { ...a, status } : a));
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(TEAM_APPS_KEY, JSON.stringify(updated));
    } catch {
      // ignore
    }
  }
  return updated;
}

export function saveArticleSubmission(article: ArticleSubmissionRecord): void {
  if (typeof window === "undefined") return;
  try {
    const existing = getArticleSubmissions();
    localStorage.setItem(ARTICLES_SUB_KEY, JSON.stringify([article, ...existing]));
  } catch {
    // ignore
  }
}

export function getArticleSubmissions(): ArticleSubmissionRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(ARTICLES_SUB_KEY);
    return raw ? (JSON.parse(raw) as ArticleSubmissionRecord[]) : [];
  } catch {
    return [];
  }
}

export function updateArticleSubmissionStatus(
  id: string,
  status: "published" | "rejected"
): ArticleSubmissionRecord[] {
  const updated = getArticleSubmissions().map((a) => (a.id === id ? { ...a, status } : a));
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(ARTICLES_SUB_KEY, JSON.stringify(updated));
    } catch {
      // ignore
    }
  }
  return updated;
}

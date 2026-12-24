"use client";

import DialogBehavior from "@/components/common/DialogBehavior";
import React, { useState, useEffect, Suspense, useMemo } from "react";
import Link from "next/link";
import Image from "next/image";
import { useSearchParams, useRouter } from "next/navigation";
import PatientNavbar from "@/components/navigation/PatientNavbar";
import PatientMissedConsultBanner from "@/components/appointments/PatientMissedConsultBanner";
import ConsultationVideoRoom from "@/components/appointments/ConsultationVideoRoom";
import DoctorFeedbackModal from "@/components/appointments/DoctorFeedbackModal";
import { getJoinWindowState, JOIN_EARLY_MINUTES, parseAppointmentNotes, parseSlotLabel, sortSlotLabels } from "@/lib/appointmentAttendance";
import { getSession, getAuthHeaders, UserProfile } from "@/lib/auth";
import {
  getLatestHealthReport,
  PatientHealthReport,
  savePatientBooking,
} from "@/lib/patientStore";
import { supabase } from "@backend/lib/supabase";
import { fetchDoctors, DoctorRecord } from "@backend/lib/data";

interface DoctorSummary {
  id: string;
  name: string;
  specialty: string;
  experienceYears: number;
  rating: number;
  reviewCount: number;
  initials: string;
  avatarBg: string;
  avatarText: string;
  languages: string[];
  videoFee: number;
  clinicFee: number;
  scheduleSlots?: string[];
  clinicArea: string;
  isAiMatch: boolean;
}

const DOCTORS_LIST: DoctorSummary[] = [
  {
    id: "ananya-rao",
    name: "Dr. Ananya Rao",
    specialty: "Endocrinology",
    experienceYears: 14,
    rating: 4.9,
    reviewCount: 412,
    initials: "AR",
    avatarBg: "bg-gradient-to-br from-[#FFE5E8] to-[#FFD2D7]",
    avatarText: "text-[#1D1F22]",
    languages: ["English", "हिन्दी", "ಕನ್ನಡ"],
    videoFee: 800,
    clinicFee: 1000,
    clinicArea: "Koramangala, Bengaluru",
    isAiMatch: true,
  },
  {
    id: "vikram-menon",
    name: "Dr. Vikram Menon",
    specialty: "Cardiology",
    experienceYears: 18,
    rating: 4.8,
    reviewCount: 538,
    initials: "VM",
    avatarBg: "bg-gradient-to-br from-[#EFF6FF] to-[#DBEAFE]",
    avatarText: "text-[#1E40AF]",
    languages: ["English", "മലയാളം"],
    videoFee: 1200,
    clinicFee: 1500,
    clinicArea: "Indiranagar, Bengaluru",
    isAiMatch: false,
  },
  {
    id: "meera-iyer",
    name: "Dr. Meera Iyer",
    specialty: "Nutrition",
    experienceYears: 9,
    rating: 4.9,
    reviewCount: 298,
    initials: "MI",
    avatarBg: "bg-gradient-to-br from-[#ECFDF5] to-[#D1FAE5]",
    avatarText: "text-[#065F46]",
    languages: ["English", "தமிழ்", "हिन्दी"],
    videoFee: 600,
    clinicFee: 800,
    clinicArea: "Jayanagar, Bengaluru",
    isAiMatch: true,
  },
  {
    id: "arjun-sethi",
    name: "Dr. Arjun Sethi",
    specialty: "General Physician",
    experienceYears: 11,
    rating: 4.7,
    reviewCount: 821,
    initials: "AS",
    avatarBg: "bg-gradient-to-br from-[#FEF3C7] to-[#FDE68A]",
    avatarText: "text-[#92400E]",
    languages: ["English", "हिन्दी", "ਪੰਜਾਬੀ"],
    videoFee: 500,
    clinicFee: 700,
    clinicArea: "Whitefield, Bengaluru",
    isAiMatch: false,
  },
  {
    id: "farah-siddiqui",
    name: "Dr. Farah Siddiqui",
    specialty: "Thyroid",
    experienceYears: 12,
    rating: 4.8,
    reviewCount: 233,
    initials: "FS",
    avatarBg: "bg-gradient-to-br from-[#FFF1F2] to-[#FFE4E6]",
    avatarText: "text-[#9F1239]",
    languages: ["English", "اردو", "हिन्दी"],
    videoFee: 800,
    clinicFee: 900,
    clinicArea: "Bandra West, Mumbai",
    isAiMatch: false,
  },
  {
    id: "rohan-kulkarni",
    name: "Dr. Rohan Kulkarni",
    specialty: "Endocrinology",
    experienceYears: 8,
    rating: 4.6,
    reviewCount: 154,
    initials: "RK",
    avatarBg: "bg-gradient-to-br from-[#EEF2FF] to-[#E0E7FF]",
    avatarText: "text-[#3730A3]",
    languages: ["English", "मराठी"],
    videoFee: 700,
    clinicFee: 900,
    clinicArea: "Shivajinagar, Pune",
    isAiMatch: true,
  },
  {
    id: "priya-banerjee",
    name: "Dr. Priya Banerjee",
    specialty: "Cardiology",
    experienceYears: 16,
    rating: 4.9,
    reviewCount: 367,
    initials: "PB",
    avatarBg: "bg-gradient-to-br from-[#F0FDFA] to-[#CCFBF1]",
    avatarText: "text-[#115E59]",
    languages: ["English", "বাংলা"],
    videoFee: 950,
    clinicFee: 1100,
    clinicArea: "Salt Lake, Kolkata",
    isAiMatch: false,
  },
  {
    id: "kavya-reddy",
    name: "Dr. Kavya Reddy",
    specialty: "Nutrition",
    experienceYears: 7,
    rating: 4.7,
    reviewCount: 189,
    initials: "KR",
    avatarBg: "bg-gradient-to-br from-[#FFF7ED] to-[#FFEDD5]",
    avatarText: "text-[#9A3412]",
    languages: ["English", "తెలుగు"],
    videoFee: 550,
    clinicFee: 750,
    clinicArea: "Banjara Hills, Hyderabad",
    isAiMatch: false,
  },
];

interface CalendarDay {
  id: string;
  isoDate: string;
  dayLabel: string;
  dayNumber: string;
  monthLabel: string;
  fullDateLabel: string;
  isToday?: boolean;
}

function buildUpcomingDays(count = 7): CalendarDay[] {
  const days: CalendarDay[] = [];
  const base = new Date();
  for (let i = 0; i < count; i++) {
    const d = new Date(base);
    d.setDate(base.getDate() + i);
    const isoDate = d.toISOString().slice(0, 10);
    const dayLabel =
      i === 0 ? "Today" : d.toLocaleDateString("en-IN", { weekday: "short" });
    const dayNumber = String(d.getDate());
    const monthLabel = d.toLocaleDateString("en-IN", { month: "short" });
    const fullDateLabel = d.toLocaleDateString("en-IN", {
      weekday: "short",
      day: "numeric",
      month: "short",
    });
    days.push({
      id: `d-${isoDate}`,
      isoDate,
      dayLabel,
      dayNumber,
      monthLabel,
      fullDateLabel,
      isToday: i === 0,
    });
  }
  return days;
}

function buildScheduledAtIso(isoDate: string, timeSlot: string): string {
  const match = timeSlot.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return new Date().toISOString();
  let hours = parseInt(match[1], 10);
  const mins = parseInt(match[2], 10);
  const ampm = match[3].toUpperCase();
  if (ampm === "PM" && hours !== 12) hours += 12;
  if (ampm === "AM" && hours === 12) hours = 0;
  const d = new Date(`${isoDate}T00:00:00`);
  d.setHours(hours, mins, 0, 0);
  return d.toISOString();
}

const CALENDAR_DAYS: CalendarDay[] = buildUpcomingDays(7);

interface SlotTime {
  time: string;
  available: boolean;
}

const SLOT_TIMES = {
  morning: ["9:00 AM", "9:30 AM", "10:00 AM", "11:30 AM"],
  afternoon: ["1:00 PM", "2:30 PM", "3:00 PM", "4:30 PM"],
  evening: ["5:30 PM", "6:30 PM", "7:00 PM", "8:00 PM"],
};

function toSlotKey(dateInput: Date | string): string {
  const d = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(d.getTime())) return "";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${y}-${m}-${day}|${hh}:${mm}`;
}

function getSlotsForDay(
  day: CalendarDay,
  bookedKeys: Set<string>,
  customSlots?: string[]
): {
  morning: SlotTime[];
  afternoon: SlotTime[];
  evening: SlotTime[];
} {
  const nowMs = Date.now();
  let morningList = SLOT_TIMES.morning;
  let afternoonList = SLOT_TIMES.afternoon;
  let eveningList = SLOT_TIMES.evening;

  if (Array.isArray(customSlots) && customSlots.length > 0) {
    const ordered = sortSlotLabels(customSlots);
    const parsed = ordered.map((s) => parseSlotLabel(s)).filter((x): x is NonNullable<typeof x> => x !== null);
    if (parsed.length > 0) {
      morningList = parsed.filter((x) => x.period === "morning").map((x) => x.label);
      afternoonList = parsed.filter((x) => x.period === "afternoon").map((x) => x.label);
      eveningList = parsed.filter((x) => x.period === "evening").map((x) => x.label);
    }
  }

  const mapGroup = (times: string[]): SlotTime[] =>
    times.map((time) => {
      const slotIso = buildScheduledAtIso(day.isoDate, time);
      const slotMs = new Date(slotIso).getTime();
      const key = toSlotKey(slotIso);
      const isPast = day.isToday ? slotMs <= nowMs : false;
      const isBooked = key ? bookedKeys.has(key) : false;
      return {
        time,
        available: !isPast && !isBooked,
      };
    });
  return {
    morning: mapGroup(morningList),
    afternoon: mapGroup(afternoonList),
    evening: mapGroup(eveningList),
  };
}

function BookingPageContent() {
  const router = useRouter();
  const [patientUser, setPatientUser] = useState<UserProfile | null>(null);
  const [healthReport, setHealthReport] = useState<PatientHealthReport | null>(null);

  useEffect(() => {
    const session = getSession();
    if (session?.role === "doctor") {
      router.push("/doctor/appointments");
      return;
    }
    void Promise.resolve().then(() => {
      if (session) {
        setPatientUser(session);
      }
      const latest = getLatestHealthReport();
      if (latest) {
        setHealthReport(latest);
      }
    });
  }, [router]);
  const searchParams = useSearchParams();
  const paramDoctorId = searchParams.get("doctor") || "";
  const paramType = searchParams.get("type");

  const [doctorsList, setDoctorsList] = useState<DoctorSummary[]>([]);
  const [loadingDoctors, setLoadingDoctors] = useState(true);
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>(paramDoctorId);
  const [consultType, setConsultType] = useState<"video" | "clinic">(
    paramType === "clinic" ? "clinic" : "video"
  );
  const [selectedDate, setSelectedDate] = useState<CalendarDay>(CALENDAR_DAYS[0]);
  const [selectedTime, setSelectedTime] = useState<string | null>(null);
  const [discussNotes, setDiscussNotes] = useState("");
  const [shareHealthSummary, setShareHealthSummary] = useState(true);
  const [showDoctorPicker, setShowDoctorPicker] = useState(false);

  const [bookedSlotKeys, setBookedSlotKeys] = useState<Set<string>>(new Set());
  const [bookingError, setBookingError] = useState<string>("");
  const [myBookings, setMyBookings] = useState<
    Array<{
      id: string;
      doctorId: string;
      doctorName: string;
      doctorSpecialty: string;
      scheduledAt: string;
      type: string;
      status: string;
      notes: string;
    }>
  >([]);
  const [loadingMyBookings, setLoadingMyBookings] = useState(false);
  const [showPastBookings, setShowPastBookings] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [activeVideoBooking, setActiveVideoBooking] = useState<{
    id: string;
    doctorName: string;
    doctorSpecialty: string;
    scheduledAt: string;
  } | null>(null);
  const [feedbackBooking, setFeedbackBooking] = useState<{
    id: string;
    doctorName: string;
    initialRating?: number;
    initialFeedback?: string;
    initialSharePublicly?: boolean;
  } | null>(null);

  const activeBooking = useMemo(
    () => myBookings.find((b) => b.status === "pending" || b.status === "confirmed") || null,
    [myBookings]
  );

  useEffect(() => {
    if (activeBooking?.doctorId && doctorsList.some((d) => d.id === activeBooking.doctorId)) {
      setSelectedDoctorId(activeBooking.doctorId);
      setShowDoctorPicker(false);
    }
  }, [activeBooking, doctorsList]);

  const loadMyBookings = async (explicitUid?: string) => {
    setLoadingMyBookings(true);
    try {
      const { data: authData } = await supabase.auth.getSession();
      const uid = explicitUid || authData?.session?.user?.id || getSession()?.id || "";
      if (!uid) return;
      const res = await fetch(`/api/appointments?patientId=${encodeURIComponent(uid)}`, {
        headers: await getAuthHeaders(),
        cache: "no-store",
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success && Array.isArray(json.appointments)) {
        setMyBookings(json.appointments);
      }
    } catch {
      // ignore network error
    } finally {
      setLoadingMyBookings(false);
    }
  };

  useEffect(() => {
    void loadMyBookings();
    const tick = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(tick);
  }, []);

  // Animated Booking Confirmation State
  const [isProcessing, setIsProcessing] = useState(false);
  const [bookingConfirmed, setBookingConfirmed] = useState(false);

  useEffect(() => {
    const activeDocId = selectedDoctorId || doctorsList[0]?.id;
    if (!activeDocId) {
      setBookedSlotKeys(new Set());
      return;
    }
    fetch(`/api/appointments?doctorId=${encodeURIComponent(activeDocId)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((json) => {
        if (json?.success && Array.isArray(json.bookedSlots)) {
          const keys = new Set<string>(
            json.bookedSlots.map((iso: string) => toSlotKey(iso)).filter(Boolean)
          );
          setBookedSlotKeys(keys);
        }
      })
      .catch(() => {});
  }, [selectedDoctorId, doctorsList]);

  useEffect(() => {
    fetchDoctors({ verifiedOnly: true })
      .then((liveDocs: DoctorRecord[]) => {
        const mapped: DoctorSummary[] = (liveDocs || []).map((d) => {
          const initials =
            d.name
              .replace(/^Dr\.?\s*/i, "")
              .split(" ")
              .filter(Boolean)
              .map((w) => w[0])
              .join("")
              .toUpperCase()
              .slice(0, 2) || "DR";
          return {
            id: d.id,
            name: d.name,
            specialty: d.specialty || "General Physician",
            experienceYears: d.experience || 0,
            rating: d.rating || 4.9,
            reviewCount: d.reviewCount || 0,
            initials,
            avatarBg: "bg-gradient-to-br from-[#FFE5E8] to-[#FFD2D7]",
            avatarText: "text-[#1D1F22]",
            languages: d.languages?.length ? d.languages : ["English"],
            videoFee: d.consultFee ?? 800,
            clinicFee: d.clinicFee ?? (d.consultFee ?? 800) + 200,
            scheduleSlots: Array.isArray(d.scheduleSlots) ? d.scheduleSlots : [],
            clinicArea: d.location || "Bengaluru",
            isAiMatch: true,
          };
        });
        setDoctorsList(mapped);
        if (mapped.length > 0 && (!paramDoctorId || !mapped.some((m) => m.id === paramDoctorId))) {
          setSelectedDoctorId(mapped[0].id);
        }
      })
      .catch(() => setDoctorsList([]))
      .finally(() => setLoadingDoctors(false));
  }, [paramDoctorId]);

  const doctor = useMemo(() => {
    return (
      doctorsList.find((d) => d.id === selectedDoctorId) ||
      doctorsList[0] || {
        id: "",
        name: loadingDoctors ? "Loading verified doctors..." : "No verified doctor available",
        specialty: "AETHRIZ Care",
        experienceYears: 0,
        rating: 5,
        reviewCount: 0,
        initials: "DR",
        avatarBg: "bg-slate-100",
        avatarText: "text-slate-600",
        languages: ["English"],
        videoFee: 0,
        clinicFee: 0,
        clinicArea: "Online",
        isAiMatch: false,
      }
    );
  }, [doctorsList, selectedDoctorId, loadingDoctors]);

  const slotsForSelectedDate = useMemo(
    () => getSlotsForDay(selectedDate, bookedSlotKeys, doctor.scheduleSlots),
    [selectedDate, bookedSlotKeys, doctor.scheduleSlots]
  );

  const consultationFee = consultType === "video" ? doctor.videoFee : doctor.clinicFee;
  const platformFee = 49;
  const totalAmount = consultationFee + platformFee;

  const handleConfirmBooking = () => {
    if (!selectedTime || !doctor.id) return;
    setBookingError("");
    setIsProcessing(true);
    setTimeout(async () => {
      const patientName = patientUser?.name || "Patient";
      const reportSummary =
        shareHealthSummary && healthReport
          ? ` | AI Report (${healthReport.vitalityScore}/100): ${healthReport.summary}`
          : "";
      const bookingNotes = `${discussNotes.trim() || "Consultation"} | ${
        consultType === "video" ? "Video consult" : "In-clinic visit"
      }${reportSummary}`;

      const scheduledIso = buildScheduledAtIso(selectedDate.isoDate, selectedTime);

      try {
        const { data: authData } = await supabase.auth.getSession();
        const token = authData?.session?.access_token;
        const activeUserId = authData?.session?.user?.id || patientUser?.id || "";
        if (!activeUserId) {
          setBookingError("Please sign in to confirm your consultation booking.");
          setIsProcessing(false);
          return;
        }

        const res = await fetch("/api/appointments", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            userId: activeUserId,
            doctorId: doctor.id,
            doctorName: doctor.name,
            scheduledAt: scheduledIso,
            timeSlot: selectedTime,
            consultType,
            type: consultType === "clinic" ? "offline" : "online",
            notes: bookingNotes,
          }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json.success) {
          setBookingError(json.error || "Unable to confirm this slot. Please choose another time.");
          setIsProcessing(false);
          return;
        }
        setBookedSlotKeys((prev) => {
          const next = new Set(prev);
          const k = toSlotKey(scheduledIso);
          if (k) next.add(k);
          return next;
        });
        void loadMyBookings(activeUserId);
      } catch {
        setBookingError("Network error while confirming your booking. Please try again.");
        setIsProcessing(false);
        return;
      }

      setIsProcessing(false);
      setBookingConfirmed(true);
    }, 500);
  };

  return (
    <div className="min-h-screen bg-[#F4F5F8] text-[#1D1F22] font-sans antialiased selection:bg-[#E3202B] selection:text-white pb-24 relative overflow-x-clip">
      {/* Signature Ambient Red Navbar Glow */}
      <div className="ae-top-nav-glow" />
      {/* ============ STANDARD PATIENT NAVBAR ============ */}
      <PatientNavbar activeTab="bookings" />

      {/* ============ MAIN CONTAINER ============ */}
      <main className="max-w-[1100px] mx-auto px-4 sm:px-6 pt-5 sm:pt-7 space-y-6">
        
        {/* ============ BREADCRUMB & PAGE TITLE ============ */}
        <div>
          <Link
            href="/doctors"
            className="tap inline-flex items-center gap-1 text-xs font-semibold text-[#586577] hover:text-[#1D1F22] transition-colors mb-2"
          >
            <span>←</span>
            <span>All doctors</span>
          </Link>
          <h1
            className="text-4xl sm:text-5xl font-light tracking-tight text-[#1D1F22]"
            style={{ fontFamily: "'Inter Tight', sans-serif" }}
          >
            Book Your Consultation
          </h1>
        </div>

        {/* ============ MY BOOKED CONSULTATIONS (SHOWN ONLY WHEN A MEETING IS SCHEDULED) ============ */}
        {activeBooking && (() => {
          const activeList = myBookings
            .filter((b) => b.status === "confirmed" || b.status === "pending")
            .sort(
              (a, b) =>
                new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime()
            );
          const pastList = myBookings.filter(
            (b) => b.status !== "confirmed" && b.status !== "pending"
          );
          const visibleList = showPastBookings
            ? [...activeList, ...pastList]
            : activeList;

          return (
            <div className="bg-white rounded-[26px] p-5 sm:p-6 border border-slate-200/80 shadow-[0_8px_24px_rgba(29,31,34,0.03)] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-[#1D1F22]">
                    My booked consultations ({activeList.length})
                  </h2>
                  <p className="text-[11.5px] text-[#586577]">
                    Live appointments scheduled with AETHRIZ clinicians
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void loadMyBookings()}
                  className="px-3.5 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200/70 text-xs font-semibold text-[#1D1F22] transition-colors cursor-pointer"
                >
                  {loadingMyBookings ? "Refreshing..." : "Refresh"}
                </button>
              </div>

              <div className="space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {visibleList.map((b) => {
                        const dt = new Date(b.scheduledAt);
                        const when = Number.isNaN(dt.getTime())
                          ? "Scheduled"
                          : dt.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
                        return (
                          <div
                            key={b.id}
                            className="p-4 rounded-2xl bg-[#F8FAFC] border border-slate-200/80 flex flex-col justify-between gap-2"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <h3 className="text-sm font-bold text-[#1D1F22] truncate">
                                  {b.doctorName}
                                </h3>
                                <p className="text-[11px] text-[#586577] truncate">
                                  {b.doctorSpecialty} · {b.type === "offline" ? "In-clinic visit" : "Video consult"}
                                </p>
                              </div>
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase flex-shrink-0 ${
                                  b.status === "completed"
                                    ? "bg-emerald-100 text-emerald-700"
                                    : b.status === "cancelled"
                                      ? "bg-slate-200 text-slate-600"
                                      : b.status === "confirmed"
                                        ? "bg-rose-100 text-[#C8161F]"
                                        : "bg-amber-100 text-amber-700"
                                }`}
                              >
                                {b.status}
                              </span>
                            </div>
                            <p className="text-xs font-semibold text-[#1D1F22]">{when}</p>
                            {parseAppointmentNotes(b.notes).cleanNotes && (
                              <p className="text-[11px] text-[#475569] line-clamp-2">
                                {parseAppointmentNotes(b.notes).cleanNotes}
                              </p>
                            )}
                            {b.type !== "offline" && b.status !== "cancelled" && b.status !== "completed" && (() => {
                              const joinWindow = getJoinWindowState(b.scheduledAt, nowMs);
                              return (
                                <div className="pt-1">
                                  <button
                                    type="button"
                                    disabled={!joinWindow.canJoin}
                                    onClick={() => {
                                      if (!joinWindow.canJoin) return;
                                      setActiveVideoBooking({
                                        id: b.id,
                                        doctorName: b.doctorName,
                                        doctorSpecialty: b.doctorSpecialty,
                                        scheduledAt: when,
                                      });
                                    }}
                                    title={
                                      joinWindow.canJoin
                                        ? "Join your scheduled video consultation"
                                        : `Join opens ${JOIN_EARLY_MINUTES} minutes before the scheduled time`
                                    }
                                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#E3202B] hover:bg-[#c81922] disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed text-white text-[11px] font-semibold transition-colors cursor-pointer"
                                  >
                                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                                    </svg>
                                    {joinWindow.canJoin
                                      ? "Join Video Room"
                                      : `Opens ${JOIN_EARLY_MINUTES}m before`}
                                  </button>
                                </div>
                              );
                            })()}
                            {(() => {
                              const parsedMeta = parseAppointmentNotes(b.notes).meta;
                              const canReview =
                                b.status === "completed" ||
                                Boolean(parsedMeta.callStartedAt) ||
                                Boolean(parsedMeta.callEndedAt);
                              if (!canReview || b.status === "cancelled") return null;
                              const hasRated = typeof parsedMeta.patientRating === "number";
                              return (
                                <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
                                  {hasRated ? (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold">
                                      <span>★ {parsedMeta.patientRating}/5</span>
                                      <span className="text-amber-600">· Feedback shared</span>
                                    </span>
                                  ) : (
                                    <span className="text-[11px] text-[#586577]">
                                      Consultation completed
                                    </span>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setFeedbackBooking({
                                        id: b.id,
                                        doctorName: b.doctorName,
                                        initialRating: parsedMeta.patientRating ?? 5,
                                        initialFeedback: parsedMeta.patientFeedback ?? "",
                                        initialSharePublicly:
                                          parsedMeta.patientFeedbackPublic !== false,
                                      })
                                    }
                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white hover:bg-rose-50 border border-slate-200 hover:border-rose-200 text-[#1D1F22] hover:text-[#E3202B] text-[11px] font-semibold transition-colors cursor-pointer"
                                  >
                                    <span>{hasRated ? "Edit Feedback" : "Share Feedback"}</span>
                                  </button>
                                </div>
                              );
                            })()}
                          </div>
                        );
                      })}
                    </div>

                  {pastList.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowPastBookings((prev) => !prev)}
                      className="text-[11px] font-semibold text-[#586577] hover:text-[#1D1F22] transition-colors cursor-pointer"
                    >
                      {showPastBookings
                        ? `Hide past & cancelled (${pastList.length})`
                        : `Show past & cancelled (${pastList.length})`}
                    </button>
                  )}
                </div>
            </div>
          );
        })()}

        <PatientMissedConsultBanner
          onUpdated={() => {
            const s = getSession();
            if (s?.id) void loadMyBookings(s.id);
          }}
        />

        {/* ============ 2-COLUMN MAIN LAYOUT ============ */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          
          {/* ============ LEFT COLUMN: 4 BOOKING STEPS (7 COLS) ============ */}
          <div className="lg:col-span-7 space-y-5">
            
            {/* DOCTOR SUMMARY CARD WITH AMBIENT GRADIENT */}
            <div
              className="rounded-[28px] p-5 sm:p-6 border border-slate-200/80 shadow-[0_8px_30px_rgba(29,31,34,0.03)] flex flex-wrap sm:flex-nowrap items-center justify-between gap-4 relative overflow-hidden"
              style={{
                background: "linear-gradient(135deg, #FFFFFF 65%, #FFF0F2 100%)",
              }}
            >
              <div className="flex items-center gap-4 min-w-0">
                <div
                  className={`w-14 h-14 rounded-2xl ${doctor.avatarBg} ${doctor.avatarText} flex items-center justify-center font-bold text-lg shadow-2xs flex-shrink-0`}
                >
                  {doctor.initials}
                </div>

                <div className="min-w-0">
                  <h3 className="text-base sm:text-lg font-bold text-[#1D1F22]">
                    {doctor.name}
                  </h3>
                  <p className="text-xs text-[#586577] mt-0.5">
                    {doctor.specialty} · {doctor.experienceYears} yrs · {doctor.languages.join(", ")}
                  </p>

                  <div className="flex flex-wrap items-center gap-2 mt-1.5">
                    {doctor.isAiMatch && (
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold text-[#C8161F] bg-[#FFF1F2] border border-red-200/80">
                        AI match for your profile
                      </span>
                    )}
                    <span className="text-xs font-semibold text-[#1D1F22] flex items-center gap-1">
                      <span className="text-amber-500">★</span>
                      <span>{doctor.rating} · {doctor.reviewCount} reviews</span>
                    </span>
                  </div>
                </div>
              </div>

              {/* Change Doctor Button */}
              <button
                type="button"
                onClick={() => setShowDoctorPicker(!showDoctorPicker)}
                className="px-4 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-[#1D1F22] text-xs font-semibold transition-all cursor-pointer flex-shrink-0"
              >
                Change
              </button>
            </div>

            {/* DOCTOR PICKER DRAWER / MODAL */}
            {showDoctorPicker && (
              <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-lg space-y-2 ae-fade-in">
                <span className="text-[11px] font-mono uppercase tracking-wider text-[#586577] font-bold block mb-1">
                  Select a Different Doctor
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {doctorsList.map((doc) => (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => {
                        setSelectedDoctorId(doc.id);
                        setShowDoctorPicker(false);
                      }}
                      className={`text-left p-2.5 rounded-xl text-xs flex items-center justify-between transition-all cursor-pointer ${
                        selectedDoctorId === doc.id
                          ? "bg-red-50 border border-red-300 font-bold text-[#C8161F]"
                          : "bg-slate-50 hover:bg-slate-100 text-[#1D1F22] border border-slate-100"
                      }`}
                    >
                      <div>
                        <p className="font-semibold">{doc.name}</p>
                        <p className="text-[11px] text-[#586577]">{doc.specialty}</p>
                      </div>
                      <span className="text-xs font-bold">₹{doc.videoFee}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* STEP 1: HOW WOULD YOU LIKE TO CONSULT? */}
            <div className="bg-white rounded-[28px] p-6 border border-slate-200/80 shadow-[0_8px_30px_rgba(29,31,34,0.03)] space-y-3">
              <h4 className="text-sm font-bold text-[#1D1F22]">
                1 · How would you like to consult?
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {/* Option 1: Video Consult */}
                <div
                  onClick={() => setConsultType("video")}
                  className={`p-4 rounded-2xl transition-all cursor-pointer flex items-center gap-3.5 ${
                    consultType === "video"
                      ? "bg-red-50/40 border-2 border-red-400 ring-2 ring-red-100/60 shadow-xs"
                      : "bg-white border border-slate-200/80 hover:bg-slate-50"
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${
                      consultType === "video" ? "bg-red-100 text-[#C8161F]" : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                      <polygon points="23 7 16 12 23 17 23 7" />
                      <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
                    </svg>
                  </div>
                  <div>
                    <h5 className="text-xs font-bold text-[#1D1F22]">Video consult</h5>
                    <p className="text-[11px] text-[#586577] mt-0.5">
                      From home · ₹{doctor.videoFee}
                    </p>
                  </div>
                </div>

                {/* Option 2: In-clinic Visit */}
                <div
                  onClick={() => setConsultType("clinic")}
                  className={`p-4 rounded-2xl transition-all cursor-pointer flex items-center gap-3.5 ${
                    consultType === "clinic"
                      ? "bg-red-50/40 border-2 border-red-400 ring-2 ring-red-100/60 shadow-xs"
                      : "bg-white border border-slate-200/80 hover:bg-slate-50"
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${
                      consultType === "clinic" ? "bg-red-100 text-[#C8161F]" : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                      <path d="M3 21h18M9 8h1M9 12h1M9 16h1M14 8h1M14 12h1M14 16h1M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16" />
                    </svg>
                  </div>
                  <div>
                    <h5 className="text-xs font-bold text-[#1D1F22]">In-clinic visit</h5>
                    <p className="text-[11px] text-[#586577] mt-0.5 truncate">
                      {doctor.clinicArea} · ₹{doctor.clinicFee}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* STEP 2 & 3: DATE & TIME SELECTOR CONTAINER */}
            <div className="bg-white rounded-[28px] p-6 sm:p-7 border border-slate-200/80 shadow-[0_8px_30px_rgba(29,31,34,0.03)] space-y-6">
              
              {/* STEP 2: PICK A DATE */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold text-[#1D1F22]">
                    2 · Pick a date
                  </h4>
                  <span className="text-xs font-medium text-[#586577]">
                    {CALENDAR_DAYS[0]?.monthLabel} – {CALENDAR_DAYS[CALENDAR_DAYS.length - 1]?.monthLabel} {new Date().getFullYear()}
                  </span>
                </div>

                {/* Horizontal Date Picker Strip Matching Exact Mockup */}
                <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
                  {CALENDAR_DAYS.map((day) => {
                    const isSelected = selectedDate.id === day.id;
                    return (
                      <button
                        key={day.id}
                        type="button"
                        onClick={() => {
                          setSelectedDate(day);
                          // Reset time to ensure active choice on date switch
                          setSelectedTime(null);
                        }}
                        className={`flex-1 min-w-[58px] py-3 px-2 rounded-2xl flex flex-col items-center justify-center transition-all cursor-pointer ${
                          isSelected
                            ? "bg-[#18191E] text-white shadow-md scale-[1.03]"
                            : "bg-white text-[#1D1F22] border border-slate-200/80 hover:bg-slate-50"
                        }`}
                      >
                        <span className={`text-[11px] ${isSelected ? "text-white/80" : "text-[#586577]"}`}>
                          {day.dayLabel}
                        </span>
                        <span className="text-base sm:text-lg font-bold my-0.5">
                          {day.dayNumber}
                        </span>
                        <span className={`text-[11px] uppercase font-mono ${isSelected ? "text-white/70" : "text-[#586577]"}`}>
                          {day.monthLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* STEP 3: CHOOSE A TIME */}
              <div className="space-y-4 pt-3 border-t border-slate-100">
                <h4 className="text-sm font-bold text-[#1D1F22]">
                  3 · Choose a time
                </h4>

                {/* Morning Slots */}
                <div className="space-y-1.5">
                  <span className="text-[11px] text-[#586577] font-medium block">
                    Morning
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {slotsForSelectedDate.morning.map((slot) => {
                      const isSelected = selectedTime === slot.time;
                      return (
                        <button
                          key={slot.time}
                          type="button"
                          disabled={!slot.available}
                          onClick={() => slot.available && setSelectedTime(slot.time)}
                          className={`py-2 px-1 rounded-xl text-xs font-semibold transition-all text-center ${
                            !slot.available
                              ? "bg-slate-100/60 text-[#586577] line-through cursor-not-allowed border border-slate-200/40"
                              : isSelected
                              ? "bg-[#E3202B] text-white shadow-sm ring-2 ring-red-200"
                              : "bg-white border border-slate-200/80 text-[#1D1F22] hover:bg-slate-50 cursor-pointer"
                          }`}
                        >
                          {slot.time}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Afternoon Slots */}
                <div className="space-y-1.5">
                  <span className="text-[11px] text-[#586577] font-medium block">
                    Afternoon
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {slotsForSelectedDate.afternoon.map((slot) => {
                      const isSelected = selectedTime === slot.time;
                      return (
                        <button
                          key={slot.time}
                          type="button"
                          disabled={!slot.available}
                          onClick={() => slot.available && setSelectedTime(slot.time)}
                          className={`py-2 px-1 rounded-xl text-xs font-semibold transition-all text-center ${
                            !slot.available
                              ? "bg-slate-100/60 text-[#586577] line-through cursor-not-allowed border border-slate-200/40"
                              : isSelected
                              ? "bg-[#E3202B] text-white shadow-sm ring-2 ring-red-200"
                              : "bg-white border border-slate-200/80 text-[#1D1F22] hover:bg-slate-50 cursor-pointer"
                          }`}
                        >
                          {slot.time}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Evening Slots */}
                <div className="space-y-1.5">
                  <span className="text-[11px] text-[#586577] font-medium block">
                    Evening
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {slotsForSelectedDate.evening.map((slot) => {
                      const isSelected = selectedTime === slot.time;
                      return (
                        <button
                          key={slot.time}
                          type="button"
                          disabled={!slot.available}
                          onClick={() => slot.available && setSelectedTime(slot.time)}
                          className={`py-2 px-1 rounded-xl text-xs font-semibold transition-all text-center ${
                            !slot.available
                              ? "bg-slate-100/60 text-[#586577] line-through cursor-not-allowed border border-slate-200/40"
                              : isSelected
                              ? "bg-[#E3202B] text-white shadow-sm ring-2 ring-red-200"
                              : "bg-white border border-slate-200/80 text-[#1D1F22] hover:bg-slate-50 cursor-pointer"
                          }`}
                        >
                          {slot.time}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

            </div>

            {/* STEP 4: WHAT WOULD YOU LIKE TO DISCUSS? */}
            <div className="bg-white rounded-[28px] p-6 border border-slate-200/80 shadow-[0_8px_30px_rgba(29,31,34,0.03)] space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold text-[#1D1F22]">
                  4 · What would you like to discuss?
                </h4>
                <span className="text-xs text-[#586577]">Optional</span>
              </div>

              <textarea
                rows={3}
                value={discussNotes}
                onChange={(e) => setDiscussNotes(e.target.value)}
                placeholder="e.g. My HbA1c is borderline — how should I change my diet?"
                className="w-full p-4 rounded-2xl border border-slate-200/90 text-xs sm:text-sm text-[#1D1F22] placeholder:text-[#586577] focus:outline-none focus:border-[#E3202B] transition-colors resize-none"
              />

              {/* Share AETHRIZ Health Summary Banner */}
              <div
                className="p-4 rounded-2xl flex items-center justify-between gap-4 border transition-all"
                style={{
                  background: "linear-gradient(135deg, #FFF9FA 0%, #FFF1F3 100%)",
                  borderColor: "rgba(244, 63, 94, 0.2)",
                }}
              >
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-xl bg-[#E3202B] text-white flex items-center justify-center flex-shrink-0 shadow-2xs">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="white">
                      <path d="M12 2L14.5 9.5L22 12L14.5 14.5L12 22L9.5 14.5L2 12L9.5 9.5L12 2Z" />
                    </svg>
                  </div>
                  <div>
                    <h5 className="text-xs font-bold text-[#1D1F22]">
                      Share my AETHRIZ health summary
                    </h5>
                    <p className="text-[11px] text-[#586577] mt-0.5">
                      The doctor sees your biomarkers and trends before the visit.
                    </p>
                  </div>
                </div>

                {/* Toggle Switch */}
                <button
                  type="button"
                  role="switch"
                  aria-label="Share health summary"
                  aria-checked={shareHealthSummary}
                  onClick={() => setShareHealthSummary(!shareHealthSummary)}
                  className={`tap-area w-11 h-6 rounded-full transition-colors cursor-pointer p-0.5 flex items-center flex-shrink-0 ${
                    shareHealthSummary ? "bg-[#E3202B]" : "bg-slate-300"
                  }`}
                >
                  <div
                    className={`w-5 h-5 rounded-full bg-white shadow-md transform transition-transform ${
                      shareHealthSummary ? "translate-x-5" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>
            </div>

          </div>

          {/* ============ RIGHT COLUMN: DARK OBSIDIAN BOOKING SUMMARY CARD (5 COLS) ============ */}
          <div className="lg:col-span-5 sticky top-24">
            <div
              className="rounded-[28px] p-7 text-white shadow-[0_24px_50px_rgba(0,0,0,0.3)] relative overflow-hidden flex flex-col justify-between"
              style={{
                background: "linear-gradient(145deg, #18191E 0%, #15161A 50%, #201116 100%)",
              }}
            >
              {/* Soft Ambient Diffuse Red Glow in Corner */}
              <div
                className="absolute -top-12 -right-12 w-44 h-44 rounded-full pointer-events-none"
                style={{
                  background: "radial-gradient(circle, rgba(227,32,43,0.3) 0%, transparent 70%)",
                  filter: "blur(32px)",
                }}
              />

              <div className="relative z-10 space-y-4">
                <span className="text-[11px] font-mono tracking-widest text-[#FF6B6F] uppercase font-bold block">
                  BOOKING SUMMARY
                </span>

                {/* Summary Rows Table */}
                <div className="space-y-3 text-xs pt-1">
                  <div className="flex items-center justify-between">
                    <span className="text-white/60">Doctor</span>
                    <span className="font-semibold text-white">{doctor.name}</span>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-white/60">Type</span>
                    <span className="font-semibold text-white capitalize">
                      {consultType === "video" ? "Video consult" : "In-clinic visit"}
                    </span>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-white/60">Date</span>
                    <span className="font-semibold text-white">
                      {selectedDate.fullDateLabel}
                    </span>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-white/60">Time</span>
                    {selectedTime ? (
                      <span className="font-bold text-white bg-white/10 px-2.5 py-0.5 rounded-full border border-white/20">
                        {selectedTime}
                      </span>
                    ) : (
                      <span className="font-semibold text-[#FF6B6F] animate-pulse">
                        Select a time
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-white/60">Health summary</span>
                    <span className={`font-semibold ${shareHealthSummary ? "text-emerald-400" : "text-slate-400"}`}>
                      {shareHealthSummary ? "Shared" : "Not shared"}
                    </span>
                  </div>
                </div>

                {/* Patient Details & AI Health Analysis Description */}
                <div className="rounded-2xl bg-white/[0.06] border border-white/10 p-3.5 space-y-2 text-[11px]">
                  <div className="flex items-center justify-between">
                    <span className="font-mono uppercase tracking-wider text-[#FF8A90] font-bold">
                      Patient &amp; AI Report Attached
                    </span>
                    <span className="text-white/60">
                      {healthReport ? `${healthReport.age}y · ${healthReport.dietPreference}` : patientUser?.diet || "Vegetarian"}
                    </span>
                  </div>
                  <p className="text-white/85 font-medium">
                    {patientUser?.name || "Priyadarshini Rao"}
                    {patientUser?.email ? ` · ${patientUser.email}` : ""}
                  </p>
                  {shareHealthSummary && healthReport ? (
                    <div className="pt-1.5 border-t border-white/10 text-white/75 space-y-1">
                      <p>
                        <strong className="text-white">Vitality {healthReport.vitalityScore}/100:</strong>{" "}
                        {healthReport.summary}
                      </p>
                      <p className="text-emerald-300/90">
                        Goal: {healthReport.healthGoal} · Generated {healthReport.generatedAt}
                      </p>
                    </div>
                  ) : (
                    <p className="text-white/55">
                      {shareHealthSummary
                        ? "Baseline profile & goals will be shared. Complete a Health Check-in to attach BP & sugar metrics."
                        : "Health analysis report will not be attached to this booking."}
                    </p>
                  )}
                </div>

                {/* Divider */}
                <div className="border-t border-white/10 pt-4 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-white/60">Consultation fee</span>
                    <span className="font-semibold text-white">₹{consultationFee}</span>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-white/60">Platform fee</span>
                    <span className="font-semibold text-white">₹{platformFee}</span>
                  </div>
                </div>

                {/* Total Row */}
                <div className="border-t border-white/10 pt-4 flex items-baseline justify-between">
                  <span className="text-sm font-semibold text-white/80">Total</span>
                  <span className="text-3xl font-extrabold text-white">
                    ₹{totalAmount}
                  </span>
                </div>

                {bookingError && (
                  <div className="p-2.5 rounded-xl bg-red-500/20 border border-red-400/40 text-red-200 text-xs font-medium">
                    {bookingError}
                  </div>
                )}

                {/* Primary CTA Button */}
                <button
                  type="button"
                  disabled={!selectedTime || isProcessing}
                  onClick={handleConfirmBooking}
                  className={`w-full py-4 rounded-full text-xs font-semibold tracking-wide transition-all active:scale-95 cursor-pointer mt-2 shadow-lg flex items-center justify-center gap-2 ${
                    !selectedTime
                      ? "bg-white/10 text-white/40 cursor-not-allowed"
                      : "bg-[#E3202B] hover:bg-[#C8161F] text-white shadow-red-900/30 font-bold"
                  }`}
                >
                  {isProcessing ? (
                    <div className="flex items-center gap-2">
                      <div className="w-4 h-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                      <span>Confirming appointment...</span>
                    </div>
                  ) : !selectedTime ? (
                    <span>Choose a time to continue</span>
                  ) : (
                    <span>Confirm & Pay ₹{totalAmount} →</span>
                  )}
                </button>

                {/* Cancellation Note */}
                <p className="text-center text-[11px] text-white/50 pt-1 flex items-center justify-center gap-1.5">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                  </svg>
                  <span>Free cancellation up to 4 hours before</span>
                </p>
              </div>
            </div>
          </div>

        </div>

      </main>

      {/* ============ ANIMATED BOOKING SUCCESS MODAL ============ */}
      {bookingConfirmed && (
        <div className="dialog-overlay z-50 bg-black/70 backdrop-blur-sm ae-fade-in">
          <div role="dialog" aria-modal="true" aria-label="Appointment confirmed" className="bg-white rounded-[32px] max-w-lg w-full p-6 sm:p-8 shadow-2xl border border-slate-100 text-center relative overflow-clip">
            <DialogBehavior />
            
            {/* Ambient Success Halo */}
            <div
              className="absolute -top-16 left-1/2 -translate-x-1/2 w-48 h-48 rounded-full pointer-events-none"
              style={{
                background: "radial-gradient(circle, rgba(16,185,129,0.2) 0%, transparent 70%)",
                filter: "blur(32px)",
              }}
            />

            {/* Pulsing Animated Checkmark Ring */}
            <div className="w-16 h-16 rounded-full bg-emerald-50 text-emerald-700 border-2 border-emerald-400 mx-auto flex items-center justify-center text-2xl font-bold shadow-lg animate-bounce">
              ✓
            </div>

            <span className="text-[11px] font-mono tracking-widest uppercase text-emerald-700 font-bold block mt-4">
              APPOINTMENT CONFIRMED · #AETH-88219
            </span>

            <h3 className="text-2xl font-bold text-[#1D1F22] mt-1 tracking-tight">
              You&apos;re all set with {doctor.name}!
            </h3>

            <p className="text-xs text-[#586577] mt-2 max-w-sm mx-auto leading-relaxed">
              We&apos;ve sent the calendar invite and confirmation SMS to your registered contact.
            </p>

            {/* Appointment Details Box */}
            <div className="bg-[#F8FAFC] rounded-2xl p-4 my-5 border border-slate-200/80 text-left text-xs space-y-2">
              <div className="flex justify-between">
                <span className="text-[#586577]">Date & Time</span>
                <span className="font-bold text-[#1D1F22]">
                  {selectedDate.fullDateLabel} at {selectedTime}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#586577]">Consultation Format</span>
                <span className="font-bold text-[#1D1F22] capitalize">
                  {consultType === "video" ? "Secure Video Room" : `In-clinic (${doctor.clinicArea})`}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#586577]">AETHRIZ Clinical Summary</span>
                <span className="font-bold text-emerald-600">Synced to Doctor</span>
              </div>
              {consultType === "video" && (
                <div className="pt-2 border-t border-slate-200/60 flex items-center justify-between">
                  <span className="text-[#586577]">Encrypted Video Link</span>
                  <span className="font-mono text-[#C8161F] font-semibold text-[11px] truncate max-w-[200px]">
                    meet.aethriz.com/consult/88219
                  </span>
                </div>
              )}
            </div>

            {/* CTAs */}
            <div className="flex flex-col sm:flex-row items-center gap-3">
              <Link
                href="/dashboard"
                className="tap inline-flex items-center justify-center w-full py-3.5 rounded-full bg-[#18191E] hover:bg-black text-white text-xs font-semibold shadow-md active:scale-95 transition-all text-center"
              >
                Go to Dashboard
              </Link>
              <button
                type="button"
                onClick={() => setBookingConfirmed(false)}
                className="w-full py-3 rounded-full bg-slate-100 hover:bg-slate-200 text-[#1D1F22] text-xs font-semibold transition-all cursor-pointer"
              >
                Close & Review
              </button>
            </div>
          </div>
        </div>
      )}
      {/* ============ PATIENT LIVE VIDEO TELECONSULT ROOM ============ */}
      {activeVideoBooking && (
        <ConsultationVideoRoom
          appointmentId={activeVideoBooking.id}
          role="patient"
          localName={patientUser?.name || "Patient"}
          remoteName={activeVideoBooking.doctorName}
          onClose={() => setActiveVideoBooking(null)}
          onCallUpdated={() => {
            void loadMyBookings();
          }}
        />
      )}

      {feedbackBooking && (
        <DoctorFeedbackModal
          appointmentId={feedbackBooking.id}
          doctorName={feedbackBooking.doctorName}
          initialRating={feedbackBooking.initialRating}
          initialFeedback={feedbackBooking.initialFeedback}
          initialSharePublicly={feedbackBooking.initialSharePublicly}
          onClose={() => setFeedbackBooking(null)}
          onSubmitted={() => {
            void loadMyBookings();
          }}
        />
      )}
    </div>
  );
}

export default function BookingPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F4F5F8] flex items-center justify-center">
          <div className="w-8 h-8 rounded-full border-2 border-red-200 border-t-[#E3202B] animate-spin" />
        </div>
      }
    >
      <BookingPageContent />
    </Suspense>
  );
}

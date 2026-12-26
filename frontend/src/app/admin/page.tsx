"use client";

import DialogBehavior from "@/components/common/DialogBehavior";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  ShieldAlert,
  Lock,
  LogOut,
  Users,
  Stethoscope,
  UserCheck,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Search,
  Eye,
  EyeOff,
  Clock,
  Phone,
  Mail,
  MapPin,
  BadgeCheck,
  AlertCircle,
  FileText,
  FileCheck2,
  ExternalLink,
  Newspaper,
  Activity,
  X,
} from "lucide-react";
import Footer from "@/components/navigation/Footer";
import AethrizLoader from "@/components/common/AethrizLoader";
import { useAuth } from "@/context/AuthContext";
import { saveSession, clearSession } from "@/lib/auth";
import { parseAppointmentNotes } from "@/lib/appointmentAttendance";
import { getErrorMessage } from "@backend/lib/supabase/config";

interface AdminUserItem {
  id: string;
  userId: string;
  name: string;
  email: string;
  phone: string;
  gender: string;
  dob: string | null;
  address: string;
  diet: string;
  goals: string[];
  language: string;
  medicalHistory: string;
  bp: string;
  status: string;
  createdAt: string | null;
}

interface AdminDoctorItem {
  id: string;
  userId: string;
  name: string;
  email: string;
  phone: string;
  specialization: string;
  qualification: string;
  experience: number;
  registrationNo: string;
  bio: string;
  hospital: string;
  location: string;
  languages: string[];
  videoFee: number;
  clinicFee: number;
  documentName: string;
  documentPath: string;
  documentMime: string;
  documentUploadedAt: string | null;
  isAvailable: boolean;
  verificationStatus: "pending" | "verified" | "rejected";
  statusLabel: "Unverified" | "Verified" | "Declined";
  createdAt: string | null;
}

interface AdminArticleItem {
  id: string;
  doctorId: string;
  authorName: string;
  authorEmail: string;
  authorSpecialization: string;
  authorRegNo: string;
  authorVerificationStatus: "pending" | "verified" | "rejected";
  title: string;
  content: string;
  category: string;
  status: "pending" | "published" | "rejected";
  coverImage: string | null;
  createdAt: string;
  updatedAt: string;
  latestReview: {
    decision: string | null;
    notes: string | null;
    createdAt: string;
  } | null;
}

interface AdminAuditItem {
  id: string;
  actorId: string;
  actorRole: string;
  action: string;
  targetTable: string;
  targetId: string;
  createdAt: string;
}

interface AdminAppointmentItem {
  id: string;
  patientName: string;
  patientEmail: string;
  doctorId: string;
  doctorName: string;
  doctorSpecialization: string;
  scheduledAt: string;
  status: string;
  notes: string;
  createdAt: string;
}

interface AdminTeamApplicationItem {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  role: string;
  licenseNo: string;
  hospitalAffiliation: string;
  yearsExperience: string;
  cvFileName: string;
  statement: string;
  createdAt: string;
}

interface AdminContactInquiryItem {
  id: string;
  name: string;
  email: string;
  phone: string;
  subject: string;
  message: string;
  createdAt: string;
}

interface TrialMonitorItem {
  phone: string;
  otpRequests: number;
  lastRequestedAt: string;
}

interface AdminStats {
  totalUsers: number;
  totalDoctors: number;
  verifiedDoctors: number;
  unverifiedDoctors: number;
  declinedDoctors: number;
  totalArticles: number;
  pendingArticles: number;
  publishedArticles: number;
  rejectedArticles: number;
  totalAppointments?: number;
  totalTeamApplications?: number;
  totalContactInquiries?: number;
}

interface DocumentPreviewState {
  doctorName: string;
  registrationNo: string;
  loading: boolean;
  hasFile: boolean;
  fileName: string | null;
  mimeType: string | null;
  signedUrl: string | null;
  uploadedAt: string | null;
  message?: string;
  error?: string;
}

type SectionTab = "overview" | "doctors" | "articles" | "operations" | "users" | "audit";
type DoctorFilter = "all" | "pending" | "verified" | "rejected";
type ArticleFilter = "all" | "pending" | "published" | "rejected";

export default function AdminDashboardPage() {
  const router = useRouter();
  const { logout } = useAuth();

  // Admin auth gate
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState(false);
  const [adminEmailDisplay, setAdminEmailDisplay] = useState("Administrator");

  // Login state
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState("");

  // Live database state
  const [usersList, setUsersList] = useState<AdminUserItem[]>([]);
  const [doctorsList, setDoctorsList] = useState<AdminDoctorItem[]>([]);
  const [doctorRequests, setDoctorRequests] = useState<AdminDoctorItem[]>([]);
  const [articlesList, setArticlesList] = useState<AdminArticleItem[]>([]);
  const [pendingArticles, setPendingArticles] = useState<AdminArticleItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditItem[]>([]);
  const [appointmentsList, setAppointmentsList] = useState<AdminAppointmentItem[]>([]);
  const [teamApplications, setTeamApplications] = useState<AdminTeamApplicationItem[]>([]);
  const [contactInquiries, setContactInquiries] = useState<AdminContactInquiryItem[]>([]);
  const [trialAbuseSignals, setTrialAbuseSignals] = useState<TrialMonitorItem[]>([]);
  const [stats, setStats] = useState<AdminStats>({
    totalUsers: 0,
    totalDoctors: 0,
    verifiedDoctors: 0,
    unverifiedDoctors: 0,
    declinedDoctors: 0,
    totalArticles: 0,
    pendingArticles: 0,
    publishedArticles: 0,
    rejectedArticles: 0,
  });

  const [isLoadingData, setIsLoadingData] = useState(false);
  const [dataError, setDataError] = useState("");
  const [actionMessage, setActionMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [busyDoctorId, setBusyDoctorId] = useState<string | null>(null);
  const [busyArticleId, setBusyArticleId] = useState<string | null>(null);

  // Navigation & filters
  const [activeTab, setActiveTab] = useState<SectionTab>("overview");
  const [doctorFilter, setDoctorFilter] = useState<DoctorFilter>("all");
  const [articleFilter, setArticleFilter] = useState<ArticleFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Modals
  const [docPreview, setDocPreview] = useState<DocumentPreviewState | null>(null);
  const [articlePreview, setArticlePreview] = useState<AdminArticleItem | null>(null);
  const [reviewNotes, setReviewNotes] = useState("");
  const [editingDoctor, setEditingDoctor] = useState<AdminDoctorItem | null>(null);
  const [savingDoctorEdit, setSavingDoctorEdit] = useState(false);

  const fetchAdminData = useCallback(async () => {
    setIsLoadingData(true);
    setDataError("");
    try {
      const res = await fetch("/api/admin/data", { cache: "no-store" });
      if (res.status === 401) {
        setIsAdminAuthenticated(false);
        router.replace("/login");
        return;
      }
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Unable to load administrator data.");
      }

      setUsersList(json.users || []);
      setDoctorsList(json.doctors || []);
      setDoctorRequests(json.doctorRequests || []);
      setArticlesList(json.articles || []);
      setPendingArticles(json.pendingArticles || []);
      setAuditLogs(json.auditLogs || []);
      setAppointmentsList(json.appointments || []);
      setTeamApplications(json.teamApplications || []);
      setContactInquiries(json.contactInquiries || []);
      setTrialAbuseSignals(json.trialAbuseSignals || []);
      if (json.stats) {
        setStats(json.stats);
      }
    } catch (err: unknown) {
      setDataError(getErrorMessage(err, "Failed to fetch live database records."));
    } finally {
      setIsLoadingData(false);
    }
  }, [router]);

  useEffect(() => {
    let mounted = true;
    async function checkAuth() {
      try {
        const res = await fetch("/api/auth/admin-login", { cache: "no-store" });
        const json = await res.json();
        if (!mounted) return;
        const resolvedEmail = json.admin?.email || json.user?.email;
        if (json.authenticated && resolvedEmail) {
          setIsAdminAuthenticated(true);
          setAdminEmailDisplay(resolvedEmail);
          await fetchAdminData();
        } else {
          setIsAdminAuthenticated(false);
          router.replace("/login");
        }
      } catch {
        if (mounted) {
          setIsAdminAuthenticated(false);
          router.replace("/login");
        }
      } finally {
        if (mounted) setIsCheckingAuth(false);
      }
    }
    checkAuth();
    return () => {
      mounted = false;
    };
  }, [fetchAdminData, router]);

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError("");
    setLoginLoading(true);
    try {
      const res = await fetch("/api/auth/admin-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: loginEmail.trim(),
          password: loginPassword,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setLoginError(json.error || "Invalid administrator credentials.");
        setLoginLoading(false);
        return;
      }

      const adminUser = {
        id: "admin-aethriz",
        name: "AETHRIZ Administrator",
        email: json.admin?.email || loginEmail.trim(),
        phone: "",
        role: "admin" as const,
      };
      saveSession(adminUser);
      try {
        localStorage.setItem(
          "aethriz_auth_user",
          JSON.stringify({
            id: adminUser.id,
            email: adminUser.email,
            fullName: adminUser.name,
            role: "admin",
          })
        );
        window.dispatchEvent(new Event("aethriz-session-change"));
      } catch {
        // ignore storage errors
      }

      setAdminEmailDisplay(adminUser.email);
      setIsAdminAuthenticated(true);
      setLoginPassword("");
      await fetchAdminData();
    } catch {
      setLoginError("Unable to reach administrator authentication service.");
    } finally {
      setLoginLoading(false);
    }
  };

  const handleAdminLogout = async () => {
    setIsCheckingAuth(true);
    try {
      await fetch("/api/auth/admin-login", { method: "DELETE" });
    } catch {
      // ignore
    }
    clearSession();
    await logout();
    if (typeof window !== "undefined") {
      window.location.replace("/login");
    } else {
      router.replace("/login");
    }
  };

  const handleDoctorVerification = async (
    doctor: AdminDoctorItem,
    action: "accept" | "decline" | "unverify"
  ) => {
    setBusyDoctorId(doctor.id);
    setActionMessage(null);
    try {
      const res = await fetch("/api/admin/doctors/verify", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ doctorId: doctor.id, action }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to update doctor verification status.");
      }

      const verb =
        action === "accept"
          ? "approved and verified for patient discovery & article publishing"
          : action === "decline"
          ? "declined"
          : "reset to pending review";

      setActionMessage({
        type: "success",
        text: `${doctor.name} has been ${verb}.`,
      });
      await fetchAdminData();
    } catch (err: unknown) {
      setActionMessage({
        type: "error",
        text: getErrorMessage(err, "Unable to update verification status."),
      });
    } finally {
      setBusyDoctorId(null);
    }
  };

  const handleOpenDocument = async (doctor: AdminDoctorItem) => {
    setDocPreview({
      doctorName: doctor.name,
      registrationNo: doctor.registrationNo,
      loading: true,
      hasFile: false,
      fileName: doctor.documentName || null,
      mimeType: doctor.documentMime || null,
      signedUrl: null,
      uploadedAt: doctor.documentUploadedAt,
    });

    try {
      const res = await fetch(
        `/api/admin/doctors/document?doctorId=${encodeURIComponent(doctor.id)}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Unable to fetch verification document.");
      }

      setDocPreview({
        doctorName: doctor.name,
        registrationNo: doctor.registrationNo,
        loading: false,
        hasFile: Boolean(json.hasFile),
        fileName: json.fileName || null,
        mimeType: json.mimeType || null,
        signedUrl: json.signedUrl || null,
        uploadedAt: json.uploadedAt || null,
        message: json.message,
      });
    } catch (err: unknown) {
      setDocPreview({
        doctorName: doctor.name,
        registrationNo: doctor.registrationNo,
        loading: false,
        hasFile: false,
        fileName: doctor.documentName || null,
        mimeType: doctor.documentMime || null,
        signedUrl: null,
        uploadedAt: doctor.documentUploadedAt,
        error: getErrorMessage(err, "Failed to load verification document."),
      });
    }
  };

  const openArticleReviewModal = (art: AdminArticleItem) => {
    setArticlePreview(art);
    setReviewNotes(art.latestReview?.notes || "");
  };

  const manageRecord = async (
    type: "appointment" | "user",
    id: string,
    action: "cancel" | "suspend" | "activate",
    question: string
  ) => {
    if (!window.confirm(question)) return;
    setActionMessage(null);
    const res = await fetch("/api/admin/manage", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type, id, action }),
    }).catch(() => null);
    const json = await res?.json().catch(() => null);
    if (!res?.ok || !json?.success) {
      setActionMessage({ type: "error", text: json?.error || "Unable to make the change." });
      return;
    }
    setActionMessage({ type: "success", text: "Saved." });
    await fetchAdminData();
  };

  const handleToggleDoctorAvailability = async (doc: AdminDoctorItem) => {
    setBusyDoctorId(doc.id);
    setActionMessage(null);
    try {
      const nextAvailable = !doc.isAvailable;
      const res = await fetch("/api/admin/doctors/update", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          doctorId: doc.id,
          isAvailable: nextAvailable,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to toggle availability.");
      }
      setActionMessage({
        type: "success",
        text: `${doc.name} booking availability is now ${nextAvailable ? "Available (Web + Mobile Synced)" : "Paused"}.`,
      });
      await fetchAdminData();
    } catch (err: unknown) {
      setActionMessage({
        type: "error",
        text: getErrorMessage(err, "Unable to update doctor availability."),
      });
    } finally {
      setBusyDoctorId(null);
    }
  };

  const handleSaveDoctorEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDoctor) return;
    setSavingDoctorEdit(true);
    setActionMessage(null);
    try {
      const res = await fetch("/api/admin/doctors/update", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          doctorId: editingDoctor.id,
          name: editingDoctor.name,
          specialization: editingDoctor.specialization,
          qualification: editingDoctor.qualification,
          experience: Number(editingDoctor.experience) || 0,
          registrationNo: editingDoctor.registrationNo,
          hospital: editingDoctor.hospital,
          location: editingDoctor.location,
          videoFee: Number(editingDoctor.videoFee) || 800,
          clinicFee: Number(editingDoctor.clinicFee) || 1000,
          bio: editingDoctor.bio,
          isAvailable: editingDoctor.isAvailable,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to save doctor profile.");
      }
      setActionMessage({
        type: "success",
        text: `${editingDoctor.name} profile updated and synced with directory & bookings.`,
      });
      setEditingDoctor(null);
      await fetchAdminData();
    } catch (err: unknown) {
      setActionMessage({
        type: "error",
        text: getErrorMessage(err, "Unable to save doctor changes."),
      });
    } finally {
      setSavingDoctorEdit(false);
    }
  };

  const handleArticleReview = async (
    article: AdminArticleItem,
    action: "approve" | "reject" | "pending",
    customNotes?: string
  ) => {
    setBusyArticleId(article.id);
    setActionMessage(null);
    try {
      const res = await fetch("/api/admin/articles/review", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          articleId: article.id,
          action,
          notes: customNotes ?? (articlePreview?.id === article.id ? reviewNotes : ""),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to update article status.");
      }

      const verb =
        action === "approve"
          ? "approved and automatically published to the patient feed"
          : action === "reject"
          ? "declined"
          : "moved back to pending review";

      setActionMessage({
        type: "success",
        text: `"${article.title}" by ${article.authorName} has been ${verb}.`,
      });
      setArticlePreview(null);
      setReviewNotes("");
      await fetchAdminData();
    } catch (err: unknown) {
      setActionMessage({
        type: "error",
        text: getErrorMessage(err, "Unable to review article."),
      });
    } finally {
      setBusyArticleId(null);
    }
  };

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredUsers = useMemo(() => {
    if (!normalizedQuery) return usersList;
    return usersList.filter(
      (u) =>
        u.name.toLowerCase().includes(normalizedQuery) ||
        u.email.toLowerCase().includes(normalizedQuery) ||
        u.phone.toLowerCase().includes(normalizedQuery) ||
        u.address.toLowerCase().includes(normalizedQuery)
    );
  }, [usersList, normalizedQuery]);

  const filteredDoctors = useMemo(() => {
    return doctorsList.filter((d) => {
      if (doctorFilter !== "all" && d.verificationStatus !== doctorFilter) {
        return false;
      }
      if (!normalizedQuery) return true;
      return (
        d.name.toLowerCase().includes(normalizedQuery) ||
        d.email.toLowerCase().includes(normalizedQuery) ||
        d.specialization.toLowerCase().includes(normalizedQuery) ||
        d.registrationNo.toLowerCase().includes(normalizedQuery) ||
        d.hospital.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [doctorsList, doctorFilter, normalizedQuery]);

  const filteredArticles = useMemo(() => {
    return articlesList.filter((a) => {
      if (articleFilter !== "all" && a.status !== articleFilter) {
        return false;
      }
      if (!normalizedQuery) return true;
      return (
        a.title.toLowerCase().includes(normalizedQuery) ||
        a.authorName.toLowerCase().includes(normalizedQuery) ||
        a.category.toLowerCase().includes(normalizedQuery) ||
        a.content.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [articlesList, articleFilter, normalizedQuery]);

  const formatDate = (iso: string | null) => {
    if (!iso) return "—";
    try {
      return new Date(iso).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      });
    } catch {
      return "—";
    }
  };

  const renderVerificationBadge = (status: AdminDoctorItem["verificationStatus"]) => {
    if (status === "verified") {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
          <BadgeCheck className="w-3.5 h-3.5 text-emerald-600" />
          Verified
        </span>
      );
    }
    if (status === "rejected") {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
          <XCircle className="w-3.5 h-3.5 text-rose-600" />
          Declined
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
        <Clock className="w-3.5 h-3.5 text-amber-600" />
        Pending Review
      </span>
    );
  };

  const renderArticleStatusBadge = (status: AdminArticleItem["status"]) => {
    if (status === "published") {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
          <CheckCircle2 className="w-3.5 h-3.5" />
          Published Live
        </span>
      );
    }
    if (status === "rejected") {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
          <XCircle className="w-3.5 h-3.5" />
          Declined
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
        <Clock className="w-3.5 h-3.5" />
        Pending Approval
      </span>
    );
  };

  // =========================================================================
  // RENDER: LOADING / REDIRECTING AUTH STATE (No duplicate login flash)
  // =========================================================================
  if (isCheckingAuth || !isAdminAuthenticated) {
    return (
      <AethrizLoader
        label={isCheckingAuth ? "Loading Admin Portal..." : "Redirecting to Sign In..."}
      />
    );
  }

  // =========================================================================
  // RENDER: ADMIN LOGIN GATE (Dashboard / Overview Theme)
  // =========================================================================
  if (!isAdminAuthenticated) {
    return (
      <div className="min-h-screen bg-[#F4F6F9] text-[#1D1F22] relative overflow-hidden flex flex-col">
        <div className="ae-top-nav-glow" />

        <main className="relative z-10 flex-1 flex items-center justify-center px-4 py-12">
          <div className="w-full max-w-md rounded-[32px] bg-white border border-slate-200 p-8 shadow-[0_24px_60px_rgba(29,31,34,0.08)]">
            <div className="flex flex-col items-center text-center mb-7">
              <div className="w-14 h-14 rounded-2xl overflow-hidden shadow-xs mb-4 border border-slate-200/80 bg-white">
                <Image
                  src="/brand/aethriz-hero-logo.png"
                  alt="AETHRIZ logo"
                  width={56}
                  height={56}
                  className="w-full h-full object-cover"
                  priority
                />
              </div>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-red-50 border border-red-200 text-[11px] font-mono uppercase tracking-[0.18em] text-[#C8161F] font-bold mb-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[#E3202B]" />
                AETHRIZ Clinical Governance
              </span>
              <h1
                className="text-2xl font-bold text-[#1D1F22] tracking-tight"
                style={{ fontFamily: "'Inter Tight', sans-serif" }}
              >
                Administrator Portal
              </h1>
              <p className="text-xs text-[#586577] mt-1.5 max-w-xs leading-relaxed">
                Authorized access only. Verify clinician credentials, inspect medical documents, and approve clinical articles.
              </p>
            </div>

            {loginError && (
              <div className="mb-5 p-3.5 rounded-2xl bg-rose-50 border border-rose-200 flex items-start gap-2.5 text-xs text-rose-700">
                <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
                <span>{loginError}</span>
              </div>
            )}

            <form onSubmit={handleAdminLogin} className="space-y-4">
              <div>
                <label htmlFor="admin-admin-email" className="block text-[11px] font-mono font-bold uppercase tracking-wider text-[#475569] mb-1.5">
                  Admin Email
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#586577] absolute left-4 top-1/2 -translate-y-1/2" />
                  <input id="admin-admin-email"
                    type="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="Enter administrator email"
                    className="w-full pl-11 pr-4 py-3 rounded-2xl bg-[#F8FAFC] border border-slate-200 text-sm text-[#1D1F22] placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#E3202B]/20 focus:border-[#E3202B]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="admin-password" className="block text-[11px] font-mono font-bold uppercase tracking-wider text-[#475569] mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#586577] absolute left-4 top-1/2 -translate-y-1/2" />
                  <input id="admin-password"
                    type={showPassword ? "text" : "password"}
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Enter administrator password"
                    className="w-full pl-11 pr-11 py-3 rounded-2xl bg-[#F8FAFC] border border-slate-200 text-sm text-[#1D1F22] placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#E3202B]/20 focus:border-[#E3202B]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#1D1F22] cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loginLoading}
                className="w-full mt-2 py-3.5 rounded-full bg-[#E3202B] hover:bg-[#C8161F] text-white text-xs font-bold uppercase tracking-wider shadow-[0_8px_24px_rgba(227,32,43,0.28)] transition-all disabled:opacity-50 cursor-pointer"
              >
                {loginLoading ? "Authenticating..." : "Sign In to Admin Portal"}
              </button>
            </form>

            <p className="mt-6 pt-4 border-t border-slate-100 text-center text-[11px] text-[#586577]">
              Admin accounts are pre-provisioned by AETHRIZ Clinical Governance.
            </p>
          </div>
        </main>
      </div>
    );
  }

  // =========================================================================
  // RENDER: AUTHENTICATED ADMIN PORTAL (Dashboard / Overview Theme)
  // =========================================================================
  return (
    <div className="min-h-screen bg-[#F4F6F9] text-[#1D1F22] relative overflow-x-clip flex flex-col selection:bg-[#E3202B] selection:text-white">
      {/* Signature Ambient Red Navbar Glow */}
      <div className="ae-top-nav-glow" />

      {/* Sticky Glass Admin Topbar */}
      <header className="nav-sticky nav-shell z-40 w-full">
        <nav className="max-w-[900px] mx-auto p-1.5 sm:p-2 pl-3 sm:pl-5 flex flex-wrap items-center justify-between gap-2 sm:gap-3 rounded-3xl sm:rounded-full border border-slate-200/80 bg-white/95 shadow-[0_4px_24px_rgba(29,31,34,0.04)]">
          <div className="flex items-center gap-3">
            <Link href="/admin" className="tap flex items-center gap-2.5 group flex-shrink-0">
              <div className="relative w-8 h-8 rounded-[9px] overflow-hidden shadow-2xs flex-shrink-0 transition-transform group-hover:scale-105">
                <Image
                  src="/brand/aethriz-hero-logo.png"
                  alt="AETHRIZ logo"
                  width={32}
                  height={32}
                  className="w-full h-full object-cover"
                  priority
                />
              </div>
              <span className="flex flex-col leading-none">
                <span
                  className="font-bold text-[16px] tracking-[0.14em] text-[#1D1F22]"
                  style={{ fontFamily: "'Inter Tight', sans-serif" }}
                >
                  AETHRIZ
                </span>
                <span className="text-[8.5px] tracking-[0.22em] text-[#C8161F] mt-[2px] font-mono">
                  BIO-HEALTH AI
                </span>
              </span>
            </Link>
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-50 border border-red-200 text-[#C8161F] text-[11px] font-mono font-bold uppercase tracking-widest">
              <span className="w-1.5 h-1.5 rounded-full bg-[#E3202B]" />
              Admin Portal
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-3 flex-shrink-0">
            <span className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-100 text-[11px] font-medium text-[#475569]">
              <ShieldAlert className="w-3.5 h-3.5 text-[#E3202B]" />
              {adminEmailDisplay}
            </span>

            <button
              type="button"
              onClick={fetchAdminData}
              disabled={isLoadingData}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 rounded-full bg-[#F8FAFC] hover:bg-slate-100 border border-slate-200 text-[11px] sm:text-xs font-semibold text-[#1D1F22] transition-colors cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#E3202B] ${isLoadingData ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">{isLoadingData ? "Refreshing..." : "Refresh Status"}</span>
              <span className="sm:hidden">{isLoadingData ? "..." : "Refresh"}</span>
            </button>

            <button
              type="button"
              onClick={handleAdminLogout}
              aria-label="Logout"
              className="tap inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 rounded-full bg-[#1D1F22] hover:bg-slate-800 text-white text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </nav>
      </header>

      <main className="relative z-10 flex-1 max-w-[1280px] w-full mx-auto px-3.5 sm:px-6 pt-5 sm:pt-8 pb-16 sm:pb-20 space-y-5 sm:space-y-6">
        {/* Hero / Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/90 border border-slate-200/90 text-[11px] sm:text-[11px] font-mono font-bold uppercase tracking-wider text-[#C8161F] shadow-2xs mb-2">
              <Activity className="w-3.5 h-3.5" />
              AETHRIZ Clinical Governance · Live Control Plane
            </div>
            <h1
              className="text-2xl sm:text-4xl font-semibold tracking-tight text-[#1D1F22]"
              style={{ fontFamily: "'Inter Tight', sans-serif" }}
            >
              Clinical Governance &amp; Publishing Hub
            </h1>
            <p className="text-xs sm:text-sm text-[#586577] mt-1">
              Approve new doctor accounts, inspect uploaded medical verification documents, and review clinical articles before publishing to patients.
            </p>
          </div>

          <div className="relative w-full lg:w-80">
            <Search className="w-4 h-4 text-[#586577] z-10 absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Search doctors, articles, patients"
              placeholder="Search doctors, articles, patients..."
              className="w-full pl-11 pr-4 py-2.5 rounded-full bg-white/90 backdrop-blur-md border border-slate-200/90 text-xs text-[#1D1F22] placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#E3202B]/20 focus:border-[#E3202B] shadow-2xs"
            />
          </div>
        </div>

        {/* Status / Error Banners */}
        {dataError && (
          <div className="p-4 rounded-2xl bg-rose-50/95 border border-rose-200 text-xs font-medium text-rose-700 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{dataError}</span>
            </div>
            <button
              type="button"
              onClick={fetchAdminData}
              className="px-3 py-1 rounded-full bg-white border border-rose-200 font-semibold hover:bg-rose-100 cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {actionMessage && (
          <div
            className={`p-4 rounded-2xl border text-xs font-medium flex items-center justify-between gap-3 ${
              actionMessage.type === "success"
                ? "bg-emerald-50/95 border-emerald-200 text-emerald-800"
                : "bg-rose-50/95 border-rose-200 text-rose-700"
            }`}
          >
            <div className="flex items-center gap-2">
              {actionMessage.type === "success" ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0" />
              )}
              <span>{actionMessage.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setActionMessage(null)}
              aria-label="Dismiss"
              className="text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* 5 Live Metric Cards */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 sm:gap-4">
          <div className="p-4 sm:p-5 rounded-[24px] bg-white/90 backdrop-blur-md border border-slate-200/80 shadow-[0_8px_24px_rgba(29,31,34,0.04)]">
            <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-[#586577]">
              <span>Pending Docs</span>
              <Clock className="w-4 h-4 text-amber-500" />
            </div>
            <p className="text-2xl sm:text-3xl font-bold text-[#1D1F22] mt-2">
              {stats.unverifiedDoctors}
            </p>
            <p className="text-[11px] text-amber-700 font-medium mt-0.5">Awaiting approval</p>
          </div>

          <div className="p-4 sm:p-5 rounded-[24px] bg-white/90 backdrop-blur-md border border-slate-200/80 shadow-[0_8px_24px_rgba(29,31,34,0.04)]">
            <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-[#586577]">
              <span>Verified Doctors</span>
              <UserCheck className="w-4 h-4 text-emerald-600" />
            </div>
            <p className="text-2xl sm:text-3xl font-bold text-[#1D1F22] mt-2">
              {stats.verifiedDoctors}
            </p>
            <p className="text-[11px] text-emerald-700 font-medium mt-0.5">
              of {stats.totalDoctors} total clinicians
            </p>
          </div>

          <div className="p-4 sm:p-5 rounded-[24px] bg-white/90 backdrop-blur-md border border-slate-200/80 shadow-[0_8px_24px_rgba(29,31,34,0.04)]">
            <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-[#586577]">
              <span>Article Queue</span>
              <Newspaper className="w-4 h-4 text-[#E3202B]" />
            </div>
            <p className="text-2xl sm:text-3xl font-bold text-[#1D1F22] mt-2">
              {stats.pendingArticles}
            </p>
            <p className="text-[11px] text-[#C8161F] font-medium mt-0.5">Needs review</p>
          </div>

          <div className="p-4 sm:p-5 rounded-[24px] bg-white/90 backdrop-blur-md border border-slate-200/80 shadow-[0_8px_24px_rgba(29,31,34,0.04)]">
            <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-[#586577]">
              <span>Published</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            </div>
            <p className="text-2xl sm:text-3xl font-bold text-[#1D1F22] mt-2">
              {stats.publishedArticles}
            </p>
            <p className="text-[11px] text-[#586577] font-medium mt-0.5">Visible to patients</p>
          </div>

          <div className="col-span-2 md:col-span-1 p-4 sm:p-5 rounded-[24px] bg-white/90 backdrop-blur-md border border-slate-200/80 shadow-[0_8px_24px_rgba(29,31,34,0.04)]">
            <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-[#586577]">
              <span>Patients</span>
              <Users className="w-4 h-4 text-slate-600" />
            </div>
            <p className="text-2xl sm:text-3xl font-bold text-[#1D1F22] mt-2">
              {stats.totalUsers}
            </p>
            <p className="text-[11px] text-[#586577] font-medium mt-0.5">Registered users</p>
          </div>
        </div>

        {/* Navigation Pill Tabs */}
        <div className="w-full overflow-x-auto pb-1">
          <div className="inline-flex items-center gap-1.5 p-1.5 rounded-full bg-white/90 backdrop-blur-md border border-slate-200/90 shadow-2xs whitespace-nowrap">
            {(
              [
                { id: "overview", label: "Overview Queue" },
                { id: "doctors", label: `Doctors & Team (${stats.totalDoctors + teamApplications.length})` },
                { id: "articles", label: `Article Queue (${stats.totalArticles})` },
                { id: "operations", label: `Bookings & Oversight (${appointmentsList.length + contactInquiries.length})` },
                { id: "users", label: `Patients (${stats.totalUsers})` },
                { id: "audit", label: "Audit Log" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3.5 sm:px-4 py-1.5 sm:py-2 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                  activeTab === tab.id
                    ? "bg-[#E3202B] text-white shadow-sm"
                    : "text-[#475569] hover:text-[#1D1F22] hover:bg-slate-100"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* =============================================================== */}
        {/* TAB 1: OVERVIEW QUEUE (Pending Doctors + Pending Articles)      */}
        {/* =============================================================== */}
        {activeTab === "overview" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Pending Doctor Verification Requests */}
            <section className="rounded-[28px] bg-white/90 backdrop-blur-md border border-slate-200/80 p-4 sm:p-6 shadow-[0_12px_36px_rgba(29,31,34,0.04)] space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-lg font-bold text-[#1D1F22] flex items-center gap-2">
                    <Stethoscope className="w-5 h-5 flex-shrink-0 text-[#E3202B]" />
                    New Doctor Access Requests
                  </h2>
                  <p className="text-xs text-[#586577] mt-0.5">
                    Inspect credentials &amp; uploaded licenses before granting clinical access.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab("doctors")}
                  className="flex-shrink-0 whitespace-nowrap text-xs font-semibold text-[#C8161F] hover:underline cursor-pointer"
                >
                  View all →
                </button>
              </div>

              {doctorRequests.length === 0 ? (
                <div className="py-10 text-center rounded-2xl border border-dashed border-slate-200 text-xs text-[#586577]">
                  All doctor verification requests have been reviewed.
                </div>
              ) : (
                <div className="space-y-3">
                  {doctorRequests.map((doc) => (
                    <div
                      key={doc.id}
                      className="p-4 rounded-2xl bg-[#F8FAFC] border border-slate-200/90 space-y-3"
                    >
                      <div className="flex flex-col min-[480px]:flex-row items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-sm font-bold text-[#1D1F22]">{doc.name}</h3>
                            {renderVerificationBadge(doc.verificationStatus)}
                          </div>
                          <p className="text-xs text-[#586577] mt-0.5">
                            {doc.specialization} · {doc.qualification} · {doc.experience} yrs
                          </p>
                          <p className="text-[11px] font-mono text-[#475569] mt-1">
                            Reg: {doc.registrationNo} · {doc.hospital}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleOpenDocument(doc)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-slate-200 text-[11px] font-semibold text-[#1D1F22] hover:border-[#E3202B] hover:text-[#E3202B] transition-colors cursor-pointer flex-shrink-0"
                        >
                          <FileCheck2 className="w-3.5 h-3.5" />
                          View Doc
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          disabled={busyDoctorId === doc.id}
                          onClick={() => handleDoctorVerification(doc, "accept")}
                          className="px-4 py-1.5 rounded-full bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          Approve Doctor
                        </button>
                        <button
                          type="button"
                          disabled={busyDoctorId === doc.id}
                          onClick={() => handleDoctorVerification(doc, "decline")}
                          className="px-4 py-1.5 rounded-full bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Pending Article Publishing Requests */}
            <section className="rounded-[28px] bg-white/90 backdrop-blur-md border border-slate-200/80 p-4 sm:p-6 shadow-[0_12px_36px_rgba(29,31,34,0.04)] space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-lg font-bold text-[#1D1F22] flex items-center gap-2">
                    <Newspaper className="w-5 h-5 flex-shrink-0 text-[#E3202B]" />
                    Article Publishing Requests
                  </h2>
                  <p className="text-xs text-[#586577] mt-0.5">
                    Approved articles publish automatically to the patient feed with author credit.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab("articles")}
                  className="flex-shrink-0 whitespace-nowrap text-xs font-semibold text-[#C8161F] hover:underline cursor-pointer"
                >
                  View all →
                </button>
              </div>

              {pendingArticles.length === 0 ? (
                <div className="py-10 text-center rounded-2xl border border-dashed border-slate-200 text-xs text-[#586577]">
                  No pending doctor articles in the review queue.
                </div>
              ) : (
                <div className="space-y-3">
                  {pendingArticles.map((art) => (
                    <div
                      key={art.id}
                      className="p-4 rounded-2xl bg-[#F8FAFC] border border-slate-200/90 space-y-3"
                    >
                      <div className="flex items-start gap-3">
                        {art.coverImage && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={art.coverImage}
                            alt={art.title}
                            className="w-16 h-16 rounded-xl object-cover border border-slate-200 flex-shrink-0"
                          />
                        )}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[11px] font-semibold text-[#475569]">
                              {art.category}
                            </span>
                            {renderArticleStatusBadge(art.status)}
                          </div>
                          <h3 className="text-sm font-bold text-[#1D1F22] mt-1 line-clamp-1">
                            {art.title}
                          </h3>
                          <p className="text-[11px] text-[#586577] mt-0.5">
                            By <strong className="text-[#1D1F22]">{art.authorName}</strong> · {art.authorSpecialization}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openArticleReviewModal(art)}
                          className="px-3.5 py-1.5 rounded-full bg-white border border-slate-200 text-xs font-semibold text-[#1D1F22] hover:border-[#E3202B] cursor-pointer"
                        >
                          Review Full Article
                        </button>
                        <button
                          type="button"
                          disabled={busyArticleId === art.id}
                          onClick={() => handleArticleReview(art, "approve")}
                          className="px-4 py-1.5 rounded-full bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          Approve &amp; Publish
                        </button>
                        <button
                          type="button"
                          disabled={busyArticleId === art.id}
                          onClick={() => handleArticleReview(art, "reject")}
                          className="px-3.5 py-1.5 rounded-full bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* =============================================================== */}
        {/* TAB 2: DOCTORS DIRECTORY & DOCUMENT INSPECTION                  */}
        {/* =============================================================== */}
        {activeTab === "doctors" && (
          <section className="rounded-[28px] bg-white/90 backdrop-blur-md border border-slate-200/80 p-4 sm:p-6 shadow-[0_12px_36px_rgba(29,31,34,0.04)] space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-[#1D1F22]">Registered Clinicians &amp; Document Verification</h2>
                <p className="text-xs text-[#586577]">
                  Live records from <code className="text-[#E3202B]">website.doctor_profiles</code> with secure document inspection.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(["all", "pending", "verified", "rejected"] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setDoctorFilter(f)}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold capitalize cursor-pointer ${
                      doctorFilter === f
                        ? "bg-[#1D1F22] text-white"
                        : "bg-slate-100 text-[#475569] hover:bg-slate-200"
                    }`}
                  >
                    {f === "pending" ? "Pending" : f}
                  </button>
                ))}
              </div>
            </div>

            {filteredDoctors.length === 0 ? (
              <div className="py-12 text-center text-xs text-[#586577] border border-dashed border-slate-200 rounded-2xl">
                No clinicians match the current filter.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredDoctors.map((doc) => (
                  <div
                    key={doc.id}
                    className="p-5 rounded-2xl bg-[#F8FAFC] border border-slate-200/90 space-y-3 flex flex-col justify-between"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-base font-bold text-[#1D1F22]">{doc.name}</h3>
                          <p className="text-xs font-medium text-[#C8161F]">
                            {doc.specialization} · {doc.qualification}
                          </p>
                        </div>
                        {renderVerificationBadge(doc.verificationStatus)}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-[#475569]">
                        <span className="flex items-center gap-1.5 truncate">
                          <Mail className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                          {doc.email}
                        </span>
                        <span className="flex items-center gap-1.5 truncate">
                          <Phone className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                          {doc.phone}
                        </span>
                        <span className="flex items-center gap-1.5 truncate">
                          <MapPin className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                          {doc.hospital}
                        </span>
                        <span className="font-mono text-[11px] text-[#1D1F22]">
                          Reg: {doc.registrationNo} ({doc.experience}y)
                        </span>
                      </div>

                      {doc.bio && (
                        <p className="text-xs text-[#586577] bg-white p-3 rounded-xl border border-slate-200/70 line-clamp-2">
                          {doc.bio}
                        </p>
                      )}

                      <div className="flex items-center justify-between gap-2 bg-white px-3.5 py-2.5 rounded-xl border border-slate-200/80">
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="w-4 h-4 text-[#E3202B] flex-shrink-0" />
                          <span className="text-xs text-[#475569] truncate">
                            {doc.documentName
                              ? doc.documentName
                              : "No verification document uploaded yet"}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleOpenDocument(doc)}
                          className="px-3 py-1 rounded-full bg-slate-100 hover:bg-[#E3202B] hover:text-white text-[11px] font-semibold text-[#1D1F22] transition-colors cursor-pointer flex-shrink-0"
                        >
                          View Document
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200/70">
                      {doc.verificationStatus !== "verified" && (
                        <button
                          type="button"
                          disabled={busyDoctorId === doc.id}
                          onClick={() => handleDoctorVerification(doc, "accept")}
                          className="px-4 py-1.5 rounded-full bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          Approve Access
                        </button>
                      )}
                      {doc.verificationStatus !== "rejected" && (
                        <button
                          type="button"
                          disabled={busyDoctorId === doc.id}
                          onClick={() => handleDoctorVerification(doc, "decline")}
                          className="px-4 py-1.5 rounded-full bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          Decline
                        </button>
                      )}
                      {doc.verificationStatus !== "pending" && (
                        <button
                          type="button"
                          disabled={busyDoctorId === doc.id}
                          onClick={() => handleDoctorVerification(doc, "unverify")}
                          className="px-3.5 py-1.5 rounded-full bg-white hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-[#475569] transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          Reset to Pending
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busyDoctorId === doc.id}
                        onClick={() => handleToggleDoctorAvailability(doc)}
                        className={`px-3.5 py-1.5 rounded-full border text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer ${
                          doc.isAvailable
                            ? "bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100"
                            : "bg-slate-100 border-slate-200 text-[#586577] hover:bg-slate-200"
                        }`}
                      >
                        {doc.isAvailable ? "Booking: Available" : "Booking: Paused"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingDoctor({ ...doc })}
                        className="px-3.5 py-1.5 rounded-full bg-[#1D1F22] hover:bg-slate-800 text-white text-xs font-semibold transition-colors cursor-pointer ml-auto"
                      >
                        Edit Details
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Join-the-Team Submissions (Pending Credentialing Packets) */}
            {teamApplications.length > 0 && (
              <div className="pt-4 border-t border-slate-200/80 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[#1D1F22]">
                    Join-the-Team Credentialing Applications ({teamApplications.length})
                  </h3>
                  <span className="text-[11px] font-mono text-[#586577]">
                    Routed via aethriz.ai@gmail.com
                  </span>
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  {teamApplications.map((app) => (
                    <div
                      key={app.id}
                      className="p-4 rounded-2xl bg-[#F8FAFC] border border-slate-200/80 space-y-2 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-bold text-[#1D1F22]">{app.fullName}</p>
                          <p className="text-[#E3202B] font-medium">{app.role}</p>
                        </div>
                        <span className="px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold">
                          Pending Review
                        </span>
                      </div>
                      <div className="text-[#475569] space-y-0.5">
                        <p>{app.email} {app.phone !== "—" ? `· ${app.phone}` : ""}</p>
                        <p>License: {app.licenseNo} · {app.hospitalAffiliation} ({app.yearsExperience}y)</p>
                        {app.cvFileName && <p>CV: {app.cvFileName}</p>}
                      </div>
                      {app.statement && (
                        <p className="text-[#586577] bg-white p-2.5 rounded-xl border border-slate-200/70 line-clamp-2">
                          {app.statement}
                        </p>
                      )}
                      <div className="pt-1 flex justify-end">
                        <a
                          href={`mailto:${app.email}?subject=${encodeURIComponent("AETHRIZ Clinical Credentialing — Information Request")}`}
                          className="tap inline-flex items-center justify-center px-3.5 py-1.5 rounded-full bg-white border border-slate-200 hover:bg-slate-100 text-xs font-semibold text-[#1D1F22]"
                        >
                          Request Info via Email
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {/* =============================================================== */}
        {/* TAB 3: DOCTOR ARTICLES REVIEW & PUBLISHING                      */}
        {/* =============================================================== */}
        {activeTab === "articles" && (
          <section className="rounded-[28px] bg-white/90 backdrop-blur-md border border-slate-200/80 p-4 sm:p-6 shadow-[0_12px_36px_rgba(29,31,34,0.04)] space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-[#1D1F22]">Clinical Articles Review &amp; Auto-Publishing</h2>
                <p className="text-xs text-[#586577]">
                  Review articles submitted by verified doctors. Approving automatically sets <code className="text-[#E3202B]">status = published</code> for patients.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(["all", "pending", "published", "rejected"] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setArticleFilter(f)}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold capitalize cursor-pointer ${
                      articleFilter === f
                        ? "bg-[#1D1F22] text-white"
                        : "bg-slate-100 text-[#475569] hover:bg-slate-200"
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            {filteredArticles.length === 0 ? (
              <div className="py-12 text-center text-xs text-[#586577] border border-dashed border-slate-200 rounded-2xl">
                No articles found for this filter.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {filteredArticles.map((art) => (
                  <article
                    key={art.id}
                    className="rounded-2xl bg-[#F8FAFC] border border-slate-200/90 overflow-hidden flex flex-col justify-between"
                  >
                    <div>
                      {art.coverImage && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={art.coverImage}
                          alt={art.title}
                          className="w-full h-44 object-cover border-b border-slate-200"
                        />
                      )}
                      <div className="p-5 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="px-2.5 py-0.5 rounded-full bg-white border border-slate-200 text-[11px] font-semibold text-[#475569]">
                            {art.category}
                          </span>
                          {renderArticleStatusBadge(art.status)}
                        </div>

                        <h3 className="text-base font-bold text-[#1D1F22] leading-snug">
                          {art.title}
                        </h3>

                        <div className="text-xs text-[#475569] flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span>
                            Posted by <strong className="text-[#1D1F22]">{art.authorName}</strong>
                          </span>
                          <span>· {art.authorSpecialization}</span>
                          <span>· {formatDate(art.createdAt)}</span>
                        </div>

                        <p className="text-xs text-[#586577] line-clamp-3 leading-relaxed">
                          {art.content}
                        </p>

                        {art.latestReview?.notes && (
                          <div className="p-2.5 rounded-xl bg-white border border-slate-200 text-[11px] text-[#475569]">
                            <span className="font-semibold text-[#1D1F22]">Review Note: </span>
                            {art.latestReview.notes}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="px-5 py-3.5 bg-white border-t border-slate-200/80 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openArticleReviewModal(art)}
                        className="px-3.5 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-[#1D1F22] cursor-pointer"
                      >
                        Inspect Full Post
                      </button>

                      {art.status !== "published" && (
                        <button
                          type="button"
                          disabled={busyArticleId === art.id}
                          onClick={() => handleArticleReview(art, "approve")}
                          className="px-4 py-1.5 rounded-full bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          Approve &amp; Publish
                        </button>
                      )}

                      {art.status !== "rejected" && (
                        <button
                          type="button"
                          disabled={busyArticleId === art.id}
                          onClick={() => handleArticleReview(art, "reject")}
                          className="px-3.5 py-1.5 rounded-full bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          Decline
                        </button>
                      )}

                      {art.status === "published" && (
                        <Link
                          href="/articles"
                          className="tap ml-auto inline-flex items-center gap-1 text-xs font-semibold text-[#C8161F] hover:underline"
                        >
                          Patient View <ExternalLink className="w-3 h-3" />
                        </Link>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {/* =============================================================== */}
        {/* TAB 4: BOOKINGS, CONTACT INQUIRIES & TRIAL OVERSIGHT          */}
        {/* =============================================================== */}
        {activeTab === "operations" && (
          <div className="space-y-6">
            {/* Consultation Bookings & Mobile App Sync */}
            <section className="rounded-[28px] bg-white/90 backdrop-blur-md border border-slate-200/80 p-4 sm:p-6 shadow-[0_12px_36px_rgba(29,31,34,0.04)] space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-[#1D1F22]">
                    Consultation Bookings &amp; Mobile App Sync
                  </h2>
                  <p className="text-xs text-[#586577]">
                    Live appointments from <code className="text-[#E3202B]">website.appointments</code> synced with doctor schedules.
                  </p>
                </div>
                <span className="flex-shrink-0 whitespace-nowrap px-3 py-1 rounded-full bg-slate-100 text-xs font-semibold text-[#1D1F22]">
                  {appointmentsList.length} bookings
                </span>
              </div>

              {appointmentsList.length === 0 ? (
                <div className="py-8 text-center text-xs text-[#586577] bg-[#F8FAFC] rounded-2xl border border-dashed border-slate-200">
                  No consultation bookings recorded yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="table-cards w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-[11px] font-mono uppercase tracking-wider text-[#586577]">
                        <th className="py-3 pr-4">Patient</th>
                        <th className="py-3 pr-4">Doctor</th>
                        <th className="py-3 pr-4">Scheduled</th>
                        <th className="py-3 pr-4">Status</th>
                        <th className="py-3">Notes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {appointmentsList.map((appt) => (
                        <tr key={appt.id} className="hover:bg-[#F8FAFC]">
                          <td data-label="Patient" className="py-3 pr-4">
                            <p className="font-semibold text-[#1D1F22]">{appt.patientName}</p>
                            <p className="text-[11px] text-[#586577]">{appt.patientEmail}</p>
                          </td>
                          <td data-label="Doctor" className="py-3 pr-4">
                            <p className="font-semibold text-[#1D1F22]">{appt.doctorName}</p>
                            <p className="text-[11px] text-[#586577]">{appt.doctorSpecialization}</p>
                          </td>
                          <td data-label="Scheduled" className="py-3 pr-4 text-[#475569]">{formatDate(appt.scheduledAt)}{appt.scheduledAt ? `, ${new Date(appt.scheduledAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}` : ""}</td>
                          <td data-label="Status" className="py-3 pr-4">
                            <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-[11px] font-semibold capitalize text-[#1D1F22]">
                              {appt.status}
                            </span>
                            {(appt.status === "pending" || appt.status === "confirmed") && (
                              <button
                                type="button"
                                onClick={() => void manageRecord("appointment", appt.id, "cancel", `Cancel ${appt.patientName}'s booking with ${appt.doctorName}? Neither of them is notified automatically.`)}
                                className="tap block mt-1 text-[11px] font-semibold text-[#C8161F] underline cursor-pointer"
                              >
                                Cancel booking
                              </button>
                            )}
                          </td>
                          <td data-label="Notes" className="py-3 text-[#586577] max-w-xs truncate">{parseAppointmentNotes(appt.notes).cleanNotes || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Contact Inquiries & Trial Abuse Monitoring */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <section className="rounded-[28px] bg-white/90 backdrop-blur-md border border-slate-200/80 p-4 sm:p-6 shadow-[0_12px_36px_rgba(29,31,34,0.04)] space-y-4">
                <div>
                  <h2 className="text-lg font-bold text-[#1D1F22]">Contact Us Inquiries</h2>
                  <p className="text-xs text-[#586577]">
                    Support &amp; partnership queries submitted via the Contact Us portal.
                  </p>
                </div>
                {contactInquiries.length === 0 ? (
                  <div className="py-8 text-center text-xs text-[#586577] bg-[#F8FAFC] rounded-2xl border border-dashed border-slate-200">
                    No contact inquiries submitted yet.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {contactInquiries.map((inq) => (
                      <div key={inq.id} className="p-4 rounded-2xl bg-[#F8FAFC] border border-slate-200/80 space-y-1.5 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-bold text-[#1D1F22]">{inq.subject}</p>
                            <p className="text-[11px] text-[#586577]">
                              {inq.name} · {inq.email} {inq.phone !== "—" ? `· ${inq.phone}` : ""}
                            </p>
                          </div>
                          <span className="text-[11px] text-[#586577]">{formatDate(inq.createdAt)}</span>
                        </div>
                        <p className="text-[#475569]">{inq.message}</p>
                        <div className="pt-1 flex justify-end">
                          <a
                            href={`mailto:${inq.email}?subject=${encodeURIComponent(`Re: ${inq.subject}`)}`}
                            className="tap inline-flex items-center justify-center px-3 py-1 rounded-full bg-white border border-slate-200 hover:bg-slate-100 text-[11px] font-semibold text-[#1D1F22]"
                          >
                            Reply via Email
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="rounded-[28px] bg-white/90 backdrop-blur-md border border-slate-200/80 p-4 sm:p-6 shadow-[0_12px_36px_rgba(29,31,34,0.04)] space-y-4">
                <div>
                  <h2 className="text-lg font-bold text-[#1D1F22]">Trial &amp; Abuse Monitoring</h2>
                  <p className="text-xs text-[#586577]">
                    Phone OTP frequency &amp; identity verification flags from <code className="text-[#E3202B]">website.dev_sms_logs</code>.
                  </p>
                </div>
                {trialAbuseSignals.length === 0 ? (
                  <div className="py-8 text-center text-xs text-[#586577] bg-[#F8FAFC] rounded-2xl border border-dashed border-slate-200">
                    No repeated OTP or trial verification spikes detected.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {trialAbuseSignals.map((sig) => (
                      <div
                        key={sig.phone}
                        className="p-3.5 rounded-2xl bg-[#F8FAFC] border border-slate-200/80 flex items-center justify-between text-xs"
                      >
                        <div>
                          <p className="font-mono font-semibold text-[#1D1F22]">{sig.phone}</p>
                          <p className="text-[11px] text-[#586577]">
                            Last OTP: {formatDate(sig.lastRequestedAt)}
                          </p>
                        </div>
                        <span
                          className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                            sig.otpRequests >= 3
                              ? "bg-rose-50 border border-rose-200 text-rose-700"
                              : "bg-slate-100 text-[#475569]"
                          }`}
                        >
                          {sig.otpRequests} OTP requests
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </div>
        )}

        {/* =============================================================== */}
        {/* TAB 5: PATIENTS DIRECTORY                                       */}
        {/* =============================================================== */}
        {activeTab === "users" && (
          <section className="rounded-[28px] bg-white/90 backdrop-blur-md border border-slate-200/80 p-4 sm:p-6 shadow-[0_12px_36px_rgba(29,31,34,0.04)] space-y-4">
            <div>
              <h2 className="text-lg font-bold text-[#1D1F22]">Registered Patients</h2>
              <p className="text-xs text-[#586577]">
                Live patient records from <code className="text-[#E3202B]">website.user_profiles</code> &amp; <code className="text-[#E3202B]">website.health_details</code>.
              </p>
            </div>

            {filteredUsers.length === 0 ? (
              <div className="py-12 text-center text-xs text-[#586577] border border-dashed border-slate-200 rounded-2xl">
                No registered patient users found.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="table-cards w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] font-mono uppercase tracking-wider text-[#586577]">
                      <th className="py-3 pr-4">Patient</th>
                      <th className="py-3 pr-4">Contact</th>
                      <th className="py-3 pr-4">Profile</th>
                      <th className="py-3 pr-4">Joined</th>
                      <th className="py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredUsers.map((u) => (
                      <tr key={u.id} className="hover:bg-slate-50/80">
                        <td data-label="Patient" className="py-3.5 pr-4">
                          <p className="font-bold text-[#1D1F22]">{u.name}</p>
                          <p className="text-[11px] text-[#586577]">{u.address}</p>
                        </td>
                        <td data-label="Contact" className="py-3.5 pr-4 text-[#475569]">
                          <p>{u.email}</p>
                          <p className="text-[11px] text-[#586577]">{u.phone}</p>
                        </td>
                        <td data-label="Profile" className="py-3.5 pr-4 text-[#475569]">
                          <p>{u.gender} · {u.language}</p>
                          {u.bp && <p className="text-[11px] text-[#586577]">BP: {u.bp}</p>}
                        </td>
                        <td data-label="Joined" className="py-3.5 pr-4 text-[#586577]">{formatDate(u.createdAt)}</td>
                        <td data-label="Status" className="py-3.5">
                          <span className={`px-2.5 py-0.5 rounded-full border text-[11px] font-semibold capitalize ${u.status === "suspended" ? "bg-rose-50 border-rose-200 text-rose-700" : "bg-emerald-50 border-emerald-200 text-emerald-700"}`}>
                            {u.status}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void manageRecord(
                                "user",
                                u.userId,
                                u.status === "suspended" ? "activate" : "suspend",
                                u.status === "suspended" ? `Let ${u.name} use the account again?` : `Suspend ${u.name}? They will not be able to use their account.`
                              )
                            }
                            className="tap block mt-1 text-[11px] font-semibold text-[#C8161F] underline cursor-pointer"
                          >
                            {u.status === "suspended" ? "Reactivate" : "Suspend"}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* =============================================================== */}
        {/* TAB 5: AUDIT LOGS                                               */}
        {/* =============================================================== */}
        {activeTab === "audit" && (
          <section className="rounded-[28px] bg-white/90 backdrop-blur-md border border-slate-200/80 p-4 sm:p-6 shadow-[0_12px_36px_rgba(29,31,34,0.04)] space-y-4">
            <div>
              <h2 className="text-lg font-bold text-[#1D1F22]">Governance Audit Trail</h2>
              <p className="text-xs text-[#586577]">
                Recent verification and publishing events recorded in <code className="text-[#E3202B]">website.audit_logs</code>.
              </p>
            </div>
            {auditLogs.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#586577] border border-dashed border-slate-200 rounded-2xl">
                No audit events logged yet.
              </div>
            ) : (
              <div className="space-y-2">
                {auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="p-3.5 rounded-2xl bg-[#F8FAFC] border border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 font-mono text-[11px] font-bold text-[#C8161F]">
                        {log.action}
                      </span>
                      <span className="text-[#475569]">
                        by <strong className="text-[#1D1F22]">{log.actorId}</strong> ({log.actorRole})
                      </span>
                    </div>
                    <span className="text-[11px] text-[#586577]">{formatDate(log.createdAt)}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </main>

      {/* ================================================================= */}
      {/* MODAL: VIEW DOCTOR VERIFICATION DOCUMENT                          */}
      {/* ================================================================= */}
      {docPreview && (
        <div className="dialog-overlay z-50 bg-black/70 backdrop-blur-sm">
          <div role="dialog" aria-modal="true" aria-label="Verification document" className="bg-white rounded-[28px] max-w-3xl w-full dialog-fit flex flex-col overflow-hidden border border-slate-200 shadow-2xl">
            <DialogBehavior onClose={() => setDocPreview(null)} />
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[#1D1F22]">
                  Verification Document — {docPreview.doctorName}
                </h3>
                <p className="text-xs text-[#586577]">
                  Reg No: {docPreview.registrationNo}
                  {docPreview.fileName ? ` · File: ${docPreview.fileName}` : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDocPreview(null)}
                aria-label="Close"
                className="p-2 rounded-full flex-shrink-0 hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto flex-1 bg-[#F8FAFC]">
              {docPreview.loading ? (
                <div className="py-16 text-center text-xs text-[#586577]">
                  Generating secure signed document preview...
                </div>
              ) : docPreview.error ? (
                <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
                  {docPreview.error}
                </div>
              ) : !docPreview.hasFile || !docPreview.signedUrl ? (
                <div className="py-12 text-center space-y-2 bg-white rounded-2xl border border-slate-200 p-6">
                  <FileText className="w-10 h-10 text-slate-400 mx-auto" />
                  <p className="text-sm font-semibold text-[#1D1F22]">
                    {docPreview.fileName || "No document file attached"}
                  </p>
                  <p className="text-xs text-[#586577] max-w-md mx-auto">
                    {docPreview.message ||
                      "This doctor has not uploaded a document file to Supabase Storage yet."}
                  </p>
                </div>
              ) : docPreview.mimeType?.startsWith("image/") ||
                /\.(png|jpe?g|webp)$/i.test(docPreview.fileName || "") ? (
                <div className="space-y-3 text-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={docPreview.signedUrl}
                    alt={docPreview.fileName || "Doctor verification document"}
                    className="max-h-[60dvh] mx-auto rounded-2xl border border-slate-200 shadow-sm object-contain bg-white"
                  />
                  <a
                    href={docPreview.signedUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="tap inline-flex items-center gap-1.5 text-xs font-semibold text-[#C8161F] hover:underline"
                  >
                    Open Original in New Tab <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              ) : (
                <div className="space-y-3">
                  <iframe
                    src={docPreview.signedUrl}
                    title={docPreview.fileName || "Verification Document"}
                    className="w-full h-[58dvh] rounded-2xl border border-slate-200 bg-white"
                  />
                  <div className="flex justify-end">
                    <a
                      href={docPreview.signedUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="tap inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#1D1F22] text-white text-xs font-semibold hover:bg-slate-800"
                    >
                      Open / Download PDF <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL: REVIEW & APPROVE DOCTOR ARTICLE                            */}
      {/* ================================================================= */}
      {articlePreview && (
        <div className="dialog-overlay z-50 bg-black/70 backdrop-blur-sm">
          <div role="dialog" aria-modal="true" aria-label="Review article" className="bg-white rounded-[28px] max-w-2xl w-full dialog-fit flex flex-col overflow-hidden border border-slate-200 shadow-2xl">
            <DialogBehavior onClose={() => setArticlePreview(null)} />
            <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-[11px] font-semibold text-[#475569]">
                    {articlePreview.category}
                  </span>
                  {renderArticleStatusBadge(articlePreview.status)}
                </div>
                <h3 className="text-lg font-bold text-[#1D1F22]">{articlePreview.title}</h3>
                <p className="text-xs text-[#586577] mt-0.5">
                  Author: <strong className="text-[#1D1F22]">{articlePreview.authorName}</strong> ·{" "}
                  {articlePreview.authorSpecialization} · Reg: {articlePreview.authorRegNo}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setArticlePreview(null)}
                aria-label="Close"
                className="p-2 rounded-full flex-shrink-0 hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4">
              {articlePreview.coverImage && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={articlePreview.coverImage}
                  alt={articlePreview.title}
                  className="w-full max-h-64 object-cover rounded-2xl border border-slate-200"
                />
              )}

              <div className="p-4 rounded-2xl bg-[#F8FAFC] border border-slate-200/80 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono uppercase tracking-wider text-[#586577]">
                  <span>Read-Only Clinical Submission</span>
                  <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[#1D1F22]">
                    {articlePreview.category}
                  </span>
                </div>
                <h4 className="text-base font-bold text-[#1D1F22]">{articlePreview.title}</h4>
                <div className="text-sm text-[#1D1F22] whitespace-pre-wrap leading-relaxed pt-1">
                  {articlePreview.content}
                </div>
              </div>

              <div>
                <label htmlFor="admin-review-opinion-feedback-" className="block text-[11px] font-mono font-bold uppercase tracking-wider text-[#475569] mb-1.5">
                  Review Opinion / Feedback for Doctor (Visible to Author)
                </label>
                <textarea id="admin-review-opinion-feedback-"
                  rows={3}
                  value={reviewNotes}
                  onChange={(e) => setReviewNotes(e.target.value)}
                  placeholder="Write your clinical review opinion or feedback for the authoring doctor..."
                  className="w-full px-4 py-2.5 rounded-2xl bg-[#F8FAFC] border border-slate-200 text-xs text-[#1D1F22] focus:outline-none focus:ring-2 focus:ring-[#E3202B]/20 focus:border-[#E3202B]"
                />
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-[#F8FAFC] flex flex-wrap items-center justify-end gap-2.5">
              {articlePreview.status !== "rejected" && (
                <button
                  type="button"
                  disabled={busyArticleId === articlePreview.id}
                  onClick={() => handleArticleReview(articlePreview, "reject", reviewNotes)}
                  className="px-4 py-2 rounded-full bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  Decline Article
                </button>
              )}
              {articlePreview.status !== "published" && (
                <button
                  type="button"
                  disabled={busyArticleId === articlePreview.id}
                  onClick={() => handleArticleReview(articlePreview, "approve", reviewNotes)}
                  className="px-5 py-2 rounded-full bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold shadow-sm cursor-pointer disabled:opacity-50"
                >
                  Approve &amp; Publish to Patients
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL: EDIT DOCTOR PROFILE & AVAILABILITY                         */}
      {/* ================================================================= */}
      {editingDoctor && (
        <div className="dialog-overlay z-50 bg-black/70 backdrop-blur-sm">
          <form
            onSubmit={handleSaveDoctorEdit}
            role="dialog" aria-modal="true" aria-label="Edit doctor profile" className="bg-white rounded-[28px] max-w-2xl w-full dialog-fit flex flex-col overflow-hidden border border-slate-200 shadow-2xl"
          >
            <DialogBehavior onClose={() => setEditingDoctor(null)} />
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[#1D1F22]">
                  Edit Doctor Profile — {editingDoctor.name}
                </h3>
                <p className="text-xs text-[#586577]">
                  Updates sync immediately with Directory &amp; Consultation Booking.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingDoctor(null)}
                aria-label="Close"
                className="p-2 rounded-full flex-shrink-0 hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="admin-full-name" className="block font-semibold text-[#475569] mb-1">Full Name</label>
                  <input id="admin-full-name"
                    type="text"
                    value={editingDoctor.name}
                    onChange={(e) => setEditingDoctor({ ...editingDoctor, name: e.target.value })}
                    className="w-full px-3.5 py-2 rounded-xl bg-[#F8FAFC] border border-slate-200 text-[#1D1F22]"
                  />
                </div>
                <div>
                  <label htmlFor="admin-specialization-dept" className="block font-semibold text-[#475569] mb-1">Specialization / Dept</label>
                  <input id="admin-specialization-dept"
                    type="text"
                    value={editingDoctor.specialization}
                    onChange={(e) => setEditingDoctor({ ...editingDoctor, specialization: e.target.value })}
                    className="w-full px-3.5 py-2 rounded-xl bg-[#F8FAFC] border border-slate-200 text-[#1D1F22]"
                  />
                </div>
                <div>
                  <label htmlFor="admin-qualification" className="block font-semibold text-[#475569] mb-1">Qualification</label>
                  <input id="admin-qualification"
                    type="text"
                    value={editingDoctor.qualification}
                    onChange={(e) => setEditingDoctor({ ...editingDoctor, qualification: e.target.value })}
                    className="w-full px-3.5 py-2 rounded-xl bg-[#F8FAFC] border border-slate-200 text-[#1D1F22]"
                  />
                </div>
                <div>
                  <label htmlFor="admin-registration-mci-no" className="block font-semibold text-[#475569] mb-1">Registration / MCI No</label>
                  <input id="admin-registration-mci-no"
                    type="text"
                    value={editingDoctor.registrationNo}
                    onChange={(e) => setEditingDoctor({ ...editingDoctor, registrationNo: e.target.value })}
                    className="w-full px-3.5 py-2 rounded-xl bg-[#F8FAFC] border border-slate-200 text-[#1D1F22]"
                  />
                </div>
                <div>
                  <label htmlFor="admin-hospital-clinic" className="block font-semibold text-[#475569] mb-1">Hospital / Clinic</label>
                  <input id="admin-hospital-clinic"
                    type="text"
                    value={editingDoctor.hospital}
                    onChange={(e) => setEditingDoctor({ ...editingDoctor, hospital: e.target.value })}
                    className="w-full px-3.5 py-2 rounded-xl bg-[#F8FAFC] border border-slate-200 text-[#1D1F22]"
                  />
                </div>
                <div>
                  <label htmlFor="admin-experience" className="block font-semibold text-[#475569] mb-1">Experience (Years)</label>
                  <input id="admin-experience"
                    type="number"
                    min={0}
                    value={editingDoctor.experience}
                    onChange={(e) => setEditingDoctor({ ...editingDoctor, experience: Number(e.target.value) })}
                    className="w-full px-3.5 py-2 rounded-xl bg-[#F8FAFC] border border-slate-200 text-[#1D1F22]"
                  />
                </div>
                <div>
                  <label htmlFor="admin-video-fee" className="block font-semibold text-[#475569] mb-1">Video Fee (INR)</label>
                  <input id="admin-video-fee"
                    type="number"
                    min={0}
                    value={editingDoctor.videoFee}
                    onChange={(e) => setEditingDoctor({ ...editingDoctor, videoFee: Number(e.target.value) })}
                    className="w-full px-3.5 py-2 rounded-xl bg-[#F8FAFC] border border-slate-200 text-[#1D1F22]"
                  />
                </div>
                <div>
                  <label htmlFor="admin-clinic-fee" className="block font-semibold text-[#475569] mb-1">Clinic Fee (INR)</label>
                  <input id="admin-clinic-fee"
                    type="number"
                    min={0}
                    value={editingDoctor.clinicFee}
                    onChange={(e) => setEditingDoctor({ ...editingDoctor, clinicFee: Number(e.target.value) })}
                    className="w-full px-3.5 py-2 rounded-xl bg-[#F8FAFC] border border-slate-200 text-[#1D1F22]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="admin-clinical-bio" className="block font-semibold text-[#475569] mb-1">Clinical Bio</label>
                <textarea id="admin-clinical-bio"
                  rows={3}
                  value={editingDoctor.bio}
                  onChange={(e) => setEditingDoctor({ ...editingDoctor, bio: e.target.value })}
                  className="w-full px-3.5 py-2 rounded-xl bg-[#F8FAFC] border border-slate-200 text-[#1D1F22]"
                />
              </div>

              <label className="flex items-center gap-2.5 p-3 rounded-xl bg-[#F8FAFC] border border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingDoctor.isAvailable}
                  onChange={(e) => setEditingDoctor({ ...editingDoctor, isAvailable: e.target.checked })}
                  className="w-4 h-4 rounded text-[#E3202B] focus:ring-[#E3202B]"
                />
                <span className="font-semibold text-[#1D1F22]">
                  Available for Consultation Booking (Web &amp; Mobile App Sync)
                </span>
              </label>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-[#F8FAFC] flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setEditingDoctor(null)}
                className="px-4 py-2 rounded-full bg-white border border-slate-200 text-xs font-semibold text-[#475569] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingDoctorEdit}
                className="px-5 py-2 rounded-full bg-[#1D1F22] hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {savingDoctorEdit ? "Saving..." : "Save & Sync"}
              </button>
            </div>
          </form>
        </div>
      )}

      <Footer />
    </div>
  );
}

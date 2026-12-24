"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlertCircle, Camera, Check, Loader2, Trash2 } from "lucide-react";
import DoctorNavbar from "@/components/navigation/DoctorNavbar";
import { getSession, saveSession } from "@/lib/auth";
import { getSupabaseClient } from "@/lib/supabase/client";

interface DoctorSettingsData {
  id: string;
  userId: string;
  name: string;
  email: string;
  phone: string;
  specialization: string;
  qualification: string;
  experienceLabel: string;
  registrationNo: string;
  hospital: string;
  location: string;
  languages: string;
  bio: string;
  videoFee: string;
  clinicFee: string;
  verificationStatus: string;
  profileImage: string | null;
}

export default function DoctorSettingsEditor({ lookupId }: { lookupId?: string }) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const noticeRef = useRef<HTMLDivElement>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [form, setForm] = useState<DoctorSettingsData>({
    id: "",
    userId: "",
    name: "",
    email: "",
    phone: "",
    specialization: "",
    qualification: "",
    experienceLabel: "",
    registrationNo: "",
    hospital: "",
    location: "",
    languages: "English",
    bio: "",
    videoFee: "800",
    clinicFee: "1000",
    verificationStatus: "pending",
    profileImage: null,
  });

  // The message sits at the top of a long form; on a phone it is out of sight from the Save button.
  useEffect(() => {
    if (notice) noticeRef.current?.scrollIntoView({ block: "nearest" });
  }, [notice]);

  const showNotice = (type: "success" | "error", text: string) => {
    setNotice({ type, text });
    if (type === "success") {
      window.setTimeout(() => {
        setNotice((prev) => (prev?.text === text ? null : prev));
      }, 3200);
    }
  };

  useEffect(() => {
    let active = true;
    const sb = getSupabaseClient();

    (async () => {
      try {
        const session = getSession();
        const authSession = sb ? (await sb.auth.getSession()).data?.session : null;
        const token = authSession?.access_token;
        const targetId = lookupId || session?.id || authSession?.user?.id || "";

        if (!targetId || !token) {
          if (active) setLoading(false);
          return;
        }

        const res = await fetch(`/api/doctor/profile?id=${encodeURIComponent(targetId)}`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });
        const json = await res.json().catch(() => ({}));
        if (!active) return;

        if (!res.ok || !json.found || !json.doctor) {
          showNotice("error", json.error || "Unable to load doctor profile from database.");
          return;
        }

        const d = json.doctor;
        setForm({
          id: String(d.id || ""),
          userId: String(d.userId || ""),
          name: String(d.name || ""),
          email: String(d.email || ""),
          phone: String(d.phone || ""),
          specialization: String(d.specialization || ""),
          qualification: String(d.qualification || ""),
          experienceLabel: String(d.experienceLabel || ""),
          registrationNo: String(d.registrationNo || ""),
          hospital: String(d.hospital || ""),
          location: String(d.location || ""),
          languages: Array.isArray(d.languages) ? d.languages.join(", ") : "English",
          bio: String(d.bio || ""),
          videoFee: String(d.videoFee ?? 800),
          clinicFee: String(d.clinicFee ?? 1000),
          verificationStatus: String(d.verificationStatus || "pending"),
          profileImage: typeof d.profileImage === "string" && d.profileImage ? d.profileImage : null,
        });
        setLoaded(true);
      } catch {
        if (active) showNotice("error", "Failed to connect to database.");
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [lookupId]);

  const handleAvatarUpload = async (file: File | undefined) => {
    if (!file) return;
    setUploadingAvatar(true);
    setNotice(null);
    try {
      const sb = getSupabaseClient();
      const token = sb ? (await sb.auth.getSession()).data?.session?.access_token : undefined;
      if (!token) {
        showNotice("error", "Please sign in again to upload a photo.");
        return;
      }

      const fd = new FormData();
      fd.append("file", file);

      const res = await fetch("/api/profile/avatar", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: fd,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        showNotice("error", json.error || "Could not upload profile photo.");
        return;
      }

      setForm((prev) => ({ ...prev, profileImage: json.profileImage || null }));
      try {
        sessionStorage.removeItem("aethriz_verified_doctor_v1");
      } catch {
        // ignore
      }
      const session = getSession();
      if (session) saveSession({ ...session, avatar: json.profileImage || undefined });
      showNotice("success", "Profile photo updated.");
    } catch {
      showNotice("error", "Network error while uploading photo.");
    } finally {
      setUploadingAvatar(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleRemoveAvatar = async () => {
    setUploadingAvatar(true);
    setNotice(null);
    try {
      const sb = getSupabaseClient();
      const token = sb ? (await sb.auth.getSession()).data?.session?.access_token : undefined;
      if (!token) {
        showNotice("error", "Please sign in again.");
        return;
      }

      const res = await fetch("/api/profile/avatar", {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        showNotice("error", json.error || "Could not remove photo.");
        return;
      }

      setForm((prev) => ({ ...prev, profileImage: null }));
      try {
        sessionStorage.removeItem("aethriz_verified_doctor_v1");
      } catch {
        // ignore
      }
      const session = getSession();
      if (session) saveSession({ ...session, avatar: undefined });
      showNotice("success", "Profile photo removed.");
    } catch {
      showNotice("error", "Network error while removing photo.");
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loaded) return;
    if (!form.name.trim()) {
      showNotice("error", "Full name is required.");
      return;
    }

    setSaving(true);
    setNotice(null);
    try {
      const sb = getSupabaseClient();
      const authSession = sb ? (await sb.auth.getSession()).data?.session : null;
      const token = authSession?.access_token;
      if (!token) {
        showNotice("error", "Your session expired. Please sign in again.");
        return;
      }

      const languages = form.languages
        .split(",")
        .map((l) => l.trim())
        .filter(Boolean);

      const res = await fetch("/api/doctor/profile", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          id: form.id || undefined,
          userId: form.userId || authSession?.user?.id,
          name: form.name.trim(),
          phone: form.phone.trim(),
          specialization: form.specialization.trim(),
          qualification: form.qualification.trim(),
          experienceLabel: form.experienceLabel.trim(),
          hospital: form.hospital.trim(),
          location: form.location.trim(),
          languages: languages.length > 0 ? languages : ["English"],
          bio: form.bio.trim(),
          videoFee: Number(form.videoFee) || 800,
          clinicFee: Number(form.clinicFee) || 1000,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        showNotice("error", json.error || "Failed to save profile.");
        return;
      }

      const session = getSession();
      if (session) {
        saveSession({
          ...session,
          name: form.name.trim(),
          phone: form.phone.trim(),
          specialty: form.specialization.trim(),
          hospital: form.hospital.trim(),
          qualification: form.qualification.trim(),
          bio: form.bio.trim(),
          avatar: form.profileImage || undefined,
        });
      }

      // Clear doctor navbar cache so updated name/photo appear immediately
      try {
        sessionStorage.removeItem("aethriz_verified_doctor_v1");
      } catch {
        // ignore
      }

      showNotice("success", "Doctor profile saved to database.");
    } catch {
      showNotice("error", "Network error while saving profile.");
    } finally {
      setSaving(false);
    }
  };

  const initials =
    form.name
      .replace(/^Dr\.?\s*/i, "")
      .split(" ")
      .filter(Boolean)
      .map((w) => w[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "DR";

  const statusBadgeClass =
    form.verificationStatus === "verified"
      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
      : form.verificationStatus === "rejected"
        ? "bg-rose-50 text-[#C8161F] border-rose-200"
        : "bg-amber-50 text-amber-700 border-amber-200";

  return (
    <div className="min-h-screen bg-[#F4F6F9] text-[#1D1F22] font-sans antialiased pb-20">
      <DoctorNavbar activeTab="dashboard" />

      <main className="max-w-[820px] mx-auto px-4 sm:px-6 pt-6 sm:pt-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-[#586577]">Clinician / Settings</p>
            <h1
              className="text-3xl font-semibold tracking-tight text-[#1D1F22] mt-1"
              style={{ fontFamily: "'Inter Tight', sans-serif" }}
            >
              Doctor Profile Settings
            </h1>
            <p className="text-xs sm:text-sm text-[#586577] mt-0.5">
              Update your profile details synced directly with Supabase.
            </p>
          </div>
          <Link
            href="/doctor-portal"
            className="tap inline-flex items-center text-xs font-semibold text-[#C8161F] hover:underline whitespace-nowrap"
          >
            ← Back to Dashboard
          </Link>
        </div>

        {notice && (
          <div
            ref={noticeRef}
            className={`rounded-2xl px-4 py-3 text-xs font-semibold flex items-center gap-2 border ${
              notice.type === "success"
                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                : "bg-rose-50 text-[#C8161F] border-rose-200"
            }`}
          >
            {notice.type === "success" ? (
              <Check className="w-4 h-4 flex-shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
            )}
            <span>{notice.text}</span>
          </div>
        )}

        {loading ? (
          <div className="bg-white rounded-3xl border border-slate-200/80 p-12 flex flex-col items-center justify-center gap-3 text-sm text-[#586577]">
            <Loader2 className="w-6 h-6 animate-spin text-[#E3202B]" />
            <span>Loading your clinician profile…</span>
          </div>
        ) : (
          <form onSubmit={handleSave} className="space-y-6">
            {/* Profile Photo */}
            <section className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-[0_6px_24px_rgba(29,31,34,0.03)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="relative w-20 h-20 rounded-2xl overflow-hidden bg-rose-50 border-2 border-rose-200/80 flex items-center justify-center flex-shrink-0">
                  {form.profileImage ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={form.profileImage}
                      alt={form.name || "Doctor photo"}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-xl font-bold text-[#E3202B]">{initials}</span>
                  )}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-bold text-[#1D1F22]">Profile Photo</h2>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border capitalize ${statusBadgeClass}`}
                    >
                      {form.verificationStatus}
                    </span>
                  </div>
                  <p className="text-xs text-[#586577] mt-0.5">JPG, PNG, or WEBP · max 4 MB</p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => void handleAvatarUpload(e.target.files?.[0])}
                />
                <button
                  type="button"
                  disabled={uploadingAvatar}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#1D1F22] hover:bg-[#32363A] disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  {uploadingAvatar ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Camera className="w-3.5 h-3.5" />
                  )}
                  <span>{form.profileImage ? "Change photo" : "Upload photo"}</span>
                </button>
                {form.profileImage && (
                  <button
                    type="button"
                    disabled={uploadingAvatar}
                    onClick={() => void handleRemoveAvatar()}
                    title="Remove photo"
                    className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-slate-200 text-[#586577] hover:text-[#E3202B] hover:border-rose-200 hover:bg-rose-50 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </section>

            {/* Identity & Credentials */}
            <section className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-[0_6px_24px_rgba(29,31,34,0.03)] space-y-4">
              <h2 className="text-sm font-bold text-[#1D1F22]">Clinician Details</h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="space-y-1.5 block">
                  <span className="text-[11px] font-semibold text-[#586577]">Full name</span>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="Dr. Full Name"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-[#1D1F22] focus:bg-white focus:outline-none focus:border-[#E3202B]"
                  />
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-[11px] font-semibold text-[#586577]">Email (read-only)</span>
                  <input
                    type="email"
                    value={form.email}
                    readOnly
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 border border-slate-200 text-xs font-medium text-[#586577] cursor-not-allowed"
                  />
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-[11px] font-semibold text-[#586577]">Phone</span>
                  <input
                    type="tel"
                    value={form.phone}
                    onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                    placeholder="+91 98765 43210"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-[#1D1F22] focus:bg-white focus:outline-none focus:border-[#E3202B]"
                  />
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-[11px] font-semibold text-[#586577]">
                    Registration no. (read-only)
                  </span>
                  <input
                    type="text"
                    value={form.registrationNo || "Pending"}
                    readOnly
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 border border-slate-200 text-xs font-medium text-[#586577] cursor-not-allowed"
                  />
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-[11px] font-semibold text-[#586577]">Specialization</span>
                  <input
                    type="text"
                    value={form.specialization}
                    onChange={(e) => setForm((p) => ({ ...p, specialization: e.target.value }))}
                    placeholder="e.g. Cardiology"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-[#1D1F22] focus:bg-white focus:outline-none focus:border-[#E3202B]"
                  />
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-[11px] font-semibold text-[#586577]">Qualification</span>
                  <input
                    type="text"
                    value={form.qualification}
                    onChange={(e) => setForm((p) => ({ ...p, qualification: e.target.value }))}
                    placeholder="e.g. MBBS, MD"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-[#1D1F22] focus:bg-white focus:outline-none focus:border-[#E3202B]"
                  />
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-[11px] font-semibold text-[#586577]">Experience</span>
                  <input
                    type="text"
                    value={form.experienceLabel}
                    onChange={(e) => setForm((p) => ({ ...p, experienceLabel: e.target.value }))}
                    placeholder="e.g. 10 years"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-[#1D1F22] focus:bg-white focus:outline-none focus:border-[#E3202B]"
                  />
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-[11px] font-semibold text-[#586577]">
                    Languages (comma-separated)
                  </span>
                  <input
                    type="text"
                    value={form.languages}
                    onChange={(e) => setForm((p) => ({ ...p, languages: e.target.value }))}
                    placeholder="English, Hindi"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-[#1D1F22] focus:bg-white focus:outline-none focus:border-[#E3202B]"
                  />
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-[11px] font-semibold text-[#586577]">Hospital / Clinic</span>
                  <input
                    type="text"
                    value={form.hospital}
                    onChange={(e) => setForm((p) => ({ ...p, hospital: e.target.value }))}
                    placeholder="Clinic or hospital name"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-[#1D1F22] focus:bg-white focus:outline-none focus:border-[#E3202B]"
                  />
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-[11px] font-semibold text-[#586577]">City / Location</span>
                  <input
                    type="text"
                    value={form.location}
                    onChange={(e) => setForm((p) => ({ ...p, location: e.target.value }))}
                    placeholder="City, State"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-[#1D1F22] focus:bg-white focus:outline-none focus:border-[#E3202B]"
                  />
                </label>

                <label className="space-y-1.5 block sm:col-span-2">
                  <span className="text-[11px] font-semibold text-[#586577]">Bio</span>
                  <textarea
                    rows={3}
                    value={form.bio}
                    onChange={(e) => setForm((p) => ({ ...p, bio: e.target.value }))}
                    placeholder="Short clinical summary shown to patients"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-[#1D1F22] focus:bg-white focus:outline-none focus:border-[#E3202B]"
                  />
                </label>
              </div>
            </section>

            {/* Consultation Fees */}
            <section className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-[0_6px_24px_rgba(29,31,34,0.03)] space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-[#1D1F22]">Consultation Fees</h2>
                <span className="text-[11px] text-[#586577]">Time slots managed in Dashboard</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="space-y-1.5 block">
                  <span className="text-[11px] font-semibold text-[#586577]">Video fee (₹)</span>
                  <input
                    type="number"
                    min="0"
                    value={form.videoFee}
                    onChange={(e) => setForm((p) => ({ ...p, videoFee: e.target.value }))}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-[#1D1F22] focus:bg-white focus:outline-none focus:border-[#E3202B]"
                  />
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-[11px] font-semibold text-[#586577]">In-clinic fee (₹)</span>
                  <input
                    type="number"
                    min="0"
                    value={form.clinicFee}
                    onChange={(e) => setForm((p) => ({ ...p, clinicFee: e.target.value }))}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-[#1D1F22] focus:bg-white focus:outline-none focus:border-[#E3202B]"
                  />
                </label>
              </div>
            </section>

            <div className="flex items-center justify-end gap-3">
              <button
                type="submit"
                disabled={saving || !loaded}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-[#E3202B] hover:bg-[#C8161F] disabled:opacity-60 text-white text-xs font-semibold shadow-sm transition-colors cursor-pointer"
              >
                {saving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Check className="w-3.5 h-3.5" />
                )}
                <span>{saving ? "Saving…" : "Save changes"}</span>
              </button>
            </div>
          </form>
        )}
      </main>
    </div>
  );
}

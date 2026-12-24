"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { Camera, Check, Loader2, Trash2, AlertCircle } from "lucide-react";
import { getSession, saveSession, UserProfile } from "@/lib/auth";
import { getSupabaseClient } from "@/lib/supabase/client";
import {
  SUPPORTED_LANGUAGES,
  useLanguage,
  normalizeLanguage,
} from "@/lib/language";
import PatientNavbar from "@/components/navigation/PatientNavbar";
import PatientMissedConsultBanner from "@/components/appointments/PatientMissedConsultBanner";

const GOALS_LIST = [
  "Blood sugar",
  "Heart health",
  "Stress & sleep",
  "Better sleep",
  "Strength",
  "Healthy weight",
];

export default function PatientSettingsPage() {
  const [, setLanguage] = useLanguage();
  const setLanguageRef = useRef(setLanguage);
  useEffect(() => {
    setLanguageRef.current = setLanguage;
  }, [setLanguage]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Database-backed profile fields
  const [profileImage, setProfileImage] = useState<string | null>(null);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [dob, setDob] = useState("");
  const [gender, setGender] = useState<"" | "Female" | "Male" | "Other">("");
  const [address, setAddress] = useState("");
  const [preferredLang, setPreferredLang] = useState("en");

  // Database-backed health fields
  const [height, setHeight] = useState("");
  const [weight, setWeight] = useState("");
  const [bp, setBp] = useState("");
  const [sleepHours, setSleepHours] = useState("");
  const [diet, setDiet] = useState("");
  const [allergies, setAllergies] = useState("");
  const [medicalHistory, setMedicalHistory] = useState("");
  const [selectedGoals, setSelectedGoals] = useState<string[]>([]);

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
        const sessionUser = getSession();
        const authSession = sb ? (await sb.auth.getSession()).data?.session : null;
        const token = authSession?.access_token;
        const targetId = sessionUser?.id || authSession?.user?.id;

        if (!targetId || !token) {
          if (active) setLoading(false);
          return;
        }

        if (active && sessionUser) setUser(sessionUser);

        const res = await fetch(`/api/patient/data?userId=${encodeURIComponent(targetId)}`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });
        const json = await res.json().catch(() => ({}));
        if (!active) return;

        if (!res.ok || !json.success) {
          showNotice("error", json.error || "Unable to load profile from database.");
          return;
        }

        const p = json.profile || {};
        setFullName(String(p.name || ""));
        setEmail(String(p.email || ""));
        setPhone(String(p.phone || ""));
        setDob(p.dob ? String(p.dob).slice(0, 10) : "");
        setAddress(String(p.address || ""));
        setProfileImage(typeof p.profileImage === "string" && p.profileImage ? p.profileImage : null);

        if (p.gender === "Male" || p.gender === "Female" || p.gender === "Other") {
          setGender(p.gender);
        } else {
          setGender("");
        }

        const h = json.health || {};
        setHeight(h.height !== null && h.height !== undefined ? String(h.height) : "");
        setWeight(h.weight !== null && h.weight !== undefined ? String(h.weight) : "");
        setBp(String(h.bp || ""));
        setSleepHours(
          h.sleepHours !== null && h.sleepHours !== undefined ? String(h.sleepHours) : ""
        );
        setDiet(String(h.diet || ""));
        setAllergies(String(h.allergies || ""));
        setMedicalHistory(String(h.medicalHistory || ""));
        setSelectedGoals(Array.isArray(h.goals) ? (h.goals as string[]) : []);

        if (h.language) {
          const langCode = normalizeLanguage(String(h.language));
          setPreferredLang(langCode);
          setLanguageRef.current(langCode);
        }
      } catch {
        if (active) showNotice("error", "Failed to connect to database.");
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const toggleGoal = (goal: string) => {
    setSelectedGoals((prev) =>
      prev.includes(goal) ? prev.filter((g) => g !== goal) : [...prev, goal]
    );
  };

  const handleAvatarUpload = async (file: File | undefined) => {
    if (!file) return;
    setUploadingAvatar(true);
    setNotice(null);
    try {
      const sb = getSupabaseClient();
      const token = sb ? (await sb.auth.getSession()).data?.session?.access_token : undefined;
      if (!token) {
        showNotice("error", "Please sign in again to upload a profile photo.");
        return;
      }

      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/profile/avatar", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        showNotice("error", json.error || "Could not upload profile photo.");
        return;
      }

      setProfileImage(json.profileImage || null);
      if (user) {
        const updated = { ...user, avatar: json.profileImage || undefined };
        saveSession(updated);
        setUser(updated);
      }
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

      setProfileImage(null);
      if (user) {
        const updated = { ...user, avatar: undefined };
        saveSession(updated);
        setUser(updated);
      }
      showNotice("success", "Profile photo removed.");
    } catch {
      showNotice("error", "Network error while removing photo.");
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      showNotice("error", "Full name is required.");
      return;
    }

    setSaving(true);
    setNotice(null);
    const langCode = normalizeLanguage(preferredLang);
    const mappedProfile = gender === "Female" ? "female" : gender === "Male" ? "male" : undefined;

    try {
      const sb = getSupabaseClient();
      const authSession = sb ? (await sb.auth.getSession()).data?.session : null;
      const token = authSession?.access_token;
      const userId = user?.id || authSession?.user?.id;

      if (!userId || !token) {
        showNotice("error", "Your session expired. Please sign in again.");
        return;
      }

      const res = await fetch("/api/patient/data", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          userId,
          name: fullName.trim(),
          phone: phone.trim(),
          dob: dob.trim(),
          gender,
          address: address.trim(),
          diet: diet.trim(),
          sleepHours: sleepHours.trim() ? Number(sleepHours) : null,
          height: height.trim() ? Number(height) : null,
          weight: weight.trim() ? Number(weight) : null,
          bp: bp.trim(),
          medicalHistory: medicalHistory.trim(),
          allergies: allergies.trim(),
          language: langCode,
          goals: selectedGoals,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        showNotice("error", json.error || "Failed to save settings.");
        return;
      }

      if (mappedProfile) {
        await fetch("/api/anatomy-profile", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ anatomyProfile: mappedProfile, genderIdentity: gender }),
        }).catch(() => {});
      }

      setLanguage(langCode);
      if (user) {
        const updatedUser: UserProfile = {
          ...user,
          name: fullName.trim(),
          phone: phone.trim(),
          dob: dob.trim() || undefined,
          gender: gender || undefined,
          language: langCode,
          avatar: profileImage || undefined,
          ...(mappedProfile ? { anatomyProfile: mappedProfile } : {}),
          goals: selectedGoals,
        };
        saveSession(updatedUser);
        setUser(updatedUser);
      }

      showNotice("success", "Settings saved to database.");
    } catch {
      showNotice("error", "Network error while saving settings.");
    } finally {
      setSaving(false);
    }
  };

  const initials =
    fullName
      .split(" ")
      .filter(Boolean)
      .map((w) => w[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "PT";

  return (
    <div className="min-h-screen bg-[#F4F6F9] text-[#1D1F22] font-sans antialiased pb-20">
      <PatientNavbar />

      <main className="max-w-[820px] mx-auto px-4 sm:px-6 pt-6 sm:pt-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-[#586577]">Account / Settings</p>
            <h1
              className="text-3xl font-semibold tracking-tight text-[#1D1F22] mt-1"
              style={{ fontFamily: "'Inter Tight', sans-serif" }}
            >
              Profile Settings
            </h1>
            <p className="text-xs sm:text-sm text-[#586577] mt-0.5">
              Synced directly with your AETHRIZ database record.
            </p>
          </div>
          <Link
            href="/booking"
            className="tap inline-flex items-center text-xs font-semibold text-[#C8161F] hover:underline whitespace-nowrap"
          >
            View my bookings →
          </Link>
        </div>

        <PatientMissedConsultBanner />

        {notice && (
          <div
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
            <span>Loading your settings…</span>
          </div>
        ) : (
          <form onSubmit={handleSave} className="space-y-6">
            {/* Profile Photo */}
            <section className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-[0_6px_24px_rgba(29,31,34,0.03)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="relative w-20 h-20 rounded-full overflow-hidden bg-rose-50 border-2 border-rose-200/80 flex items-center justify-center flex-shrink-0">
                  {profileImage ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={profileImage}
                      alt={fullName || "Profile photo"}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-xl font-bold text-[#E3202B]">{initials}</span>
                  )}
                </div>
                <div>
                  <h2 className="text-sm font-bold text-[#1D1F22]">Profile Photo</h2>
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
                  <span>{profileImage ? "Change photo" : "Upload photo"}</span>
                </button>
                {profileImage && (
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

            {/* Basic Account Details */}
            <section className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-[0_6px_24px_rgba(29,31,34,0.03)] space-y-4">
              <h2 className="text-sm font-bold text-[#1D1F22]">Account Details</h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="space-y-1.5 block">
                  <span className="text-[11px] font-semibold text-[#586577]">Full name</span>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Your full name"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-[#1D1F22] focus:bg-white focus:outline-none focus:border-[#E3202B]"
                  />
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-[11px] font-semibold text-[#586577]">Email (read-only)</span>
                  <input
                    type="email"
                    value={email}
                    readOnly
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 border border-slate-200 text-xs font-medium text-[#586577] cursor-not-allowed"
                  />
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-[11px] font-semibold text-[#586577]">Phone</span>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-[#1D1F22] focus:bg-white focus:outline-none focus:border-[#E3202B]"
                  />
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-[11px] font-semibold text-[#586577]">Date of birth</span>
                  <input
                    type="date"
                    max={new Date().toISOString().split("T")[0]}
                    value={dob}
                    onChange={(e) => setDob(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-[#1D1F22] focus:bg-white focus:outline-none focus:border-[#E3202B]"
                  />
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-[11px] font-semibold text-[#586577]">
                    Gender (3D Anatomy Profile)
                  </span>
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value as "" | "Female" | "Male" | "Other")}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-[#1D1F22] focus:bg-white focus:outline-none focus:border-[#E3202B]"
                  >
                    <option value="">Not set</option>
                    <option value="Female">Female</option>
                    <option value="Male">Male</option>
                    <option value="Other">Other</option>
                  </select>
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-[11px] font-semibold text-[#586577]">Preferred language</span>
                  <select
                    value={preferredLang}
                    onChange={(e) => setPreferredLang(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-[#1D1F22] focus:bg-white focus:outline-none focus:border-[#E3202B]"
                  >
                    {SUPPORTED_LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.nativeLabel} ({l.label})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1.5 block sm:col-span-2">
                  <span className="text-[11px] font-semibold text-[#586577]">City / Address</span>
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="City, State"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-[#1D1F22] focus:bg-white focus:outline-none focus:border-[#E3202B]"
                  />
                </label>
              </div>
            </section>

            {/* Health Basics */}
            <section className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-[0_6px_24px_rgba(29,31,34,0.03)] space-y-4">
              <h2 className="text-sm font-bold text-[#1D1F22]">Health Basics</h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="space-y-1.5 block">
                  <span className="text-[11px] font-semibold text-[#586577]">Height (cm)</span>
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={height}
                    onChange={(e) => setHeight(e.target.value)}
                    placeholder="e.g. 172"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-[#1D1F22] focus:bg-white focus:outline-none focus:border-[#E3202B]"
                  />
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-[11px] font-semibold text-[#586577]">Weight (kg)</span>
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={weight}
                    onChange={(e) => setWeight(e.target.value)}
                    placeholder="e.g. 70"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-[#1D1F22] focus:bg-white focus:outline-none focus:border-[#E3202B]"
                  />
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-[11px] font-semibold text-[#586577]">Blood pressure</span>
                  <input
                    type="text"
                    value={bp}
                    onChange={(e) => setBp(e.target.value)}
                    placeholder="e.g. 120/80"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-[#1D1F22] focus:bg-white focus:outline-none focus:border-[#E3202B]"
                  />
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-[11px] font-semibold text-[#586577]">
                    Sleep hours / night
                  </span>
                  <input
                    type="number"
                    min="0"
                    max="24"
                    step="0.5"
                    value={sleepHours}
                    onChange={(e) => setSleepHours(e.target.value)}
                    placeholder="e.g. 7.5"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-[#1D1F22] focus:bg-white focus:outline-none focus:border-[#E3202B]"
                  />
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-[11px] font-semibold text-[#586577]">Diet</span>
                  <input
                    type="text"
                    value={diet}
                    onChange={(e) => setDiet(e.target.value)}
                    placeholder="e.g. Vegetarian"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-[#1D1F22] focus:bg-white focus:outline-none focus:border-[#E3202B]"
                  />
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-[11px] font-semibold text-[#586577]">Allergies</span>
                  <input
                    type="text"
                    value={allergies}
                    onChange={(e) => setAllergies(e.target.value)}
                    placeholder="None"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-[#1D1F22] focus:bg-white focus:outline-none focus:border-[#E3202B]"
                  />
                </label>

                <label className="space-y-1.5 block sm:col-span-2">
                  <span className="text-[11px] font-semibold text-[#586577]">Medical history</span>
                  <textarea
                    rows={2}
                    value={medicalHistory}
                    onChange={(e) => setMedicalHistory(e.target.value)}
                    placeholder="Conditions, past surgeries, or notes for your doctor"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-[#1D1F22] focus:bg-white focus:outline-none focus:border-[#E3202B]"
                  />
                </label>
              </div>

              <div className="space-y-2 pt-1">
                <span className="text-[11px] font-semibold text-[#586577] block">Health goals</span>
                <div className="flex flex-wrap gap-2">
                  {GOALS_LIST.map((goal) => {
                    const selected = selectedGoals.includes(goal);
                    return (
                      <button
                        key={goal}
                        type="button"
                        onClick={() => toggleGoal(goal)}
                        className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer border ${
                          selected
                            ? "bg-rose-50 border-rose-300 text-[#C8161F] font-semibold"
                            : "bg-white border-slate-200 text-[#586577] hover:bg-slate-50"
                        }`}
                      >
                        {selected ? `✓ ${goal}` : `+ ${goal}`}
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            <div className="flex items-center justify-end gap-3">
              <button
                type="submit"
                disabled={saving}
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

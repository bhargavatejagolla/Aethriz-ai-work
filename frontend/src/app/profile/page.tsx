"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { Camera, Check, Loader2, Trash2, AlertCircle } from "lucide-react";
import { getSession, saveSession, UserProfile } from "@/lib/auth";
import { getSupabaseClient } from "@/lib/supabase/client";
import { getLanguageOptionLabel, isWebsiteLanguage, SUPPORTED_LANGUAGES } from "@/lib/language";
import PatientNavbar from "@/components/navigation/PatientNavbar";
import PatientMissedConsultBanner from "@/components/appointments/PatientMissedConsultBanner";
import { useI18n } from "@/lib/i18n/I18nProvider";

const GOALS_LIST = [
  "Blood sugar",
  "Heart health",
  "Stress & sleep",
  "Better sleep",
  "Strength",
  "Healthy weight",
];

export default function PatientSettingsPage() {
  const { t, tv, te, preference, choose, simple, setSimple } = useI18n();
  const messagesRef = useRef({ t, te });
  useEffect(() => {
    messagesRef.current = { t, te };
  }, [t, te]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const noticeRef = useRef<HTMLDivElement>(null);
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

  // Database-backed health fields
  const [height, setHeight] = useState("");
  const [weight, setWeight] = useState("");
  const [bp, setBp] = useState("");
  const [sleepHours, setSleepHours] = useState("");
  const [diet, setDiet] = useState("");
  const [allergies, setAllergies] = useState("");
  const [medicalHistory, setMedicalHistory] = useState("");
  const [selectedGoals, setSelectedGoals] = useState<string[]>([]);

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
          showNotice("error", messagesRef.current.te(json.error, "prof.e_load"));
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
        setLoaded(true);

      } catch {
        if (active) showNotice("error", messagesRef.current.t("prof.e_load"));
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
        showNotice("error", t("prof.e_session"));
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
        showNotice("error", te(json.error, "prof.e_photo"));
        return;
      }

      setProfileImage(json.profileImage || null);
      if (user) {
        const updated = { ...user, avatar: json.profileImage || undefined };
        saveSession(updated);
        setUser(updated);
      }
      showNotice("success", t("prof.photo_saved"));
    } catch {
      showNotice("error", t("common.e_network"));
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
        showNotice("error", t("prof.e_session"));
        return;
      }

      const res = await fetch("/api/profile/avatar", {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        showNotice("error", te(json.error, "prof.e_photo"));
        return;
      }

      setProfileImage(null);
      if (user) {
        const updated = { ...user, avatar: undefined };
        saveSession(updated);
        setUser(updated);
      }
      showNotice("success", t("prof.photo_removed"));
    } catch {
      showNotice("error", t("common.e_network"));
    } finally {
      setUploadingAvatar(false);
    }
  };

  const downloadMyData = async () => {
    const sb = getSupabaseClient();
    const token = sb ? (await sb.auth.getSession()).data?.session?.access_token : undefined;
    const res = token
      ? await fetch("/api/patient/data", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }).catch(() => null)
      : null;
    if (!res?.ok) {
      showNotice("error", t("prof.e_load"));
      return;
    }
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([await res.text()], { type: "application/json" }));
    link.download = "aethriz-my-data.json";
    link.click();
    URL.revokeObjectURL(link.href);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loaded) return;
    if (!fullName.trim()) {
      showNotice("error", t("prof.e_name"));
      return;
    }

    setSaving(true);
    setNotice(null);
    const mappedProfile = gender === "Female" ? "female" : gender === "Male" ? "male" : undefined;

    try {
      const sb = getSupabaseClient();
      const authSession = sb ? (await sb.auth.getSession()).data?.session : null;
      const token = authSession?.access_token;
      const userId = user?.id || authSession?.user?.id;

      if (!userId || !token) {
        showNotice("error", t("prof.e_session"));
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
          language: preference,
          goals: selectedGoals,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        showNotice("error", te(json.error, "prof.e_save"));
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

      if (user) {
        const updatedUser: UserProfile = {
          ...user,
          name: fullName.trim(),
          phone: phone.trim(),
          dob: dob.trim() || undefined,
          gender: gender || undefined,
          language: preference,
          avatar: profileImage || undefined,
          ...(mappedProfile ? { anatomyProfile: mappedProfile } : {}),
          goals: selectedGoals,
        };
        saveSession(updatedUser);
        setUser(updatedUser);
      }

      showNotice("success", t("prof.saved"));
    } catch {
      showNotice("error", t("prof.e_net"));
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
            <p className="text-xs font-medium text-[#586577]">{t("prof.crumb")}</p>
            <h1
              className="text-3xl font-semibold tracking-tight text-[#1D1F22] mt-1"
              style={{ fontFamily: "'Inter Tight', sans-serif" }}
            >
              {t("prof.title")}
            </h1>
            <p className="text-xs sm:text-sm text-[#586577] mt-0.5">
              {t("prof.lead")}
            </p>
          </div>
          <Link
            href="/booking"
            className="tap inline-flex items-center text-xs font-semibold text-[#C8161F] hover:underline whitespace-nowrap"
          >
            {t("prof.bookings")}
          </Link>
        </div>

        <PatientMissedConsultBanner />

        {notice && (
          <div
            ref={noticeRef}
            role={notice.type === "success" ? "status" : "alert"}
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
            <span>{t("prof.loading")}</span>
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
                      alt={fullName || t("prof.photo")}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-xl font-bold text-[#E3202B]">{initials}</span>
                  )}
                </div>
                <div>
                  <h2 className="text-sm font-bold text-[#1D1F22]">{t("prof.photo")}</h2>
                  <p className="text-xs text-[#586577] mt-0.5">{t("prof.photo_d")}</p>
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
                  <span>{profileImage ? t("prof.change") : t("prof.upload")}</span>
                </button>
                {profileImage && (
                  <button
                    type="button"
                    disabled={uploadingAvatar}
                    onClick={() => void handleRemoveAvatar()}
                    title={t("prof.remove")}
                    className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-slate-200 text-[#586577] hover:text-[#E3202B] hover:border-rose-200 hover:bg-rose-50 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </section>

            {/* Basic Account Details */}
            <section className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-[0_6px_24px_rgba(29,31,34,0.03)] space-y-4">
              <h2 className="text-sm font-bold text-[#1D1F22]">{t("prof.account")}</h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="space-y-1.5 block">
                  <span className="text-[11px] font-semibold text-[#586577]">{t("common.full_name")}</span>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder={t("prof.name_ph")}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-[#1D1F22] focus:bg-white focus:outline-none focus:border-[#E3202B]"
                  />
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-[11px] font-semibold text-[#586577]">{t("prof.email")}</span>
                  <input
                    type="email"
                    value={email}
                    readOnly
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 border border-slate-200 text-xs font-medium text-[#586577] cursor-not-allowed"
                  />
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-[11px] font-semibold text-[#586577]">{t("prof.phone")}</span>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-[#1D1F22] focus:bg-white focus:outline-none focus:border-[#E3202B]"
                  />
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-[11px] font-semibold text-[#586577]">{t("prof.dob")}</span>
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
                    {t("prof.gender")}
                  </span>
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value as "" | "Female" | "Male" | "Other")}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-[#1D1F22] focus:bg-white focus:outline-none focus:border-[#E3202B]"
                  >
                    <option value="">{t("prof.not_set")}</option>
                    <option value="Female">{t("opt.female")}</option>
                    <option value="Male">{t("opt.male")}</option>
                    <option value="Other">{t("opt.other")}</option>
                  </select>
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-[11px] font-semibold text-[#586577]">{t("common.preferred_language")}</span>
                  <select
                    value={preference}
                    onChange={(e) => void choose(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-[#1D1F22] focus:bg-white focus:outline-none focus:border-[#E3202B]"
                  >
                    {([true, false] as const).map((onWebsite) => (
                      <optgroup key={String(onWebsite)} label={t(onWebsite ? "lang.launch_group" : "lang.other_group")}>
                        {SUPPORTED_LANGUAGES.filter((l) => isWebsiteLanguage(l.code) === onWebsite).map((l) => (
                          <option key={l.code} value={l.code} lang={l.code}>
                            {getLanguageOptionLabel(l)}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </label>

                <label className="flex min-h-11 items-center gap-3 sm:col-span-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={simple}
                    onChange={(e) => setSimple(e.target.checked)}
                    className="h-5 w-5 flex-shrink-0 accent-[#E3202B]"
                  />
                  <span className="text-xs text-[#1D1F22]">
                    <span className="block font-semibold">{t("lang.simple")}</span>
                    <span className="text-[#586577]">{t("lang.simple_hint")}</span>
                  </span>
                </label>

                <label className="space-y-1.5 block sm:col-span-2">
                  <span className="text-[11px] font-semibold text-[#586577]">{t("prof.address")}</span>
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder={t("prof.address_ph")}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-[#1D1F22] focus:bg-white focus:outline-none focus:border-[#E3202B]"
                  />
                </label>
              </div>
            </section>

            {/* Health Basics */}
            <section className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-[0_6px_24px_rgba(29,31,34,0.03)] space-y-4">
              <h2 className="text-sm font-bold text-[#1D1F22]">{t("prof.basics")}</h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="space-y-1.5 block">
                  <span className="text-[11px] font-semibold text-[#586577]">{t("common.height")}</span>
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
                  <span className="text-[11px] font-semibold text-[#586577]">{t("common.weight")}</span>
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
                  <span className="text-[11px] font-semibold text-[#586577]">{t("prof.bp")}</span>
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
                    {t("prof.sleep")}
                  </span>
                  <input
                    type="number"
                    min="0"
                    max="24"
                    step="0.1"
                    value={sleepHours}
                    onChange={(e) => setSleepHours(e.target.value)}
                    placeholder="e.g. 7.5"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-[#1D1F22] focus:bg-white focus:outline-none focus:border-[#E3202B]"
                  />
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-[11px] font-semibold text-[#586577]">{t("prof.diet")}</span>
                  <input
                    type="text"
                    value={diet}
                    onChange={(e) => setDiet(e.target.value)}
                    placeholder={t("prof.diet_ph")}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-[#1D1F22] focus:bg-white focus:outline-none focus:border-[#E3202B]"
                  />
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-[11px] font-semibold text-[#586577]">{t("prof.allergies")}</span>
                  <input
                    type="text"
                    value={allergies}
                    onChange={(e) => setAllergies(e.target.value)}
                    placeholder={t("prof.none")}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-[#1D1F22] focus:bg-white focus:outline-none focus:border-[#E3202B]"
                  />
                </label>

                <label className="space-y-1.5 block sm:col-span-2">
                  <span className="text-[11px] font-semibold text-[#586577]">{t("prof.history")}</span>
                  <textarea
                    rows={2}
                    value={medicalHistory}
                    onChange={(e) => setMedicalHistory(e.target.value)}
                    placeholder={t("prof.history_ph")}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-[#1D1F22] focus:bg-white focus:outline-none focus:border-[#E3202B]"
                  />
                </label>
              </div>

              <div className="space-y-2 pt-1">
                <span className="text-[11px] font-semibold text-[#586577] block">{t("prof.goals")}</span>
                <div className="flex flex-wrap gap-2">
                  {GOALS_LIST.map((goal) => {
                    const selected = selectedGoals.includes(goal);
                    return (
                      <button
                        key={goal}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => toggleGoal(goal)}
                        className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer border ${
                          selected
                            ? "bg-rose-50 border-rose-300 text-[#C8161F] font-semibold"
                            : "bg-white border-slate-200 text-[#586577] hover:bg-slate-50"
                        }`}
                      >
                        {selected ? `✓ ${tv(goal)}` : `+ ${tv(goal)}`}
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            <div className="flex flex-wrap gap-4 text-xs font-semibold text-[#475569]">
              <button type="button" onClick={() => void downloadMyData()} className="underline cursor-pointer">
                Download my data
              </button>
              <Link href="/auth/reset" className="underline">
                Change password
              </Link>
            </div>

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
                <span>{saving ? t("common.saving") : t("prof.save")}</span>
              </button>
            </div>
          </form>
        )}
      </main>
    </div>
  );
}

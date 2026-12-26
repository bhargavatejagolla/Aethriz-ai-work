"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import DoctorNavbar from "@/components/navigation/DoctorNavbar";
import { getSession } from "@/lib/auth";
import { supabase } from "@backend/lib/supabase";
import { useI18n } from "@/lib/i18n/I18nProvider";
import { getErrorMessage } from "@backend/lib/supabase/config";
import {
  FileText,
  Image as ImageIcon,
  Upload,
  CheckCircle2,
  Clock,
  XCircle,
  ShieldAlert,
  Send,
  RefreshCw,
  Sparkles,
  Loader2,
} from "lucide-react";

interface DoctorArticleItem {
  id: string;
  title: string;
  content: string;
  category: string;
  status: "pending" | "published" | "rejected";
  coverImage: string | null;
  createdAt: string;
  updatedAt: string;
  authorName: string;
  authorSpecialization: string;
  review: {
    decision: string | null;
    notes: string | null;
    createdAt: string;
  } | null;
}

interface DoctorMeta {
  id: string;
  name: string;
  specialization: string;
  verificationStatus: "pending" | "verified" | "rejected";
}

const CATEGORIES = [
  "Metabolic",
  "Cardiovascular",
  "Preventive Care",
  "Clinical Nutrition",
  "Endocrinology",
  "General health",
];

export default function DoctorArticlesPage() {
  const { preference } = useI18n();
  const router = useRouter();
  const [doctor, setDoctor] = useState<DoctorMeta | null>(null);
  const [articles, setArticles] = useState<DoctorArticleItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  // Form state
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("Metabolic");
  const [content, setContent] = useState("");
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [aiAssistLoading, setAiAssistLoading] = useState<"draft" | "simplify" | "structure" | null>(null);
  const [aiAssistNote, setAiAssistNote] = useState("");
  const [beforeAi, setBeforeAi] = useState<string | null>(null);

  const loadArticles = useCallback(async (showSpinner = true) => {
    if (showSpinner) {
      setIsLoading(true);
      setErrorMsg("");
    }
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      if (!token) {
        setErrorMsg("Please sign in with your verified doctor account to submit articles.");
        setIsLoading(false);
        return;
      }

      const res = await fetch("/api/doctor/articles", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Unable to load your clinical articles.");
      }
      setDoctor(json.doctor);
      setArticles(json.articles || []);
    } catch (err: unknown) {
      setErrorMsg(getErrorMessage(err, "Failed to load articles."));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const s = getSession();
    if (s && s.role === "patient") {
      router.push("/dashboard");
      return;
    }
    const timer = window.setTimeout(() => {
      void loadArticles(false);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [router, loadArticles]);

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    setCoverFile(file);
    if (file) {
      const url = URL.createObjectURL(file);
      setCoverPreview(url);
    } else {
      setCoverPreview(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setSuccessMsg("");

    if (title.trim().length < 5) {
      setErrorMsg("Please enter an article title of at least 5 characters.");
      return;
    }
    if (content.trim().length < 40) {
      setErrorMsg("Please write at least 40 characters of clinical content.");
      return;
    }

    setIsSubmitting(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      if (!token) {
        throw new Error("Session expired. Please sign in again.");
      }

      const formData = new FormData();
      formData.append("title", title.trim());
      formData.append("category", category);
      formData.append("content", content.trim());
      if (coverFile) {
        formData.append("image", coverFile);
      }

      const res = await fetch("/api/doctor/articles", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to submit article for AETHRIZ team review.");
      }

      setSuccessMsg(
        "Article submitted! The AETHRIZ team will review it and once approved, it will appear in the patient feed automatically."
      );
      setTitle("");
      setContent("");
      setBeforeAi(null);
      setCoverFile(null);
      setCoverPreview(null);
      await loadArticles();
    } catch (err: unknown) {
      setErrorMsg(getErrorMessage(err, "Unable to submit article."));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleArticleAssist = async (action: "draft" | "simplify" | "structure") => {
    setErrorMsg("");
    setAiAssistNote("");
    if (action === "draft" && !title.trim()) {
      setErrorMsg("Enter an Article Headline first so AI can draft it.");
      return;
    }
    if ((action === "simplify" || action === "structure") && !content.trim()) {
      setErrorMsg("Write or draft some article content first before simplifying or structuring.");
      return;
    }

    setAiAssistLoading(action);
    try {
      const { data: sessData } = await supabase.auth.getSession();
      const accessToken = sessData?.session?.access_token;
      const res = await fetch("/api/ai-chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({
          mode: "clinician_article_assist",
          action,
          title,
          category,
          content,
          language: preference,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || typeof json?.reply !== "string") {
        setErrorMsg("Unable to run AI writing assistant right now.");
      } else {
        setBeforeAi(content);
        setContent(json.reply);
        const tips = Array.isArray(json.actionTips) ? json.actionTips : [];
        setAiAssistNote(
          tips[0] ||
            (action === "draft"
              ? "Draft generated — review and customize before submitting."
              : action === "simplify"
              ? "Simplified medical jargon for patients."
              : "Structured into clean clinical sections.")
        );
      }
    } catch {
      setErrorMsg("Network error while running AI writing assistant.");
    } finally {
      setAiAssistLoading(null);
    }
  };

  const isVerified = doctor?.verificationStatus === "verified";

  return (
    <div className="min-h-screen bg-[#F4F6F9] text-[#1D1F22] font-sans antialiased selection:bg-[#E3202B] selection:text-white pb-20 relative overflow-x-clip">
      <div className="ae-top-nav-glow" />
      <DoctorNavbar activeTab="articles" />

      <main className="max-w-[1240px] mx-auto px-4 sm:px-6 pt-6 sm:pt-8 space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-red-50 border border-red-200 text-[#C8161F] text-[11px] font-mono font-bold uppercase tracking-wider mb-2">
              <FileText className="w-3.5 h-3.5" />
              Clinical Publishing Studio
            </div>
            <h1
              className="text-3xl sm:text-4xl font-semibold tracking-tight text-[#1D1F22]"
              style={{ fontFamily: "'Inter Tight', sans-serif" }}
            >
              Publish Clinical Articles
            </h1>
            <p className="text-xs sm:text-sm text-[#586577] mt-1">
              Submit peer-authored articles with cover imagery and clinical insights. Approved articles automatically publish to patients with your author attribution.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadArticles(true)}
            disabled={isLoading}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white border border-slate-200 text-xs font-semibold text-[#1D1F22] hover:bg-slate-50 transition-colors cursor-pointer self-start md:self-auto"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
            Refresh Status
          </button>
        </div>

        {/* Verification Gate Banner */}
        {!isLoading && doctor && !isVerified && (
          <div className="p-5 rounded-[24px] bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-bold text-amber-950">
                  AETHRIZ Team Verification Required ({doctor.verificationStatus === "rejected" ? "Declined" : "Pending Verification"})
                </p>
                <p className="text-xs text-amber-900/80 mt-0.5">
                  Only AETHRIZ team-verified doctors can submit articles. Please upload or update your medical registration certificate for review.
                </p>
              </div>
            </div>
            <Link
              href="/doctor/join"
              className="tap inline-flex items-center justify-center px-4 py-2 rounded-full bg-[#1D1F22] text-white text-xs font-semibold hover:bg-slate-800 transition-colors flex-shrink-0 self-start sm:self-center"
            >
              Upload Verification Doc →
            </Link>
          </div>
        )}

        {/* Alerts */}
        {errorMsg && (
          <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-xs font-medium text-red-700">
            {errorMsg}
          </div>
        )}
        {successMsg && (
          <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Submission Form */}
          <form
            onSubmit={handleSubmit}
            className="lg:col-span-7 bg-white rounded-[28px] p-6 sm:p-7 border border-slate-200/80 shadow-[0_12px_36px_rgba(29,31,34,0.04)] space-y-5"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-[#1D1F22]">New Article Request</h2>
              {doctor && (
                <span className="text-[11px] font-medium text-[#586577]">
                  Author: <strong className="text-[#1D1F22]">{doctor.name}</strong>
                </span>
              )}
            </div>

            <div>
              <label htmlFor="doctor-articles-article-title" className="block text-xs font-semibold text-[#475569] uppercase tracking-wider mb-1.5">
                Article Title
              </label>
              <input id="doctor-articles-article-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                disabled={!isVerified || isSubmitting}
                placeholder="e.g., Understanding ApoB vs LDL-C in Preventive Cardiology"
                className="w-full px-4 py-3 rounded-2xl bg-[#F8FAFC] border border-slate-200 text-sm text-[#1D1F22] placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#E3202B]/20 focus:border-[#E3202B] disabled:opacity-60"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="doctor-articles-clinical-category" className="block text-xs font-semibold text-[#475569] uppercase tracking-wider mb-1.5">
                  Clinical Category
                </label>
                <select id="doctor-articles-clinical-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  disabled={!isVerified || isSubmitting}
                  className="w-full px-4 py-3 rounded-2xl bg-[#F8FAFC] border border-slate-200 text-sm text-[#1D1F22] focus:outline-none focus:ring-2 focus:ring-[#E3202B]/20 focus:border-[#E3202B] disabled:opacity-60"
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#475569] uppercase tracking-wider mb-1.5">
                  Cover Picture (JPG, PNG, WEBP)
                </label>
                <label className="flex items-center justify-between gap-2 px-4 py-2.5 rounded-2xl bg-[#F8FAFC] border border-dashed border-slate-300 hover:border-[#E3202B] transition-colors cursor-pointer">
                  <span className="text-xs text-[#586577] truncate flex items-center gap-1.5">
                    <ImageIcon className="w-4 h-4 text-[#E3202B] flex-shrink-0" />
                    {coverFile ? coverFile.name : "Upload cover image"}
                  </span>
                  <Upload className="w-3.5 h-3.5 text-slate-500 flex-shrink-0" />
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    disabled={!isVerified || isSubmitting}
                    onChange={handleImageChange}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            {coverPreview && (
              <div className="relative rounded-2xl overflow-hidden border border-slate-200 max-h-52">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={coverPreview}
                  alt="Article cover preview"
                  className="w-full h-48 object-cover"
                />
                <button
                  type="button"
                  onClick={() => {
                    setCoverFile(null);
                    setCoverPreview(null);
                  }}
                  className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-full bg-black/70 text-white text-[11px] font-semibold hover:bg-black cursor-pointer"
                >
                  Remove
                </button>
              </div>
            )}

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <label className="block text-xs font-semibold text-[#475569] uppercase tracking-wider">
                  Article Body &amp; Clinical Data
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { key: "draft", label: "Draft" },
                      { key: "simplify", label: "Simplify" },
                      { key: "structure", label: "Structure" },
                    ] as const
                  ).map((btn) => (
                    <button
                      key={btn.key}
                      type="button"
                      disabled={!isVerified || isSubmitting || aiAssistLoading !== null}
                      onClick={() => void handleArticleAssist(btn.key)}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-rose-50 hover:bg-rose-100 text-[#C8161F] border border-rose-200/80 text-[11px] font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      {aiAssistLoading === btn.key ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Sparkles className="w-3 h-3" />
                      )}
                      <span>{btn.label}</span>
                    </button>
                  ))}
                </div>
              </div>
              {aiAssistNote && (
                <p className="text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200/80 rounded-xl px-3 py-1.5 mb-2">
                  {aiAssistNote}
                </p>
              )}
              {beforeAi !== null && (
                <button
                  type="button"
                  onClick={() => {
                    setContent(beforeAi);
                    setBeforeAi(null);
                    setAiAssistNote("");
                  }}
                  className="mb-2 text-xs font-semibold text-[#C8161F] underline cursor-pointer"
                >
                  Undo AI change
                </button>
              )}
              <textarea
                rows={8}
                aria-label="Article content"
                value={content}
                onChange={(e) => {
                  setContent(e.target.value);
                  setBeforeAi(null);
                }}
                disabled={!isVerified || isSubmitting}
                placeholder="Write clear, evidence-backed clinical insights, biomarker ranges, and patient takeaways..."
                className="w-full px-4 py-3 rounded-2xl bg-[#F8FAFC] border border-slate-200 text-sm text-[#1D1F22] placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#E3202B]/20 focus:border-[#E3202B] disabled:opacity-60 leading-relaxed"
                required
              />
              <p className="text-[11px] text-[#586577] mt-1">
                {content.trim() ? content.trim().split(/\s+/).length : 0} words · Minimum 40 characters required
              </p>
            </div>

            <button
              type="submit"
              disabled={!isVerified || isSubmitting}
              className="w-full py-3.5 rounded-full bg-[#E3202B] hover:bg-[#C8161F] text-white text-xs font-bold uppercase tracking-wider shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>{isSubmitting ? "Submitting for Review..." : "Submit Article to AETHRIZ Team"}</span>
            </button>
          </form>

          {/* Right: Doctor's Submitted Articles Queue */}
          <div className="lg:col-span-5 bg-white rounded-[28px] p-6 border border-slate-200/80 shadow-[0_12px_36px_rgba(29,31,34,0.04)] space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-[#1D1F22]">Your Submissions</h2>
              <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-mono font-bold">
                {articles.length}
              </span>
            </div>

            {isLoading ? (
              <p className="text-xs text-[#586577] py-8 text-center">Loading your articles...</p>
            ) : articles.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#586577] border border-dashed border-slate-200 rounded-2xl">
                No articles submitted yet. Create your first clinical article on the left.
              </div>
            ) : (
              <div className="space-y-3 max-h-[600px] overflow-y-auto pr-1">
                {articles.map((art) => (
                  <div
                    key={art.id}
                    className="p-4 rounded-2xl bg-[#F8FAFC] border border-slate-200/80 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[11px] font-semibold text-[#475569]">
                        {art.category}
                      </span>
                      {art.status === "published" ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold">
                          <CheckCircle2 className="w-3 h-3" /> Published
                        </span>
                      ) : art.status === "rejected" ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-red-50 border border-red-200 text-red-700 text-[11px] font-bold">
                          <XCircle className="w-3 h-3" /> Declined
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold">
                          <Clock className="w-3 h-3" /> Pending AETHRIZ Team Review
                        </span>
                      )}
                    </div>

                    {art.coverImage && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={art.coverImage}
                        alt={art.title}
                        className="w-full h-28 object-cover rounded-xl border border-slate-200"
                      />
                    )}

                    <h3 className="text-sm font-bold text-[#1D1F22] leading-snug">{art.title}</h3>
                    <p className="text-xs text-[#586577] line-clamp-2">{art.content}</p>

                    {art.review?.notes ? (
                      <div className="p-3 rounded-xl bg-white border border-slate-200 text-[11px] text-[#475569] space-y-0.5">
                        <p className="font-semibold text-[#1D1F22]">AETHRIZ Team Feedback:</p>
                        <p>{art.review.notes}</p>
                      </div>
                    ) : (
                      <p className="text-[11px] text-[#586577] italic">
                        {art.status === "pending"
                          ? "AETHRIZ team will review this article shortly."
                          : art.status === "published"
                            ? "Approved by the AETHRIZ team and live in the patient feed."
                            : "Reviewed by the AETHRIZ team."}
                      </p>
                    )}

                    <div className="flex items-center justify-between text-[11px] text-[#586577] pt-1">
                      <span>Submitted {new Date(art.createdAt).toLocaleDateString()}</span>
                      {art.status === "published" && (
                        <Link href="/articles" className="tap inline-flex items-center text-[#C8161F] font-semibold hover:underline">
                          View in Patient Feed →
                        </Link>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

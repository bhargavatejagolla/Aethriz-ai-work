"use client";

import DialogBehavior from "@/components/common/DialogBehavior";
import React, { useState, useMemo, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import PatientNavbar from "@/components/navigation/PatientNavbar";
import { useLanguage } from "@/lib/language";
import { getAuthHeaders, getSession } from "@/lib/auth";
import {
  getArticleSubmissions,
} from "@/lib/patientStore";
import { fetchDoctors } from "@backend/lib/data";

interface Article {
  id: string;
  category:
    | "General health"
    | "Nutrition"
    | "Fitness"
    | "Mental wellbeing"
    | "ICU Experience"
    | "Surgery Experience"
    | "Illness Recovery"
    | "Near-Death Experience";
  subCategory: string;
  readTime: string;
  date: string;
  title: string;
  excerpt: string;
  author: string;
  authorRole: string;
  authorAvatar: string;
  accentBg: string;
  symbol: string;
  body: string[];
  coverImage?: string | null;
  doctorId?: string;
  createdAtMs?: number;
}

function isArticleFromFollowedDoctor(
  art: Article,
  followedMap: Record<string, boolean>
): boolean {
  const authorKey = art.author.toLowerCase().trim();
  return Boolean(
    followedMap[authorKey] || (art.doctorId ? followedMap[art.doctorId] : false)
  );
}

interface ContributingDoctor {
  key: string;
  id?: string;
  name: string;
  specialization: string;
  initials: string;
  articleCount: number;
}

interface MemberStory {
  id: string;
  author: string;
  memberTenure: string;
  avatar: string;
  title: string;
  quote: string;
  date: string;
  likes: number;
  comments: number;
}

const ARTICLES: Article[] = [
  {
    id: "art-1",
    category: "Nutrition",
    subCategory: "Metabolic health",
    readTime: "8 min",
    date: "28 Oct 2026",
    title: "Vegetarian protein, made practical",
    excerpt: "Dal, paneer, curd and sprouts — how to reach your daily protein without supplements.",
    author: "Dr. Meera Iyer",
    authorRole: "Clinical Nutrition Specialist",
    authorAvatar: "MI",
    accentBg: "from-amber-100 to-rose-100 text-amber-900",
    symbol: "◐",
    body: [
      "Protein deficiency is widespread across Indian vegetarian diets, often averaging less than 45 grams per day compared to the recommended 60–75 grams.",
      "The easiest hack is diversification: pairing legumes with whole grains (e.g., khichdi with curd or dal with sprouted moong salad) completes the essential amino acid chain.",
      "Aim for 20 grams of protein per meal: 1 cup cooked dal (8g), 100g low-fat paneer (14g), and 1 bowl of set curd (6g) effortlessly meets your target without powders.",
    ],
  },
  {
    id: "art-2",
    category: "General health",
    subCategory: "Vitamins",
    readTime: "5 min",
    date: "22 Oct 2026",
    title: "Vitamin D in India: why most of us are low",
    excerpt: "Plenty of sun, yet widespread deficiency. What helps, and when a test makes sense.",
    author: "Dr. Ananya Rao",
    authorRole: "Endocrinologist",
    authorAvatar: "AR",
    accentBg: "from-blue-100 to-indigo-100 text-indigo-900",
    symbol: "D",
    body: [
      "Despite India being sun-drenched, over 70% of urban Indians test below 20 ng/mL on 25-hydroxy vitamin D panels.",
      "Melanin in Indian skin reduces cutaneous synthesis of vitamin D3 by up to 80%, requiring roughly 25 to 40 minutes of direct midday sun exposure (between 11 AM and 1 PM) without sunscreen.",
      "If you experience chronic morning fatigue, dull lower-back aches, or hair shedding, check your levels. A short oral cholecalciferol course under clinical supervision normalizes levels within 8 weeks.",
    ],
  },
  {
    id: "art-3",
    category: "General health",
    subCategory: "Blood tests",
    readTime: "7 min",
    date: "18 Oct 2026",
    title: "Reading your CBC report at home",
    excerpt: "Haemoglobin, WBC, platelets — what each line means and when to ask your doctor.",
    author: "Dr. Arjun Sethi",
    authorRole: "General Physician",
    authorAvatar: "AS",
    accentBg: "from-sky-100 to-cyan-100 text-cyan-900",
    symbol: "⊕",
    body: [
      "A Complete Blood Count (CBC) is the foundational mirror of your immune system, oxygen delivery capacity, and cellular turnover.",
      "Haemoglobin below 12 g/dL in women or 13.5 g/dL in men indicates microcytic anaemia. Check MCV and serum ferritin before taking generic iron tonics.",
      "White Blood Cells (WBC) between 4,000–11,000 cells/mcL are normal. Mild elevations often point to acute bacterial infections, whereas persistent drops warrant clinical hematology triage.",
    ],
  },
  {
    id: "art-4",
    category: "Mental wellbeing",
    subCategory: "Sleep",
    readTime: "8 min",
    date: "14 Oct 2026",
    title: "Sleep, stress and late-night snacking",
    excerpt: "How cortisol and late dinners feed each other — and a simple wind-down routine.",
    author: "Dr. Farah Siddiqui",
    authorRole: "Neuro-Psychiatrist",
    authorAvatar: "FS",
    accentBg: "from-purple-100 to-violet-100 text-purple-900",
    symbol: "Z",
    body: [
      "Elevated evening cortisol blunts ghrelin satiety cues, triggering cravings for carbohydrates and ultra-processed comfort foods past 10 PM.",
      "Late calorie intake delays core body temperature drop, fragmenting REM and deep restorative sleep cycles.",
      "Try a 45-minute digital curfew, chamomile or warm cinnamon water, and dim warm amber lighting to cue endogenous melatonin secretion naturally.",
    ],
  },
  {
    id: "art-5",
    category: "Fitness",
    subCategory: "Joint health",
    readTime: "6 min",
    date: "11 Oct 2026",
    title: "Strength training after 40, without the knee pain",
    excerpt: "Three moves that protect joints and build the muscle that helps blood sugar.",
    author: "Dr. Vikram Menon",
    authorRole: "Cardiologist & Sports Medicine",
    authorAvatar: "VM",
    accentBg: "from-emerald-100 to-teal-100 text-emerald-900",
    symbol: "⟌",
    body: [
      "Skeletal muscle is our largest metabolic glucose sink. As sarcopenia begins past age 40, insulin resistance climbs unless resistance work is sustained.",
      "Replace deep jumping squats with Romanian deadlifts, wall sits, and seated leg presses to protect the patellar tendon while loading the quadriceps and glutes.",
      "Two 25-minute sessions per week yield a measurable 0.3% drop in HbA1c over 12 weeks, independent of dietary changes.",
    ],
  },
  {
    id: "art-6",
    category: "Nutrition",
    subCategory: "Diabetes",
    readTime: "4 min",
    date: "08 Oct 2026",
    title: "Rice, roti or millets? A calm look at carbs",
    excerpt: "Portions, pairing and timing matter more than cutting out your favourite grain.",
    author: "Dr. Kavya Reddy",
    authorRole: "Metabolic Nutritionist",
    authorAvatar: "KR",
    accentBg: "from-rose-100 to-orange-100 text-rose-900",
    symbol: "C",
    body: [
      "Demonizing white rice or wheat roti is rarely necessary or sustainable for lifelong glucose management in Indian households.",
      "The order of eating alters the glycemic curve drastically: eating cucumber, bhindi, or dal first creates a viscous fiber barrier that slows carbohydrate absorption by up to 35%.",
      "Foxtail millet (kangni) and finger millet (ragi) have slower starch breakdown, making them excellent rotis or idlis when paired with roasted chana and green chutney.",
    ],
  },
];

export default function HealthStoriesPage() {
  const [language] = useLanguage();
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [bookmarks, setBookmarks] = useState<Record<string, boolean>>({});
  const [storyLikes, setStoryLikes] = useState<Record<string, number>>({});
  const [activeArticle, setActiveArticle] = useState<Article | null>(null);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // New story / article submission form state
  const [newStoryTitle, setNewStoryTitle] = useState("");
  const [newStoryCategory, setNewStoryCategory] = useState<Article["category"]>("General health");
  const [newStoryQuote, setNewStoryQuote] = useState("");
  const [newStoryPhoto, setNewStoryPhoto] = useState<string>("");
  const [publishedLocalArticles, setPublishedLocalArticles] = useState<Article[]>([]);
  const [verifiedDoctors, setVerifiedDoctors] = useState<
    Array<{ id: string; name: string; specialization: string }>
  >([]);
  const [followedDoctors, setFollowedDoctors] = useState<Record<string, boolean>>({});
  const [doctorFollowerCounts, setDoctorFollowerCounts] = useState<Record<string, number>>({});
  const [selectedDoctorFilter, setSelectedDoctorFilter] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    const syncFollowedFromStorage = () => {
      try {
        const rawFollows = localStorage.getItem("aethriz_followed_doctors");
        if (rawFollows) {
          setFollowedDoctors(JSON.parse(rawFollows) as Record<string, boolean>);
        }
        const rawCounts = localStorage.getItem("aethriz_doctor_follower_counts");
        if (rawCounts) {
          setDoctorFollowerCounts(JSON.parse(rawCounts) as Record<string, number>);
        }
      } catch {
        // ignore storage parse error
      }
    };
    syncFollowedFromStorage();

    void (async () => {
      try {
        const headers = await getAuthHeaders();
        if (!headers.Authorization) return;
        const session = getSession();
        const qs = session?.id ? `?userId=${encodeURIComponent(session.id)}` : "";
        const res = await fetch(`/api/patient/data${qs}`, { headers, cache: "no-store" });
        const json = await res.json().catch(() => null);
        if (!active || !res.ok || !json?.success) return;
        if (Array.isArray(json.health?.followedDoctors) && json.health.followedDoctors.length > 0) {
          setFollowedDoctors((prev) => {
            const merged = { ...prev };
            (json.health.followedDoctors as string[]).forEach((k) => {
              if (k) merged[k] = true;
            });
            try {
              localStorage.setItem("aethriz_followed_doctors", JSON.stringify(merged));
            } catch {
              // ignore storage quota
            }
            return merged;
          });
        }
      } catch {
        // ignore network error
      }
    })();

    window.addEventListener("storage", syncFollowedFromStorage);
    return () => {
      active = false;
      window.removeEventListener("storage", syncFollowedFromStorage);
    };
  }, []);

  useEffect(() => {
    let active = true;
    const localApproved = getArticleSubmissions()
      .filter((s) => s.status === "published")
      .map((s) => ({
        id: s.id,
        category: s.category,
        subCategory: "Community & Clinician",
        readTime: "4 min",
        date: new Date(s.createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }),
        title: s.title,
        excerpt: s.excerpt,
        author: s.author,
        authorRole: s.authorRole,
        authorAvatar: s.author.slice(0, 2).toUpperCase(),
        accentBg: "from-emerald-100 to-teal-100 text-emerald-900",
        symbol: "✦",
        body: [s.content],
        createdAtMs: Date.parse(s.createdAt) || 0,
      }));

    setPublishedLocalArticles(localApproved);

    fetch("/api/articles", { cache: "no-store" })
      .then((r) => r.json())
      .then((json) => {
        if (!active || !json?.success || !Array.isArray(json.articles)) return;
        const dbApproved: Article[] = (
          json.articles as Array<{
            id: string;
            doctorId?: string;
            title: string;
            content: string;
            category: string;
            coverImage?: string | null;
            authorName: string;
            authorSpecialization: string;
            readTime: string;
            createdAt: string;
          }>
        ).map((art) => {
          const catLower = (art.category || "").toLowerCase();
          const mappedCategory: Article["category"] = catLower.includes("nutri")
            ? "Nutrition"
            : catLower.includes("fit")
              ? "Fitness"
              : catLower.includes("mental")
                ? "Mental wellbeing"
                : "General health";
          return {
            id: art.id,
            category: mappedCategory,
            subCategory: `${art.category || "Clinical"} · Admin Approved`,
            readTime: art.readTime || "4 min",
            date: new Date(art.createdAt).toLocaleDateString("en-IN", {
              day: "2-digit",
              month: "short",
              year: "numeric",
            }),
            title: art.title,
            excerpt: art.content.slice(0, 160) + (art.content.length > 160 ? "..." : ""),
            author: art.authorName,
            authorRole: art.authorSpecialization || "Verified Clinician",
            authorAvatar: art.authorName
              .replace(/^Dr\.?\s*/i, "")
              .split(/\s+/)
              .filter(Boolean)
              .map((w) => w[0])
              .join("")
              .toUpperCase()
              .slice(0, 2) || "DR",
            accentBg: "from-rose-100 to-red-100 text-red-900",
            symbol: "✦",
            body: art.content.split(/\n{2,}/).filter(Boolean),
            coverImage: art.coverImage || null,
            doctorId: art.doctorId || undefined,
            createdAtMs: Date.parse(art.createdAt) || 0,
          };
        });
        const merged = [
          ...dbApproved,
          ...localApproved.filter((l) => !dbApproved.some((d) => d.id === l.id)),
        ];
        setPublishedLocalArticles(merged);
      })
      .catch(() => {});

    fetchDoctors({ verifiedOnly: true })
      .then((docs) => {
        if (!active || !Array.isArray(docs)) return;
        setVerifiedDoctors(
          docs.map((d) => ({
            id: d.id,
            name: d.name,
            specialization: d.specialty || "Clinical Specialist",
          }))
        );
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  const triggerToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 2800);
  };

  const toggleBookmark = (id: string, title: string) => {
    setBookmarks((prev) => {
      const next = !prev[id];
      triggerToast(next ? `Saved "${title}" to your reading list.` : `Removed "${title}" from reading list.`);
      return { ...prev, [id]: next };
    });
  };

  const toggleLike = (id: string) => {
    setStoryLikes((prev) => {
      const current = prev[id] || 0;
      return { ...prev, [id]: current + 1 };
    });
    triggerToast("Thank you for supporting this member's journey!");
  };

  const toggleFollowDoctor = (docKey: string, docName: string, docId?: string) => {
    const currentlyFollowing = Boolean(followedDoctors[docKey] || (docId && followedDoctors[docId]));
    const nextFollowed = { ...followedDoctors, [docKey]: !currentlyFollowing };
    if (docId) {
      nextFollowed[docId] = !currentlyFollowing;
    }
    setFollowedDoctors(nextFollowed);

    setDoctorFollowerCounts((prevCounts) => {
      const base = prevCounts[docKey] || 0;
      const updated = {
        ...prevCounts,
        [docKey]: currentlyFollowing ? Math.max(0, base - 1) : base + 1,
      };
      try {
        localStorage.setItem("aethriz_doctor_follower_counts", JSON.stringify(updated));
      } catch {
        // ignore storage quota
      }
      return updated;
    });

    try {
      localStorage.setItem("aethriz_followed_doctors", JSON.stringify(nextFollowed));
    } catch {
      // ignore storage quota
    }

    void (async () => {
      try {
        const headers = await getAuthHeaders({ "Content-Type": "application/json" });
        if (!headers.Authorization) return;
        const followedKeys = Object.keys(nextFollowed).filter((k) => nextFollowed[k]);
        await fetch("/api/patient/data", {
          method: "PATCH",
          headers,
          body: JSON.stringify({ followedDoctors: followedKeys }),
        });
      } catch {
        // ignore network error
      }
    })();

    triggerToast(
      !currentlyFollowing
        ? `Following ${docName} — their latest posts will appear first.`
        : `Unfollowed ${docName}.`
    );
  };

  const contributingDoctors = useMemo<ContributingDoctor[]>(() => {
    const map = new Map<string, ContributingDoctor>();
    const allStories = publishedLocalArticles;

    allStories.forEach((art) => {
      const key = art.author.toLowerCase().trim();
      if (!key || key === "aethriz contributor") return;
      const existing = map.get(key);
      if (existing) {
        existing.articleCount += 1;
        if (!existing.id && art.doctorId) existing.id = art.doctorId;
      } else {
        const matchedDb = verifiedDoctors.find(
          (d) => d.name.toLowerCase().trim() === key
        );
        map.set(key, {
          key,
          id: art.doctorId || matchedDb?.id,
          name: art.author,
          specialization: art.authorRole || matchedDb?.specialization || "Clinical Specialist",
          initials: art.authorAvatar || "DR",
          articleCount: 1,
        });
      }
    });

    return Array.from(map.values()).sort((a, b) => b.articleCount - a.articleCount);
  }, [publishedLocalArticles, verifiedDoctors]);

  const orderedArticles = useMemo(() => {
    return [...publishedLocalArticles].sort((a, b) => {
      const aFollowed = isArticleFromFollowedDoctor(a, followedDoctors) ? 1 : 0;
      const bFollowed = isArticleFromFollowedDoctor(b, followedDoctors) ? 1 : 0;
      if (aFollowed !== bFollowed) return bFollowed - aFollowed;
      return (b.createdAtMs || 0) - (a.createdAtMs || 0);
    });
  }, [publishedLocalArticles, followedDoctors]);

  const filteredArticles = useMemo(() => {
    return orderedArticles.filter((art) => {
      const matchCat =
        selectedCategory === "All" ||
        selectedCategory === "Member stories" ||
        art.category === selectedCategory;

      const matchDoctor =
        !selectedDoctorFilter ||
        art.author.toLowerCase().trim() === selectedDoctorFilter;

      const q = searchQuery.toLowerCase().trim();
      const matchQuery =
        !q ||
        art.title.toLowerCase().includes(q) ||
        art.excerpt.toLowerCase().includes(q) ||
        art.subCategory.toLowerCase().includes(q) ||
        art.category.toLowerCase().includes(q) ||
        art.author.toLowerCase().includes(q);

      return matchCat && matchDoctor && matchQuery;
    });
  }, [selectedCategory, selectedDoctorFilter, searchQuery, orderedArticles]);

  const handleStoryPhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setNewStoryPhoto(String(reader.result || ""));
    };
    reader.readAsDataURL(file);
  };

  const handleShareStorySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStoryTitle.trim() || !newStoryQuote.trim()) return;

    try {
      const res = await fetch("/api/articles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: newStoryTitle.trim(),
          category: newStoryCategory,
          content: newStoryQuote.trim(),
          coverImage: newStoryPhoto || null,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        triggerToast(json?.error || "Unable to submit your story for moderation. Please try again.");
        return;
      }

      setIsShareModalOpen(false);
      setNewStoryTitle("");
      setNewStoryQuote("");
      setNewStoryPhoto("");
      triggerToast("Submitted for admin moderation! It will appear once approved.");
    } catch {
      triggerToast("Network error while submitting story. Please try again.");
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F6F9] text-[#1D1F22] font-sans antialiased selection:bg-[#E3202B] selection:text-white pb-20 relative overflow-x-clip">
      
      {/* ============ STANDARD PATIENT NAVBAR ============ */}
      <PatientNavbar activeTab="stories" />

      {/* ============ MAIN STORIES CONTAINER ============ */}
      <main className="max-w-[1240px] mx-auto px-4 sm:px-6 pt-6 sm:pt-8 space-y-8">
        
        {/* ============ HEADER & BREADCRUMBS ============ */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-[#586577]">
              <span>{language === "hi" ? "होम / लेख एवं अंतर्दृष्टि" : "Home / Articles & Insights"}</span>
              <span aria-hidden="true" className="max-sm:hidden text-slate-300">·</span>
              <span className="flex items-center gap-1.5 text-rose-700 font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-[#E3202B]" />
                {language === "hi" ? "डॉक्टरों द्वारा समीक्षित · समुदाय की आवाजें" : "Reviewed by doctors · community voices"}
              </span>
            </div>

            <h1
              className="text-3xl sm:text-4xl lg:text-[44px] font-semibold tracking-tight text-[#1D1F22] mt-1"
              style={{ fontFamily: "'Inter Tight', sans-serif" }}
            >
              {language === "hi" ? (
                <>
                  स्वास्थ्य कहानियाँ और{" "}
                  <span className="italic text-[#E3202B] font-serif font-normal">
                    जानकारियाँ।
                  </span>
                </>
              ) : (
                <>
                  Health Stories &{" "}
                  <span className="italic text-[#E3202B] font-serif font-normal">
                    Insights
                  </span>
                </>
              )}
            </h1>
            <p className="text-xs sm:text-sm text-[#586577] mt-0.5 max-w-xl">
              {language === "hi"
                ? "डॉक्टरों द्वारा जांची गई मार्गदर्शिकाएँ और वास्तविक स्वस्थ होने की कहानियाँ — सरल भाषा में।"
                : "Doctor-reviewed guides and real recovery stories — in plain language, for everyday life in India."}
            </p>
          </div>
        </div>

        {/* ============ SEARCH & FILTER BAR ============ */}
        <div className="space-y-4">
          {/* Search Box */}
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-slate-400">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
            </div>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search articles, biomarkers, topics or experiences..."
              className="w-full pl-11 pr-14 pointer-coarse:pr-4 py-3 rounded-full bg-white border border-slate-200/80 shadow-2xs text-xs sm:text-sm text-[#1D1F22] placeholder:text-slate-500 focus:outline-hidden focus:border-[#E3202B] focus:ring-2 focus:ring-red-100 transition-all"
            />
            <div className="absolute inset-y-0 right-0 pr-4 flex pointer-coarse:hidden items-center pointer-events-none">
              <span className="text-[11px] font-mono font-bold text-[#586577] px-2 py-0.5 rounded-md border border-slate-200 bg-slate-50">
                ⌘ K
              </span>
            </div>
          </div>

          {/* Category Tabs & Counter */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center flex-wrap gap-2 text-xs font-semibold">
              {[
                "All",
                "ICU Experience",
                "Surgery Experience",
                "Illness Recovery",
                "Near-Death Experience",
                "General health",
                "Nutrition",
                "Fitness",
                "Mental wellbeing",
                "Member stories",
              ].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`tap px-3.5 py-1.5 rounded-full transition-all cursor-pointer ${
                    selectedCategory === cat
                      ? "bg-[#E3202B] text-white shadow-xs"
                      : "bg-white text-[#586577] hover:text-[#1D1F22] border border-slate-200/80"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <span className="text-xs text-[#586577] font-medium">
              Showing {filteredArticles.length + (selectedCategory === "All" || selectedCategory === "Member stories" ? 3 : 0)} guides & stories
            </span>
          </div>
        </div>

        {/* ============ HERO CLINICAL SPOTLIGHT CARD (DYNAMIC) ============ */}
        {orderedArticles.length > 0 && (() => {
          const spotlight = orderedArticles[0];
          const isSpotlightFollowed = isArticleFromFollowedDoctor(spotlight, followedDoctors);
          return (
            <div className="bg-white rounded-[32px] p-6 sm:p-9 border border-slate-200/80 shadow-[0_16px_40px_rgba(29,31,34,0.04)] grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              {/* Left Column: Article Spotlight Text */}
              <div className="lg:col-span-7 space-y-4">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-3 py-1 rounded-full text-[11px] font-semibold bg-rose-50 text-[#C8161F] border border-rose-200/60">
                    • CLINICAL SPOTLIGHT · {spotlight.category.toUpperCase()}
                  </span>
                  <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/60 flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    Doctor reviewed
                  </span>
                  {isSpotlightFollowed && (
                    <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#1D1F22] text-white">
                      From Followed Doctor
                    </span>
                  )}
                </div>

                <h2
                  className="text-2xl sm:text-3xl lg:text-[32px] font-bold text-[#1D1F22] tracking-tight leading-snug"
                  style={{ fontFamily: "'Inter Tight', sans-serif" }}
                >
                  {spotlight.title}
                </h2>

                <p className="text-xs sm:text-sm text-[#586577] leading-relaxed">
                  {spotlight.excerpt}
                </p>

                <div className="flex items-center gap-3 pt-1">
                  <div className="w-7 h-7 rounded-full bg-rose-100 text-[#C8161F] text-xs font-bold flex items-center justify-center">
                    {spotlight.authorAvatar}
                  </div>
                  <span className="text-xs text-[#586577]">
                    <strong className="text-[#1D1F22]">{spotlight.author}</strong> · {spotlight.date} · {spotlight.readTime} read
                  </span>
                </div>

                {/* Actions: Read Full Article, Bookmark, Share */}
                <div className="flex items-center gap-3 pt-3">
                  <button
                    type="button"
                    onClick={() => setActiveArticle(spotlight)}
                    className="px-5 py-2.5 rounded-full text-xs font-semibold bg-[#1D1F22] hover:bg-black text-white shadow-xs transition-all cursor-pointer flex items-center gap-1.5"
                  >
                    <span>Read full article</span>
                    <span>→</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => toggleBookmark(spotlight.id, spotlight.title)}
                    title="Bookmark article"
                    className={`w-9 h-9 rounded-full border flex items-center justify-center transition-all cursor-pointer ${
                      bookmarks[spotlight.id]
                        ? "bg-red-50 border-red-300 text-[#C8161F]"
                        : "bg-slate-50 hover:bg-slate-100 text-slate-500 border-slate-200"
                    }`}
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill={bookmarks[spotlight.id] ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z" />
                    </svg>
                  </button>

                  <button
                    type="button"
                    onClick={() => triggerToast("Article link copied to clipboard.")}
                    title="Share article"
                    className="w-9 h-9 rounded-full bg-slate-50 hover:bg-slate-100 text-slate-500 border border-slate-200 flex items-center justify-center transition-all cursor-pointer"
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="18" cy="5" r="3" />
                      <circle cx="6" cy="12" r="3" />
                      <circle cx="18" cy="19" r="3" />
                      <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
                      <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
                    </svg>
                  </button>
                </div>
              </div>

          {/* Right Column: Interactive Glucose After Dinner Graph Widget */}
          <div className="lg:col-span-5 p-5 rounded-3xl bg-[#F8FAFC] border border-slate-200/80 space-y-4">
            
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="flex items-center gap-1.5 text-[#1D1F22]">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                GLUCOSE AFTER DINNER
              </span>
              <span className="text-[#586577] font-mono text-[11px]">
                target &lt; 140 mg/dL
              </span>
            </div>

            {/* Dual Curve Comparative Graph */}
            <div className="relative w-full h-32 select-none">
              <svg viewBox="0 0 400 120" className="w-full h-full overflow-visible">
                {/* Safe zone line */}
                <line x1="10" y1="70" x2="390" y2="70" stroke="#10B981" strokeWidth="1" strokeDasharray="3 3" strokeOpacity="0.4" />
                
                {/* Curve WITHOUT walk (Spike in light pink) */}
                <path
                  d="M 15 95 C 60 95, 120 15, 190 15 C 260 15, 320 80, 385 85"
                  fill="none"
                  stroke="#FCA5A5"
                  strokeWidth="2.2"
                  strokeDasharray="4 4"
                />
                <circle cx="190" cy="15" r="4.5" fill="#F87171" />

                {/* Curve WITH walk (Flattened curve in bold crimson) */}
                <path
                  d="M 15 95 C 60 95, 120 50, 190 48 C 260 48, 320 85, 385 88"
                  fill="none"
                  stroke="#E3202B"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
                <circle cx="190" cy="48" r="4.5" fill="#E3202B" />
              </svg>

              {/* Legend row */}
              <div className="flex items-center justify-center gap-4 text-[11px] font-semibold mt-1">
                <span className="flex items-center gap-1.5 text-[#C8161F]">
                  <span className="w-3.5 h-[3px] bg-[#E3202B] rounded-full inline-block" />
                  with 10-min walk
                </span>
                <span className="flex items-center gap-1.5 text-[#586577]">
                  <span className="w-3.5 h-[2px] bg-rose-300 border-dashed inline-block" />
                  without
                </span>
              </div>
            </div>

            {/* 3 Metric Stat Blocks */}
            <div className="grid grid-cols-3 gap-2 text-center pt-1">
              <div className="p-2.5 rounded-xl bg-white border border-slate-200/70">
                <span className="text-[11px] font-mono text-[#586577] uppercase block">PEAK</span>
                <span className="text-xs sm:text-sm font-bold text-[#1D1F22]">Lower</span>
              </div>
              <div className="p-2.5 rounded-xl bg-white border border-slate-200/70">
                <span className="text-[11px] font-mono text-[#586577] uppercase block">TIME</span>
                <span className="text-xs sm:text-sm font-bold text-[#C8161F]">10 min</span>
              </div>
              <div className="p-2.5 rounded-xl bg-white border border-slate-200/70">
                <span className="text-[11px] font-mono text-[#586577] uppercase block">EFFORT</span>
                <span className="text-xs sm:text-sm font-bold text-emerald-700">Easy</span>
              </div>
            </div>

            <p className="text-[11px] text-[#586577] font-mono text-center">
              Illustrative curve.
            </p>
          </div>
        </div>
          );
        })()}

        {/* ============ MIDDLE SECTION: MEDIUM-STYLE STORIES FEED & CONTRIBUTING DOCTORS ============ */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* LEFT / CENTER COLUMN (8 COLS): LATEST STORIES EDITORIAL FEED */}
          <div className="lg:col-span-8 space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-2 pb-3 border-b border-slate-200/80">
              <div>
                <h3 className="text-xl sm:text-2xl font-bold text-[#1D1F22]">
                  Latest stories
                </h3>
                <p className="text-xs text-[#586577] mt-0.5">
                  Doctor-reviewed guides &amp; real recovery insights — in plain language.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {selectedDoctorFilter && (
                  <button
                    type="button"
                    onClick={() => setSelectedDoctorFilter(null)}
                    className="px-3 py-1 rounded-full bg-rose-50 border border-rose-200 text-[11px] font-semibold text-[#C8161F] hover:bg-rose-100 cursor-pointer"
                  >
                    Clear doctor filter ✕
                  </button>
                )}
                <span className="text-[11px] font-mono text-[#586577]">
                  {filteredArticles.length} stories
                </span>
              </div>
            </div>

            {filteredArticles.length === 0 ? (
              <div className="bg-white rounded-3xl p-8 border border-slate-200/80 text-center space-y-2">
                <p className="text-sm font-bold text-[#1D1F22]">No matching stories found</p>
                <p className="text-xs text-[#586577]">
                  Try clearing your search or doctor filter to view all published stories.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200/75 bg-white rounded-[28px] border border-slate-200/80 shadow-[0_10px_30px_rgba(29,31,34,0.03)] px-5 sm:px-7 max-h-[72vh] overflow-y-auto overscroll-contain">
                {filteredArticles.map((article) => {
                  const isBookmarked = !!bookmarks[article.id];
                  const isFollowingAuthor = isArticleFromFollowedDoctor(article, followedDoctors);

                  return (
                    <article
                      key={article.id}
                      onClick={() => setActiveArticle(article)}
                      className="py-6 grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_136px] gap-4 sm:gap-5 items-start group cursor-pointer"
                    >
                      <div className="min-w-0 space-y-2.5">
                        {/* Author Row */}
                        <div className="flex items-center gap-2.5 flex-wrap text-xs">
                          <div className="w-6 h-6 rounded-full bg-rose-100 text-[#C8161F] font-bold text-[11px] flex items-center justify-center flex-shrink-0">
                            {article.authorAvatar}
                          </div>
                          <span className="font-semibold text-[#1D1F22]">
                            {article.author}
                          </span>
                          <span className="text-[#586577]">·</span>
                          <span className="text-[#586577] truncate">{article.authorRole}</span>
                          <span className="text-[#586577]">·</span>
                          <span className="text-[#586577]">{article.date}</span>
                          {isFollowingAuthor && (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold">
                              Following
                            </span>
                          )}
                        </div>

                        {/* Title & Excerpt */}
                        <div>
                          <h4 className="text-lg sm:text-xl font-bold text-[#1D1F22] leading-snug group-hover:text-[#E3202B] transition-colors">
                            {article.title}
                          </h4>
                          <p className="text-xs sm:text-sm text-[#586577] leading-relaxed line-clamp-2 mt-1">
                            {article.excerpt}
                          </p>
                        </div>

                        {/* Footer Metadata & Actions */}
                        <div className="flex items-center justify-between pt-1">
                          <div className="flex items-center gap-2.5 flex-wrap text-[11px] text-[#586577]">
                            <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-[#1D1F22] font-semibold">
                              {article.category}
                            </span>
                            <span>{article.readTime} read</span>
                            <span className="text-[#E3202B] font-semibold group-hover:underline">
                              Read story →
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleBookmark(article.id, article.title);
                            }}
                            title="Bookmark story"
                            className="text-[#586577] hover:text-[#E3202B] transition-colors p-1.5 rounded-full hover:bg-slate-100"
                          >
                            <svg
                              width="15"
                              height="15"
                              viewBox="0 0 24 24"
                              fill={isBookmarked ? "#E3202B" : "none"}
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            >
                              <path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z" />
                            </svg>
                          </button>
                        </div>
                      </div>

                      {/* Right Editorial Thumbnail */}
                      <div className="w-full sm:w-[136px] h-40 sm:h-[96px] rounded-2xl bg-gradient-to-br from-rose-50 to-slate-100 border border-slate-200/70 overflow-hidden relative flex items-center justify-center">
                        {article.coverImage ? (
                          <img
                            src={article.coverImage}
                            alt={article.title}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        ) : (
                          <div className={`w-full h-full bg-gradient-to-br ${article.accentBg} flex items-center justify-center text-2xl font-bold`}>
                            {article.symbol}
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>

          {/* RIGHT COLUMN (4 COLS): CONTRIBUTING DOCTORS TO FOLLOW */}
          <aside className="lg:col-span-4 space-y-5 lg:sticky lg:top-24">
            <div className="bg-white rounded-[28px] p-5 sm:p-6 border border-slate-200/80 shadow-[0_10px_30px_rgba(29,31,34,0.03)] space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div>
                  <span className="text-[11px] font-mono uppercase tracking-widest text-[#C8161F] font-bold block">
                    CLINICAL AUTHORS
                  </span>
                  <h3 className="text-base font-bold text-[#1D1F22] mt-0.5">
                    Contributing Doctors
                  </h3>
                </div>
                <span className="text-[11px] font-mono text-[#586577]">
                  {contributingDoctors.length} specialists
                </span>
              </div>

              <div className="space-y-3 max-h-[420px] overflow-y-auto overscroll-contain pr-1">
                {contributingDoctors.length === 0 ? (
                  <p className="text-xs text-[#586577] py-4 text-center">
                    No doctors have published stories yet.
                  </p>
                ) : (
                  contributingDoctors.map((doc) => {
                  const isFollowing = Boolean(followedDoctors[doc.key] || (doc.id && followedDoctors[doc.id]));
                  const isFiltered = selectedDoctorFilter === doc.key;
                  const followerCount =
                    doctorFollowerCounts[doc.key] ?? (isFollowing ? 1 : 0);

                  return (
                    <div
                      key={doc.key}
                      className={`p-3 rounded-2xl border transition-all ${
                        isFiltered
                          ? "bg-rose-50/60 border-rose-200"
                          : "bg-[#F8FAFC] border-slate-200/70 hover:bg-white"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedDoctorFilter(isFiltered ? null : doc.key)
                          }
                          className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                        >
                          <div className="w-9 h-9 rounded-full bg-rose-100 text-[#C8161F] font-bold text-xs flex items-center justify-center flex-shrink-0">
                            {doc.initials}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-[#1D1F22] truncate hover:text-[#E3202B] transition-colors">
                              {doc.name}
                            </p>
                            <p className="text-[11px] text-[#586577] truncate">
                              {doc.specialization}
                              {doc.articleCount > 0 ? ` · ${doc.articleCount} ${doc.articleCount === 1 ? "story" : "stories"}` : ""}
                            </p>
                            <p className="text-[11px] font-semibold text-[#C8161F] mt-0.5">
                              {followerCount} {followerCount === 1 ? "follower" : "followers"}
                            </p>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => toggleFollowDoctor(doc.key, doc.name, doc.id)}
                          className={`px-3 py-1 rounded-full text-[11px] font-semibold flex-shrink-0 transition-all cursor-pointer ${
                            isFollowing
                              ? "bg-[#1D1F22] text-white"
                              : "bg-white border border-slate-300 text-[#1D1F22] hover:border-[#E3202B] hover:text-[#E3202B]"
                          }`}
                        >
                          {isFollowing ? "Following ✓" : "Follow"}
                        </button>
                      </div>

                      {doc.id && (
                        <div className="flex items-center gap-3 mt-2 pt-2 border-t border-slate-200/60 text-[11px]">
                          <Link
                            href={`/doctor/profile?id=${encodeURIComponent(doc.id)}`}
                            className="tap inline-flex items-center font-semibold text-[#586577] hover:text-[#1D1F22]"
                          >
                            View Profile
                          </Link>
                          <Link
                            href={`/booking?doctor=${encodeURIComponent(doc.id)}`}
                            className="tap inline-flex items-center font-semibold text-[#C8161F] hover:underline ml-auto"
                          >
                            Book Consult →
                          </Link>
                        </div>
                      )}
                    </div>
                  );
                  })
                )}
              </div>
            </div>
          </aside>
        </div>

        {/* ============ BOTTOM SECTION: STORIES THAT BRING US TOGETHER ============ */}
        <div className="space-y-4 pt-4">
          <div className="flex items-center justify-between">
            <div>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-[#C8161F] border border-rose-200/60 uppercase">
                • COMMUNITY
              </span>
              <h3 className="text-xl sm:text-2xl font-bold text-[#1D1F22] mt-1">
                Stories that bring us together
              </h3>
              <p className="text-xs text-[#586577]">
                Real journeys shared by AETHRIZ members.
              </p>
            </div>

            <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-slate-100 text-[#475569] flex items-center gap-1">
              ✓ Moderated
            </span>
          </div>

          {/* Medical Advice Disclaimer Callout */}
          <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-[#586577] flex items-center gap-2">
            <span className="text-amber-700 font-bold">ⓘ</span>
            <span>Personal stories aren&apos;t medical advice. Talk to your doctor before changing treatment.</span>
          </div>

          {/* Dynamic Member Story Cards (No Static Mock Data) */}
          {(() => {
            const communityStories = publishedLocalArticles.filter(
              (a) =>
                !a.doctorId ||
                a.subCategory.toLowerCase().includes("community")
            );
            if (communityStories.length === 0) {
              return (
                <div className="bg-white rounded-[26px] p-8 border border-slate-200/80 text-center space-y-2">
                  <p className="text-sm font-bold text-[#1D1F22]">No community stories published yet</p>
                  <p className="text-xs text-[#586577]">
                    Real member journeys approved by our clinical moderation team will appear here.
                  </p>
                </div>
              );
            }
            return (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {communityStories.map((story) => {
                  const extraLikes = storyLikes[story.id] || 0;
                  return (
                    <div
                      key={story.id}
                      onClick={() => setActiveArticle(story)}
                      className="bg-white rounded-[26px] p-5 border border-slate-200/80 shadow-[0_10px_25px_rgba(29,31,34,0.03)] space-y-3 flex flex-col justify-between cursor-pointer hover:border-rose-200 transition-colors"
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-full bg-rose-100 text-[#C8161F] font-bold text-xs flex items-center justify-center">
                              {story.authorAvatar}
                            </div>
                            <div>
                              <p className="text-xs font-bold text-[#1D1F22] flex items-center gap-1">
                                <span>{story.author}</span>
                                <span className="text-emerald-700 text-[11px]">✓</span>
                              </p>
                              <p className="text-[11px] text-[#586577]">
                                {story.authorRole}
                              </p>
                            </div>
                          </div>
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-[#C8161F] border border-rose-200/60">
                            {story.category}
                          </span>
                        </div>

                        <h4 className="text-sm font-bold text-[#1D1F22] leading-snug">
                          {story.title}
                        </h4>

                        <p className="text-xs text-[#586577] italic leading-relaxed line-clamp-3">
                          {story.excerpt}
                        </p>
                      </div>

                      <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-[#586577]">
                        <span>{story.date}</span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleLike(story.id);
                          }}
                          className="flex items-center gap-1 hover:text-[#E3202B] transition-colors cursor-pointer"
                        >
                          <svg className="w-3.5 h-3.5 fill-[#E3202B] text-[#E3202B]" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.5">
                            <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
                          </svg>
                          <span>{extraLikes}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </div>

        {/* ============ FOOTER NOTICE ============ */}
        <div className="pt-6 border-t border-slate-200/70 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#586577]">
          <p className="text-center sm:text-left leading-relaxed">
            Medical information & community note: Content here is for education and support. It is not a substitute for diagnosis, prescription or emergency care.
          </p>
          <button
            type="button"
            onClick={() => triggerToast("AETHRIZ Clinical Guidelines: All published materials are peer-reviewed by registered specialists.")}
            className="px-3.5 py-1.5 rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-[#1D1F22] font-semibold flex-shrink-0 transition-all cursor-pointer"
          >
            Review guidelines
          </button>
        </div>
      </main>

      {/* ============ ARTICLE READER MODAL OVERLAY ============ */}
      {activeArticle && (
        <div className="dialog-overlay z-50 bg-black/60 backdrop-blur-sm">
          <div role="dialog" aria-modal="true" aria-label={activeArticle.title} className="bg-white rounded-3xl max-w-2xl w-full p-6 sm:p-8 shadow-2xl border border-slate-200 space-y-5 animate-in fade-in zoom-in-95 duration-200">
            <DialogBehavior onClose={() => setActiveArticle(null)} />
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <span className="px-3 py-1 rounded-full text-xs font-semibold bg-rose-50 text-[#C8161F] border border-rose-200">
                {activeArticle.subCategory}
              </span>
              <button
                type="button"
                onClick={() => setActiveArticle(null)}
                aria-label="Close"
                className="tap flex-shrink-0 w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-[#1D1F22] flex items-center justify-center font-bold"
              >
                ✕
              </button>
            </div>

            <div className="space-y-2">
              <h2 className="text-xl sm:text-2xl font-bold text-[#1D1F22] leading-snug">
                {activeArticle.title}
              </h2>
              <div className="flex items-center gap-3 text-xs text-[#586577]">
                <div className="w-6 h-6 rounded-full bg-rose-100 text-[#C8161F] text-[11px] font-bold flex items-center justify-center">
                  {activeArticle.authorAvatar}
                </div>
                <span>
                  <strong className="text-[#1D1F22]">{activeArticle.author}</strong> ({activeArticle.authorRole}) · {activeArticle.readTime} read
                </span>
              </div>
            </div>

            {activeArticle.coverImage && (
              <div className="w-full h-56 sm:h-64 rounded-2xl overflow-hidden border border-slate-200 bg-slate-50">
                <img
                  src={activeArticle.coverImage}
                  alt={activeArticle.title}
                  className="w-full h-full object-cover"
                />
              </div>
            )}

            <div className="space-y-3.5 text-xs sm:text-sm text-[#475569] leading-relaxed pt-2 border-t border-slate-100">
              {activeArticle.body.map((para, i) => (
                <p key={i}>{para}</p>
              ))}
            </div>

            <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 space-y-1">
              <p className="font-bold">Clinical Takeaway:</p>
              <p>Small, regular adjustments in dietary sequence and light mobility outperform severe restrictive diets over 6 to 12-month clinical biomarkers.</p>
            </div>

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => {
                  toggleBookmark(activeArticle.id, activeArticle.title);
                }}
                className="text-xs font-semibold text-[#C8161F] hover:underline"
              >
                {bookmarks[activeArticle.id] ? "Saved in bookmarks ✓" : "+ Add to reading list"}
              </button>

              <button
                type="button"
                onClick={() => setActiveArticle(null)}
                className="px-5 py-2 rounded-full bg-[#1D1F22] text-white text-xs font-semibold hover:bg-black"
              >
                Close reader
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============ SHARE STORY SUBMISSION MODAL ============ */}
      {isShareModalOpen && (
        <div className="dialog-overlay z-50 bg-black/60 backdrop-blur-sm">
          <div role="dialog" aria-modal="true" aria-label="Share your health journey" className="bg-white rounded-3xl max-w-lg w-full p-6 sm:p-7 shadow-2xl border border-slate-200 space-y-4 animate-in fade-in zoom-in-95 duration-200">
            <DialogBehavior onClose={() => setIsShareModalOpen(false)} />
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="text-base font-bold text-[#1D1F22]">Share Your Health Journey</h3>
              <button
                type="button"
                onClick={() => setIsShareModalOpen(false)}
                aria-label="Close"
                className="tap flex-shrink-0 w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-[#1D1F22] flex items-center justify-center"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleShareStorySubmit} className="space-y-4">
              <div className="space-y-1">
                <label htmlFor="stories-story-title" className="text-xs font-semibold text-[#1D1F22]">Story Title</label>
                <input id="stories-story-title"
                  type="text"
                  required
                  value={newStoryTitle}
                  onChange={(e) => setNewStoryTitle(e.target.value)}
                  placeholder="e.g. How I brought down my post-meal glucose spikes"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-[#1D1F22] focus:bg-white focus:outline-hidden focus:border-[#E3202B]"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="stories-category" className="text-xs font-semibold text-[#1D1F22]">Category</label>
                <select id="stories-category"
                  value={newStoryCategory}
                  onChange={(e) => setNewStoryCategory(e.target.value as Article["category"])}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-[#1D1F22] focus:bg-white focus:outline-hidden focus:border-[#E3202B]"
                >
                  <option value="ICU Experience">ICU Experience</option>
                  <option value="Surgery Experience">Surgery Experience</option>
                  <option value="Illness Recovery">Illness Recovery</option>
                  <option value="Near-Death Experience">Near-Death Experience</option>
                  <option value="General health">General health</option>
                  <option value="Nutrition">Nutrition</option>
                  <option value="Fitness">Fitness</option>
                  <option value="Mental wellbeing">Mental wellbeing</option>
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="stories-attach-photo" className="text-xs font-semibold text-[#1D1F22]">Attach Photo (for Admin Review)</label>
                <input id="stories-attach-photo"
                  type="file"
                  accept="image/*"
                  onChange={handleStoryPhotoChange}
                  className="w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-full file:border-0 file:text-xs file:font-semibold file:bg-rose-50 file:text-[#E3202B] hover:file:bg-rose-100 cursor-pointer"
                />
                {newStoryPhoto && (
                  <img
                    src={newStoryPhoto}
                    alt="Submission preview"
                    className="mt-2 h-24 w-40 object-cover rounded-xl border border-slate-200"
                  />
                )}
              </div>

              <div className="space-y-1">
                <label htmlFor="stories-your-key-takeaway-experi" className="text-xs font-semibold text-[#1D1F22]">Your Key Takeaway / Experience</label>
                <textarea id="stories-your-key-takeaway-experi"
                  rows={4}
                  required
                  value={newStoryQuote}
                  onChange={(e) => setNewStoryQuote(e.target.value)}
                  placeholder="What was the habit or food shift that helped you most? What advice would you give someone starting out?"
                  className="w-full p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-[#1D1F22] focus:bg-white focus:outline-hidden focus:border-[#E3202B]"
                />
              </div>

              <p className="text-[11px] text-[#586577]">
                All stories are reviewed by our medical board before publishing to protect member safety and privacy.
              </p>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsShareModalOpen(false)}
                  className="px-4 py-2 rounded-full text-xs font-semibold text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-full text-xs font-semibold bg-[#E3202B] text-white hover:bg-[#c91822] shadow-xs"
                >
                  Submit for moderation
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Toast Feedback */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#1D1F22] text-white px-4 py-2.5 rounded-full shadow-2xl text-xs font-semibold flex items-center gap-2 animate-in slide-in-from-bottom-3 duration-200">
          <span className="w-2 h-2 rounded-full bg-emerald-400" />
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
}

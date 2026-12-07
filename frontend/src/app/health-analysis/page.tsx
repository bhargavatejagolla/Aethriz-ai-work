"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { Stethoscope, ArrowRight, Camera } from "lucide-react";
import { getSession } from "@/lib/auth";
import PatientNavbar from "@/components/navigation/PatientNavbar";
import HealthLifestylePanel from "@/components/ai/HealthLifestylePanel";

export default function HealthAnalysisPage() {
  const router = useRouter();

  useEffect(() => {
    const session = getSession();
    if (session?.role === "doctor") {
      router.push("/doctor/nexus");
    }
  }, [router]);

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#1D1F22] pb-20 relative overflow-x-hidden">
      <div
        className="pointer-events-none absolute top-0 left-0 right-0 h-72 opacity-50"
        style={{
          background:
            "radial-gradient(ellipse 80% 50% at 50% 0%, rgba(227, 32, 43, 0.12), transparent 70%)",
        }}
      />

      <PatientNavbar activeTab="analysis" />

      <main className="relative z-10 max-w-[1160px] mx-auto px-4 sm:px-6 pt-8 space-y-6">
        {/* Minimal Header */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#C8161F] mb-1">
              AI HEALTH & LIFESTYLE
            </p>
            <h1
              className="text-3xl sm:text-4xl font-bold tracking-tight text-[#1D1F22]"
              style={{ fontFamily: "'Inter Tight', sans-serif" }}
            >
              Your Health Analysis.
            </h1>
            <p className="text-sm text-[#545B61] mt-1">
              Enter simple daily habits to see visual charts and personalized recommendations.
            </p>
          </div>
        </motion.div>

        {/* Core AI Health & Lifestyle Panel */}
        <HealthLifestylePanel />

        {/* Clean Next-Step Strip */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Link
            href="/food-scanner"
            className="group bg-white rounded-3xl p-5 border border-slate-200/80 hover:border-emerald-200 hover:shadow-md transition-all flex items-center justify-between gap-4"
          >
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center flex-shrink-0">
                <Camera className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-[#1D1F22]">Scan Your Next Meal</h2>
                <p className="text-xs text-[#545B61]">Check calories, protein, and fibre from a photo.</p>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-slate-400 group-hover:translate-x-1 group-hover:text-emerald-600 transition-all" />
          </Link>

          <Link
            href="/doctors"
            className="group bg-white rounded-3xl p-5 border border-slate-200/80 hover:border-rose-200 hover:shadow-md transition-all flex items-center justify-between gap-4"
          >
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-rose-50 text-[#E3202B] flex items-center justify-center flex-shrink-0">
                <Stethoscope className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-[#1D1F22]">Talk to a Specialist</h2>
                <p className="text-xs text-[#545B61]">Book a video or clinic visit with an Aethriz doctor.</p>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-slate-400 group-hover:translate-x-1 group-hover:text-[#E3202B] transition-all" />
          </Link>
        </div>
      </main>
    </div>
  );
}

"use client";

import React, { useState } from "react";
import { Sparkles, Loader2, RefreshCw } from "lucide-react";
import { supabase } from "@backend/lib/supabase";
import { useI18n } from "@/lib/i18n/I18nProvider";

export interface SummaryPatientData {
  id: string;
  name: string;
  age?: number | string;
  gender?: string;
  bp?: string;
  bloodSugar?: string | number;
  bmi?: number | string | null;
  sleepHours?: number | string | null;
  diet?: string;
  activity?: string;
  allergies?: string;
  medicalHistory?: string;
  goals?: string[];
}

export default function PatientSummaryCard({ patient }: { patient: SummaryPatientData }) {
  const { preference } = useI18n();
  const [loading, setLoading] = useState(false);
  const [summaryState, setSummaryState] = useState<{
    patientId: string;
    reply: string;
    actionTips: string[];
  } | null>(null);
  const [errorState, setErrorState] = useState<{ patientId: string; message: string } | null>(null);

  const summary = summaryState?.patientId === patient.id ? summaryState : null;
  const error = errorState?.patientId === patient.id ? errorState.message : "";

  const handleSummarize = async () => {
    setLoading(true);
    setErrorState(null);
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
          mode: "clinician_patient_summary",
          patient,
          language: preference,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || typeof json?.reply !== "string") {
        setErrorState({ patientId: patient.id, message: "Unable to generate patient summary right now." });
      } else {
        setSummaryState({
          patientId: patient.id,
          reply: json.reply,
          actionTips: Array.isArray(json.actionTips) ? json.actionTips : [],
        });
      }
    } catch {
      setErrorState({ patientId: patient.id, message: "Network error while summarizing patient." });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-2xl border border-rose-200/80 bg-gradient-to-br from-rose-50/60 via-white to-slate-50/60 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="w-7 h-7 rounded-xl bg-rose-100 text-[#C8161F] flex items-center justify-center flex-shrink-0">
            <Sparkles className="w-3.5 h-3.5" />
          </span>
          <div>
            <p className="text-xs font-bold text-[#1D1F22]">One-Click Clinical Summary</p>
            <p className="text-[11px] text-[#586577]">
              Vitals, allergies &amp; medical history brief
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleSummarize()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold text-white shadow-sm hover:opacity-95 disabled:opacity-60 transition-all cursor-pointer"
          style={{ background: "linear-gradient(180deg, #E3202B 0%, #B91C1C 100%)" }}
        >
          {loading ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Summarizing...</span>
            </>
          ) : summary ? (
            <>
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh Summary</span>
            </>
          ) : (
            <>
              <Sparkles className="w-3.5 h-3.5" />
              <span>Summarize Patient</span>
            </>
          )}
        </button>
      </div>

      {error && <p className="text-xs text-[#C8161F] font-medium">{error}</p>}

      {summary && (
        <div className="rounded-xl bg-white border border-slate-200/80 p-3.5 space-y-2 text-xs">
          <p className="text-[#1D1F22] leading-relaxed font-medium">{summary.reply}</p>
          {summary.actionTips.length > 0 && (
            <ul className="space-y-1 pt-1.5 border-t border-slate-100 text-[#475569]">
              {summary.actionTips.map((tip, i) => (
                <li key={i} className="flex items-start gap-1.5">
                  <span className="text-[#E3202B] font-bold">•</span>
                  <span>{tip}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

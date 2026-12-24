"use client";

import React, { useEffect, useState } from "react";
import { Sparkles, Check } from "lucide-react";
import {
  getStoredPersonalSuggestion,
  loadPersonalSuggestionFromServer,
  savePersonalSuggestionToServer,
  subscribePersonalSuggestion,
} from "@/lib/personalSuggestion";

interface PersonalSuggestionBoxProps {
  compact?: boolean;
  onValueChange?: (value: string) => void;
}

export default function PersonalSuggestionBox({
  compact = false,
  onValueChange,
}: PersonalSuggestionBoxProps) {
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    let active = true;

    void Promise.resolve().then(() => {
      if (!active) return;
      const initial = getStoredPersonalSuggestion();
      if (initial) {
        setValue(initial);
        onValueChange?.(initial);
      }
    });

    void loadPersonalSuggestionFromServer().then((loaded) => {
      if (active && loaded) {
        setValue(loaded);
        onValueChange?.(loaded);
      }
    });

    const unsub = subscribePersonalSuggestion((nextVal) => {
      setValue(nextVal);
      onValueChange?.(nextVal);
    });
    return () => {
      active = false;
      unsub();
    };
  }, [onValueChange]);

  const handleSave = async () => {
    setSaving(true);
    setSavedNotice(false);
    await savePersonalSuggestionToServer(value);
    setSaving(false);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  return (
    <section
      className={`bg-white rounded-[28px] border border-slate-200/80 shadow-[0_8px_30px_rgba(29,31,34,0.04)] ${
        compact ? "p-5" : "p-6 sm:p-7"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-rose-50 text-[#C8161F] border border-rose-100 flex items-center justify-center flex-shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[#1D1F22]">
              Symptoms
            </h2>
            <p className="text-xs text-[#545B61]">
              Describe any health issues, discomfort, or regular not-feeling-well signs so AETHRIZ AI includes them in your analysis.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={saving}
          className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[#1D1F22] hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer"
        >
          {savedNotice ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-400" />
              <span>Saved</span>
            </>
          ) : (
            <span>{saving ? "Saving..." : "Save Note"}</span>
          )}
        </button>
      </div>

      <textarea
        rows={compact ? 2 : 3}
        value={value}
        onChange={(e) => {
          const next = e.target.value;
          setValue(next);
          onValueChange?.(next);
        }}
        placeholder="Describe health issues or how you've been feeling (e.g. fatigue, headache after meals, poor sleep, body pain)..."
        className="w-full rounded-2xl border border-slate-200 bg-slate-50/70 focus:bg-white px-4 py-3 text-xs sm:text-sm text-[#1D1F22] placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-rose-200 resize-y"
      />
    </section>
  );
}

"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Square, Volume2 } from "lucide-react";
import { useI18n } from "@/lib/i18n/I18nProvider";

function subscribeToVoices(onChange: () => void) {
  window.speechSynthesis?.addEventListener?.("voiceschanged", onChange);
  return () => window.speechSynthesis?.removeEventListener?.("voiceschanged", onChange);
}

function findVoice(language: string): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis?.getVoices() ?? [];
  return voices.find((v) => v.lang.toLowerCase().split(/[-_]/)[0] === language) ?? null;
}

/** Reads text with the device's own voice. Hidden when the device has no voice for the language. */
export default function ReadAloud({ text, language }: { text: string; language: string }) {
  const { t } = useI18n();
  const voice = useSyncExternalStore(subscribeToVoices, () => findVoice(language), () => null);
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => () => window.speechSynthesis?.cancel(), []);

  if (!voice || !text.trim()) return null;

  const toggle = () => {
    window.speechSynthesis.cancel();
    if (speaking) {
      setSpeaking(false);
      return;
    }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = voice;
    utterance.lang = voice.lang;
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={speaking}
      className="tap inline-flex min-h-11 items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3 text-xs font-semibold text-[#1D1F22]"
    >
      {speaking ? <Square className="h-3.5 w-3.5" aria-hidden="true" /> : <Volume2 className="h-4 w-4" aria-hidden="true" />}
      {t(speaking ? "common.stop_reading" : "common.read_aloud")}
    </button>
  );
}

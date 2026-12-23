"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { Sparkles, X, Send, Stethoscope, ArrowRight, Loader2 } from "lucide-react";
import { getAuthHeaders } from "@/lib/auth";
import { getStoredPersonalSuggestion } from "@/lib/personalSuggestion";

export interface AiAssistantContext {
  age?: number;
  bmi?: number;
  bmiCategory?: string;
  systolicBP?: number;
  diastolicBP?: number;
  bpCategory?: string;
  heartRate?: number;
  sleepHours?: number;
  sleepScore?: number;
  overallScore?: number;
  organName?: string;
  organSystem?: string;
  organDescription?: string;
  goals?: string[];
  diet?: string;
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  actionTips?: string[];
}

interface AiAssistantDrawerProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  initialPrompt?: string;
  context?: AiAssistantContext;
  quickPrompts?: string[];
}

export default function AiAssistantDrawer({
  open,
  onClose,
  title = "AETHRIZ AI Assistant",
  subtitle = "Personalized clinical & anatomy guidance",
  initialPrompt = "",
  context,
  quickPrompts = [],
}: AiAssistantDrawerProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const lastAutoPromptRef = useRef<string>("");
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const sendMessage = React.useCallback(
    async (promptText: string) => {
      const trimmed = promptText.trim();
      if (!trimmed) return;

      const userMsg: ChatMessage = {
        id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: "user",
        text: trimmed,
      };
      setMessages((prev) => [...prev, userMsg]);
      setLoading(true);

      try {
        const headers = await getAuthHeaders().catch(() => ({} as Record<string, string>));
        const personalSuggestion = getStoredPersonalSuggestion();
        const res = await fetch("/api/ai-chat", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(headers.Authorization ? { Authorization: headers.Authorization } : {}),
          },
          body: JSON.stringify({
            message: trimmed,
            ...(personalSuggestion ? { personalSuggestion } : {}),
            context: context || {},
            history: messages.slice(-6).map((m) => ({ role: m.role, text: m.text })),
          }),
        });
        const data = await res.json().catch(() => ({}));
        const replyText =
          typeof data?.reply === "string" && data.reply.trim()
            ? data.reply.trim()
            : "I can help explain your vitals, BP, BMI, sleep score, or any selected organ. Try asking a specific question.";
        const tips = Array.isArray(data?.actionTips)
          ? (data.actionTips as unknown[]).filter((t): t is string => typeof t === "string" && t.trim().length > 0)
          : [];

        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            role: "assistant",
            text: replyText,
            actionTips: tips,
          },
        ]);
      } catch {
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: "assistant",
            text: "Unable to reach AETHRIZ AI right now. Please try again in a moment.",
          },
        ]);
      } finally {
        setLoading(false);
      }
    },
    [context, messages]
  );

  useEffect(() => {
    if (!open) {
      lastAutoPromptRef.current = "";
      return;
    }
    const key = `${initialPrompt}::${context?.organName || ""}`;
    if (initialPrompt.trim() && lastAutoPromptRef.current !== key) {
      lastAutoPromptRef.current = key;
      setMessages([]);
      void sendMessage(initialPrompt);
    }
  }, [open, initialPrompt, context?.organName, sendMessage]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || loading) return;
    const text = input;
    setInput("");
    void sendMessage(text);
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-[#1D1F22]/40 backdrop-blur-[2px]"
          />

          <motion.aside
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", damping: 28, stiffness: 280 }}
            className="relative z-10 w-full max-w-md bg-[#F7F8FA] h-full shadow-2xl border-l border-slate-200/80 flex flex-col"
            aria-label={title}
          >
            {/* Header */}
            <div className="bg-white px-5 py-4 border-b border-slate-200/80 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-2xl bg-rose-50 text-[#E3202B] border border-rose-100 flex items-center justify-center flex-shrink-0">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2
                    className="text-base font-bold text-[#1D1F22] truncate"
                    style={{ fontFamily: "'Inter Tight', sans-serif" }}
                  >
                    {title}
                  </h2>
                  <p className="text-[11px] text-[#545B61] truncate">{subtitle}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close AI Assistant"
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-[#475569] flex items-center justify-center transition-colors cursor-pointer flex-shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Context Pill Bar */}
            {(context?.organName || context?.systolicBP || context?.bmi) && (
              <div className="px-5 py-2.5 bg-white/80 border-b border-slate-200/60 flex flex-wrap gap-1.5">
                {context.organName && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-50 text-[#C8161F] border border-rose-200/70 text-[11px] font-semibold">
                    {context.organName}
                  </span>
                )}
                {context.systolicBP && context.diastolicBP && (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-slate-100 text-[#1D1F22] text-[11px] font-medium">
                    BP {context.systolicBP}/{context.diastolicBP}
                  </span>
                )}
                {context.bmi && (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-slate-100 text-[#1D1F22] text-[11px] font-medium">
                    BMI {context.bmi}
                  </span>
                )}
                {context.sleepHours && (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-slate-100 text-[#1D1F22] text-[11px] font-medium">
                    Sleep {context.sleepHours}h
                  </span>
                )}
              </div>
            )}

            {/* Messages */}
            <div ref={scrollRef} className="flex-1 overflow-y-auto p-5 space-y-4">
              {messages.length === 0 && !loading && (
                <div className="bg-white rounded-[24px] p-5 border border-slate-200/80 text-center space-y-2">
                  <p className="text-sm font-semibold text-[#1D1F22]">
                    Ask anything about your health
                  </p>
                  <p className="text-xs text-[#545B61]">
                    Get plain-language explanations for vitals, BP, BMI, sleep scores, or anatomical parts.
                  </p>
                </div>
              )}

              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
                >
                  <div
                    className={`max-w-[90%] rounded-2xl px-4 py-3 text-xs sm:text-[13px] leading-relaxed ${
                      m.role === "user"
                        ? "bg-[#1D1F22] text-white rounded-br-sm"
                        : "bg-white text-[#1D1F22] border border-slate-200/80 shadow-sm rounded-bl-sm"
                    }`}
                  >
                    <p className="whitespace-pre-line">{m.text}</p>
                    {m.actionTips && m.actionTips.length > 0 && (
                      <div className="mt-3 pt-2.5 border-t border-slate-100 space-y-1.5">
                        <p className="text-[10.5px] font-bold uppercase tracking-wider text-[#C8161F]">
                          Simple Next Steps
                        </p>
                        <ul className="space-y-1 text-xs text-[#475569]">
                          {m.actionTips.map((tip, i) => (
                            <li key={i} className="flex items-start gap-1.5">
                              <span className="text-[#E3202B] font-bold">•</span>
                              <span>{tip}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </div>
              ))}

              {loading && (
                <div className="flex items-center gap-2 text-xs text-[#545B61] bg-white border border-slate-200/80 rounded-2xl px-4 py-3 w-fit">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E3202B]" />
                  <span>Analyzing with AETHRIZ AI...</span>
                </div>
              )}

              {quickPrompts.length > 0 && !loading && (
                <div className="pt-1 flex flex-wrap gap-1.5">
                  {quickPrompts.map((qp) => (
                    <button
                      key={qp}
                      type="button"
                      onClick={() => void sendMessage(qp)}
                      className="px-3 py-1.5 rounded-full bg-white hover:bg-rose-50 border border-slate-200/80 hover:border-rose-200 text-[11px] font-medium text-[#1D1F22] hover:text-[#C8161F] transition-colors cursor-pointer text-left"
                    >
                      {qp}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Footer: Doctor Booking CTA + Chat Input */}
            <div className="bg-white border-t border-slate-200/80 p-4 space-y-3">
              <Link
                href="/doctors"
                className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-rose-50/70 hover:bg-rose-50 border border-rose-200/70 transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Stethoscope className="w-4 h-4 text-[#E3202B] flex-shrink-0" />
                  <span className="text-xs font-semibold text-[#1D1F22] truncate">
                    Want a clinical review? Book a verified doctor
                  </span>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-[#E3202B] flex-shrink-0" />
              </Link>

              <form onSubmit={handleSubmit} className="flex items-center gap-2">
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Ask a follow-up question..."
                  className="flex-1 rounded-full border border-slate-200 bg-[#F7F8FA] focus:bg-white px-4 py-2.5 text-xs sm:text-sm text-[#1D1F22] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-200"
                />
                <button
                  type="submit"
                  disabled={loading || !input.trim()}
                  aria-label="Send message"
                  className="w-10 h-10 rounded-full text-white flex items-center justify-center shadow-sm disabled:opacity-50 cursor-pointer flex-shrink-0"
                  style={{ background: "linear-gradient(180deg, #E3202B 0%, #B91C1C 100%)" }}
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}

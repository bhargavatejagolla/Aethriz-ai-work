"use client";

import DialogBehavior from "@/components/common/DialogBehavior";
import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { Sparkles, X, Send, Stethoscope, ArrowRight, Loader2 } from "lucide-react";
import { getAuthHeaders } from "@/lib/auth";
import { getStoredPersonalSuggestion } from "@/lib/personalSuggestion";
import { useI18n } from "@/lib/i18n/I18nProvider";
import { aiErrorKey } from "@/lib/i18n/aiErrors";
import type { MessageKey } from "@/lib/i18n/catalog";
import ReadAloud from "@/components/i18n/ReadAloud";
import SafetyText from "@/components/i18n/SafetyText";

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
  /** The language an answer was written in. */
  language?: string;
  /** Set instead of text when no answer could be given, with the question to ask again. */
  failure?: { message: MessageKey; question: string };
}

export interface RecommendedDoctorCard {
  id: string;
  name: string;
  specialization: string;
  hospital?: string;
  videoFee?: number;
  profileImage?: string | null;
}

interface AiAssistantDrawerProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  initialPrompt?: string;
  context?: AiAssistantContext;
  quickPrompts?: string[];
  recommendedDoctor?: RecommendedDoctorCard | null;
}

function renderInlineBold(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[#1D1F22]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function FormattedAssistantMessage({ text }: { text: string }) {
  const lines = text.split(/\r?\n/);
  const blocks: Array<
    | { type: "p"; content: string }
    | { type: "ul"; items: string[] }
  > = [];

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const bulletMatch = line.match(/^[-*•]\s+(.*)$/);
    if (bulletMatch) {
      const last = blocks[blocks.length - 1];
      if (last && last.type === "ul") {
        last.items.push(bulletMatch[1]);
      } else {
        blocks.push({ type: "ul", items: [bulletMatch[1]] });
      }
    } else {
      blocks.push({ type: "p", content: line });
    }
  }

  return (
    <div className="space-y-2.5">
      {blocks.map((block, idx) =>
        block.type === "ul" ? (
          <ul
            key={idx}
            className="rounded-xl bg-slate-50/90 border border-slate-200/70 p-3 space-y-2"
          >
            {block.items.map((item, i) => (
              <li key={i} className="flex items-start gap-2 text-xs text-[#334155] leading-relaxed">
                <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#E3202B] flex-shrink-0" />
                <span>{renderInlineBold(item)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p key={idx} className="text-xs sm:text-[13px] text-[#334155] leading-relaxed">
            {renderInlineBold(block.content)}
          </p>
        )
      )}
    </div>
  );
}

function failureMessage(code: unknown, question: string): ChatMessage {
  return { id: `err-${Date.now()}`, role: "assistant", text: "", failure: { message: aiErrorKey(code), question } };
}

export default function AiAssistantDrawer({
  open,
  onClose,
  title = "AETHRIZ AI",
  subtitle = "",
  initialPrompt = "",
  context,
  quickPrompts = [],
  recommendedDoctor = null,
}: AiAssistantDrawerProps) {
  const { t, preference, simple, setSimple } = useI18n();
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
      // Trying again takes the place of the failed attempt.
      setMessages((prev) => [...(prev.at(-1)?.failure?.question === trimmed ? prev.slice(0, -2) : prev), userMsg]);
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
            language: preference,
            simple,
            ...(personalSuggestion ? { personalSuggestion } : {}),
            context: context || {},
            history: messages.filter((m) => !m.failure).slice(-6).map((m) => ({ role: m.role, text: m.text })),
          }),
        });
        const data = await res.json().catch(() => ({}));
        const replyText = res.ok && typeof data?.reply === "string" ? data.reply.trim() : "";
        if (!replyText) {
          setMessages((prev) => [...prev, failureMessage(res.ok ? "AI_MALFORMED" : data?.code, trimmed)]);
          return;
        }
        const tips = Array.isArray(data?.actionTips)
          ? (data.actionTips as unknown[]).filter((tip): tip is string => typeof tip === "string" && tip.trim().length > 0)
          : [];

        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            role: "assistant",
            text: replyText,
            actionTips: tips,
            language: typeof data.language === "string" ? data.language : preference,
          },
        ]);
      } catch {
        setMessages((prev) => [...prev, failureMessage("AI_UNAVAILABLE", trimmed)]);
      } finally {
        setLoading(false);
      }
    },
    [context, messages, preference, simple]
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
            className="drawer-safe relative z-10 w-full max-w-md bg-white h-full shadow-2xl border-l border-slate-200/80 flex flex-col"
            role="dialog"
            aria-modal="true"
            aria-label={title}
          >
            <DialogBehavior onClose={onClose} />
            {/* Header */}
            <div className="bg-white px-5 py-4 border-b border-slate-200/80 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-2xl bg-rose-50 text-[#C8161F] border border-rose-100 flex items-center justify-center flex-shrink-0">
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
                aria-label={t("ai.close")}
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
                    {t("ai.sleep_pill", { h: context.sleepHours })}
                  </span>
                )}
              </div>
            )}

            {/* Messages */}
            <div ref={scrollRef} role="log" aria-live="polite" className="flex-1 min-h-0 overflow-y-auto overscroll-contain bg-[#F7F8FA] p-5 space-y-4">
              {messages.length === 0 && !loading && (
                <div className="bg-white rounded-[24px] p-5 border border-slate-200/80 text-center space-y-2">
                  <p className="text-sm font-semibold text-[#1D1F22]">
                    {t("ai.ask_any")}
                  </p>
                  <p className="text-xs text-[#545B61]">
                    {t("ai.ask_any_d")}
                  </p>
                </div>
              )}

              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
                >
                  <div
                    className={`max-w-[92%] rounded-2xl px-4 py-3 text-xs sm:text-[13px] leading-relaxed ${
                      m.role === "user"
                        ? "bg-[#1D1F22] text-white rounded-br-sm"
                        : "bg-white text-[#1D1F22] border border-slate-200/80 shadow-sm rounded-bl-sm"
                    }`}
                  >
                    {m.failure ? (
                      <div role="alert" className="space-y-2">
                        <p>{t(m.failure.message)}</p>
                        <button
                          type="button"
                          disabled={loading}
                          onClick={() => void sendMessage(m.failure!.question)}
                          className="min-h-11 rounded-full bg-[#1D1F22] px-4 text-xs font-semibold text-white disabled:opacity-50"
                        >
                          {t("common.retry")}
                        </button>
                      </div>
                    ) : m.role === "assistant" ? (
                      <div lang={m.language}>
                        <FormattedAssistantMessage text={m.text} />
                      </div>
                    ) : (
                      <p className="whitespace-pre-line">{m.text}</p>
                    )}
                    {m.actionTips && m.actionTips.length > 0 && (
                      <div className="mt-3 pt-2.5 border-t border-slate-100 space-y-1.5">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#C8161F]">
                          {t("ai.steps")}
                        </p>
                        <ul lang={m.language} className="space-y-1 text-xs text-[#475569]">
                          {m.actionTips.map((tip, i) => (
                            <li key={i} className="flex items-start gap-1.5">
                              <span className="text-[#E3202B] font-bold">•</span>
                              <span>{tip}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {m.role === "assistant" && m.text && (
                      <div className="mt-3">
                        <ReadAloud text={[m.text, ...(m.actionTips ?? [])].join("\n")} language={m.language ?? "en"} />
                      </div>
                    )}
                  </div>
                </div>
              ))}

              {loading && (
                <div className="flex items-center gap-2 text-xs text-[#545B61] bg-white border border-slate-200/80 rounded-2xl px-4 py-3 w-fit">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E3202B]" />
                  <span>{t("ai.analyzing")}</span>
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

            {/* Footer: Recommended Doctor Card + Chat Input */}
            <div className="bg-white border-t border-slate-200/80 p-4 space-y-3">
              <label className="flex min-h-11 w-fit cursor-pointer items-center gap-2 text-xs font-semibold text-[#1D1F22]">
                <input
                  type="checkbox"
                  checked={simple}
                  onChange={(e) => setSimple(e.target.checked)}
                  className="h-5 w-5 accent-[#E3202B]"
                />
                {t("lang.simple")}
              </label>
              <p data-testid="ai-safety" className="text-[11px] leading-relaxed text-amber-900">
                <SafetyText k="safety.ai_disclaimer" note={false} />{" "}
                <strong className="font-semibold">
                  <SafetyText k="safety.emergency" />
                </strong>
              </p>
              {recommendedDoctor ? (
                <Link
                  href={`/doctor/profile?id=${encodeURIComponent(recommendedDoctor.id)}`}
                  onClick={onClose}
                  className="tap flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl bg-gradient-to-r from-rose-50/90 to-white hover:from-rose-100/80 border border-rose-200/80 transition-colors group"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {recommendedDoctor.profileImage ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={recommendedDoctor.profileImage}
                        alt={recommendedDoctor.name}
                        className="w-10 h-10 rounded-xl object-cover border border-rose-200 flex-shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-xl bg-rose-100 text-[#C8161F] font-bold text-xs flex items-center justify-center flex-shrink-0">
                        {recommendedDoctor.name
                          .replace(/^Dr\.?\s*/i, "")
                          .split(" ")
                          .filter(Boolean)
                          .map((w) => w[0])
                          .join("")
                          .slice(0, 2)
                          .toUpperCase() || "DR"}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#1D1F22] truncate">
                        {recommendedDoctor.name}
                      </p>
                      <p className="text-[11px] text-[#586577] truncate">
                        {recommendedDoctor.specialization}
                        {typeof recommendedDoctor.videoFee === "number"
                          ? ` · ₹${recommendedDoctor.videoFee}`
                          : ""}
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#C8161F] whitespace-nowrap flex-shrink-0 group-hover:translate-x-0.5 transition-transform">
                    <span>{t("ai.view_profile")}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </Link>
              ) : (
                <Link
                  href="/doctors"
                  className="tap flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-rose-50/70 hover:bg-rose-50 border border-rose-200/70 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Stethoscope className="w-4 h-4 text-[#E3202B] flex-shrink-0" />
                    <span className="text-xs font-semibold text-[#1D1F22] truncate">
                      {t("ai.want_review")}
                    </span>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-[#E3202B] flex-shrink-0" />
                </Link>
              )}

              <form onSubmit={handleSubmit} className="flex items-center gap-2">
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder={t("ai.follow_ph")}
                  aria-label={t("ai.follow_aria")}
                  enterKeyHint="send"
                  className="flex-1 min-w-0 rounded-full border border-slate-200 bg-[#F7F8FA] focus:bg-white px-4 py-2.5 text-xs sm:text-sm text-[#1D1F22] placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-rose-200"
                />
                <button
                  type="submit"
                  disabled={loading || !input.trim()}
                  aria-label={t("ai.send")}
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

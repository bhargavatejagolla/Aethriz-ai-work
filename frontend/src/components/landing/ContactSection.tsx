"use client";

import SafetyText from "@/components/i18n/SafetyText";
import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Mail, Phone, MapPin, Send, Check, Clock, Loader2 } from "lucide-react";
import AethrizLogo from "@/components/ui/AethrizLogo/AethrizLogo";
import ScrollReveal from "@/components/ui/ScrollReveal";
import { useI18n } from "@/lib/i18n/I18nProvider";
import type { MessageKey } from "@/lib/i18n/catalog";

/** What the server says went wrong, and the message to show for it. */
const CONTACT_ERRORS: Record<string, MessageKey> = {
  RATE_LIMITED: "contact.e_limit",
  EMAIL_INVALID: "common.v_email",
  FIELDS_MISSING: "contact.e_missing",
  NAME_INVALID: "common.v_name",
};

export default function ContactSection() {
  const { t } = useI18n();
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorKey, setErrorKey] = useState<MessageKey | null>(null);
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    phone: "",
    subject: "Patient Consultation Inquiry",
    message: "",
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorKey(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        setErrorKey(CONTACT_ERRORS[json?.code] ?? "contact.e_send");
        return;
      }
      setSubmitted(true);
    } catch {
      setErrorKey("common.e_network");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section id="contact-section" className="py-12 relative z-10 scroll-mt-24">
      <ScrollReveal>
        <div className="glass-panel p-4 sm:p-10 rounded-3xl border border-red-100 shadow-xl space-y-8">
          <div className="max-w-3xl space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <AethrizLogo variant="full" size="sm" />
              <span className="text-[11px] font-mono font-bold text-[#C8161F] uppercase tracking-widest bg-red-50 border border-red-200 px-2.5 py-1 rounded-full">
                {t("contact.badge")}
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-black text-[#111318] tracking-tight mt-2">
              {t("contact.title")}
            </h1>
            <p className="text-xs sm:text-sm text-[#52627A] mt-1 font-medium leading-relaxed">
              {t("contact.lead")}
            </p>
          </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
          {/* Left Column: Official Registered Corporate Information */}
          <div className="space-y-6">
            <div className="bg-white/80 p-5 sm:p-6 rounded-2xl border border-gray-200 space-y-4 shadow-sm relative overflow-hidden group">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-gray-900 font-mono uppercase tracking-wider flex items-center gap-2">
                  <MapPin className="w-4 h-4 flex-shrink-0 text-red-600" />
                  <span>{t("contact.hq")}</span>
                </h3>
                <span className="flex items-center gap-1.5 text-[11px] font-mono text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full font-bold">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" />
                  <span>20.4625° N, 85.8828° E</span>
                </span>
              </div>
              <p className="text-xs text-gray-700 leading-relaxed font-medium">
                <strong>Aethriz AI Healthcare And Advanced Research Private Limited</strong><br />
                1st Floor, Jagabandhu Lane, Darkhapatna,<br />
                Cuttack, Odisha - 753013, India
              </p>
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] font-mono pt-1 border-t border-gray-100">
                <span className="text-red-600 font-semibold">Ref. No: AAHAAR/NTC/2026-27/02</span>
                <span className="text-gray-500 text-[11px]">Primary Research Cluster</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-white/80 p-5 rounded-2xl border border-gray-200 space-y-2 shadow-sm">
                <div className="w-8 h-8 rounded-xl bg-red-50 flex items-center justify-center text-red-600">
                  <Phone className="w-4 h-4" />
                </div>
                <div className="text-xs font-bold text-gray-900">{t("contact.phone")}</div>
                <a href="tel:+917852982003" className="tap flex items-center text-xs font-mono text-red-700 hover:underline font-semibold">
                  +91 7852982003
                </a>
              </div>

              <div className="bg-white/80 p-5 rounded-2xl border border-gray-200 space-y-2 shadow-sm">
                <div className="w-8 h-8 rounded-xl bg-red-50 flex items-center justify-center text-red-600">
                  <Mail className="w-4 h-4" />
                </div>
                <div className="text-xs font-bold text-gray-900">{t("contact.mail")}</div>
                <a href="mailto:aethriz.careers@gmail.com" className="tap flex items-center text-xs font-mono text-red-700 hover:underline font-semibold break-all">
                  aethriz.careers@gmail.com
                </a>
              </div>
            </div>

            <div className="bg-gradient-to-r from-red-50 to-rose-50 p-4 rounded-2xl border border-red-100 flex items-center gap-3">
              <Clock className="w-5 h-5 text-red-600 flex-shrink-0" />
              <div className="text-xs text-gray-700 font-medium">
                <p>{t("contact.hours")}</p>
                <p className="mt-1">
                  <SafetyText k="safety.emergency" />
                </p>
              </div>
            </div>
          </div>

          {/* Right Column: Interactive Contact Form */}
          <div className="bg-white p-5 sm:p-8 rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
            <AnimatePresence mode="wait">
            {submitted ? (
              <motion.div
                key="contact-sent"
                role="status"
                initial={{ opacity: 0, scale: 0.94, y: 16 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: -12 }}
                transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                className="py-10 text-center space-y-4"
              >
                <div className="relative w-16 h-16 mx-auto flex items-center justify-center">
                  <motion.span
                    initial={{ scale: 0.6, opacity: 0.7 }}
                    animate={{ scale: 1.55, opacity: 0 }}
                    transition={{ duration: 1.1, ease: "easeOut" }}
                    className="absolute inset-0 rounded-full bg-emerald-400/40"
                  />
                  <motion.span
                    initial={{ scale: 0.8, opacity: 0.6 }}
                    animate={{ scale: 1.3, opacity: 0 }}
                    transition={{ duration: 0.9, delay: 0.12, ease: "easeOut" }}
                    className="absolute inset-0 rounded-full border-2 border-emerald-400/60"
                  />
                  <motion.div
                    initial={{ scale: 0, rotate: -25 }}
                    animate={{ scale: 1, rotate: 0 }}
                    transition={{ type: "spring", stiffness: 320, damping: 18, delay: 0.08 }}
                    className="relative w-16 h-16 rounded-full bg-emerald-500 text-white shadow-[0_10px_28px_rgba(16,185,129,0.35)] flex items-center justify-center"
                  >
                    <Check className="w-8 h-8 stroke-[3]" />
                  </motion.div>
                </div>

                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, delay: 0.18 }}
                  className="space-y-1.5"
                >
                  <h3 className="text-lg font-bold text-gray-900">{t("common.message_sent")}</h3>
                  <p className="text-xs text-gray-600 max-w-sm mx-auto leading-relaxed">
                    {t("home.thanks", { name: formData.name })}
                  </p>
                </motion.div>

                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, delay: 0.28 }}
                  className="pt-2"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSubmitted(false);
                      setFormData({
                        name: "",
                        email: "",
                        phone: "",
                        subject: "Patient Consultation Inquiry",
                        message: "",
                      });
                    }}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-slate-900 hover:bg-[#FF243F] text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{t("common.send_another")}</span>
                  </button>
                </motion.div>
              </motion.div>
            ) : (
              <motion.form
                key="contact-form"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                onSubmit={handleSubmit}
                className="space-y-4 text-xs"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="landing-contactsection-full-name" className="block text-gray-700 font-bold mb-1 font-mono">
                      {t("contact.name")}
                    </label>
                    <input id="landing-contactsection-full-name"
                      type="text"
                      required
                      maxLength={120}
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      placeholder="e.g. Dr. Rajesh Sharma"
                      suppressHydrationWarning
                      className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3.5 py-2 text-gray-900 font-sans focus:outline-none focus:border-red-500 focus:bg-white"
                    />
                  </div>

                  <div>
                    <label htmlFor="landing-contactsection-email-address" className="block text-gray-700 font-bold mb-1 font-mono">
                      {t("contact.email")}
                    </label>
                    <input id="landing-contactsection-email-address"
                      type="email"
                      required
                      maxLength={254}
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      placeholder="name@example.com"
                      suppressHydrationWarning
                      className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3.5 py-2 text-gray-900 font-sans focus:outline-none focus:border-red-500 focus:bg-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="landing-contactsection-phone-number" className="block text-gray-700 font-bold mb-1 font-mono">
                      {t("contact.phone_label")}
                    </label>
                    <input id="landing-contactsection-phone-number"
                      type="tel"
                      maxLength={30}
                      value={formData.phone}
                      onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                      placeholder="+91 98765 43210"
                      suppressHydrationWarning
                      className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3.5 py-2 text-gray-900 font-sans focus:outline-none focus:border-red-500 focus:bg-white"
                    />
                  </div>

                  <div>
                    <label htmlFor="landing-contactsection-inquiry-category" className="block text-gray-700 font-bold mb-1 font-mono">
                      {t("contact.category")}
                    </label>
                    <select id="landing-contactsection-inquiry-category"
                      value={formData.subject}
                      onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
                      suppressHydrationWarning
                      className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3.5 py-2 text-gray-900 font-sans focus:outline-none focus:border-red-500 focus:bg-white font-medium"
                    >
                      <option value="Patient Consultation Inquiry">{t("contact.c1")}</option>
                      <option value="Hospital Tenant Integration">{t("contact.c2")}</option>
                      <option value="Faculty & Doctor Onboarding">{t("contact.c3")}</option>
                      <option value="Clinical Research Trial">{t("contact.c4")}</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label htmlFor="landing-contactsection-message-details" className="block text-gray-700 font-bold mb-1 font-mono">
                    {t("contact.details")}
                  </label>
                  <textarea id="landing-contactsection-message-details"
                    rows={4}
                    required
                    maxLength={4000}
                    value={formData.message}
                    onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                    placeholder={t("contact.details_ph")}
                    suppressHydrationWarning
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-gray-900 font-sans focus:outline-none focus:border-red-500 focus:bg-white"
                  />
                </div>

                {errorKey && (
                  <div role="alert" className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-700">
                    {t(errorKey)}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  suppressHydrationWarning
                  className="w-full py-3.5 rounded-xl bg-slate-900 hover:bg-[#FF243F] text-white font-bold text-xs shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer group disabled:opacity-60"
                >
                  {submitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4 group-hover:translate-x-1 group-hover:-translate-y-0.5 transition-transform" />
                  )}
                  <span>{submitting ? t("common.sending") : t("contact.send")}</span>
                </button>
              </motion.form>
            )}
            </AnimatePresence>
          </div>
        </div>
      </div>
      </ScrollReveal>
    </section>
  );
}

"use client";

import { useI18n } from "@/lib/i18n/I18nProvider";
import type { MessageKey } from "@/lib/i18n/catalog";

type SafetyKey = Extract<MessageKey, `safety.${string}`>;

/** Medical, consent and privacy wording. It stays English until a qualified reviewer approves a translation. */
export default function SafetyText({ k, note = true }: { k: SafetyKey; note?: boolean }) {
  const { t, locale } = useI18n();
  return (
    <>
      <span lang="en">{t(k)}</span>
      {note && locale !== "en" && <span className="mt-1 block opacity-90">{t("lang.safety_english")}</span>}
    </>
  );
}

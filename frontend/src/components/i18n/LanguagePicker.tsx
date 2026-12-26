"use client";

import { useId, type CSSProperties } from "react";
import { Languages } from "lucide-react";
import { useI18n } from "@/lib/i18n/I18nProvider";
import { getLanguageOptionLabel, isWebsiteLanguage, SUPPORTED_LANGUAGES } from "@/lib/language";

/**
 * A native select, so it works with keyboards, screen readers and each phone's own picker.
 * `compact` shows only the icon, for navigation bars with no room to spare.
 */
export default function LanguagePicker({ className = "", compact = false }: { className?: string; compact?: boolean }) {
  const { t, preference, choose, loadFailed } = useI18n();
  const id = useId();
  // A listed language that has no website wording stays visible for the person who saved it.
  const options = SUPPORTED_LANGUAGES.filter((l) => isWebsiteLanguage(l.code) || l.code === preference);

  return (
    <div
      className={`lang-picker relative inline-flex items-center min-w-0 ${
        compact
          ? "h-9 w-9 flex-shrink-0 justify-center rounded-full border border-slate-300 bg-white focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#C8161F]"
          : ""
      } ${className}`}
    >
      <label htmlFor={id} className="sr-only">
        {t("lang.choose")}
      </label>
      <Languages
        className={`pointer-events-none h-4 w-4 text-[#1D1F22] ${compact ? "" : "absolute left-2.5"}`}
        aria-hidden="true"
      />
      <select
        id={id}
        data-testid="language-picker"
        value={preference}
        onChange={(event) => void choose(event.target.value)}
        className={
          compact
            ? "absolute -inset-1 h-11 w-11 cursor-pointer appearance-none opacity-0"
            : "min-h-11 w-full min-w-0 cursor-pointer truncate rounded-full border border-slate-300 bg-white pl-8 pr-2 text-xs font-semibold text-[#1D1F22] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C8161F]"
        }
      >
        {options.map((l, i) => (
          <option key={l.code} value={l.code} lang={l.code} style={{ "--i": i } as CSSProperties}>
            {getLanguageOptionLabel(l)}
          </option>
        ))}
      </select>
      {loadFailed && (
        <span role="alert" className={compact ? "sr-only" : "ml-2 text-xs text-[#C8161F]"}>
          {t("lang.load_failed")}
        </span>
      )}
    </div>
  );
}

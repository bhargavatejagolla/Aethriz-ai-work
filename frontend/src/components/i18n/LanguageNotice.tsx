"use client";

import { usePathname } from "next/navigation";
import { useI18n } from "@/lib/i18n/I18nProvider";
import { getLanguageStatus } from "@/lib/language";

/** Routes whose own wording is not in the catalogs yet, or only partly. */
const ENGLISH_ROUTES = ["/stories", "/body-explorer", "/subscription", "/join-team", "/doctor", "/doctor-portal", "/register/doctor", "/nurse-queue", "/admin"];

/** Says plainly what is a draft and what is still English, so nobody takes a fallback for a finished translation. */
export default function LanguageNotice() {
  const { t, locale } = useI18n();
  const pathname = usePathname();
  if (locale === "en") return null;
  const partial = pathname === "/" || ENGLISH_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`));

  return (
    <aside aria-label={t("lang.label")} data-testid="language-notice" className="relative z-10 border-t border-amber-300 bg-amber-50 px-4 py-2.5 text-center text-xs text-amber-950">
      {partial && <p className="font-semibold">{t("lang.page_partial")}</p>}
      {getLanguageStatus(locale) === "draft" && <p>{t("lang.draft_note")}</p>}
    </aside>
  );
}

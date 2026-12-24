"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { useAuth } from "@/context/AuthContext";
import { isWebsiteLanguage, useLanguage, type WebsiteLanguage } from "@/lib/language";
import { chooseLanguage } from "@/lib/languageAccount";
import {
  getCatalog,
  loadCatalog,
  optionKey,
  subscribeToCatalogs,
  translate,
  type MessageKey,
  type MessageVars,
} from "./catalog";
import { PENDING_CLASS } from "./initScript";

const SIMPLE_KEY = "aethriz_simple_language";
const SIMPLE_EVENT = "aethriz_simple_language_changed";

interface I18n {
  /** The language the interface is shown in right now. */
  locale: WebsiteLanguage;
  /** The language the person asked for. It can be one the website is not translated into. */
  preference: string;
  loadFailed: boolean;
  t: (key: MessageKey, vars?: MessageVars) => string;
  /** Translates a value the app stores in English, and returns it unchanged when there is no wording for it. */
  tv: (value: string) => string;
  /** Server messages are written in English: show the detail to English readers and the localized message to others. */
  te: (serverMessage: string | null | undefined, key: MessageKey) => string;
  /** Localized month and day names; digits stay 0-9 so readings and times look the same everywhere. */
  formatDate: (date: Date | string | number, options?: Intl.DateTimeFormatOptions) => string;
  choose: (language: string) => Promise<void>;
  simple: boolean;
  setSimple: (on: boolean) => void;
}

const I18nContext = createContext<I18n | null>(null);

function subscribeToSimple(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(SIMPLE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(SIMPLE_EVENT, onChange);
  };
}

function readSimple(): boolean {
  try {
    return localStorage.getItem(SIMPLE_KEY) === "1";
  } catch {
    return false;
  }
}

function setSimple(on: boolean) {
  try {
    localStorage.setItem(SIMPLE_KEY, on ? "1" : "0");
  } catch {
    // Without storage the setting cannot be kept.
  }
  window.dispatchEvent(new Event(SIMPLE_EVENT));
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const isPatient = user?.role === "patient";
  const [preference] = useLanguage();
  const wanted: WebsiteLanguage = isWebsiteLanguage(preference) ? preference : "en";
  // Hydration has to match the server's English page, so the catalog is only read afterwards.
  const catalog = useSyncExternalStore(subscribeToCatalogs, () => getCatalog(wanted), () => null);
  const simple = useSyncExternalStore(subscribeToSimple, readSimple, () => false);

  useEffect(() => {
    void loadCatalog(wanted);
  }, [wanted]);

  const loadFailed = catalog === "failed";
  const messages = catalog && catalog !== "failed" ? catalog : null;
  const locale: WebsiteLanguage = messages ? wanted : "en";

  useEffect(() => {
    if (!messages && !loadFailed) return;
    document.documentElement.lang = locale;
    document.documentElement.classList.remove(PENDING_CLASS);
  }, [messages, loadFailed, locale]);

  // Browsers word their own "fill in this field" bubbles in the browser's language, not the one chosen here.
  useEffect(() => {
    if (locale === "en" || !messages) return;
    const isField = (target: EventTarget | null) =>
      target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement
        ? target
        : null;
    const localize = (event: Event) => {
      const field = isField(event.target);
      if (!field) return;
      field.setCustomValidity("");
      const { valid, valueMissing, typeMismatch } = field.validity;
      if (valid) return;
      const key = valueMissing ? "common.v_required" : typeMismatch && field.type === "email" ? "common.v_email" : "common.v_other";
      field.setCustomValidity(translate(locale, messages, key));
    };
    // A custom message keeps the field invalid until it is cleared.
    const clear = (event: Event) => isField(event.target)?.setCustomValidity("");
    document.addEventListener("invalid", localize, true);
    document.addEventListener("input", clear, true);
    document.addEventListener("change", clear, true);
    return () => {
      document.removeEventListener("invalid", localize, true);
      document.removeEventListener("input", clear, true);
      document.removeEventListener("change", clear, true);
      for (const field of document.querySelectorAll("input,select,textarea")) isField(field)?.setCustomValidity("");
    };
  }, [locale, messages]);

  const choose = useCallback((language: string) => chooseLanguage(language, { isPatient }), [isPatient]);

  const value = useMemo<I18n>(() => {
    const t: I18n["t"] = (key, vars) => translate(locale, messages ?? {}, key, vars);
    return {
      locale,
      preference,
      loadFailed,
      t,
      tv: (text) => {
        const key = optionKey(text);
        return key && locale !== "en" ? t(key) : text;
      },
      te: (serverMessage, key) => (locale === "en" && serverMessage) || t(key),
      formatDate: (date, options) =>
        new Intl.DateTimeFormat(`${locale}-IN-u-nu-latn`, options).format(new Date(date)),
      choose,
      simple,
      setSimple,
    };
  }, [locale, messages, preference, loadFailed, choose, simple]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18n {
  const value = useContext(I18nContext);
  if (!value) throw new Error("useI18n must be used within I18nProvider");
  return value;
}

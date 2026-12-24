"use client";

import { useSyncExternalStore } from "react";
import { isSupportedLanguage, isWebsiteLanguage, normalizeLanguage, type Language } from "./languages-shared";

export * from "./languages-shared";

export const LANGUAGE_STORAGE_KEY = "aethriz_preferred_language";
const EVENT_NAME = "aethriz_language_changed";

/** The language this browser was told to use, or null when nobody has chosen one here. */
export function getSavedLanguage(): Language | null {
  if (typeof window === "undefined") return null;
  try {
    const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return isSupportedLanguage(saved) ? saved : null;
  } catch {
    return null;
  }
}

function getBrowserLanguage(): Language | null {
  for (const tag of navigator.languages ?? []) {
    const code = tag.toLowerCase().split("-")[0];
    if (isWebsiteLanguage(code)) return code;
  }
  return null;
}

/** Saved choice, then a supported browser language, then English. An account preference is saved here on sign-in. */
export function getStoredLanguage(): Language {
  if (typeof window === "undefined") return "en";
  return getSavedLanguage() ?? getBrowserLanguage() ?? "en";
}

export function setStoredLanguage(lang: Language): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, normalizeLanguage(lang));
  } catch (err) {
    console.warn("Could not save language to localStorage:", err);
  }
  window.dispatchEvent(new Event(EVENT_NAME));
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  window.addEventListener(EVENT_NAME, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(EVENT_NAME, onChange);
  };
}

/** The preferred language, which may be one the website is not translated into. For wording use `useI18n`. */
export function useLanguage(): [Language, (lang: Language) => void] {
  const lang = useSyncExternalStore(subscribe, getStoredLanguage, () => "en");
  return [lang, setStoredLanguage];
}

"use client";

import { useState, useEffect } from "react";
import {
  SUPPORTED_LANGUAGES,
  type SupportedLanguage,
  type Language,
  isSupportedLanguage,
  getLanguageLabel,
  normalizeLanguage,
} from "./languages-shared";

export {
  SUPPORTED_LANGUAGES,
  type SupportedLanguage,
  type Language,
  isSupportedLanguage,
  getLanguageLabel,
  normalizeLanguage,
};

const STORAGE_KEY = "aethriz_preferred_language";
const EVENT_NAME = "aethriz_language_changed";

export function getStoredLanguage(): Language {
  if (typeof window === "undefined") return "en";
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return isSupportedLanguage(saved) ? saved! : "en";
  } catch {
    return "en";
  }
}

export function setStoredLanguage(lang: Language): void {
  if (typeof window === "undefined") return;
  const safe = normalizeLanguage(lang);
  try {
    localStorage.setItem(STORAGE_KEY, safe);
    window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: safe }));
  } catch (err) {
    console.warn("Could not save language to localStorage:", err);
  }
}

export function useLanguage(): [Language, (lang: Language) => void] {
  const [lang, setLang] = useState<Language>("en");

  useEffect(() => {
    setLang(getStoredLanguage());

    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && isSupportedLanguage(e.newValue)) {
        setLang(e.newValue!);
      }
    };

    const handleCustomChange = (e: Event) => {
      const custom = e as CustomEvent<Language>;
      if (custom.detail && isSupportedLanguage(custom.detail)) {
        setLang(custom.detail);
      }
    };

    window.addEventListener("storage", handleStorageChange);
    window.addEventListener(EVENT_NAME, handleCustomChange);

    return () => {
      window.removeEventListener("storage", handleStorageChange);
      window.removeEventListener(EVENT_NAME, handleCustomChange);
    };
  }, []);

  const changeLanguage = (newLang: Language) => {
    const safe = normalizeLanguage(newLang);
    setLang(safe);
    setStoredLanguage(safe);
  };

  return [lang, changeLanguage];
}

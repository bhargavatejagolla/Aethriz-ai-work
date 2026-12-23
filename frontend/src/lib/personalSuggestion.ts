"use client";

import { getAuthHeaders, getSession } from "./auth";

const LEGACY_STORAGE_KEY = "aethriz_personal_suggestion";
const CHANGE_EVENT = "aethriz-personal-suggestion-change";

function getScopedStorageKey(userId?: string): string {
  const uid = userId || getSession()?.id;
  return uid ? `${LEGACY_STORAGE_KEY}_${uid}` : "";
}

export function getStoredPersonalSuggestion(userId?: string): string {
  if (typeof window === "undefined") return "";
  try {
    const key = getScopedStorageKey(userId);
    if (!key) return "";
    return localStorage.getItem(key) || "";
  } catch {
    return "";
  }
}

export function setStoredPersonalSuggestion(value: string, userId?: string): void {
  if (typeof window === "undefined") return;
  try {
    const key = getScopedStorageKey(userId);
    if (key) {
      localStorage.setItem(key, value);
    }
    localStorage.removeItem(LEGACY_STORAGE_KEY);
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: value }));
  } catch {
    // ignore storage quota errors
  }
}

export function clearStoredPersonalSuggestion(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(LEGACY_STORAGE_KEY);
    const toRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(`${LEGACY_STORAGE_KEY}_`)) {
        toRemove.push(k);
      }
    }
    toRemove.forEach((k) => localStorage.removeItem(k));
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: "" }));
  } catch {
    // ignore
  }
}

export function subscribePersonalSuggestion(onChange: (value: string) => void): () => void {
  if (typeof window === "undefined") return () => {};

  const handleCustom = (e: Event) => {
    const detail = (e as CustomEvent<string>).detail;
    onChange(typeof detail === "string" ? detail : getStoredPersonalSuggestion());
  };
  const handleStorage = (e: StorageEvent) => {
    const key = getScopedStorageKey();
    if (key && e.key === key) {
      onChange(e.newValue || "");
    }
  };

  window.addEventListener(CHANGE_EVENT, handleCustom);
  window.addEventListener("storage", handleStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, handleCustom);
    window.removeEventListener("storage", handleStorage);
  };
}

export async function loadPersonalSuggestionFromServer(userId?: string): Promise<string> {
  try {
    const headers = await getAuthHeaders();
    if (!headers.Authorization) return getStoredPersonalSuggestion(userId);

    // Omit userId query param when possible so backend always uses the authenticated JWT user
    const res = await fetch(`/api/patient/data`, { headers, cache: "no-store" });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success) {
      const resolvedUid = typeof json.userId === "string" ? json.userId : userId;
      const serverVal =
        typeof json?.health?.personalSuggestion === "string"
          ? json.health.personalSuggestion
          : "";
      setStoredPersonalSuggestion(serverVal, resolvedUid);
      return serverVal;
    }
  } catch {
    // ignore network errors and keep scoped local value
  }
  return getStoredPersonalSuggestion(userId);
}

export async function savePersonalSuggestionToServer(value: string): Promise<boolean> {
  const trimmed = value.trim();
  try {
    const headers = await getAuthHeaders({ "Content-Type": "application/json" });
    if (!headers.Authorization) return false;

    const res = await fetch("/api/patient/data", {
      method: "PATCH",
      headers,
      body: JSON.stringify({ personalSuggestion: trimmed }),
    });
    if (res.ok) {
      setStoredPersonalSuggestion(trimmed);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

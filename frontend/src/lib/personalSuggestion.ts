"use client";

import { getAuthHeaders, getSession } from "./auth";

const STORAGE_KEY = "aethriz_personal_suggestion";
const CHANGE_EVENT = "aethriz-personal-suggestion-change";

export function getStoredPersonalSuggestion(): string {
  if (typeof window === "undefined") return "";
  try {
    return localStorage.getItem(STORAGE_KEY) || "";
  } catch {
    return "";
  }
}

export function setStoredPersonalSuggestion(value: string): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, value);
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: value }));
  } catch {
    // ignore storage quota errors
  }
}

export function subscribePersonalSuggestion(onChange: (value: string) => void): () => void {
  if (typeof window === "undefined") return () => {};

  const handleCustom = (e: Event) => {
    const detail = (e as CustomEvent<string>).detail;
    onChange(typeof detail === "string" ? detail : getStoredPersonalSuggestion());
  };
  const handleStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) {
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

export async function loadPersonalSuggestionFromServer(): Promise<string> {
  const localVal = getStoredPersonalSuggestion();
  try {
    const headers = await getAuthHeaders();
    if (!headers.Authorization) return localVal;

    const session = getSession();
    const qs = session?.id ? `?userId=${encodeURIComponent(session.id)}` : "";
    const res = await fetch(`/api/patient/data${qs}`, { headers, cache: "no-store" });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success && typeof json?.health?.personalSuggestion === "string") {
      const serverVal = json.health.personalSuggestion;
      if (serverVal !== localVal && (serverVal.trim().length > 0 || !localVal.trim())) {
        setStoredPersonalSuggestion(serverVal);
        return serverVal;
      }
    }
  } catch {
    // ignore network errors and keep local value
  }
  return localVal;
}

export async function savePersonalSuggestionToServer(value: string): Promise<boolean> {
  const trimmed = value.trim();
  setStoredPersonalSuggestion(trimmed);

  try {
    const headers = await getAuthHeaders({ "Content-Type": "application/json" });
    if (!headers.Authorization) return true;

    const res = await fetch("/api/patient/data", {
      method: "PATCH",
      headers,
      body: JSON.stringify({ personalSuggestion: trimmed }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

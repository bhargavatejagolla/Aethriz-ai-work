import { getSupabaseClient } from "@/lib/supabase/client";
import { loadCatalog } from "@/lib/i18n/catalog";
import { getSavedLanguage, isWebsiteLanguage, normalizeLanguage, setStoredLanguage } from "@/lib/language";

/** Holds the id of the user whose latest choice has not reached their profile yet. */
const UNSYNCED_KEY = "aethriz_language_unsynced";

function readUnsyncedUser(): string | null {
  try {
    return localStorage.getItem(UNSYNCED_KEY);
  } catch {
    return null;
  }
}

function writeUnsyncedUser(userId: string | null) {
  try {
    if (userId) localStorage.setItem(UNSYNCED_KEY, userId);
    else localStorage.removeItem(UNSYNCED_KEY);
  } catch {
    // Without storage the choice still applies to this page.
  }
}

async function saveToProfile(language: string): Promise<void> {
  const { data } = (await getSupabaseClient()?.auth.getSession()) ?? { data: null };
  const session = data?.session;
  if (!session) return;
  writeUnsyncedUser(session.user.id);
  try {
    const res = await fetch("/api/patient/data", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify({ userId: session.user.id, language }),
    });
    if (res.ok) writeUnsyncedUser(null);
  } catch {
    // Stays marked as unsynced and is retried the next time the session loads.
  }
}

/** Counts choices, so a slow one never overrides a newer one. */
let latestChoice = 0;
let saving: Promise<void> = Promise.resolve();

/** Read this before asking for a profile, and pass it to applyAccountLanguage with the answer. */
export function currentChoice(): number {
  return latestChoice;
}

/** Applies a language someone picked: at once on this browser, and on their profile when a patient is signed in. */
export async function chooseLanguage(value: string, { isPatient }: { isPatient: boolean }): Promise<void> {
  const language = normalizeLanguage(value);
  const choice = ++latestChoice;
  // Loading the wording first avoids showing English between two other languages.
  if (isWebsiteLanguage(language)) await loadCatalog(language);
  if (choice !== latestChoice) return;
  setStoredLanguage(language);
  if (!isPatient) return;
  saving = saving.then(() => (choice === latestChoice ? saveToProfile(language) : undefined));
  await saving;
}

/**
 * Called with the profile's preference when a patient's session loads: it wins over the browser's saved choice.
 * `askedAt` is currentChoice() from before the request: an answer older than the latest choice is out of date.
 */
export function applyAccountLanguage(userId: string, preference: string | null | undefined, askedAt: number): void {
  if (askedAt !== latestChoice) return;
  const saved = getSavedLanguage();
  if (saved && (readUnsyncedUser() === userId || !preference)) {
    void saveToProfile(saved);
    return;
  }
  if (!preference) return;
  const language = normalizeLanguage(preference);
  if (language !== saved) setStoredLanguage(language);
}

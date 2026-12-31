/** Which account statuses lock a person out, shared by the server guard and the browser. */
const SUSPENDED = ["suspended", "banned", "blocked", "inactive"];
export const isSuspendedStatus = (status: unknown) => SUSPENDED.includes(String(status ?? "").toLowerCase());

/** Kept for this tab, so the sign-in page can say why the person was signed out. */
const NOTICE_KEY = "aethriz_suspended";
const listeners = new Set<() => void>();

export function setSuspendedNotice(on: boolean) {
  try {
    if (on) sessionStorage.setItem(NOTICE_KEY, "1");
    else sessionStorage.removeItem(NOTICE_KEY);
  } catch {
    // storage may be blocked; the person is still signed out
  }
  listeners.forEach((listener) => listener());
}

export function subscribeSuspendedNotice(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function hasSuspendedNotice(): boolean {
  try {
    return sessionStorage.getItem(NOTICE_KEY) === "1";
  } catch {
    return false;
  }
}

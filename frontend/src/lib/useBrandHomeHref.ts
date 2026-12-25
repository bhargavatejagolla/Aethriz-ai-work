"use client";

import { useEffect, useState } from "react";
import { fetchCurrentSession, getRoleHomePath, getSession } from "./auth";

/**
 * Resolves the AETHRIZ brand logo destination so signed-in users navigate
 * to their role workspace instead of the public landing page.
 */
export function useBrandHomeHref(fallbackHref: string = "/"): string {
  const [href, setHref] = useState<string>(fallbackHref);

  useEffect(() => {
    let active = true;

    const sync = () => {
      const localUser = getSession();
      if (localUser?.role) {
        if (active) setHref(getRoleHomePath(localUser.role));
        return;
      }

      let isLoggingOut = false;
      try {
        isLoggingOut = sessionStorage.getItem("aethriz_logging_out") === "1";
      } catch {
        // ignore storage errors
      }
      if (isLoggingOut) {
        if (active) setHref(fallbackHref);
        return;
      }

      void fetchCurrentSession({ maxAgeMs: 15_000 }).then(({ user }) => {
        if (!active) return;
        setHref(user?.role ? getRoleHomePath(user.role) : fallbackHref);
      });
    };

    sync();
    window.addEventListener("aethriz-session-change", sync);
    window.addEventListener("storage", sync);
    return () => {
      active = false;
      window.removeEventListener("aethriz-session-change", sync);
      window.removeEventListener("storage", sync);
    };
  }, [fallbackHref]);

  return href;
}

"use client";

import React, { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { clearSession, fetchCurrentSession, getSession, type UserRole } from "@/lib/auth";
import AethrizLoader from "@/components/common/AethrizLoader";
import { useI18n } from "@/lib/i18n/I18nProvider";

const SESSION_CACHE_TTL_MS = 120_000;
const SESSION_STORAGE_KEY = "aethriz_verified_guard_v1";
interface GuardCacheEntry {
  userId?: string;
  role: UserRole;
  checkedAt: number;
}
let verifiedSessionCache: GuardCacheEntry | null = null;

function readCachedGuard(): GuardCacheEntry | null {
  if (verifiedSessionCache && Date.now() - verifiedSessionCache.checkedAt < SESSION_CACHE_TTL_MS) {
    return verifiedSessionCache;
  }
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GuardCacheEntry;
    if (parsed?.role && Date.now() - parsed.checkedAt < SESSION_CACHE_TTL_MS) {
      verifiedSessionCache = parsed;
      return parsed;
    }
  } catch {
    // ignore
  }
  return null;
}

function writeCachedGuard(role: UserRole | null, userId?: string) {
  if (!role) {
    verifiedSessionCache = null;
    if (typeof window !== "undefined") {
      try {
        sessionStorage.removeItem(SESSION_STORAGE_KEY);
      } catch {
        // ignore
      }
    }
    return;
  }
  const entry: GuardCacheEntry = { userId, role, checkedAt: Date.now() };
  verifiedSessionCache = entry;
  if (typeof window !== "undefined") {
    try {
      sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(entry));
    } catch {
      // ignore
    }
  }
}

const PATIENT_ROUTES = [
  "/dashboard",
  "/health-analysis",
  "/health-check-in",
  "/body-explorer",
  "/doctors",
  "/booking",
  "/stories",
  "/profile",
  "/subscription",
];

const ADMIN_ROLES: UserRole[] = ["admin"];
const DOCTOR_ROLES: UserRole[] = ["doctor"];
const PATIENT_ROLES: UserRole[] = ["patient"];

function getRequiredRoles(pathname: string): UserRole[] | null {
  if (!pathname) return null;
  // Public doctor onboarding & public doctor profile views must never be blocked
  if (pathname === "/doctor/join" || pathname === "/doctor/profile") {
    return null;
  }
  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    return ADMIN_ROLES;
  }
  if (pathname === "/doctor-portal" || pathname === "/doctor" || pathname.startsWith("/doctor/")) {
    return DOCTOR_ROLES;
  }
  if (PATIENT_ROUTES.some((r) => pathname === r || pathname.startsWith(`${r}/`))) {
    return PATIENT_ROLES;
  }
  return null;
}

function getRoleHome(role: UserRole): string {
  switch (role) {
    case "admin":
      return "/admin";
    case "doctor":
      return "/doctor-portal";
    case "patient":
    default:
      return "/dashboard";
  }
}

export default function AuthRouteGuard({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  const pathname = usePathname() || "/";
  const router = useRouter();
  const requiredRoles = getRequiredRoles(pathname);
  // The role set this session was verified for. It starts empty on the server and in the browser
  // (so hydration matches); the cache is read in the effect. A page that needs a different role set
  // is never shown on the strength of an earlier check.
  const [verifiedRoles, setVerifiedRoles] = useState<UserRole[] | null>(null);
  const authorized = requiredRoles === null || verifiedRoles === requiredRoles;

  useEffect(() => {
    let cancelled = false;
    const rolesForPath = getRequiredRoles(pathname);

    if (!rolesForPath) {
      try {
        if (pathname === "/login") sessionStorage.removeItem("aethriz_logging_out");
      } catch {
        // ignore
      }
      return;
    }

    try {
      if (sessionStorage.getItem("aethriz_logging_out") === "1") {
        return;
      }
    } catch {
      // ignore
    }

    const fresh = readCachedGuard();
    const localSession = getSession();
    const isFresh =
      fresh !== null &&
      rolesForPath.includes(fresh.role) &&
      localSession?.role === fresh.role &&
      (!fresh.userId || localSession.id === fresh.userId);

    let isVerifying = false;
    const verify = async (forceRefresh = false) => {
      if (isVerifying && forceRefresh) return;
      if (!forceRefresh) {
        await Promise.resolve();
        if (cancelled) return;
        setVerifiedRoles(isFresh ? rolesForPath : null);
        if (isFresh) return;
      }
      isVerifying = true;
      try {
        // 1. Check httpOnly admin cookie first when visiting admin routes
        if (rolesForPath.includes("admin")) {
          try {
            const res = await fetch("/api/auth/admin-login", {
              method: "GET",
              cache: "no-store",
            });
            if (res.ok) {
              const data = await res.json();
              if (data?.authenticated && data?.user?.role === "admin") {
                writeCachedGuard("admin", data.user.id);
                if (!cancelled) setVerifiedRoles(rolesForPath);
                return;
              }
            }
          } catch {
            // ignore and fall through to Supabase session check
          }
        }

        if (cancelled) return;

        // 2. Always verify active Supabase session & DB role (never trust localStorage alone)
        const { user: serverUser } = await fetchCurrentSession();
        if (cancelled) return;

        if (!serverUser) {
          writeCachedGuard(null);
          clearSession();
          setVerifiedRoles(null);
          router.replace(`/login?next=${encodeURIComponent(pathname)}`);
          return;
        }

        writeCachedGuard(serverUser.role, serverUser.id);

        if (!rolesForPath.includes(serverUser.role)) {
          setVerifiedRoles(null);
          router.replace(getRoleHome(serverUser.role));
          return;
        }

        setVerifiedRoles(rolesForPath);
      } catch {
        if (!cancelled) {
          writeCachedGuard(null);
          setVerifiedRoles(null);
          router.replace(`/login?next=${encodeURIComponent(pathname)}`);
        }
      } finally {
        isVerifying = false;
      }
    };

    void verify(false);

    const handleSessionChange = (evt: Event) => {
      try {
        if (sessionStorage.getItem("aethriz_logging_out") === "1") return;
      } catch {
        // ignore
      }
      // Profile refreshes (avatar/name/language) for the already-verified user/role do not need to wipe the guard cache
      if (evt.type === "aethriz-session-change") {
        const cached = readCachedGuard();
        const current = getSession();
        if (
          cached &&
          current &&
          current.role === cached.role &&
          (!cached.userId || current.id === cached.userId)
        ) {
          return;
        }
        if (isVerifying) return;
      }
      writeCachedGuard(null);
      void verify(true);
    };

    window.addEventListener("aethriz-session-change", handleSessionChange);
    window.addEventListener("storage", handleSessionChange);

    return () => {
      cancelled = true;
      window.removeEventListener("aethriz-session-change", handleSessionChange);
      window.removeEventListener("storage", handleSessionChange);
    };
  }, [pathname, router]);

  if (!authorized) {
    return <AethrizLoader label={t("common.verifying")} />;
  }

  return <>{children}</>;
}

"use client";

import React, { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { clearSession, fetchCurrentSession, getSession, type UserRole } from "@/lib/auth";
import AethrizLoader from "@/components/common/AethrizLoader";

const SESSION_CACHE_TTL_MS = 120_000;
const SESSION_STORAGE_KEY = "aethriz_verified_guard_v1";
let verifiedSessionCache: { role: UserRole; checkedAt: number } | null = null;

function readCachedGuard(): { role: UserRole; checkedAt: number } | null {
  if (verifiedSessionCache && Date.now() - verifiedSessionCache.checkedAt < SESSION_CACHE_TTL_MS) {
    return verifiedSessionCache;
  }
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { role: UserRole; checkedAt: number };
    if (parsed?.role && Date.now() - parsed.checkedAt < SESSION_CACHE_TTL_MS) {
      verifiedSessionCache = parsed;
      return parsed;
    }
  } catch {
    // ignore
  }
  return null;
}

function writeCachedGuard(role: UserRole | null) {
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
  const entry = { role, checkedAt: Date.now() };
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
  "/food-scanner",
  "/body-explorer",
  "/doctors",
  "/booking",
  "/stories",
  "/profile",
  "/subscription",
];

const ADMIN_ROLES: UserRole[] = ["admin"];
const DOCTOR_ROLES: UserRole[] = ["doctor"];
const NURSE_ROLES: UserRole[] = ["nurse", "doctor", "admin"];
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
  if (pathname === "/nurse-queue" || pathname.startsWith("/nurse-queue/")) {
    return NURSE_ROLES;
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
    case "nurse":
      return "/nurse-queue";
    case "patient":
    default:
      return "/dashboard";
  }
}

export default function AuthRouteGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "/";
  const router = useRouter();
  const requiredRoles = getRequiredRoles(pathname);
  const cachedGuard = readCachedGuard();
  const hasFreshCachedRole =
    requiredRoles !== null &&
    cachedGuard !== null &&
    requiredRoles.includes(cachedGuard.role) &&
    getSession()?.role === cachedGuard.role;
  const [authorized, setAuthorized] = useState<boolean>(
    requiredRoles === null || hasFreshCachedRole
  );

  useEffect(() => {
    let cancelled = false;
    const rolesForPath = getRequiredRoles(pathname);

    if (!rolesForPath) {
      try {
        if (pathname === "/login") sessionStorage.removeItem("aethriz_logging_out");
      } catch {
        // ignore
      }
      setAuthorized(true);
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
    const isFresh =
      fresh !== null &&
      rolesForPath.includes(fresh.role) &&
      getSession()?.role === fresh.role;

    if (isFresh) {
      setAuthorized(true);
    } else {
      setAuthorized(false);
    }

    const verify = async (forceRefresh = false) => {
      if (!forceRefresh && isFresh) return;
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
                writeCachedGuard("admin");
                if (!cancelled) setAuthorized(true);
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
          setAuthorized(false);
          router.replace(`/login?next=${encodeURIComponent(pathname)}`);
          return;
        }

        writeCachedGuard(serverUser.role);

        if (!rolesForPath.includes(serverUser.role)) {
          setAuthorized(false);
          router.replace(getRoleHome(serverUser.role));
          return;
        }

        setAuthorized(true);
      } catch {
        if (!cancelled) {
          writeCachedGuard(null);
          setAuthorized(false);
          router.replace(`/login?next=${encodeURIComponent(pathname)}`);
        }
      }
    };

    void verify(false);

    const handleSessionChange = () => {
      try {
        if (sessionStorage.getItem("aethriz_logging_out") === "1") return;
      } catch {
        // ignore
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

  if (requiredRoles && !authorized) {
    return <AethrizLoader label="Verifying your session..." />;
  }

  return <>{children}</>;
}

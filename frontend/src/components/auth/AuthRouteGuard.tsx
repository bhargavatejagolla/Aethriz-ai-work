"use client";

import React, { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { getSession, fetchCurrentSession, type UserRole } from "@/lib/auth";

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

function getRequiredRoles(pathname: string): UserRole[] | null {
  if (!pathname) return null;
  // Public doctor onboarding & public doctor profile views must never be blocked
  if (pathname === "/doctor/join" || pathname === "/doctor/profile") {
    return null;
  }
  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    return ["admin"];
  }
  if (pathname === "/doctor-portal" || pathname === "/doctor" || pathname.startsWith("/doctor/")) {
    return ["doctor"];
  }
  if (pathname === "/nurse-queue" || pathname.startsWith("/nurse-queue/")) {
    return ["nurse", "doctor", "admin"];
  }
  if (PATIENT_ROUTES.some((r) => pathname === r || pathname.startsWith(`${r}/`))) {
    return ["patient"];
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
  const [authorized, setAuthorized] = useState<boolean>(requiredRoles === null);

  useEffect(() => {
    let cancelled = false;

    if (!requiredRoles) {
      setAuthorized(true);
      return;
    }

    setAuthorized(false);

    const verify = async () => {
      // 1. Check httpOnly admin cookie first when visiting admin routes (or as fallback)
      let adminCookieRole: UserRole | null = null;
      if (requiredRoles.includes("admin")) {
        try {
          const res = await fetch("/api/auth/admin-login", {
            method: "GET",
            cache: "no-store",
          });
          if (res.ok) {
            const data = await res.json();
            if (data?.authenticated && data?.user?.role === "admin") {
              adminCookieRole = "admin";
            }
          }
        } catch {
          // ignore
        }
      }

      if (cancelled) return;

      if (adminCookieRole && requiredRoles.includes("admin")) {
        setAuthorized(true);
        return;
      }

      // 2. Check client session (aethriz_session) or Supabase session
      let sessionUser = getSession();
      if (!sessionUser) {
        const { user: serverUser } = await fetchCurrentSession();
        if (cancelled) return;
        sessionUser = serverUser;
      }

      if (!sessionUser) {
        setAuthorized(false);
        router.replace(`/login?next=${encodeURIComponent(pathname)}`);
        return;
      }

      if (!requiredRoles.includes(sessionUser.role)) {
        setAuthorized(false);
        router.replace(getRoleHome(sessionUser.role));
        return;
      }

      setAuthorized(true);
    };

    void verify();

    const handleSessionChange = () => {
      void verify();
    };

    window.addEventListener("aethriz-session-change", handleSessionChange);
    window.addEventListener("storage", handleSessionChange);

    return () => {
      cancelled = true;
      window.removeEventListener("aethriz-session-change", handleSessionChange);
      window.removeEventListener("storage", handleSessionChange);
    };
  }, [pathname, requiredRoles, router]);

  if (requiredRoles && !authorized) {
    return (
      <div className="min-h-screen bg-[#F7F8FA] flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="w-9 h-9 rounded-full border-2 border-slate-200 border-t-[#E3202B] animate-spin" />
          <p className="text-xs font-semibold text-[#545B61]">
            Verifying your session…
          </p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

"use client";

import React, { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { clearSession, fetchCurrentSession, type UserRole } from "@/lib/auth";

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
  const [authorized, setAuthorized] = useState<boolean>(requiredRoles === null);

  useEffect(() => {
    let cancelled = false;
    const rolesForPath = getRequiredRoles(pathname);

    if (!rolesForPath) {
      setAuthorized(true);
      return;
    }

    setAuthorized(false);

    const verify = async () => {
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
          clearSession();
          setAuthorized(false);
          router.replace(`/login?next=${encodeURIComponent(pathname)}`);
          return;
        }

        if (!rolesForPath.includes(serverUser.role)) {
          setAuthorized(false);
          router.replace(getRoleHome(serverUser.role));
          return;
        }

        setAuthorized(true);
      } catch {
        if (!cancelled) {
          setAuthorized(false);
          router.replace(`/login?next=${encodeURIComponent(pathname)}`);
        }
      }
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
  }, [pathname, router]);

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

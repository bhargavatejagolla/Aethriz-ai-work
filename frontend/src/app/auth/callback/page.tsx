"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { getSupabaseClient } from "@/lib/supabase/client";
import { saveSession, type UserProfile } from "@/lib/auth";

export default function AuthCallbackPage() {
  const router = useRouter();
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    let active = true;

    async function finalizeOAuth() {
      try {
        const params = new URLSearchParams(window.location.search);
        const oauthErr = params.get("error_description") || params.get("error");
        if (oauthErr) {
          if (active) setErrorMsg(oauthErr);
          return;
        }

        const supabase = getSupabaseClient();
        if (!supabase) {
          if (active) setErrorMsg("Authentication service is not configured.");
          return;
        }

        const code = params.get("code");
        if (code) {
          const { error: exchangeErr } = await supabase.auth.exchangeCodeForSession(code);
          if (exchangeErr) {
            if (active) setErrorMsg(exchangeErr.message || "Unable to complete Google sign-in.");
            return;
          }
        }

        const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
        if (sessionErr || !sessionData?.session) {
          if (active) {
            setErrorMsg("Unable to establish a signed-in session. Please try signing in again.");
          }
          return;
        }

        const accessToken = sessionData.session.access_token;
        const authUser = sessionData.session.user;

        const syncRes = await fetch("/api/auth/oauth-sync", {
          method: "POST",
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        const syncJson = await syncRes.json().catch(() => ({}));

        const resolvedUser: UserProfile =
          syncRes.ok && syncJson.success && syncJson.user
            ? syncJson.user
            : {
                id: authUser.id,
                name:
                  (authUser.user_metadata?.full_name as string) ||
                  (authUser.user_metadata?.name as string) ||
                  authUser.email?.split("@")[0] ||
                  "AETHRIZ User",
                email: authUser.email || "",
                phone: authUser.phone || "",
                role:
                  authUser.user_metadata?.role === "doctor"
                    ? "doctor"
                    : "patient",
              };

        saveSession(resolvedUser);

        const targetPath =
          resolvedUser.role === "doctor"
            ? "/doctor-portal"
            : resolvedUser.role === "admin"
            ? "/admin"
            : "/dashboard";

        router.replace(targetPath);
      } catch {
        if (active) {
          setErrorMsg("Unexpected error while finishing Google sign-in.");
        }
      }
    }

    void finalizeOAuth();
    return () => {
      active = false;
    };
  }, [router]);

  return (
    <div className="min-h-screen bg-[#F4F6F9] text-[#1D1F22] flex items-center justify-center px-4">
      <div className="max-w-md w-full bg-white rounded-[28px] border border-slate-200 p-8 shadow-sm text-center space-y-4">
        {errorMsg ? (
          <>
            <h1 className="text-lg font-bold text-[#1D1F22]">Google Sign-In Failed</h1>
            <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 p-3 rounded-xl">
              {errorMsg}
            </p>
            <Link
              href="/login"
              className="inline-flex items-center justify-center px-5 py-2.5 rounded-full bg-[#1D1F22] text-white text-xs font-semibold hover:bg-slate-800"
            >
              Back to Sign In
            </Link>
          </>
        ) : (
          <>
            <div className="w-10 h-10 rounded-full border-2 border-[#E3202B] border-t-transparent animate-spin mx-auto" />
            <p className="text-sm font-semibold text-[#1D1F22]">Completing Google Sign-In...</p>
            <p className="text-xs text-[#64748B]">Syncing your AETHRIZ profile securely.</p>
          </>
        )}
      </div>
    </div>
  );
}

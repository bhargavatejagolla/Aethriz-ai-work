"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { getSupabaseClient } from "@/lib/supabase/client";
import { saveSession, type UserProfile } from "@/lib/auth";
import AethrizLoader from "@/components/common/AethrizLoader";
import { useI18n } from "@/lib/i18n/I18nProvider";

export default function AuthCallbackPage() {
  const { t, te } = useI18n();
  // The sign-in below must run once, not again when the language finishes loading.
  const messages = useRef({ t, te });
  useEffect(() => {
    messages.current = { t, te };
  }, [t, te]);
  const router = useRouter();
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    let active = true;

    async function finalizeOAuth() {
      try {
        const params = new URLSearchParams(window.location.search);
        const oauthErr = params.get("error_description") || params.get("error");
        if (oauthErr) {
          if (active) setErrorMsg(messages.current.te(oauthErr, "login.g_error"));
          return;
        }

        const supabase = getSupabaseClient();
        if (!supabase) {
          if (active) setErrorMsg(messages.current.t("login.g_config"));
          return;
        }

        const code = params.get("code");
        if (code) {
          const { error: exchangeErr } = await supabase.auth.exchangeCodeForSession(code);
          if (exchangeErr) {
            if (active) setErrorMsg(messages.current.te(exchangeErr.message, "login.g_error"));
            return;
          }
        }

        const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
        if (sessionErr || !sessionData?.session) {
          if (active) {
            setErrorMsg(messages.current.t("login.g_error"));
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
          setErrorMsg(messages.current.t("login.g_error"));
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
            <h1 className="text-lg font-bold text-[#1D1F22]">{t("login.g_failed")}</h1>
            <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 p-3 rounded-xl">
              {errorMsg}
            </p>
            <Link
              href="/login"
              className="tap inline-flex items-center justify-center px-5 py-2.5 rounded-full bg-[#1D1F22] text-white text-xs font-semibold hover:bg-slate-800"
            >
              {t("login.back_sign_in")}
            </Link>
          </>
        ) : (
          <AethrizLoader fullScreen={false} label={t("login.g_completing")} />
        )}
      </div>
    </div>
  );
}

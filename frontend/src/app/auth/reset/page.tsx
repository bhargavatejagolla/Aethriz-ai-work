"use client";

import Link from "next/link";
import { useState } from "react";
import { getSupabaseClient } from "@/lib/supabase/client";
import { isAcceptablePassword } from "@/lib/passwordRule";

/** Set a new password: reached from the emailed reset link, or by someone already signed in. */
export default function ResetPasswordPage() {
  const [password, setPassword] = useState("");
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    const client = getSupabaseClient();
    if (!client) return;
    if (!isAcceptablePassword(password)) {
      setNotice({ ok: false, text: "Use 8+ characters with a number and a symbol." });
      return;
    }
    setSaving(true);
    const { data } = await client.auth.getSession();
    const { error } = data.session
      ? await client.auth.updateUser({ password })
      : { error: new Error("This link has expired. Ask for a new one from the sign-in page.") };
    setSaving(false);
    setNotice(error ? { ok: false, text: error.message } : { ok: true, text: "Your password has been changed." });
  };

  return (
    <main className="w-full max-w-sm mx-auto px-4 py-16 space-y-4">
      <h1 className="text-2xl font-semibold">Set a new password</h1>
      <form onSubmit={save} className="space-y-3">
        <label className="block text-xs font-semibold text-[#475569]">
          New password
          <input
            type="password"
            autoComplete="new-password"
            minLength={8}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 text-sm"
          />
        </label>
        <button type="submit" disabled={saving} className="w-full py-2.5 rounded-full bg-[#1D1F22] text-white text-sm font-semibold disabled:opacity-60 cursor-pointer">
          {saving ? "Saving…" : "Save password"}
        </button>
      </form>
      {notice && (
        <p role={notice.ok ? "status" : "alert"} className={`text-sm ${notice.ok ? "text-emerald-700" : "text-rose-700"}`}>
          {notice.text}
        </p>
      )}
      <Link href="/login" className="text-sm underline">Go to sign-in</Link>
    </main>
  );
}

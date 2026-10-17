"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { SetupNotice } from "@/components/setup-notice";

export default function UpdatePasswordPage() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [saving, setSaving] = useState(false);
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) return <SetupNotice />;

  async function update(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") ?? "");
    const confirmation = String(form.get("confirmation") ?? "");
    if (password !== confirmation) { setError("Those passwords don’t match. Please check and try again."); return; }
    setSaving(true);
    const { error: authError } = await createClient().auth.updateUser({ password });
    if (authError) setError(authError.message);
    else {
      setSuccess(true);
      window.setTimeout(() => { router.replace("/dashboard"); router.refresh(); }, 1500);
    }
    setSaving(false);
  }

  return <main className="auth-page"><aside className="auth-aside"><Link href="/" className="wordmark"><span className="brand-mark">A</span><span>archfolio</span></Link><div className="auth-aside-copy"><p className="eyebrow">A FRESH START</p><h1>Back to the work that matters.</h1></div><span className="auth-aside-foot">A considered space for architecture · Pakistan</span></aside><section className="auth-content"><div className="form-panel"><p className="eyebrow">RESET YOUR PASSWORD</p><h2>Choose a new password.</h2><p className="form-subtitle">Use at least 8 characters for your new password.</p>{error && <p className="form-error" role="alert">{error}</p>}{success && <p className="form-success" role="status">Your password has been updated. Taking you to your workspace…</p>}<form onSubmit={update}><label className="field"><span>New password</span><input name="password" type="password" autoComplete="new-password" minLength={8} required /></label><label className="field"><span>Confirm new password</span><input name="confirmation" type="password" autoComplete="new-password" minLength={8} required /></label><button className="button button-dark" type="submit" disabled={saving || success}>{saving ? "Updating…" : "Update password"}</button></form></div></section></main>;
}

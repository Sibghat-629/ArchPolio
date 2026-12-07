"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { authCallbackUrl, safeNextPath } from "@/lib/utils";

type AuthMode = "login" | "signup" | "reset";

const copy = {
  login: {
    heading: "Welcome back.",
    intro: "Log in to pick up where you left off.",
    button: "Log in to your workspace",
  },
  signup: {
    heading: "Start with a good foundation.",
    intro: "Create one account for all four workspaces: architecture, contractor, home planning and the material catalogue.",
    button: "Create your account",
  },
  reset: {
    heading: "A fresh start.",
    intro: "Enter the email address connected to your account and we’ll send a reset link.",
    button: "Send reset link",
  },
};

export function AuthForm({ mode, plannerLogin = false, initialError = "", requestedNext }: { mode: AuthMode; plannerLogin?: boolean; initialError?: string; requestedNext?: string }) {
  const router = useRouter();
  const [error, setError] = useState(initialError);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [magicLink, setMagicLink] = useState(plannerLogin);
  const googleEnabled = process.env.NEXT_PUBLIC_GOOGLE_AUTH_ENABLED === "true";

  async function signInWithGoogle() {
    setError("");
    setMessage("");
    setLoading(true);
    try {
      const { data, error: authError } = await createClient().auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: authCallbackUrl(window.location.origin, requestedNext) },
      });
      if (authError) throw authError;
      if (!data.url) throw new Error("Google sign-in could not be started. Please try again.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not start Google sign-in. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    setLoading(true);
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim().toLowerCase();
    const password = String(form.get("password") ?? "");
    try {
      const supabase = createClient();
      const next = safeNextPath(requestedNext);
      if (mode === "login" && magicLink) {
        const { error: authError } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: authCallbackUrl(window.location.origin, next) } });
        if (authError) throw authError;
        setMessage("Check your inbox for your sign-in link.");
        return;
      }
      if (mode === "signup") {
        const { data, error: authError } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: authCallbackUrl(window.location.origin, next),
          },
        });
        if (authError) throw authError;
        if (data.session) {
          router.replace(next);
          router.refresh();
          return;
        }
        setMessage("Check your inbox to confirm your email. Your secure onboarding link is on its way.");
        return;
      }
      if (mode === "login") {
        const { error: authError } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (authError) throw authError;
        router.replace(next);
        router.refresh();
        return;
      }
      const { error: authError } = await supabase.auth.resetPasswordForEmail(
        email,
        { redirectTo: `${window.location.origin}/auth/callback?next=/update-password` },
      );
      if (authError) throw authError;
      setMessage("If an account exists for this email, a password reset link is on its way.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "We couldn’t complete that request. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  const text = copy[mode];
  const authQuery = requestedNext ? `?next=${encodeURIComponent(safeNextPath(requestedNext))}` : "";
  return (
    <main className="auth-page">
      <aside className="auth-aside">
        <Link href="/" className="wordmark"><span className="brand-mark">A</span><span>archfolio</span></Link>
        <div className="auth-aside-copy">
          <p className="eyebrow"><span className="eyebrow-dot" /> YOUR WORK, WITH ROOM TO BREATHE</p>
          <h1>Good spaces<br />start with a story.</h1>
          <p>One login for your architecture portfolio, contractor work, home plans and material catalogue.</p>
        </div>
        <span className="auth-aside-foot">A considered space for architecture · Pakistan</span>
      </aside>
      <section className="auth-content">
        <div className="form-panel">
          <p className="eyebrow">{mode === "signup" ? "ONE ACCOUNT · FOUR WORKSPACES" : "YOUR WORKSPACE"}</p>
          <h2>{text.heading}</h2>
          <p className="form-subtitle">{text.intro}</p>
          {error && <p className="form-error" role="alert">{error}</p>}
          {message && <p className="form-success" role="status">{message}</p>}
          {mode !== "reset" && <>
            <button className="button button-quiet" type="button" disabled={loading || !googleEnabled} onClick={() => void signInWithGoogle()}>
              Continue with Google
            </button>
            {!googleEnabled && <p className="form-foot">Google sign-in is not configured yet.</p>}
            <hr className="form-divider" />
          </>}
          <form onSubmit={submit}>
            <label className="field">
              <span>Email address</span>
              <input name="email" type="email" autoComplete="email" placeholder="you@yourstudio.com" required />
            </label>
            {mode !== "reset" && !magicLink && (
              <label className="field">
                <span>Password</span>
                <input name="password" type="password" minLength={8} autoComplete={mode === "signup" ? "new-password" : "current-password"} placeholder="At least 8 characters" required />
              </label>
            )}
            {mode === "login" && <div className="form-inline"><button type="button" onClick={() => setMagicLink(!magicLink)}>{magicLink ? "Use password instead" : "Email me a sign-in link"}</button>{!magicLink && <Link href="/reset">Forgot password?</Link>}</div>}
            <button className="button button-dark" type="submit" disabled={loading}>
              {loading ? "Please wait…" : magicLink ? "Send sign-in link" : text.button}
            </button>
          </form>
          <div className="form-foot">
            {mode === "signup" ? <>Already have a portfolio? <Link href={`/login${authQuery}`}>Log in</Link></> :
              mode === "login" ? <>New to Archfolio? <Link href={`/signup${authQuery}`}>Create an account</Link></> :
                <>Remembered your password? <Link href="/login">Back to login</Link></>}
          </div>
          <hr className="form-divider" />
          <p className="form-foot"><Link href="/">Return to archfolio.co</Link></p>
        </div>
      </section>
    </main>
  );
}

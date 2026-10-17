"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type AuthMode = "login" | "signup" | "reset";

const copy = {
  login: {
    heading: "Welcome back.",
    intro: "Log in to pick up where you left off.",
    button: "Log in to your workspace",
  },
  signup: {
    heading: "Start with a good foundation.",
    intro: "Create an account. Your portfolio is only a few thoughtful details away.",
    button: "Create your account",
  },
  reset: {
    heading: "A fresh start.",
    intro: "Enter the email address connected to your account and we’ll send a reset link.",
    button: "Send reset link",
  },
};

export function AuthForm({ mode }: { mode: AuthMode }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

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
      if (mode === "signup") {
        const { error: authError } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback?next=/onboarding`,
          },
        });
        if (authError) throw authError;
        setMessage("Check your inbox to confirm your email. Your secure onboarding link is on its way.");
        return;
      }
      if (mode === "login") {
        const { error: authError } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (authError) throw authError;
        router.replace("/dashboard");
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
  return (
    <main className="auth-page">
      <aside className="auth-aside">
        <Link href="/" className="wordmark"><span className="brand-mark">A</span><span>archfolio</span></Link>
        <div className="auth-aside-copy">
          <p className="eyebrow"><span className="eyebrow-dot" /> YOUR WORK, WITH ROOM TO BREATHE</p>
          <h1>Good spaces<br />start with a story.</h1>
          <p>A portfolio, a project library, and a clearer way to help clients choose.</p>
        </div>
        <span className="auth-aside-foot">A considered space for architecture · Pakistan</span>
      </aside>
      <section className="auth-content">
        <div className="form-panel">
          <p className="eyebrow">{mode === "signup" ? "YOUR STUDIO, YOUR SPACE" : "ARCHITECT WORKSPACE"}</p>
          <h2>{text.heading}</h2>
          <p className="form-subtitle">{text.intro}</p>
          {error && <p className="form-error" role="alert">{error}</p>}
          {message && <p className="form-success" role="status">{message}</p>}
          <form onSubmit={submit}>
            <label className="field">
              <span>Email address</span>
              <input name="email" type="email" autoComplete="email" placeholder="you@yourstudio.com" required />
            </label>
            {mode !== "reset" && (
              <label className="field">
                <span>Password</span>
                <input name="password" type="password" minLength={8} autoComplete={mode === "signup" ? "new-password" : "current-password"} placeholder="At least 8 characters" required />
              </label>
            )}
            {mode === "login" && <div className="form-inline"><span>Keep your account secure.</span><Link href="/reset">Forgot password?</Link></div>}
            <button className="button button-dark" type="submit" disabled={loading}>
              {loading ? "Please wait…" : text.button}
            </button>
          </form>
          <div className="form-foot">
            {mode === "signup" ? <>Already have a portfolio? <Link href="/login">Log in</Link></> :
              mode === "login" ? <>New to Archfolio? <Link href="/signup">Create an account</Link></> :
                <>Remembered your password? <Link href="/login">Back to login</Link></>}
          </div>
          <hr className="form-divider" />
          <p className="form-foot"><Link href="/">Return to archfolio.co</Link></p>
        </div>
      </section>
    </main>
  );
}

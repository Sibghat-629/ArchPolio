"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { DashboardShell } from "@/components/dashboard-shell";
import { createClient } from "@/lib/supabase/client";

export default function OnboardingPage() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function saveUsername(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const data = new FormData(event.currentTarget);
    const username = String(data.get("username") ?? "").trim();
    if (!/^[a-z0-9-]{3,30}$/.test(username)) {
      setError("Choose 3–30 characters using lowercase letters, numbers, and hyphens only.");
      return;
    }
    setLoading(true);
    try {
      const supabase = createClient();
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth.user) throw authError ?? new Error("Please log in again.");
      const { data: existing, error: lookupError } = await supabase
        .from("architects").select("id").eq("username", username).maybeSingle();
      if (lookupError) throw lookupError;
      if (existing) {
        setError("That username is already taken. Try another one.");
        return;
      }
      const { error: insertError } = await supabase.from("architects").insert({
        id: auth.user.id,
        username,
        full_name: "Your name",
        city: "Islamabad",
        bio: "",
        contact_email: auth.user.email ?? "",
      });
      if (insertError) {
        if (insertError.code === "23505") throw new Error("That username is already taken. Try another one.");
        throw insertError;
      }
      router.replace("/profile/edit");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "We couldn’t save your username. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <DashboardShell title="Your public link" profile={null}>
      <div className="page-heading">
        <div><p className="eyebrow">FIRST, MAKE IT YOURS</p><h1>Choose your public link</h1><p>Your username is how clients will find your portfolio.</p></div>
      </div>
      <section className="form-card">
        {error && <p className="form-error" role="alert">{error}</p>}
        <form onSubmit={saveUsername}>
          <label className="field">
            <span>Username</span>
            <input name="username" autoCapitalize="none" autoComplete="username" minLength={3} maxLength={30} pattern="[a-z0-9-]+" placeholder="your-studio" required />
            <small className="form-subtitle">Your page: archfolio.co/a/your-studio · lowercase letters, numbers, and hyphens.</small>
          </label>
          <div className="form-actions"><button className="button button-dark" type="submit" disabled={loading}>{loading ? "Saving…" : "Save username"}</button></div>
        </form>
      </section>
    </DashboardShell>
  );
}

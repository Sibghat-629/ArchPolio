"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { ContractorShell } from "@/components/contractor-shell";
import { createClient } from "@/lib/supabase/client";

export default function ContractorOnboardingPage() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function createProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSaving(true);
    const form = new FormData(event.currentTarget);
    const username = String(form.get("username") ?? "").trim().toLowerCase();
    if (!/^[a-z0-9-]{3,30}$/.test(username)) { setError("Use 3–30 lowercase letters, numbers, or hyphens for your username."); setSaving(false); return; }
    try {
      const supabase = createClient();
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth.user) throw authError ?? new Error("Please log in again.");
      const { error: insertError } = await supabase.from("contractors").insert({
        id: auth.user.id,
        username,
        full_name: String(form.get("full_name") ?? "").trim(),
        business_name: String(form.get("business_name") ?? "").trim() || null,
        phone: String(form.get("phone") ?? "").trim(),
        whatsapp: String(form.get("phone") ?? "").trim(),
        city: String(form.get("city") ?? "").trim(),
      });
      if (insertError?.code === "23505") throw new Error("That username is already taken. Choose another one.");
      if (insertError) throw insertError;
      router.replace("/contractor/profile");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create your profile.");
    } finally { setSaving(false); }
  }

  return <ContractorShell title="Set up profile">
    <div className="page-heading"><div><p className="eyebrow">YOUR WORK, YOUR NAME</p><h1>Set up your contractor profile</h1><p>This is separate from your architect profile; both use the same login.</p></div></div>
    <form className="form-card" onSubmit={createProfile}>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="field-grid">
        <label className="field"><span>Full name *</span><input name="full_name" required maxLength={120} /></label>
        <label className="field"><span>Business name</span><input name="business_name" maxLength={150} /></label>
        <label className="field"><span>Username *</span><input name="username" required minLength={3} maxLength={30} pattern="[a-z0-9-]+" autoCapitalize="none" placeholder="your-business" /><small className="form-subtitle">Public link: /c/your-business</small></label>
        <label className="field"><span>Phone *</span><input name="phone" type="tel" required maxLength={40} /></label>
        <label className="field"><span>City *</span><input name="city" required defaultValue="Islamabad" /></label>
      </div>
      <div className="form-actions"><Link className="button button-quiet" href="/dashboard">Back to modules</Link><button className="button button-dark" type="submit" disabled={saving}>{saving ? "Creating…" : "Create contractor profile"}</button></div>
    </form>
  </ContractorShell>;
}

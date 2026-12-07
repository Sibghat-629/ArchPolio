"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ContractorShell } from "@/components/contractor-shell";
import type { Contractor } from "@/lib/database.types";
import { createClient, getVerifiedUser } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/utils";

export default function ContractorDashboardPage() {
  const [profile, setProfile] = useState<Contractor | null>(null);
  const [jobsCount, setJobsCount] = useState<number | null>(null);
  const [publishedCount, setPublishedCount] = useState<number | null>(null);
  const [quotesCount, setQuotesCount] = useState<number | null>(null);
  const [draftCount, setDraftCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    let active = true;
    void (async () => {
      const supabase = createClient();
      const { data: auth, error: authError } = await getVerifiedUser();
      if (authError || !auth.user) { setError(authError?.message ?? "Please log in again."); setLoading(false); return; }
      const [profileResult, jobsResult, publishedResult, quoteResult, draftResult] = await Promise.all([
        supabase.from("contractors").select("*").eq("id", auth.user.id).maybeSingle(),
        supabase.from("past_jobs").select("id", { count: "exact", head: true }).eq("contractor_id", auth.user.id),
        supabase.from("past_jobs").select("id", { count: "exact", head: true }).eq("contractor_id", auth.user.id).eq("status", "published"),
        supabase.from("quotes").select("id", { count: "exact", head: true }).eq("contractor_id", auth.user.id),
        supabase.from("quotes").select("id", { count: "exact", head: true }).eq("contractor_id", auth.user.id).eq("status", "draft"),
      ]);
      if (!active) return;
      const issue = profileResult.error ?? jobsResult.error ?? publishedResult.error ?? quoteResult.error ?? draftResult.error;
      if (issue) setError(issue.message);
      setProfile(profileResult.data);
      setJobsCount(jobsResult.count);
      setPublishedCount(publishedResult.count);
      setQuotesCount(quoteResult.count);
      setDraftCount(draftResult.count);
      setLoading(false);
    })();
    return () => { active = false; };
  }, []);

  return <ContractorShell title="Overview">
    <div className="page-heading"><div><p className="eyebrow">YOUR CONTRACTING WORKSPACE</p><h1>{profile?.full_name ? `Good to see you, ${profile.full_name.split(" ")[0]}.` : "Contractor workspace"}</h1><p>Your profile, past jobs and client quotes in one place.</p></div>{profile?.username && <Link className="button button-quiet" href={`/c/${profile.username}`} target="_blank">View public profile&nbsp; ↗</Link>}</div>
    {error && <p className="form-error" role="alert">{error}</p>}
    {!profile && !loading && !error && <section className="profile-progress"><h2>Start your contractor profile</h2><p>Choose your public username and add your contact details. You can also use this account for the architect workspace.</p><Link className="button button-dark" href="/contractor/onboarding">Set up contractor profile&nbsp; →</Link></section>}
    {profile && <div className="stats-grid">
      <article className="stat-card"><span>Past jobs</span><strong>{jobsCount ?? "—"}</strong><small>{publishedCount === null ? "Published count unavailable" : `${publishedCount} published`}</small></article>
      <article className="stat-card"><span>Quotes</span><strong>{quotesCount ?? "—"}</strong><small>{draftCount === null ? "Draft count unavailable" : `${draftCount} drafts`}</small></article>
      <article className="stat-card"><span>Public profile</span><strong>Live</strong><small>/c/{profile.username}</small></article>
    </div>}
    {profile && <div className="workspace-cards">
      <article className="workspace-card"><p className="eyebrow">PORTFOLIO</p><h2>Show your past jobs</h2><p>Add completed work and choose which jobs appear on your public profile.</p><Link className="button button-dark" href="/jobs">Manage jobs&nbsp; →</Link></article>
      <article className="workspace-card"><p className="eyebrow">CLIENT DOCUMENTS</p><h2>Prepare a quote</h2><p>Create itemised quotes, keep drafts private and print final quotes to PDF.</p><Link className="button button-quiet" href="/quotes">Open quotes&nbsp; →</Link></article>
    </div>}
  </ContractorShell>;
}

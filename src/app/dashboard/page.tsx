"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { DashboardShell } from "@/components/dashboard-shell";
import type { Architect, OptionSheet, Project } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/client";

export default function DashboardPage() {
  const [profile, setProfile] = useState<Architect | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [sheets, setSheets] = useState<OptionSheet[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) return;
    const supabase = createClient();
    let active = true;
    void (async () => {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth.user) {
        setError(authError?.message ?? "Please log in to continue.");
        setLoading(false);
        return;
      }
      const [profileResult, projectResult, sheetResult] = await Promise.all([
        supabase.from("architects").select("*").eq("id", auth.user.id).maybeSingle(),
        supabase.from("projects").select("*").eq("architect_id", auth.user.id).order("created_at", { ascending: false }),
        supabase.from("option_sheets").select("*").eq("architect_id", auth.user.id).order("updated_at", { ascending: false }),
      ]);
      if (!active) return;
      const problem = profileResult.error ?? projectResult.error ?? sheetResult.error;
      if (problem) setError(problem.message);
      setProfile(profileResult.data);
      setProjects(projectResult.data ?? []);
      setSheets(sheetResult.data ?? []);
      setLoading(false);
    })();
    return () => { active = false; };
  }, []);

  return (
    <DashboardShell title="Overview" profile={profile}>
      <div className="page-heading">
        <div><p className="eyebrow">YOUR STUDIO, AT A GLANCE</p><h1>Good to see you{profile?.full_name ? `, ${profile.full_name.split(" ")[0]}` : ""}.</h1><p>Everything you need to share your work and bring a project to life.</p></div>
        {profile?.username && <Link className="button button-quiet" href={`/a/${profile.username}`} target="_blank">View public page&nbsp; ↗</Link>}
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {!profile && !loading && <div className="profile-progress"><h2>Let’s get your studio set up.</h2><p>First choose the public link clients will use to find you.</p><Link href="/onboarding" className="button button-dark">Choose a username&nbsp; →</Link></div>}
      {profile && (!profile.firm_name || !profile.phone || projects.length === 0) && (
        <div className="profile-progress"><h2>A little more detail goes a long way.</h2><p>Complete your profile and add your first project to start sharing your work.</p><Link href="/profile/edit" className="button button-quiet">Finish your profile&nbsp; →</Link></div>
      )}
      <div className="stats-grid">
        <article className="stat-card"><span>Projects</span><strong>{loading ? "—" : projects.length}</strong><small>{projects.filter((project) => project.status === "published").length} published</small></article>
        <article className="stat-card"><span>Option sheets</span><strong>{loading ? "—" : sheets.length}</strong><small>For your clients</small></article>
        <article className="stat-card"><span>Portfolio</span><strong>{profile ? "Live" : "—"}</strong><small>{profile ? `/a/${profile.username}` : "Choose your username"}</small></article>
      </div>
      <div className="dashboard-grid" style={{ marginTop: 18 }}>
        <section className="panel">
          <h2 className="panel-title">Recent projects</h2>
          {projects.length ? <div className="list">{projects.slice(0, 4).map((project) => <div className="list-row" key={project.id}><div><strong>{project.title}</strong><small>{project.building_type}{project.city ? ` · ${project.city}` : ""}</small></div><span className={`status-pill ${project.status === "draft" ? "status-draft" : ""}`}>{project.status}</span></div>)}</div> :
            <div className="empty-state">{loading ? "Loading your projects…" : <>Your first project starts here.<br /><Link href="/projects/new">Add a project</Link></>}</div>}
        </section>
        <section className="panel">
          <h2 className="panel-title">Recent option sheets</h2>
          {sheets.length ? <div className="list">{sheets.slice(0, 4).map((sheet) => <div className="list-row" key={sheet.id}><div><strong>{sheet.project_name}</strong><small>For {sheet.client_name}</small></div><Link href={`/sheets/${sheet.id}`} className="small-link">Open →</Link></div>)}</div> :
            <div className="empty-state">{loading ? "Loading your sheets…" : <>Make material choices easier to compare.<br /><Link href="/sheets/new">Create an option sheet</Link></>}</div>}
        </section>
      </div>
    </DashboardShell>
  );
}

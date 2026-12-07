"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { DashboardShell } from "@/components/dashboard-shell";
import type { Architect, OptionSheet, Project } from "@/lib/database.types";
import { createClient, getVerifiedUser } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/utils";

export default function DashboardPage() {
  const [profile, setProfile] = useState<Architect | null>(null);
  const [projects, setProjects] = useState<Pick<Project, "id" | "title" | "building_type" | "city" | "status">[]>([]);
  const [sheets, setSheets] = useState<Pick<OptionSheet, "id" | "client_name" | "project_name">[]>([]);
  const [projectCount, setProjectCount] = useState<number | null>(null);
  const [publishedCount, setPublishedCount] = useState<number | null>(null);
  const [sheetCount, setSheetCount] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const supabase = createClient();
    let active = true;
    void (async () => {
      const { data: auth, error: authError } = await getVerifiedUser();
      if (authError || !auth.user) {
        setError(authError?.message ?? "Please log in to continue.");
        setLoading(false);
        return;
      }
      const [profileResult, projectResult, publishedResult, sheetResult] = await Promise.all([
        supabase.from("architects").select("*").eq("id", auth.user.id).maybeSingle(),
        supabase.from("projects").select("id, title, building_type, city, status", { count: "exact" }).eq("architect_id", auth.user.id).order("created_at", { ascending: false }).limit(4),
        supabase.from("projects").select("id", { count: "exact", head: true }).eq("architect_id", auth.user.id).eq("status", "published"),
        supabase.from("option_sheets").select("id, client_name, project_name", { count: "exact" }).eq("architect_id", auth.user.id).order("updated_at", { ascending: false }).limit(4),
      ]);
      if (!active) return;
      const problem = profileResult.error ?? projectResult.error ?? publishedResult.error ?? sheetResult.error;
      if (problem) setError(problem.message);
      setProfile(profileResult.data);
      setProjects(projectResult.data ?? []);
      setSheets(sheetResult.data ?? []);
      setProjectCount(projectResult.count);
      setPublishedCount(publishedResult.count);
      setSheetCount(sheetResult.count);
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
      <div className="workspace-cards">
        <article className="workspace-card">
          <p className="eyebrow">ARCHITECT WORKSPACE</p>
          <h2>{loading ? "Loading your architecture portfolio" : profile ? "Your architecture portfolio" : "Build your architecture portfolio"}</h2>
          <p>Show your projects, share your profile, and prepare material option sheets.</p>
          {loading || (!profile && error) ? <span className="form-subtitle">{loading ? "Checking your profile…" : "Profile unavailable."}</span> : <Link className="button button-dark" href={profile ? "/projects" : "/onboarding"}>{profile ? "Open architect workspace" : "Set up architect profile"}&nbsp; →</Link>}
        </article>
        <article className="workspace-card">
          <p className="eyebrow">CONTRACTOR WORKSPACE</p>
          <h2>Contractor profile and quotes</h2>
          <p>Share your trade skills and past jobs, then prepare itemised client quotes.</p>
          <Link className="button button-quiet" href="/contractor">Open contractor workspace&nbsp; →</Link>
        </article>
        <article className="workspace-card">
          <p className="eyebrow">HOME COST PLANNER</p>
          <h2>Plan your home budget</h2>
          <p>Explore materials, estimate costs and build a room-by-room plan.</p>
          <Link className="button button-quiet" href="/home-cost">Open home cost planner&nbsp; →</Link>
        </article>
        <article className="workspace-card">
          <p className="eyebrow">MATERIAL CATALOGUE</p>
          <h2>Catalogue and price collection</h2>
          <p>Browse variants, check pricing coverage and record local price observations.</p>
          <Link className="button button-quiet" href="/catalogue">Open material catalogue&nbsp; →</Link>
        </article>
      </div>
      {!profile && !loading && !error && <div className="profile-progress"><h2>Welcome to your workspace.</h2><p>Choose any module above to get started. All four use the same account; professional profiles are set up separately.</p></div>}
      {profile && (!profile.firm_name || !profile.phone || projectCount === 0) && (
        <div className="profile-progress"><h2>A little more detail goes a long way.</h2><p>Complete your profile and add your first project to start sharing your work.</p><Link href="/profile/edit" className="button button-quiet">Finish your profile&nbsp; →</Link></div>
      )}
      {profile && <div className="stats-grid">
        <article className="stat-card"><span>Projects</span><strong>{projectCount ?? "—"}</strong><small>{publishedCount === null ? "Published count unavailable" : `${publishedCount} published`}</small></article>
        <article className="stat-card"><span>Option sheets</span><strong>{sheetCount ?? "—"}</strong><small>For your clients</small></article>
        <article className="stat-card"><span>Portfolio</span><strong>{profile ? "Live" : "—"}</strong><small>{profile ? `/a/${profile.username}` : "Choose your username"}</small></article>
      </div>}
      {profile && <div className="dashboard-grid" style={{ marginTop: 18 }}>
        <section className="panel">
          <h2 className="panel-title">Recent projects</h2>
          {projects.length ? <div className="list">{projects.map((project) => <Link className="list-row list-row-link" href={`/projects/${project.id}`} key={project.id}><div><strong>{project.title}</strong><small>{project.building_type}{project.city ? ` · ${project.city}` : ""}</small></div><span className={`status-pill ${project.status === "draft" ? "status-draft" : ""}`}>{project.status}</span></Link>)}</div> :
            <div className="empty-state">{loading ? "Loading your projects…" : projectCount === null ? "Projects could not be loaded." : <>Your first project starts here.<br /><Link href="/projects/new">Add a project</Link></>}</div>}
        </section>
        <section className="panel">
          <h2 className="panel-title">Recent option sheets</h2>
          {sheets.length ? <div className="list">{sheets.map((sheet) => <div className="list-row" key={sheet.id}><div><strong>{sheet.project_name}</strong><small>For {sheet.client_name}</small></div><Link href={`/sheets/${sheet.id}`} className="small-link">Open →</Link></div>)}</div> :
            <div className="empty-state">{loading ? "Loading your sheets…" : sheetCount === null ? "Option sheets could not be loaded." : <>Make material choices easier to compare.<br /><Link href="/sheets/new">Create an option sheet</Link></>}</div>}
        </section>
      </div>}
    </DashboardShell>
  );
}

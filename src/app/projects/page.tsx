"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { DashboardShell } from "@/components/dashboard-shell";
import type { Architect, Project, ProjectPhoto } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/client";
import { getPublicImageUrl } from "@/lib/utils";

type ProjectWithPhotos = Project & { photos: ProjectPhoto[] };

export default function ProjectsPage() {
  const [profile, setProfile] = useState<Architect | null>(null);
  const [projects, setProjects] = useState<ProjectWithPhotos[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState("");

  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) return;
    const supabase = createClient();
    let active = true;
    void (async () => {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth.user) { if (active) { setError(authError?.message ?? "Please log in again."); setLoading(false); } return; }
      const [profileResult, projectsResult] = await Promise.all([
        supabase.from("architects").select("*").eq("id", auth.user.id).maybeSingle(),
        supabase.from("projects").select("*").eq("architect_id", auth.user.id).order("created_at", { ascending: false }),
      ]);
      if (!active) return;
      const issue = profileResult.error ?? projectsResult.error;
      if (issue) setError(issue.message);
      setProfile(profileResult.data);
      const records = projectsResult.data ?? [];
      const photosResult = records.length
        ? await supabase.from("project_photos").select("*").in("project_id", records.map((project) => project.id)).order("position")
        : { data: [], error: null };
      if (!active) return;
      if (photosResult.error) setError(photosResult.error.message);
      const photos = photosResult.data ?? [];
      setProjects(records.map((project) => ({ ...project, photos: photos.filter((photo) => photo.project_id === project.id) })));
      setLoading(false);
    })();
    return () => { active = false; };
  }, []);

  async function removeProject(project: ProjectWithPhotos) {
    if (!window.confirm(`Delete “${project.title}” and its photos? This can’t be undone.`)) return;
    setDeleting(project.id);
    setError("");
    const supabase = createClient();
    const paths = project.photos.map((photo) => photo.storage_path);
    if (paths.length) {
      const { error: storageError } = await supabase.storage.from("architect-assets").remove(paths);
      if (storageError) { setError(`Could not delete project photos: ${storageError.message}`); setDeleting(""); return; }
    }
    const { error: deleteError } = await supabase.from("projects").delete().eq("id", project.id);
    if (deleteError) { setError(deleteError.message); setDeleting(""); return; }
    setProjects((current) => current.filter((item) => item.id !== project.id));
    setDeleting("");
  }

  return (
    <DashboardShell title="Projects" profile={profile}>
      <div className="page-heading"><div><p className="eyebrow">YOUR WORK, IN GOOD COMPANY</p><h1>Projects</h1><p>A considered collection of the places you’ve brought to life.</p></div><Link className="button button-dark" href="/projects/new">Add a project&nbsp; +</Link></div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {loading ? <div className="loading-screen">Gathering your projects…</div> : projects.length === 0 ? <div className="empty-state">Your project library is ready when you are.<br /><Link href="/projects/new">Add your first project →</Link></div> : (
        <div className="project-cards">
          {projects.map((project) => {
            const cover = project.photos.find((photo) => photo.id === project.cover_photo_id) ?? project.photos[0];
            return <article className="project-card" key={project.id}>
              <div className="project-card-image" style={{ backgroundImage: `url("${getPublicImageUrl(cover?.storage_path ?? null) ?? ""}")` }} />
              <div className="project-card-content">
                <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}><h2>{project.title}</h2><span className={`status-pill ${project.status === "draft" ? "status-draft" : ""}`}>{project.status}</span></div>
                <p>{project.building_type}{project.city ? ` · ${project.city}` : ""}{project.year_completed ? ` · ${project.year_completed}` : ""}</p>
                <div className="project-card-actions"><Link className="small-link" href={`/projects/${project.id}`}>Edit project</Link>{project.status === "published" && profile && <Link className="small-link" href={`/a/${profile.username}/${project.slug}`} target="_blank">View public ↗</Link>}<button className="small-link danger-link" type="button" disabled={deleting === project.id} onClick={() => void removeProject(project)}>{deleting === project.id ? "Deleting…" : "Delete"}</button></div>
              </div>
            </article>;
          })}
        </div>
      )}
    </DashboardShell>
  );
}

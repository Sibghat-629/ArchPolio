"use client";

import Link from "next/link";
import Image from "next/image";
import { useState } from "react";
import { DashboardShell } from "@/components/dashboard-shell";
import { pageRange, pageRecords, useWorkspacePage, WorkspacePagination } from "@/components/workspace-pagination";
import type { Project, ProjectPhoto } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/client";
import { loadAllRows } from "@/lib/paged-rows";
import { getPublicImageUrl } from "@/lib/utils";

type ProjectWithPhotos = Pick<Project, "id" | "title" | "slug" | "building_type" | "city" | "year_completed" | "status" | "cover_photo_id"> & { photos: Pick<ProjectPhoto, "id" | "project_id" | "storage_path">[] };

async function loadProjects(supabase: ReturnType<typeof createClient>, userId: string, page: number) {
  const [profile, projects] = await Promise.all([
    supabase.from("architects").select("full_name, username, photo_path").eq("id", userId).maybeSingle(),
    supabase.from("projects").select("id, title, slug, building_type, city, year_completed, status, cover_photo_id").eq("architect_id", userId).order("created_at", { ascending: false }).order("id", { ascending: false }).range(...pageRange(page)),
  ]);
  if (profile.error) throw new Error(profile.error.message);
  if (projects.error) throw new Error(projects.error.message);
  const records = pageRecords(projects.data ?? []);
  const photos = records.items.length
    ? await loadAllRows((start, end) => supabase.from("project_photos").select("id, project_id, storage_path", { count: "exact" }).in("project_id", records.items.map((project) => project.id)).order("position").order("id").range(start, end))
    : [];
  return {
    items: records.items.map((project) => ({ ...project, photos: photos.filter((photo) => photo.project_id === project.id) })),
    hasMore: records.hasMore,
    meta: profile.data,
  };
}

export default function ProjectsPage() {
  const { result, error, setError, loading, page, previous, next, refresh } = useWorkspacePage(loadProjects);
  const [deleting, setDeleting] = useState("");
  const profile = result?.meta ?? null;
  const projects = result?.items ?? [];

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
    setDeleting("");
    refresh();
  }

  return (
    <DashboardShell title="Projects" profile={profile}>
      <div className="page-heading"><div><p className="eyebrow">YOUR WORK, IN GOOD COMPANY</p><h1>Projects</h1><p>A considered collection of the places you’ve brought to life.</p></div><Link className="button button-dark" href="/projects/new">Add a project&nbsp; +</Link></div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {loading ? <div className="loading-screen" role="status">Gathering your projects…</div> : !result ? <button className="button button-quiet" type="button" onClick={refresh}>Try again</button> : projects.length === 0 ? <div className="empty-state">Your project library is ready when you are.<br /><Link href="/projects/new">Add your first project →</Link></div> : (
        <div className="project-cards">
          {projects.map((project) => {
            const cover = project.photos.find((photo) => photo.id === project.cover_photo_id) ?? project.photos[0];
            const image = getPublicImageUrl(cover?.storage_path ?? null);
            return <article className="project-card" key={project.id}>
              <div className="project-card-image">{image && <Image src={image} alt="" fill sizes="(max-width: 700px) 100vw, 50vw" unoptimized />}</div>
              <div className="project-card-content">
                <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}><h2>{project.title}</h2><span className={`status-pill ${project.status === "draft" ? "status-draft" : ""}`}>{project.status}</span></div>
                <p>{project.building_type}{project.city ? ` · ${project.city}` : ""}{project.year_completed ? ` · ${project.year_completed}` : ""}</p>
                <div className="project-card-actions"><Link className="small-link" href={`/projects/${project.id}`}>Edit project</Link>{project.status === "published" && profile && <Link className="small-link" href={`/a/${profile.username}/${project.slug}`} target="_blank">View public ↗</Link>}<button className="small-link danger-link" type="button" disabled={!!deleting} onClick={() => void removeProject(project)}>{deleting === project.id ? "Deleting…" : "Delete"}</button></div>
              </div>
            </article>;
          })}
        </div>
      )}
      <WorkspacePagination page={page} hasMore={result?.hasMore ?? false} loading={loading || !!deleting} previous={previous} next={next} />
    </DashboardShell>
  );
}

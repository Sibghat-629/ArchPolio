"use client";

import Link from "next/link";
import { FormEvent, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChoiceGroup } from "@/components/choice-group";
import { DashboardShell } from "@/components/dashboard-shell";
import type { Architect, Project, ProjectPhoto } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/client";
import { BUILDING_TYPES, DESIGN_STYLES, getPublicImageUrl, isSupabaseConfigured, slugify } from "@/lib/utils";

type PhotoEntry = ProjectPhoto & { url: string };
type PendingPhoto = { id: string; file: File; url: string };

export function ProjectForm({ projectId }: { projectId?: string }) {
  const router = useRouter();
  const [profile, setProfile] = useState<Architect | null>(null);
  const [project, setProject] = useState<Project | null>(null);
  const [photos, setPhotos] = useState<PhotoEntry[]>([]);
  const [newPhotos, setNewPhotos] = useState<PendingPhoto[]>([]);
  const pendingPhotosRef = useRef<PendingPhoto[]>([]);
  const [styles, setStyles] = useState<string[]>([]);
  const [cover, setCover] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(Boolean(projectId));
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => () => {
    pendingPhotosRef.current.forEach((photo) => URL.revokeObjectURL(photo.url));
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const supabase = createClient();
    let active = true;
    void (async () => {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth.user) { if (active) { setError(authError?.message ?? "Please log in again."); setLoading(false); } return; }
      const [profileResult, projectResult] = await Promise.all([
        supabase.from("architects").select("*").eq("id", auth.user.id).maybeSingle(),
        projectId ? supabase.from("projects").select("*").eq("id", projectId).eq("architect_id", auth.user.id).maybeSingle() : Promise.resolve({ data: null, error: null }),
      ]);
      if (!active) return;
      if (profileResult.error || projectResult.error) {
        setError((profileResult.error ?? projectResult.error)?.message ?? "Could not load the project.");
        setLoadFailed(true);
      }
      setProfile(profileResult.data);
      setProject(projectResult.data);
      setStyles(projectResult.data?.styles ?? []);
      if (projectResult.data) {
        const { data: photoRows, error: photosError } = await supabase.from("project_photos").select("*").eq("project_id", projectResult.data.id).order("position");
        if (!active) return;
        if (photosError) { setError(photosError.message); setLoadFailed(true); }
        const entries = (photoRows ?? []).map((photo) => ({ ...photo, url: getPublicImageUrl(photo.storage_path) ?? "" }));
        setPhotos(entries);
        const primary = entries.find((photo) => photo.id === projectResult.data?.cover_photo_id) ?? entries[0];
        if (primary) setCover(primary.id);
      }
      if (active) setLoading(false);
    })();
    return () => { active = false; };
  }, [projectId]);

  function replacePendingPhotos(next: PendingPhoto[]) {
    pendingPhotosRef.current = next;
    setNewPhotos(next);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile || loadFailed) return;
    setError("");
    setSaving(true);
    const form = new FormData(event.currentTarget);
    const title = String(form.get("title") ?? "").trim();
    const slugBase = slugify(title);
    const yearText = String(form.get("year_completed") ?? "");
    const areaText = String(form.get("covered_area_sqft") ?? "");
    const description = String(form.get("description") ?? "").trim();
    const visiblePhotos = photos.filter((photo) => !photo.id.startsWith("removed:"));
    const allPhotoCount = visiblePhotos.length + newPhotos.length;
    if (!slugBase) { setError("Enter a project title using letters or numbers."); setSaving(false); return; }
    if (allPhotoCount < 1 || allPhotoCount > 10) { setError("Add between 1 and 10 project photos."); setSaving(false); return; }
    const invalidFile = newPhotos.find(({ file }) => !["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024);
    if (invalidFile) { setError("Project photos must be JPG, PNG, or WebP files no larger than 5 MB each."); setSaving(false); return; }
    if (description.length > 1000) { setError("Project descriptions must be 1,000 characters or fewer."); setSaving(false); return; }
    const supabase = createClient();
    const uploadedPaths: string[] = [];
    let createdProjectId: string | null = null;
    let contentCommitted = false;
    try {
      const { data: collisions, error: collisionError } = await supabase.from("projects").select("slug").eq("architect_id", profile.id).like("slug", `${slugBase}%`);
      if (collisionError) throw collisionError;
      let slug = slugBase;
      let suffix = 2;
      while ((collisions ?? []).some((item) => item.slug === slug) && slug !== project?.slug) {
        slug = `${slugBase}-${suffix++}`;
      }

      const payload = {
        architect_id: profile.id,
        slug,
        title,
        building_type: String(form.get("building_type") ?? ""),
        city: String(form.get("city") ?? "").trim() || null,
        year_completed: yearText ? Number(yearText) : null,
        covered_area_sqft: areaText ? Number(areaText) : null,
        styles,
        description,
        materials: String(form.get("materials") ?? "").split(",").map((item) => item.trim()).filter(Boolean),
        status: String(form.get("status") ?? "draft") as Project["status"],
      };
      let projectRecord: Project;
      if (project) {
        projectRecord = project;
      } else {
        const { data, error: insertError } = await supabase.from("projects").insert(payload).select("*").single();
        if (insertError) throw insertError;
        projectRecord = data;
        createdProjectId = data.id;
      }

      const addedRows: ProjectPhoto[] = [];
      for (const [index, pending] of newPhotos.entries()) {
        const { file } = pending;
        const ext = file.type === "image/jpeg" ? "jpg" : file.type === "image/png" ? "png" : "webp";
        const path = `${profile.id}/${projectRecord.id}/${crypto.randomUUID()}.${ext}`;
        const { error: uploadError } = await supabase.storage.from("architect-assets").upload(path, file, { contentType: file.type, upsert: false });
        if (uploadError) throw uploadError;
        uploadedPaths.push(path);
        const { data: insertedPhoto, error: photoError } = await supabase.from("project_photos").insert({ project_id: projectRecord.id, storage_path: path, position: photos.length + index }).select("*").single();
        if (photoError) throw photoError;
        addedRows.push(insertedPhoto);
      }

      const selectedCover = cover.startsWith("new-")
        ? addedRows[newPhotos.findIndex((photo) => photo.id === cover.slice(4))]?.id
        : cover;
      if (!selectedCover) throw new Error("Choose a cover image for this project.");
      const { error: updateError } = await supabase.from("projects").update({ ...payload, cover_photo_id: selectedCover }).eq("id", projectRecord.id);
      if (updateError) throw updateError;
      contentCommitted = true;

      const removed = photos.filter((photo) => photo.id.startsWith("removed:"));
      if (removed.length) {
        const ids = removed.map((photo) => photo.id.slice("removed:".length));
        const { error: deleteRowsError } = await supabase.from("project_photos").delete().in("id", ids);
        if (deleteRowsError) throw deleteRowsError;
        const { error: deleteFilesError } = await supabase.storage.from("architect-assets").remove(removed.map((photo) => photo.storage_path));
        if (deleteFilesError) throw deleteFilesError;
      }
      router.push("/projects");
      router.refresh();
    } catch (cause) {
      if (!contentCommitted && createdProjectId) {
        const { error: projectCleanupError } = await supabase.from("projects").delete().eq("id", createdProjectId);
        if (projectCleanupError) console.error("Could not clean up incomplete project", projectCleanupError);
      } else if (!contentCommitted && uploadedPaths.length) {
        const { error: rowsCleanupError } = await supabase.from("project_photos").delete().in("storage_path", uploadedPaths);
        if (rowsCleanupError) console.error("Could not clean up uploaded project photo records", rowsCleanupError);
      }
      if (!contentCommitted && uploadedPaths.length) {
        const { error: filesCleanupError } = await supabase.storage.from("architect-assets").remove(uploadedPaths);
        if (filesCleanupError) console.error("Could not clean up uploaded project photos", filesCleanupError);
      }
      const details = cause instanceof Error ? cause.message : "Please try again.";
      setError(contentCommitted ? `Project saved, but photo cleanup failed: ${details}` : `We couldn’t save this project: ${details}`);
    } finally { setSaving(false); }
  }

  function removePhoto(photoId: string) {
    const current = photos.find((item) => item.id === photoId);
    if (!current) return;
    setPhotos((items) => items.map((item) => item.id === photoId ? { ...item, id: `removed:${item.id}` } : item));
    if (cover === photoId) {
      const next = photos.find((item) => item.id !== photoId && !item.id.startsWith("removed:"));
      setCover(next?.id ?? (newPhotos[0] ? `new-${newPhotos[0].id}` : ""));
    }
  }

  const visiblePhotos = photos.filter((photo) => !photo.id.startsWith("removed:"));
  return (
    <DashboardShell title="Projects" profile={profile}>
      <div className="page-heading"><div><p className="eyebrow">{project ? "MAKE THE STORY EVEN STRONGER" : "A NEW CHAPTER IN YOUR PORTFOLIO"}</p><h1>{project ? "Edit project" : "Add a project"}</h1><p>Bring the important details together in one place.</p></div><Link className="button button-quiet" href="/projects">Back to projects</Link></div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {loading ? <div className="loading-screen">Loading project…</div> : !profile ? <div className="empty-state">Complete your profile before adding projects. <Link href="/onboarding">Get started →</Link></div> : !projectId || project ? (
        <form className="form-card" onSubmit={save}>
          <section className="form-section"><h2>The essentials</h2><p>Give your project a name and the details that place it in context.</p>
            <div className="field-grid">
              <label className="field"><span>Project title *</span><input name="title" defaultValue={project?.title ?? ""} required maxLength={120} placeholder="e.g. Courtyard House" /></label>
              <label className="field"><span>Building type *</span><select name="building_type" defaultValue={project?.building_type ?? BUILDING_TYPES[0]} required>{BUILDING_TYPES.map((type) => <option key={type}>{type}</option>)}</select></label>
              <label className="field"><span>City</span><input name="city" defaultValue={project?.city ?? ""} /></label>
              <label className="field"><span>Year completed</span><input name="year_completed" type="number" min="1900" max={new Date().getFullYear() + 10} defaultValue={project?.year_completed ?? ""} /></label>
              <label className="field"><span>Covered area (sq ft)</span><input name="covered_area_sqft" type="number" min="0" step="0.01" defaultValue={project?.covered_area_sqft ?? ""} /></label>
              <label className="field"><span>Materials used</span><input name="materials" defaultValue={project?.materials.join(", ") ?? ""} placeholder="porcelain tile, exposed brick" /></label>
              <label className="field field-full"><span>Description <small>{project?.description.length ?? 0} / 1,000</small></span><textarea name="description" maxLength={1000} defaultValue={project?.description ?? ""} placeholder="What made this project distinctive?" /></label>
            </div>
            <ChoiceGroup label="Design styles" options={DESIGN_STYLES} selected={styles} onChange={setStyles} />
          </section>
          <section className="form-section"><h2>Project photos</h2><p>1–10 photos · JPG, PNG, or WebP · up to 5 MB each. Choose which image leads your story.</p>
            <label className="field"><span>Add photos</span><input type="file" multiple accept="image/jpeg,image/png,image/webp" onChange={(event) => {
              const selected = Array.from(event.target.files ?? []);
              if (selected.length + visiblePhotos.length + newPhotos.length > 10) { setError("A project can have no more than 10 photos."); event.currentTarget.value = ""; return; }
              const pending = selected.map((file) => ({ id: crypto.randomUUID(), file, url: URL.createObjectURL(file) }));
              replacePendingPhotos([...pendingPhotosRef.current, ...pending]);
              if (!cover && pending.length) setCover(`new-${pending[0].id}`);
              setError("");
            }} /></label>
            {(visiblePhotos.length > 0 || newPhotos.length > 0) && <div className="project-photo-list">
              {visiblePhotos.map((photo) => <div className="project-photo-tile" key={photo.id} style={{ backgroundImage: `url("${photo.url}")` }}>
                <label className="project-photo-cover"><input aria-label="Set as cover photo" type="radio" name="cover" checked={cover === photo.id} onChange={() => setCover(photo.id)} /><span>Cover</span></label>
                <button type="button" aria-label="Remove photo" onClick={() => removePhoto(photo.id)}>×</button>
              </div>)}
              {newPhotos.map((pending) => <div className="project-photo-tile" key={pending.id} style={{ backgroundImage: `url("${pending.url}")` }}>
                <label className="project-photo-cover"><input aria-label="Set as cover photo" type="radio" name="cover" checked={cover === `new-${pending.id}`} onChange={() => setCover(`new-${pending.id}`)} /><span>Cover</span></label>
                <button type="button" aria-label="Remove photo" onClick={() => { URL.revokeObjectURL(pending.url); const remaining = newPhotos.filter((photo) => photo.id !== pending.id); replacePendingPhotos(remaining); if (cover === `new-${pending.id}`) setCover(visiblePhotos[0]?.id ?? (remaining[0] ? `new-${remaining[0].id}` : "")); }}>×</button>
              </div>)}
            </div>}
            <p className="form-subtitle">The selected photo is used as the cover image.</p>
          </section>
          <section className="form-section"><h2>Ready to share?</h2><p>Drafts are only visible to you. Publish when the story is ready.</p>
            <div className="choice-grid">{(["draft", "published"] as const).map((status) => <label className="choice-chip" key={status}><input type="radio" name="status" value={status} defaultChecked={(project?.status ?? "draft") === status} />{status === "draft" ? "Save as draft" : "Publish project"}</label>)}</div>
          </section>
          <div className="form-actions"><Link href="/projects" className="button button-quiet">Cancel</Link><button className="button button-dark" disabled={saving || loadFailed}>{saving ? "Saving…" : project ? "Save changes" : "Save project"}</button></div>
        </form>
      ) : <div className="empty-state">This project isn’t available. <Link href="/projects">Return to projects</Link></div>}
    </DashboardShell>
  );
}

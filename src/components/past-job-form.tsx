"use client";

import Image from "next/image";
import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ChoiceGroup } from "@/components/choice-group";
import { ContractorShell } from "@/components/contractor-shell";
import type { Material, PastJob, PastJobPhoto } from "@/lib/database.types";
import { syncMaterialSelections } from "@/lib/material-selections";
import { createClient } from "@/lib/supabase/client";
import { CONTRACTOR_TRADES, getContractorImageUrl, isSupabaseConfigured, slugify } from "@/lib/utils";

export function PastJobForm({ jobId }: { jobId?: string }) {
  const router = useRouter();
  const [job, setJob] = useState<PastJob | null>(null);
  const [photos, setPhotos] = useState<PastJobPhoto[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [trades, setTrades] = useState<string[]>([]);
  const [selectedMaterials, setSelectedMaterials] = useState<string[]>([]);
  const [savedMaterials, setSavedMaterials] = useState<string[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const [status, setStatus] = useState<"draft" | "published">("draft");
  const [coverPhotoId, setCoverPhotoId] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(jobId));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    let active = true;
    void (async () => {
      const supabase = createClient();
      const [{ data: auth, error: authError }, materialsResult] = await Promise.all([
        supabase.auth.getUser(),
        supabase.from("materials").select("*").order("category").order("name"),
      ]);
      if (authError || !auth.user) { setError(authError?.message ?? "Please log in again."); setLoading(false); return; }
      if (materialsResult.error) { setError(materialsResult.error.message); setLoadFailed(true); }
      setMaterials(materialsResult.data ?? []);
      if (!jobId) return;
      const [jobResult, photoResult, chosenResult] = await Promise.all([
        supabase.from("past_jobs").select("*").eq("id", jobId).eq("contractor_id", auth.user.id).maybeSingle(),
        supabase.from("past_job_photos").select("*").eq("job_id", jobId).order("position"),
        supabase.from("past_job_materials").select("material_id").eq("job_id", jobId),
      ]);
      if (!active) return;
      const problem = jobResult.error ?? photoResult.error ?? chosenResult.error;
      if (problem) { setError(problem.message); setLoadFailed(true); }
      setJob(jobResult.data);
      setPhotos(photoResult.data ?? []);
      setCoverPhotoId(jobResult.data?.cover_photo_id ?? photoResult.data?.[0]?.id ?? null);
      setTrades(jobResult.data?.trades ?? []);
      setStatus(jobResult.data?.status ?? "draft");
      setSelectedMaterials((chosenResult.data ?? []).map((row) => row.material_id));
      setSavedMaterials((chosenResult.data ?? []).map((row) => row.material_id));
      setLoading(false);
    })();
    return () => { active = false; };
  }, [jobId]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loadFailed) return;
    setError("");
    setSaving(true);
    const form = new FormData(event.currentTarget);
    const title = String(form.get("title") ?? "").trim();
    const description = String(form.get("description") ?? "").trim();
    const yearText = String(form.get("year") ?? "").trim();
    if (!title) { setError("Enter a job title."); setSaving(false); return; }
    if (description.length > 1000) { setError("Description must be 1,000 characters or fewer."); setSaving(false); return; }
    if (photos.length + files.length > 10) { setError("A job can have up to 10 photos."); setSaving(false); return; }
    if (!photos.length && !files.length) { setError("Add at least one job photo."); setSaving(false); return; }
    if (files.some((file) => !["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024)) {
      setError("Each photo must be JPG, PNG or WebP and no larger than 5 MB."); setSaving(false); return;
    }

    const supabase = createClient();
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError || !auth.user) { setError(authError?.message ?? "Please log in again."); setSaving(false); return; }
    const jobValues = {
      contractor_id: auth.user.id,
      slug: slugify(title) || `job-${Date.now()}`,
      title,
      location: String(form.get("location") ?? "").trim() || null,
      city: String(form.get("city") ?? "").trim() || null,
      year: yearText ? Number(yearText) : null,
      trades,
      description,
      status,
    };
    let jobRow = job;
    let chosenCoverPhotoId = coverPhotoId;
    const uploaded: string[] = [];
    let contentCommitted = false;
    let detailsCommitted = false;
    try {
      if (jobRow) {
        const { data, error: updateError } = await supabase.from("past_jobs").update(jobValues).eq("id", jobRow.id).select("*").single();
        if (updateError) throw updateError;
        jobRow = data;
        detailsCommitted = true;
        setJob(data);
      } else {
        const { data, error: insertError } = await supabase.from("past_jobs").insert(jobValues).select("*").single();
        if (insertError) {
          if (insertError.code === "23505") throw new Error("A job with this title already exists. Choose a different title.");
          throw insertError;
        }
        jobRow = data;
      }

      const photoRows: { job_id: string; storage_path: string; position: number }[] = [];
      let addedPhotos: PastJobPhoto[] = [];
      for (const [index, file] of files.entries()) {
        const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
        const path = `${auth.user.id}/jobs/${jobRow.id}/${crypto.randomUUID()}.${ext}`;
        const { error: uploadError } = await supabase.storage.from("contractor-assets").upload(path, file, { contentType: file.type });
        if (uploadError) throw uploadError;
        uploaded.push(path);
        photoRows.push({ job_id: jobRow.id, storage_path: path, position: photos.length + index });
      }
      if (photoRows.length) {
        const { data: insertedPhotos, error: photosError } = await supabase.from("past_job_photos").insert(photoRows).select("*");
        if (photosError) throw photosError;
        addedPhotos = insertedPhotos ?? [];
        if (!chosenCoverPhotoId && insertedPhotos?.[0]) {
          setCoverPhotoId(insertedPhotos[0].id);
          chosenCoverPhotoId = insertedPhotos[0].id;
        }
      }
      if (chosenCoverPhotoId && chosenCoverPhotoId !== jobRow.cover_photo_id) {
        const { error: coverError } = await supabase.from("past_jobs").update({ cover_photo_id: chosenCoverPhotoId }).eq("id", jobRow.id);
        if (coverError) throw coverError;
      }
      if (job) {
        contentCommitted = true;
        setJob({ ...jobRow, cover_photo_id: chosenCoverPhotoId });
        setPhotos((current) => [...current, ...addedPhotos]);
        setFiles([]);
      }
      const jobIdToSave = jobRow.id;
      await syncMaterialSelections(savedMaterials, selectedMaterials, async (ids) => {
        const { error: materialError } = await supabase.from("past_job_materials").upsert(
          ids.map((material_id) => ({ job_id: jobIdToSave, material_id })),
          { onConflict: "job_id,material_id", ignoreDuplicates: true },
        );
        if (materialError) throw new Error(materialError.message);
      }, async (ids) => {
        const { error: materialError } = await supabase.from("past_job_materials").delete()
          .eq("job_id", jobIdToSave).in("material_id", ids);
        if (materialError) throw new Error(materialError.message);
      });
      setSavedMaterials(selectedMaterials);
      router.replace("/jobs");
      router.refresh();
    } catch (cause) {
      if (uploaded.length && !contentCommitted) {
        if (jobRow) {
          const { error: recordsError } = await supabase.from("past_job_photos").delete().in("storage_path", uploaded);
          if (recordsError) console.error("Could not clean up uploaded job photo records", recordsError);
        }
        const { error: cleanupError } = await supabase.storage.from("contractor-assets").remove(uploaded);
        if (cleanupError) console.error("Could not clean up uploaded job photos", cleanupError);
      }
      if (!job && jobRow) {
        const { error: cleanupError } = await supabase.from("past_jobs").delete().eq("id", jobRow.id);
        if (cleanupError) console.error("Could not clean up an incomplete job", cleanupError);
      }
      const details = cause instanceof Error ? cause.message : "Please try again.";
      setError(detailsCommitted ? `Job details saved, but photos or material selections could not be fully saved: ${details}` : `Could not save this job: ${details}`);
    } finally { setSaving(false); }
  }

  async function removePhoto(photo: PastJobPhoto) {
    const supabase = createClient();
    const { error: deleteError } = await supabase.from("past_job_photos").delete().eq("id", photo.id);
    if (deleteError) { setError(deleteError.message); return; }
    const remaining = photos.filter((item) => item.id !== photo.id);
    setPhotos(remaining);
    if (coverPhotoId === photo.id) setCoverPhotoId(remaining[0]?.id ?? null);
    const { error: storageError } = await supabase.storage.from("contractor-assets").remove([photo.storage_path]);
    if (storageError) { setError(`Photo record deleted, but its file could not be removed: ${storageError.message}`); return; }
  }

  return <ContractorShell title={jobId ? "Edit job" : "Add a job"}>
    <div className="page-heading"><div><p className="eyebrow">YOUR EXPERIENCE, MADE VISIBLE</p><h1>{jobId ? "Edit past job" : "Add a past job"}</h1><p>Draft jobs stay private until you publish them.</p></div></div>
    {error && <p className="form-error" role="alert">{error}</p>}
    {loading ? <div className="loading-screen">Loading job…</div> : jobId && !job ? <div className="empty-state">This job was not found or you do not have access to it.</div> : <form className="form-card" onSubmit={save}>
      <div className="field-grid">
        <label className="field"><span>Job title *</span><input name="title" defaultValue={job?.title ?? ""} required maxLength={150} /></label>
        <label className="field"><span>Location</span><input name="location" defaultValue={job?.location ?? ""} placeholder="DHA Phase 2" /></label>
        <label className="field"><span>City</span><input name="city" defaultValue={job?.city ?? ""} /></label>
        <label className="field"><span>Year</span><input name="year" type="number" min="1900" max="2200" defaultValue={job?.year ?? ""} /></label>
        <label className="field field-full"><span>Description · up to 1,000 characters</span><textarea name="description" rows={4} maxLength={1000} defaultValue={job?.description ?? ""} /></label>
      </div>
      <ChoiceGroup label="Trades used" options={CONTRACTOR_TRADES} selected={trades as (typeof CONTRACTOR_TRADES)[number][]} onChange={setTrades} />
      <ChoiceGroup label="Materials used" options={materials.map((material) => `${material.name} · ${material.category}`)} selected={materials.filter((material) => selectedMaterials.includes(material.id)).map((material) => `${material.name} · ${material.category}`)} onChange={(labels) => setSelectedMaterials(materials.filter((material) => labels.includes(`${material.name} · ${material.category}`)).map((material) => material.id))} />
      <label className="field"><span>Photos · JPG, PNG or WebP, up to 5 MB each (1–10 total)</span><input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(event) => setFiles(Array.from(event.target.files ?? []))} /></label>
      {photos.length > 0 && <div className="job-photo-grid">{photos.map((photo) => <div key={photo.id}><Image src={getContractorImageUrl(photo.storage_path) ?? ""} width={120} height={90} unoptimized alt="" />{coverPhotoId === photo.id ? <small>Cover photo</small> : <button className="small-link" type="button" onClick={() => setCoverPhotoId(photo.id)}>Make cover</button>}<button className="small-link danger-link" type="button" onClick={() => void removePhoto(photo)}>Remove</button></div>)}</div>}
      <label className="field"><span>Visibility</span><select value={status} onChange={(event) => setStatus(event.target.value as "draft" | "published")}><option value="draft">Draft — private</option><option value="published">Published — public</option></select></label>
      <div className="form-actions"><Link className="button button-quiet" href="/jobs">Cancel</Link><button className="button button-dark" type="submit" disabled={saving || loadFailed}>{saving ? "Saving…" : "Save job"}</button></div>
    </form>}
  </ContractorShell>;
}

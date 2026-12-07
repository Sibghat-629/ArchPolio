"use client";

import Link from "next/link";
import { useState } from "react";
import { ContractorShell } from "@/components/contractor-shell";
import { pageRange, pageRecords, useWorkspacePage, WorkspacePagination } from "@/components/workspace-pagination";
import type { PastJob } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/client";

type JobSummary = Pick<PastJob, "id" | "title" | "location" | "city" | "year" | "status">;

async function loadJobs(supabase: ReturnType<typeof createClient>, userId: string, page: number) {
  const { data, error } = await supabase.from("past_jobs").select("id, title, location, city, year, status").eq("contractor_id", userId).order("created_at", { ascending: false }).order("id", { ascending: false }).range(...pageRange(page));
  if (error) throw new Error(error.message);
  return { ...pageRecords<JobSummary>(data ?? []), meta: null };
}

export default function JobsPage() {
  const { result, error, setError, loading, page, previous, next, refresh } = useWorkspacePage(loadJobs);
  const [deleting, setDeleting] = useState("");
  const jobs = result?.items ?? [];

  async function remove(job: JobSummary) {
    if (!window.confirm(`Delete "${job.title}" and its photos?`)) return;
    setDeleting(job.id);
    setError("");
    const supabase = createClient();
    const { data: photos, error: photoError } = await supabase.from("past_job_photos").select("storage_path").eq("job_id", job.id);
    if (photoError) { setError(photoError.message); setDeleting(""); return; }
    const paths = (photos ?? []).map((photo) => photo.storage_path);
    if (paths.length) {
      const { error: storageError } = await supabase.storage.from("contractor-assets").remove(paths);
      if (storageError) { setError(storageError.message); setDeleting(""); return; }
    }
    const { error: deleteError } = await supabase.from("past_jobs").delete().eq("id", job.id);
    setDeleting("");
    if (deleteError) { setError(deleteError.message); return; }
    refresh();
  }

  return <ContractorShell title="Past jobs">
    <div className="page-heading"><div><p className="eyebrow">PROOF OF YOUR CRAFT</p><h1>Past jobs</h1><p>Published jobs appear on your public contractor profile.</p></div><Link className="button button-dark" href="/jobs/new">Add job&nbsp; +</Link></div>
    {error && <p className="form-error" role="alert">{error}</p>}
    {loading ? <div className="loading-screen" role="status">Loading your jobs…</div> : !result ? <button className="button button-quiet" type="button" onClick={refresh}>Try again</button> : jobs.length === 0 ? <div className="empty-state">Your portfolio is ready for its first job.<br /><Link href="/jobs/new">Add your first job →</Link></div> : <section className="panel"><div className="list">{jobs.map((job) => <div className="list-row workspace-record-row" key={job.id}><div><strong>{job.title}</strong><small>{job.location ?? job.city ?? "Location not added"}{job.year ? ` · ${job.year}` : ""}</small></div><span className={`status-pill ${job.status === "draft" ? "status-draft" : ""}`}>{job.status}</span><div className="project-card-actions"><Link className="small-link" href={`/jobs/${job.id}`}>Edit</Link><button className="small-link danger-link" type="button" disabled={!!deleting} onClick={() => void remove(job)}>{deleting === job.id ? "Deleting…" : "Delete"}</button></div></div>)}</div></section>}
    <WorkspacePagination page={page} hasMore={result?.hasMore ?? false} loading={loading || !!deleting} previous={previous} next={next} />
  </ContractorShell>;
}

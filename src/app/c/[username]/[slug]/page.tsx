import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { CopyLinkButton } from "@/components/copy-link-button";
import { createClient } from "@/lib/supabase/server";
import type { PastJobPhoto } from "@/lib/database.types";
import { getContractorImageUrl, isSupabaseConfigured } from "@/lib/utils";

type Props = PageProps<"/c/[username]/[slug]">;

const loadJob = cache(async (username: string, slug: string) => {
  const supabase = await createClient();
  const { data: contractor, error: contractorError } = await supabase.from("contractors").select("id, username, full_name, business_name, phone, whatsapp").eq("username", username).maybeSingle();
  if (contractorError) throw new Error(`Could not load contractor: ${contractorError.message}`);
  if (!contractor) return null;
  const { data: job, error: jobError } = await supabase.from("past_jobs").select("*").eq("contractor_id", contractor.id).eq("slug", slug).eq("status", "published").maybeSingle();
  if (jobError) throw new Error(`Could not load job: ${jobError.message}`);
  return job ? { contractor, job } : null;
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { username, slug } = await params;
  if (!isSupabaseConfigured()) return { title: "Contractor project" };
  const result = await loadJob(username, slug);
  return { title: result?.job.title ?? "Job not found", description: result?.job.description ?? "" };
}

export default async function ContractorJobPage({ params }: Props) {
  const { username, slug } = await params;
  if (!isSupabaseConfigured()) return <main className="not-found-box"><h1>Project unavailable</h1></main>;
  const result = await loadJob(username, slug);
  if (!result) notFound();
  const { contractor, job } = result;
  const supabase = await createClient();
  const [photosResult, materialsResult] = await Promise.all([
    supabase.from("past_job_photos").select("*").eq("job_id", job.id).order("position"),
    supabase.from("past_job_materials").select("material_id").eq("job_id", job.id),
  ]);
  const issue = photosResult.error ?? materialsResult.error;
  if (issue) throw new Error(`Could not load job details: ${issue.message}`);
  const photoRows = (photosResult.data ?? []) as PastJobPhoto[];
  const materialIds = (materialsResult.data ?? []).map((row) => row.material_id);
  const { data: materials, error: materialError } = materialIds.length
    ? await supabase.from("contractor_public_materials").select("id, name").in("id", materialIds)
    : { data: [], error: null };
  if (materialError) throw new Error(`Could not load job materials: ${materialError.message}`);
  const phone = (contractor.whatsapp || contractor.phone).replace(/\D/g, "");

  return <main className="public-page contractor-public">
    <header className="public-header"><Link href="/" className="wordmark"><span className="brand-mark">A</span><span>archfolio</span></Link><div className="public-header-tools"><span className="eyebrow">PAST JOB</span><CopyLinkButton /></div></header>
    <div className="public-main">
      <Link className="small-link" href={`/c/${contractor.username}`}>← {contractor.full_name}’s profile</Link>
      <div className="page-heading"><div><p className="eyebrow">{[job.location, job.city, job.year].filter(Boolean).join(" · ") || "COMPLETED WORK"}</p><h1>{job.title}</h1><p>By {contractor.business_name || contractor.full_name}</p></div><div className="public-actions"><a className="button button-dark" href={`https://wa.me/${phone}`} target="_blank" rel="noreferrer">WhatsApp ↗</a><a className="button button-quiet" href={`tel:${contractor.phone}`}>Call ↗</a></div></div>
      {job.description && <p className="public-bio">{job.description}</p>}
      {job.trades.length > 0 && <div className="public-tags">{job.trades.map((trade: string) => <span key={trade}>{trade}</span>)}</div>}
      <div className="contractor-gallery">{photoRows.map((photo) => <Image key={photo.id} src={getContractorImageUrl(photo.storage_path) ?? ""} width={1200} height={800} unoptimized alt={job.title} />)}</div>
      {(materials ?? []).length > 0 && <section><div className="public-section-head"><h2>Materials used</h2></div><div className="public-tags">{(materials ?? []).map((material) => <span key={material.id}>{material.name}</span>)}</div></section>}
    </div>
  </main>;
}

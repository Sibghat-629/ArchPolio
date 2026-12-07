import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { CopyLinkButton } from "@/components/copy-link-button";
import { createClient } from "@/lib/supabase/server";
import type { PastJob, PastJobPhoto } from "@/lib/database.types";
import { getContractorImageUrl, isSupabaseConfigured } from "@/lib/utils";

type Props = PageProps<"/c/[username]">;

const loadContractor = cache(async (username: string) => {
  const supabase = await createClient();
  const { data, error } = await supabase.from("contractors").select("*").eq("username", username).maybeSingle();
  if (error) throw new Error(`Could not load this contractor profile: ${error.message}`);
  return data;
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { username } = await params;
  if (!isSupabaseConfigured()) return { title: "Contractor profile" };
  const data = await loadContractor(username);
  if (!data) return { title: "Contractor not found" };
  const image = getContractorImageUrl(data.photo_path);
  return {
    title: data.business_name ? `${data.full_name} · ${data.business_name}` : data.full_name,
    description: data.bio,
    openGraph: { title: data.full_name, description: data.bio, type: "profile", ...(image ? { images: [{ url: image }] } : {}) },
  };
}

export default async function ContractorPublicPage({ params }: Props) {
  const { username } = await params;
  if (!isSupabaseConfigured()) return <main className="not-found-box"><h1>Profile unavailable</h1><p>This profile is not connected yet.</p></main>;
  const profile = await loadContractor(username);
  if (!profile) notFound();
  const supabase = await createClient();

  const { data: jobs, error: jobsError } = await supabase.from("past_jobs").select("*").eq("contractor_id", profile.id).eq("status", "published").order("created_at", { ascending: false });
  if (jobsError) throw new Error(`Could not load published jobs: ${jobsError.message}`);
  const jobRows = (jobs ?? []) as PastJob[];
  const jobIds = jobRows.map((job) => job.id);
  const [photoResult, jobMaterialResult, profileMaterialResult] = await Promise.all([
    jobIds.length ? supabase.from("past_job_photos").select("*").in("job_id", jobIds).order("position") : Promise.resolve({ data: [] as PastJobPhoto[], error: null }),
    jobIds.length ? supabase.from("past_job_materials").select("job_id, material_id").in("job_id", jobIds) : Promise.resolve({ data: [], error: null }),
    supabase.from("contractor_materials").select("material_id").eq("contractor_id", profile.id),
  ]);
  const readError = photoResult.error ?? jobMaterialResult.error ?? profileMaterialResult.error;
  if (readError) throw new Error(`Could not load portfolio details: ${readError.message}`);
  const materialIds = [...new Set([...(profileMaterialResult.data ?? []).map((row) => row.material_id), ...(jobMaterialResult.data ?? []).map((row) => row.material_id)])];
  const { data: materials, error: materialsError } = materialIds.length
    ? await supabase.from("contractor_public_materials").select("id, name").in("id", materialIds)
    : { data: [], error: null };
  if (materialsError) throw new Error(`Could not load contractor skills: ${materialsError.message}`);
  const materialNames = new Map((materials ?? []).map((material) => [material.id, material.name]));
  const jobCounts = new Map<string, number>();
  for (const row of jobMaterialResult.data ?? []) jobCounts.set(row.material_id, (jobCounts.get(row.material_id) ?? 0) + 1);
  const skills = materialIds.map((id) => ({ id, name: materialNames.get(id) ?? "Material", count: jobCounts.get(id) ?? 0 })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  const phone = (profile.whatsapp || profile.phone).replace(/\D/g, "");
  const image = getContractorImageUrl(profile.photo_path);

  return <main className="public-page contractor-public">
    <header className="public-header"><Link href="/" className="wordmark"><span className="brand-mark">A</span><span>archfolio</span></Link><div className="public-header-tools"><span className="eyebrow">CONTRACTOR PROFILE</span><CopyLinkButton /></div></header>
    <div className="public-main">
      <section className="public-profile">
        {image ? <Image className="public-avatar" src={image} width={106} height={106} unoptimized alt={`${profile.full_name} profile`} /> : <span className="public-avatar" aria-hidden="true" />}
        <div><h1>{profile.full_name}</h1>{profile.business_name && <p className="firm">{profile.business_name}</p>}<div className="public-meta"><span>⌖ {profile.city}</span>{profile.years_experience !== null && <span>{profile.years_experience} years’ experience</span>}{profile.team_size !== null && <span>Team of {profile.team_size}</span>}</div></div>
        <div className="public-actions">{phone && <><a className="button button-dark" href={`https://wa.me/${phone}`} target="_blank" rel="noreferrer">WhatsApp ↗</a><a className="button button-quiet" href={`tel:${profile.phone}`}>Call ↗</a></>}</div>
      </section>
      {profile.bio && <p className="public-bio">{profile.bio}</p>}
      {profile.areas_served.length > 0 && <div className="public-tags">{profile.areas_served.map((area) => <span key={area}>{area}</span>)}</div>}
      <div className="public-tags">{[...profile.trades, ...profile.construction_types, ...profile.styles].map((skill) => <span key={skill}>{skill}</span>)}</div>
      <nav className="public-socials" aria-label="Social links">{profile.instagram_url && <a href={profile.instagram_url} target="_blank" rel="noreferrer">Instagram ↗</a>}{profile.facebook_url && <a href={profile.facebook_url} target="_blank" rel="noreferrer">Facebook ↗</a>}{profile.tiktok_url && <a href={profile.tiktok_url} target="_blank" rel="noreferrer">TikTok ↗</a>}{profile.website_url && <a href={profile.website_url} target="_blank" rel="noreferrer">Website ↗</a>}</nav>
      {skills.length > 0 && <section className="contractor-skills"><div className="public-section-head"><h2>Materials & skills</h2><span>Counts are from this contractor’s own portfolio</span></div><div className="public-tags">{skills.map((skill) => <span key={skill.id}>{skill.name} · {skill.count ? `${skill.count} ${skill.count === 1 ? "job" : "jobs"}` : "listed"}</span>)}</div></section>}
      <section><div className="public-section-head"><h2>Past jobs</h2><span>{jobRows.length} {jobRows.length === 1 ? "job" : "jobs"}</span></div>
        {jobRows.length ? <div className="public-project-grid">{jobRows.map((job) => {
          const photos = ((photoResult.data ?? []) as PastJobPhoto[]).filter((photo) => photo.job_id === job.id);
          const cover = photos.find((photo) => photo.id === job.cover_photo_id) ?? photos[0];
          const coverUrl = getContractorImageUrl(cover?.storage_path ?? null);
          return <Link className="public-project-card" href={`/c/${profile.username}/${job.slug}`} key={job.id}><div className="public-project-cover">{coverUrl && <Image src={coverUrl} alt="" fill sizes="(max-width: 700px) 100vw, 50vw" unoptimized />}</div><div className="public-project-copy"><h3>{job.title}</h3><p>{job.location ?? job.city ?? "Completed work"}{job.year ? ` · ${job.year}` : ""}</p></div></Link>;
        })}</div> : <div className="empty-state">Published jobs will appear here.</div>}
      </section>
    </div>
  </main>;
}

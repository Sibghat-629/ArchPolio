import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { Project, ProjectPhoto } from "@/lib/database.types";
import { getPublicImageUrl, isSupabaseConfigured } from "@/lib/utils";
import { CopyLinkButton } from "@/components/copy-link-button";

type ProfilePageProps = { params: Promise<{ username: string }> };

const loadArchitect = cache(async (username: string) => {
  const supabase = await createClient();
  const { data, error } = await supabase.from("architects").select("*").eq("username", username).maybeSingle();
  if (error) throw new Error(`Could not load this portfolio: ${error.message}`);
  return data;
});

export async function generateMetadata({ params }: ProfilePageProps): Promise<Metadata> {
  const { username } = await params;
  if (!isSupabaseConfigured()) {
    return { title: "Architect portfolio", description: "An architect portfolio on Archfolio." };
  }
  const data = await loadArchitect(username);
  if (!data) return { title: "Portfolio not found" };
  const image = getPublicImageUrl(data.photo_path);
  return {
    title: data.firm_name ? `${data.full_name} · ${data.firm_name}` : data.full_name,
    description: data.bio,
    openGraph: {
      title: data.full_name,
      description: data.bio,
      type: "profile",
      ...(image ? { images: [{ url: image }] } : {}),
    },
    twitter: { card: image ? "summary_large_image" : "summary", title: data.full_name, description: data.bio, ...(image ? { images: [image] } : {}) },
  };
}

export default async function PublicProfilePage({ params }: ProfilePageProps) {
  const { username } = await params;
  if (!isSupabaseConfigured()) {
    return <main className="not-found-box"><h1>Portfolio unavailable</h1><p>This portfolio is not connected yet.</p></main>;
  }
  const profile = await loadArchitect(username);
  if (!profile) notFound();
  const supabase = await createClient();
  const { data: projects, error: projectsError } = await supabase.from("projects").select("*").eq("architect_id", profile.id).eq("status", "published").order("created_at", { ascending: false });
  if (projectsError) throw new Error(`Could not load published projects: ${projectsError.message}`);
  const projectRows = projects ?? [];
  const { data: photos, error: photosError } = projectRows.length
    ? await supabase.from("project_photos").select("*").in("project_id", projectRows.map((project) => project.id)).order("position")
    : { data: [] as ProjectPhoto[], error: null };
  if (photosError) throw new Error(`Could not load project photos: ${photosError.message}`);

  const image = getPublicImageUrl(profile.photo_path);
  const specialties = [...profile.building_types, ...profile.styles];
  const phone = (profile.phone ?? "").replace(/\D/g, "");
  return (
    <main className="public-page">
      <header className="public-header"><Link href="/" className="wordmark"><span className="brand-mark">A</span><span>archfolio</span></Link><div style={{ display: "flex", alignItems: "center", gap: 12 }}><span className="eyebrow" style={{ margin: 0 }}>ARCHITECT PORTFOLIO</span><CopyLinkButton /></div></header>
      <div className="public-main">
        <section className="public-profile">
          {image ? <Image className="public-avatar" src={image} width={106} height={106} unoptimized alt={`${profile.full_name} profile`} /> : <span className="public-avatar" aria-hidden="true" />}
          <div>
            <h1>{profile.full_name}</h1>
            {profile.firm_name && <p className="firm">{profile.firm_name}</p>}
            <div className="public-meta"><span>⌖ {profile.city}</span>{profile.registration_no && <span>Registered architect</span>}</div>
          </div>
          <div className="public-actions">
            {phone && <a className="button button-dark" href={`https://wa.me/${phone}`} target="_blank" rel="noreferrer">WhatsApp ↗</a>}
            <a className="button button-quiet" href={`mailto:${profile.contact_email}`}>Email ↗</a>
          </div>
        </section>
        <p className="public-bio">{profile.bio}</p>
        {specialties.length > 0 && <div className="public-tags">{specialties.map((item) => <span key={item}>{item}</span>)}</div>}
        {profile.typical_size && <div className="public-meta"><span>Typical project size · {profile.typical_size}</span></div>}
        {profile.software.length > 0 && <div className="public-meta"><span>Software · {profile.software.join(", ")}</span></div>}
        <nav className="public-socials" aria-label="Social links">
          {profile.instagram_url && <a href={profile.instagram_url} target="_blank" rel="noreferrer">Instagram ↗</a>}
          {profile.behance_url && <a href={profile.behance_url} target="_blank" rel="noreferrer">Behance ↗</a>}
          {profile.linkedin_url && <a href={profile.linkedin_url} target="_blank" rel="noreferrer">LinkedIn ↗</a>}
          {profile.website_url && <a href={profile.website_url} target="_blank" rel="noreferrer">Website ↗</a>}
        </nav>
        <section>
          <div className="public-section-head"><h2>Selected work</h2><span>{projectRows.length} {projectRows.length === 1 ? "project" : "projects"}</span></div>
          {projectRows.length ? <div className="public-project-grid">
            {(projectRows as Project[]).map((project) => {
              const projectPhotos = (photos ?? []).filter((photo) => photo.project_id === project.id);
              const cover = projectPhotos.find((photo) => photo.id === project.cover_photo_id) ?? projectPhotos[0];
              const coverUrl = getPublicImageUrl(cover?.storage_path ?? null);
              return <Link className="public-project-card" href={`/a/${profile.username}/${project.slug}`} key={project.id}>
                <div className="public-project-cover">{coverUrl && <Image src={coverUrl} alt="" fill sizes="(max-width: 700px) 100vw, 50vw" unoptimized />}</div>
                <div className="public-project-copy"><h3>{project.title}</h3><p>{project.building_type}{project.city ? ` · ${project.city}` : ""}</p></div>
              </Link>;
            })}
          </div> : <div className="empty-state">Projects will appear here once they’re ready to share.</div>}
        </section>
      </div>
    </main>
  );
}

import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { CopyLinkButton } from "@/components/copy-link-button";
import { createClient } from "@/lib/supabase/server";
import type { ProjectPhoto } from "@/lib/database.types";
import { getPublicImageUrl, isSupabaseConfigured } from "@/lib/utils";

type ProjectPageProps = { params: Promise<{ username: string; slug: string }> };

const loadPublicProject = cache(async (username: string, slug: string) => {
  const supabase = await createClient();
  const { data: profile, error: profileError } = await supabase.from("architects").select("*").eq("username", username).maybeSingle();
  if (profileError) throw new Error(`Could not load architect profile: ${profileError.message}`);
  if (!profile) return null;
  const { data: project, error: projectError } = await supabase.from("projects").select("*").eq("architect_id", profile.id).eq("slug", slug).eq("status", "published").maybeSingle();
  if (projectError) throw new Error(`Could not load this project: ${projectError.message}`);
  if (!project) return null;
  const { data: photos, error: photosError } = await supabase.from("project_photos").select("*").eq("project_id", project.id).order("position");
  if (photosError) throw new Error(`Could not load project photos: ${photosError.message}`);
  return { profile, project, photos: (photos ?? []) as ProjectPhoto[] };
});

export async function generateMetadata({ params }: ProjectPageProps): Promise<Metadata> {
  const { username, slug } = await params;
  if (!isSupabaseConfigured()) return { title: "Architect project" };
  const result = await loadPublicProject(username, slug);
  if (!result) return { title: "Project not found" };
  const cover = result.photos.find((photo) => photo.id === result.project.cover_photo_id) ?? result.photos[0];
  const image = getPublicImageUrl(cover?.storage_path ?? null);
  const description = result.project.description || `${result.project.building_type} project by ${result.profile.full_name}.`;
  return {
    title: `${result.project.title} · ${result.profile.full_name}`,
    description,
    openGraph: { title: result.project.title, description, type: "article", ...(image ? { images: [{ url: image }] } : {}) },
    twitter: { card: image ? "summary_large_image" : "summary", title: result.project.title, description, ...(image ? { images: [image] } : {}) },
  };
}

export default async function PublicProjectPage({ params }: ProjectPageProps) {
  const { username, slug } = await params;
  if (!isSupabaseConfigured()) {
    return <main className="not-found-box"><h1>Project unavailable</h1><p>This portfolio is not connected yet.</p></main>;
  }
  const result = await loadPublicProject(username, slug);
  if (!result) notFound();
  const { profile, project, photos } = result;
  const phone = (profile.phone ?? "").replace(/\D/g, "");
  return (
    <main className="public-page">
      <header className="public-header"><Link href={`/a/${profile.username}`} className="wordmark"><span className="brand-mark">A</span><span>{profile.full_name}</span></Link><CopyLinkButton /></header>
      <div className="public-main">
        <p className="eyebrow"><Link href={`/a/${profile.username}`}>← {profile.full_name}</Link>&nbsp; / &nbsp;PROJECT</p>
        <div className="public-section-head"><div><h1 style={{ margin: 0, font: "400 clamp(32px,5vw,47px) var(--serif)", letterSpacing: "-.04em" }}>{project.title}</h1><p className="public-meta">{project.building_type}{project.city ? ` · ${project.city}` : ""}{project.year_completed ? ` · ${project.year_completed}` : ""}</p></div></div>
        {photos.length > 0 && <div className="public-gallery">
          {[...photos].sort((a, b) => a.id === project.cover_photo_id ? -1 : b.id === project.cover_photo_id ? 1 : a.position - b.position).map((photo, index) => {
            const url = getPublicImageUrl(photo.storage_path);
            return <div className="public-gallery-image" key={photo.id}>{url && <Image src={url} alt={`${project.title} project photo`} fill sizes={index === 0 ? "100vw" : "(max-width: 700px) 50vw, 50vw"} loading={index === 0 ? "eager" : "lazy"} unoptimized />}</div>;
          })}
        </div>}
        <section className="public-detail-copy">
          <div className="public-detail-data"><span>{project.building_type}</span>{project.city && <span>{project.city}</span>}{project.year_completed && <span>Completed {project.year_completed}</span>}{project.covered_area_sqft && <span>{Number(project.covered_area_sqft).toLocaleString()} sq ft</span>}</div>
          {project.description && <><h2>About the project</h2><p>{project.description}</p></>}
          {project.styles.length > 0 && <><h2>Design approach</h2><div className="public-tags">{project.styles.map((style) => <span key={style}>{style}</span>)}</div></>}
          {project.materials.length > 0 && <><h2>Materials</h2><div className="public-tags">{project.materials.map((material) => <span key={material}>{material}</span>)}</div></>}
          <p>Designed by <Link href={`/a/${profile.username}`}>{profile.full_name}</Link>{profile.firm_name ? ` · ${profile.firm_name}` : ""}</p>
          <div className="public-actions">{phone && <a className="button button-dark" href={`https://wa.me/${phone}`} target="_blank" rel="noreferrer">Discuss a project ↗</a>}<a className="button button-quiet" href={`mailto:${profile.contact_email}`}>Get in touch ↗</a></div>
        </section>
      </div>
    </main>
  );
}

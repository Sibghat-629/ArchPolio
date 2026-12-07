"use client";

import Link from "next/link";
import Image from "next/image";
import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ChoiceGroup } from "@/components/choice-group";
import { DashboardShell } from "@/components/dashboard-shell";
import type { Architect } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/client";
import { BUILDING_TYPES, DESIGN_STYLES, SOFTWARE, getPublicImageUrl, isSupabaseConfigured, isValidWebUrl } from "@/lib/utils";

type ProfileForm = Omit<Architect, "id" | "created_at" | "updated_at">;

export default function EditProfilePage() {
  const router = useRouter();
  const [profile, setProfile] = useState<Architect | null>(null);
  const [buildingTypes, setBuildingTypes] = useState<string[]>([]);
  const [styles, setStyles] = useState<string[]>([]);
  const [software, setSoftware] = useState<string[]>([]);
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const supabase = createClient();
    let active = true;
    void (async () => {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth.user) { if (active) { setError(authError?.message ?? "Please log in again."); setLoading(false); } return; }
      const { data, error: profileError } = await supabase.from("architects").select("*").eq("id", auth.user.id).maybeSingle();
      if (!active) return;
      if (profileError) setError(profileError.message);
      setProfile(data);
      setBuildingTypes(data?.building_types ?? []);
      setStyles(data?.styles ?? []);
      setSoftware(data?.software ?? []);
      setLoading(false);
    })();
    return () => { active = false; };
  }, []);

  useEffect(() => () => {
    if (photoPreview) URL.revokeObjectURL(photoPreview);
  }, [photoPreview]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile) return;
    setError("");
    setSuccess("");
    setSaving(true);
    const form = new FormData(event.currentTarget);
    const values = Object.fromEntries(form.entries());
    const fullName = String(values.full_name ?? "").trim();
    const city = String(values.city ?? "").trim();
    const bio = String(values.bio ?? "").trim();
    if (!fullName || !city || !bio) {
      setError("Full name, city, and bio are required.");
      setSaving(false);
      return;
    }
    const email = String(values.contact_email ?? "").trim();
    const optionalUrls = ["instagram_url", "behance_url", "linkedin_url", "website_url"] as const;
    const badUrl = optionalUrls.find((field) => !isValidWebUrl(String(values[field] ?? "")));
    if (badUrl) { setError("Enter a complete web address beginning with https:// for each social link."); setSaving(false); return; }
    if (bio.length > 500) { setError("Your bio must be 500 characters or fewer."); setSaving(false); return; }
    const supabase = createClient();
    let uploadedPath: string | null = null;
    let profileSaved = false;
    try {
      let photoPath = profile.photo_path;
      if (photo) {
        if (!["image/jpeg", "image/png"].includes(photo.type) || photo.size > 2 * 1024 * 1024) {
          throw new Error("Profile photos must be a JPG or PNG file no larger than 2 MB.");
        }
        const { data: auth, error: authError } = await supabase.auth.getUser();
        if (authError || !auth.user) throw authError ?? new Error("Please log in again.");
        const ext = photo.type === "image/png" ? "png" : "jpg";
        const path = `${auth.user.id}/profile-${crypto.randomUUID()}.${ext}`;
        const { error: uploadError } = await supabase.storage.from("architect-assets").upload(path, photo, { upsert: false, contentType: photo.type });
        if (uploadError) throw uploadError;
        uploadedPath = path;
        photoPath = path;
      }
      const update: Partial<ProfileForm> = {
        full_name: fullName,
        firm_name: String(values.firm_name ?? "").trim() || null,
        city,
        bio,
        registration_no: String(values.registration_no ?? "").trim() || null,
        building_types: buildingTypes,
        typical_size: String(values.typical_size ?? "").trim() || null,
        styles,
        software,
        phone: String(values.phone ?? "").trim() || null,
        contact_email: email,
        instagram_url: String(values.instagram_url ?? "").trim() || null,
        behance_url: String(values.behance_url ?? "").trim() || null,
        linkedin_url: String(values.linkedin_url ?? "").trim() || null,
        website_url: String(values.website_url ?? "").trim() || null,
        photo_path: photoPath,
      };
      const { error: updateError } = await supabase.from("architects").update(update).eq("id", profile.id);
      if (updateError) throw updateError;
      profileSaved = true;
      if (profile.photo_path && profile.photo_path !== photoPath) {
        const { error: oldPhotoError } = await supabase.storage.from("architect-assets").remove([profile.photo_path]);
        if (oldPhotoError) {
          console.error("Could not remove the replaced profile photo", oldPhotoError);
          setError(`Profile saved, but the previous photo could not be removed: ${oldPhotoError.message}`);
        }
      }
      setProfile({ ...profile, ...update });
      setPhoto(null);
      setPhotoPreview(null);
      setSuccess("Profile saved.");
      router.refresh();
    } catch (cause) {
      if (uploadedPath && !profileSaved) {
        const { error: cleanupError } = await supabase.storage.from("architect-assets").remove([uploadedPath]);
        if (cleanupError) console.error("Could not clean up an uncommitted profile photo", cleanupError);
      }
      setError(cause instanceof Error ? cause.message : "We couldn’t save your profile. Please try again.");
    } finally { setSaving(false); }
  }

  const photoUrl = photoPreview ?? getPublicImageUrl(profile?.photo_path ?? null);
  return (
    <DashboardShell title="My profile" profile={profile}>
      <div className="page-heading"><div><p className="eyebrow">THE PERSON BEHIND THE WORK</p><h1>Your profile</h1><p>Give clients a feel for who you are and how you work.</p></div>{profile && <Link className="button button-quiet" href={`/a/${profile.username}`} target="_blank">Preview profile&nbsp; ↗</Link>}</div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {success && <p className="form-success" role="status">{success}</p>}
      {loading ? <div className="loading-screen">Loading your profile…</div> : !profile ? <div className="empty-state">Choose your public username before filling in your profile. <Link href="/onboarding">Set up username →</Link></div> : (
        <form className="form-card" onSubmit={save} onChange={() => setSuccess("")}>
          <section className="form-section"><h2>Your studio</h2><p>The details clients see first.</p>
            <div className="upload-box">
              {photoUrl ? <Image className="upload-preview" src={photoUrl} width={54} height={54} unoptimized alt="Profile photo preview" /> : <span className="upload-preview" aria-hidden="true" />}
              <div><label className="field"><span>Photo or logo · JPG or PNG, up to 2 MB</span><input type="file" accept="image/jpeg,image/png" onChange={(event) => {
                const file = event.target.files?.[0] ?? null;
                setPhoto(file);
                setPhotoPreview(file ? URL.createObjectURL(file) : null);
              }} /></label></div>
            </div>
            <div className="field-grid" style={{ marginTop: 17 }}>
              <label className="field"><span>Full name *</span><input name="full_name" defaultValue={profile.full_name} required /></label>
              <label className="field"><span>Firm name</span><input name="firm_name" defaultValue={profile.firm_name ?? ""} /></label>
              <label className="field"><span>City *</span><input name="city" defaultValue={profile.city} required /></label>
              <label className="field"><span>Registration number</span><input name="registration_no" defaultValue={profile.registration_no ?? ""} /></label>
              <label className="field field-full"><span>Bio * <small>{String((profile.bio ?? "").length)} / 500</small></span><textarea name="bio" defaultValue={profile.bio} maxLength={500} required placeholder="What guides your work? What should clients know about your practice?" /></label>
              <label className="field field-full"><span>Typical project size</span><input name="typical_size" defaultValue={profile.typical_size ?? ""} placeholder="e.g. 5 marla to 1 kanal" /></label>
            </div>
            <ChoiceGroup label="Building types" options={BUILDING_TYPES} selected={buildingTypes} onChange={setBuildingTypes} />
            <ChoiceGroup label="Design styles" options={DESIGN_STYLES} selected={styles} onChange={setStyles} />
            <ChoiceGroup label="Software" options={SOFTWARE} selected={software} onChange={setSoftware} />
          </section>
          <section className="form-section"><h2>Contact details</h2><p>How a future client can get in touch.</p>
            <div className="field-grid">
              <label className="field"><span>Phone or WhatsApp</span><input name="phone" type="tel" defaultValue={profile.phone ?? ""} placeholder="+92 300 0000000" /></label>
              <label className="field"><span>Contact email *</span><input name="contact_email" type="email" defaultValue={profile.contact_email} required /></label>
            </div>
          </section>
          <section className="form-section"><h2>Across the web</h2><p>Share the places where clients can see more of your work.</p>
            <div className="field-grid">
              <label className="field"><span>Instagram URL</span><input name="instagram_url" type="url" defaultValue={profile.instagram_url ?? ""} placeholder="https://instagram.com/yourstudio" /></label>
              <label className="field"><span>Behance URL</span><input name="behance_url" type="url" defaultValue={profile.behance_url ?? ""} placeholder="https://behance.net/yourstudio" /></label>
              <label className="field"><span>LinkedIn URL</span><input name="linkedin_url" type="url" defaultValue={profile.linkedin_url ?? ""} placeholder="https://linkedin.com/in/yourname" /></label>
              <label className="field"><span>Website URL</span><input name="website_url" type="url" defaultValue={profile.website_url ?? ""} placeholder="https://yourstudio.com" /></label>
            </div>
          </section>
          <div className="form-actions"><Link href="/dashboard" className="button button-quiet">Cancel</Link><button className="button button-dark" disabled={saving}>{saving ? "Saving…" : "Save profile"}</button></div>
        </form>
      )}
    </DashboardShell>
  );
}

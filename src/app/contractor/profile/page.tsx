"use client";

import Image from "next/image";
import { FormEvent, useEffect, useState } from "react";
import { ChoiceGroup } from "@/components/choice-group";
import { ContractorShell } from "@/components/contractor-shell";
import type { Contractor, Material } from "@/lib/database.types";
import { syncMaterialSelections } from "@/lib/material-selections";
import { createClient } from "@/lib/supabase/client";
import { CONTRACTOR_STYLES, CONTRACTOR_TRADES, CONSTRUCTION_TYPES, getContractorImageUrl, isSupabaseConfigured, isValidWebUrl } from "@/lib/utils";

export default function ContractorProfilePage() {
  const [profile, setProfile] = useState<Contractor | null>(null);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [selectedMaterials, setSelectedMaterials] = useState<string[]>([]);
  const [savedMaterials, setSavedMaterials] = useState<string[]>([]);
  const [trades, setTrades] = useState<string[]>([]);
  const [constructionTypes, setConstructionTypes] = useState<string[]>([]);
  const [styles, setStyles] = useState<string[]>([]);
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    let active = true;
    void (async () => {
      const supabase = createClient();
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth.user) { setError(authError?.message ?? "Please log in again."); setLoading(false); return; }
      const [profileResult, materialsResult, chosenResult] = await Promise.all([
        supabase.from("contractors").select("*").eq("id", auth.user.id).maybeSingle(),
        supabase.from("materials").select("*").order("category").order("name"),
        supabase.from("contractor_materials").select("material_id").eq("contractor_id", auth.user.id),
      ]);
      if (!active) return;
      const issue = profileResult.error ?? materialsResult.error ?? chosenResult.error;
      if (issue) { setError(issue.message); setLoadFailed(true); }
      setProfile(profileResult.data);
      setMaterials(materialsResult.data ?? []);
      setSelectedMaterials((chosenResult.data ?? []).map((row) => row.material_id));
      setSavedMaterials((chosenResult.data ?? []).map((row) => row.material_id));
      setTrades(profileResult.data?.trades ?? []);
      setConstructionTypes(profileResult.data?.construction_types ?? []);
      setStyles(profileResult.data?.styles ?? []);
      setLoading(false);
    })();
    return () => { active = false; };
  }, []);

  useEffect(() => () => { if (photoPreview) URL.revokeObjectURL(photoPreview); }, [photoPreview]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile || loadFailed) return;
    setError("");
    setSuccess("");
    setSaving(true);
    const form = new FormData(event.currentTarget);
    const values = Object.fromEntries(form.entries());
    const fullName = String(values.full_name ?? "").trim();
    const phone = String(values.phone ?? "").trim();
    const city = String(values.city ?? "").trim();
    const bio = String(values.bio ?? "").trim();
    if (!fullName || !phone || !city) { setError("Full name, phone and city are required."); setSaving(false); return; }
    if (bio.length > 500) { setError("Your bio must be 500 characters or fewer."); setSaving(false); return; }
    const socialFields = ["instagram_url", "facebook_url", "tiktok_url", "website_url"] as const;
    if (socialFields.some((field) => !isValidWebUrl(String(values[field] ?? "")))) { setError("Social links must be complete web addresses starting with https://."); setSaving(false); return; }

    const supabase = createClient();
    let uploadedPath: string | null = null;
    let profileSaved = false;
    try {
      let photoPath = profile.photo_path;
      if (photo) {
        if (!["image/jpeg", "image/png"].includes(photo.type) || photo.size > 2 * 1024 * 1024) throw new Error("Choose a JPG or PNG smaller than 2 MB.");
        const ext = photo.type === "image/png" ? "png" : "jpg";
        uploadedPath = `${profile.id}/profile-${crypto.randomUUID()}.${ext}`;
        const { error: uploadError } = await supabase.storage.from("contractor-assets").upload(uploadedPath, photo, { contentType: photo.type });
        if (uploadError) throw uploadError;
        photoPath = uploadedPath;
      }
      const years = String(values.years_experience ?? "").trim();
      const team = String(values.team_size ?? "").trim();
      const update = {
        full_name: fullName,
        business_name: String(values.business_name ?? "").trim() || null,
        phone,
        whatsapp: String(values.whatsapp ?? "").trim() || phone,
        city,
        areas_served: String(values.areas_served ?? "").split(",").map((item) => item.trim()).filter(Boolean),
        trades,
        construction_types: constructionTypes,
        styles,
        years_experience: years ? Number(years) : null,
        team_size: team ? Number(team) : null,
        bio,
        instagram_url: String(values.instagram_url ?? "").trim() || null,
        facebook_url: String(values.facebook_url ?? "").trim() || null,
        tiktok_url: String(values.tiktok_url ?? "").trim() || null,
        website_url: String(values.website_url ?? "").trim() || null,
        photo_path: photoPath,
      };
      const { error: updateError } = await supabase.from("contractors").update(update).eq("id", profile.id);
      if (updateError) throw new Error(updateError.message);
      profileSaved = true;
      setProfile({ ...profile, ...update });
      setPhoto(null);
      setPhotoPreview(null);
      await syncMaterialSelections(savedMaterials, selectedMaterials, async (ids) => {
        const { error: materialError } = await supabase.from("contractor_materials").upsert(
          ids.map((material_id) => ({ contractor_id: profile.id, material_id })),
          { onConflict: "contractor_id,material_id", ignoreDuplicates: true },
        );
        if (materialError) throw new Error(materialError.message);
      }, async (ids) => {
        const { error: materialError } = await supabase.from("contractor_materials").delete()
          .eq("contractor_id", profile.id).in("material_id", ids);
        if (materialError) throw new Error(materialError.message);
      });
      setSavedMaterials(selectedMaterials);
      setSuccess("Profile and material selections saved.");
    } catch (cause) {
      if (uploadedPath && !profileSaved) {
        const { error: cleanupError } = await supabase.storage.from("contractor-assets").remove([uploadedPath]);
        if (cleanupError) console.error("Could not clean up an uncommitted contractor image", cleanupError);
      }
      const details = cause instanceof Error ? cause.message : "Please try again.";
      setError(profileSaved ? `Profile saved, but material selections could not be fully saved: ${details}` : `Could not save your profile: ${details}`);
    } finally { setSaving(false); }
  }

  const image = photoPreview ?? getContractorImageUrl(profile?.photo_path ?? null);
  return <ContractorShell title="My profile">
    <div className="page-heading"><div><p className="eyebrow">THE PERSON BEHIND THE WORK</p><h1>Contractor profile</h1><p>Your profile is public at /c/{profile?.username}.</p></div></div>
    {error && <p className="form-error" role="alert">{error}</p>}
    {success && <p className="form-success" role="status">{success}</p>}
    {loading ? <div className="loading-screen">Loading your profile…</div> : profile && <form className="form-card" onSubmit={save} onChange={() => setSuccess("")}>
      <section className="form-section"><h2>About your business</h2><p>These details appear on your public profile.</p>
        <div className="upload-box">
          {image ? <Image className="upload-preview" src={image} width={54} height={54} unoptimized alt="Profile image preview" /> : <span className="upload-preview" aria-hidden="true" />}
          <label className="field"><span>Photo or logo · JPG or PNG, up to 2 MB</span><input type="file" accept="image/jpeg,image/png" onChange={(event) => { const file = event.target.files?.[0] ?? null; setPhoto(file); setPhotoPreview(file ? URL.createObjectURL(file) : null); }} /></label>
        </div>
        <div className="field-grid" style={{ marginTop: 16 }}>
          <label className="field"><span>Full name *</span><input name="full_name" defaultValue={profile.full_name} required maxLength={120} /></label>
          <label className="field"><span>Business name</span><input name="business_name" defaultValue={profile.business_name ?? ""} maxLength={150} /></label>
          <label className="field"><span>Phone *</span><input name="phone" type="tel" defaultValue={profile.phone} required /></label>
          <label className="field"><span>WhatsApp</span><input name="whatsapp" type="tel" defaultValue={profile.whatsapp ?? ""} /></label>
          <label className="field"><span>City *</span><input name="city" defaultValue={profile.city} required /></label>
          <label className="field"><span>Areas served · comma separated</span><input name="areas_served" defaultValue={profile.areas_served.join(", ")} placeholder="Bahria Town, DHA" /></label>
          <label className="field"><span>Years of experience</span><input name="years_experience" type="number" min="0" defaultValue={profile.years_experience ?? ""} /></label>
          <label className="field"><span>Team size</span><input name="team_size" type="number" min="0" defaultValue={profile.team_size ?? ""} /></label>
          <label className="field field-full"><span>Bio · up to 500 characters</span><textarea name="bio" maxLength={500} defaultValue={profile.bio} rows={4} /></label>
        </div>
      </section>
      <section className="form-section">
        <ChoiceGroup label="Trades" options={CONTRACTOR_TRADES} selected={trades as (typeof CONTRACTOR_TRADES)[number][]} onChange={setTrades} />
        <ChoiceGroup label="Construction types" options={CONSTRUCTION_TYPES} selected={constructionTypes as (typeof CONSTRUCTION_TYPES)[number][]} onChange={setConstructionTypes} />
        <ChoiceGroup label="Styles" options={CONTRACTOR_STYLES} selected={styles as (typeof CONTRACTOR_STYLES)[number][]} onChange={setStyles} />
        <ChoiceGroup label="Materials you work with" options={materials.map((material) => `${material.name} · ${material.category}`)} selected={materials.filter((material) => selectedMaterials.includes(material.id)).map((material) => `${material.name} · ${material.category}`)} onChange={(labels) => setSelectedMaterials(materials.filter((material) => labels.includes(`${material.name} · ${material.category}`)).map((material) => material.id))} />
      </section>
      <section className="form-section"><h2>Social links</h2>
        <div className="field-grid">
          <label className="field"><span>Instagram</span><input name="instagram_url" type="url" defaultValue={profile.instagram_url ?? ""} placeholder="https://" /></label>
          <label className="field"><span>Facebook</span><input name="facebook_url" type="url" defaultValue={profile.facebook_url ?? ""} placeholder="https://" /></label>
          <label className="field"><span>TikTok</span><input name="tiktok_url" type="url" defaultValue={profile.tiktok_url ?? ""} placeholder="https://" /></label>
          <label className="field"><span>Website</span><input name="website_url" type="url" defaultValue={profile.website_url ?? ""} placeholder="https://" /></label>
        </div>
      </section>
      <div className="form-actions"><button className="button button-dark" type="submit" disabled={saving || loadFailed}>{saving ? "Saving…" : "Save profile"}</button></div>
    </form>}
  </ContractorShell>;
}

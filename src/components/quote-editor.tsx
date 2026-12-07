"use client";

import Link from "next/link";
import Image from "next/image";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ContractorShell } from "@/components/contractor-shell";
import type { Contractor, ContractorQuote, RatedMaterial, QuoteLine } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/client";
import { attachMaterialRates, formatPKR, formatRange, getContractorImageUrl, getMaterialRange, isSupabaseConfigured, materialRateBasis } from "@/lib/utils";

type LineDraft = {
  key: string;
  description: string;
  variant_id: string;
  quantity: string;
  unit: string;
  rate_pkr: string;
  line_type: "material" | "labour" | "material_labour";
};

function blankLine(): LineDraft {
  return { key: crypto.randomUUID(), description: "", variant_id: "", quantity: "1", unit: "sq ft", rate_pkr: "", line_type: "material" };
}

function dateInFifteenDays() {
  const date = new Date();
  date.setDate(date.getDate() + 15);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export function QuoteEditor({ quoteId }: { quoteId?: string }) {
  const router = useRouter();
  const [quote, setQuote] = useState<ContractorQuote | null>(null);
  const [profile, setProfile] = useState<Contractor | null>(null);
  const [materials, setMaterials] = useState<RatedMaterial[]>([]);
  const [lines, setLines] = useState<LineDraft[]>([blankLine()]);
  const [validUntil, setValidUntil] = useState(dateInFifteenDays);
  const [loading, setLoading] = useState(Boolean(quoteId));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    let active = true;
    void (async () => {
      const supabase = createClient();
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth.user) { setError(authError?.message ?? "Please log in again."); setLoading(false); return; }
      const [profileResult, materialsResult, ratesResult] = await Promise.all([
        supabase.from("contractors").select("*").eq("id", auth.user.id).maybeSingle(),
        supabase.from("materials").select("*").order("category").order("name"),
        supabase.from("variant_rates").select("*").eq("region", "isb-rwp"),
      ]);
      if (!active) return;
      const commonError = profileResult.error ?? materialsResult.error ?? ratesResult.error;
      if (commonError) { setError(commonError.message); setLoadFailed(true); }
      const catalogue = attachMaterialRates(materialsResult.data ?? [], ratesResult.data ?? []);
      if (!commonError && catalogue.some((material) => material.data_points === null)) setError("Some catalogue price details could not be loaded.");
      setProfile(profileResult.data);
      setMaterials(catalogue);
      if (!quoteId) return;
      const [quoteResult, linesResult] = await Promise.all([
        supabase.from("quotes").select("*").eq("id", quoteId).maybeSingle(),
        supabase.from("quote_lines").select("*").eq("quote_id", quoteId).order("position"),
      ]);
      if (!active) return;
      if (quoteResult.error ?? linesResult.error) { setError((quoteResult.error ?? linesResult.error)?.message ?? "Could not load quote."); setLoadFailed(true); }
      setQuote(quoteResult.data);
      if (quoteResult.data) setValidUntil(quoteResult.data.valid_until);
      const loadedLines = linesResult.data ?? [];
      setLines(loadedLines.map((line: QuoteLine) => ({
        key: line.id,
        description: line.description,
        variant_id: line.variant_id ?? "",
        quantity: String(line.quantity),
        unit: line.unit,
        rate_pkr: String(line.rate_pkr),
        line_type: line.line_type,
      })).concat(linesResult.data?.length ? [] : [blankLine()]));
      setLoading(false);
    })();
    return () => { active = false; };
  }, [quoteId]);

  const total = useMemo(() => lines.reduce((sum, line) => sum + (Number(line.quantity) || 0) * (Number(line.rate_pkr) || 0), 0), [lines]);
  const locked = quote?.status === "final";

  function updateLine(key: string, patch: Partial<LineDraft>) {
    setDirty(true);
    setLines((current) => current.map((line) => line.key === key ? { ...line, ...patch } : line));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked || loadFailed) return;
    setSaving(true);
    setError("");
    const form = new FormData(event.currentTarget);
    const clientName = String(form.get("client_name") ?? "").trim();
    const projectName = String(form.get("project_name") ?? "").trim();
    const activeLines = lines.filter((line) => line.description.trim());
    if (!clientName || !projectName || !activeLines.length) { setError("Enter the client and project, and add at least one quote line."); setSaving(false); return; }
    if (activeLines.some((line) => !(Number(line.quantity) > 0) || !(Number(line.rate_pkr) >= 0) || !line.unit.trim())) { setError("Each line needs a positive quantity, a unit and a non-negative rate."); setSaving(false); return; }

    const quoteValues = {
      id: quote?.id ?? null,
      client_name: clientName,
      client_phone: String(form.get("client_phone") ?? "").trim() || null,
      site_location: String(form.get("site_location") ?? "").trim(),
      project_name: projectName,
      valid_until: validUntil,
      notes: String(form.get("notes") ?? "").trim(),
      terms: String(form.get("terms") ?? "").trim(),
      lines: activeLines.map((line) => ({
        description: line.description.trim(),
        variant_id: line.variant_id || null,
        quantity: Number(line.quantity),
        unit: line.unit.trim(),
        rate_pkr: Number(line.rate_pkr),
        line_type: line.line_type,
      })),
    };
    try {
      const { data: savedId, error: saveError } = await createClient().rpc("save_contractor_quote", { quote_data: quoteValues });
      if (saveError) throw new Error(saveError.message);
      if (quote) {
        window.location.reload();
        return;
      }
      router.replace(`/quotes/${savedId}`);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save this quote.");
    } finally { setSaving(false); }
  }

  async function finalise() {
    if (!quote || loadFailed || dirty || !window.confirm("Finalise this quote? You will not be able to edit it afterwards.")) return;
    const { error: finalError } = await createClient().from("quotes").update({ status: "final" }).eq("id", quote.id);
    if (finalError) { setError(finalError.message); return; }
    router.refresh();
    setQuote({ ...quote, status: "final", finalised_at: new Date().toISOString() });
  }

  async function duplicate() {
    if (!quote || loadFailed) return;
    setSaving(true);
    setError("");
    try {
      const { data: copyId, error: copyError } = await createClient().rpc("save_contractor_quote", { quote_data: {
        id: null,
        client_name: quote.client_name,
        client_phone: quote.client_phone,
        site_location: quote.site_location,
        project_name: quote.project_name,
        valid_until: dateInFifteenDays(),
        notes: quote.notes,
        terms: quote.terms,
        lines: lines.filter((line) => line.description.trim()).map((line) => ({
          description: line.description,
          variant_id: line.variant_id || null,
          quantity: Number(line.quantity),
          unit: line.unit,
          rate_pkr: Number(line.rate_pkr),
          line_type: line.line_type,
        })),
      } });
      if (copyError) throw new Error(copyError.message);
      router.push(`/quotes/${copyId}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not duplicate this quote.");
    } finally { setSaving(false); }
  }

  return <ContractorShell title={quoteId ? "Quote" : "New quote"}>
    <div className="page-heading no-print"><div><p className="eyebrow">CLEAR SCOPE. CLEAR PRICE.</p><h1>{quote ? `${quote.number} · ${quote.project_name}` : "New quote"}</h1><p>{locked ? "Final quote · locked" : dirty ? "Save your changes before finalising." : "Save as a draft, then finalise when it is ready."}</p></div><div className="project-card-actions">{locked ? <><button className="button button-quiet" type="button" onClick={() => window.print()}>Print / Save PDF</button><button className="button button-dark" type="button" disabled={saving || loadFailed} onClick={() => void duplicate()}>{saving ? "Duplicating…" : "Duplicate to edit"}</button></> : quote && <button className="button button-quiet" type="button" disabled={loadFailed || saving || dirty} onClick={() => void finalise()}>Finalise quote</button>}</div></div>
    {error && <p className="form-error no-print" role="alert">{error}</p>}
    {loading ? <div className="loading-screen">Loading quote…</div> : quoteId && !quote ? <div className="empty-state">Quote not found or you do not have access to it.</div> : <>
      <form className={`form-card quote-form ${locked ? "quote-locked" : ""}`} onSubmit={save} onChange={() => setDirty(true)}>
        <fieldset disabled={locked || saving || loadFailed} className="quote-fields">
          <div className="field-grid">
            <label className="field"><span>Client name *</span><input name="client_name" defaultValue={quote?.client_name ?? ""} required /></label>
            <label className="field"><span>Client phone</span><input name="client_phone" type="tel" defaultValue={quote?.client_phone ?? ""} /></label>
            <label className="field"><span>Project name *</span><input name="project_name" defaultValue={quote?.project_name ?? ""} required /></label>
            <label className="field"><span>Site location</span><input name="site_location" defaultValue={quote?.site_location ?? ""} /></label>
            <label className="field"><span>Valid until</span><input type="date" value={validUntil} onChange={(event) => setValidUntil(event.target.value)} required /></label>
          </div>
          <section className="quote-lines-section">
            <div className="quote-section-heading"><h2>Items</h2>{!locked && <button className="button button-quiet" type="button" onClick={() => { setDirty(true); setLines((current) => [...current, blankLine()]); }}>Add line +</button>}</div>
            {lines.map((line, index) => {
              const material = materials.find((item) => item.id === line.variant_id);
              const reference = material && getMaterialRange(material, 1);
              return <article className="quote-line-editor" key={line.key}>
                <div className="quote-line-heading"><strong>Line {index + 1}</strong>{!locked && <button className="small-link danger-link" type="button" onClick={() => { setDirty(true); setLines((current) => current.filter((item) => item.key !== line.key)); }}>Remove</button>}</div>
                <div className="field-grid">
                  <label className="field field-full"><span>Description *</span><input value={line.description} onChange={(event) => updateLine(line.key, { description: event.target.value })} required /></label>
                  <label className="field field-full"><span>Catalogue material (optional)</span><select value={line.variant_id} onChange={(event) => {
                    const selected = materials.find((item) => item.id === event.target.value);
                    updateLine(line.key, { variant_id: event.target.value, unit: selected?.unit ?? line.unit });
                  }}><option value="">Not linked</option>{materials.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.category}</option>)}</select>{material && <small className="form-subtitle">Catalogue reference · {reference ? `${formatRange(reference.low, reference.high)} per ${material.unit.replaceAll("_", " ")} · ${materialRateBasis(material)}` : "Price range unavailable"} · not printed</small>}</label>
                  <label className="field"><span>Quantity</span><input type="number" min="0.001" step="any" value={line.quantity} onChange={(event) => updateLine(line.key, { quantity: event.target.value })} required /></label>
                  <label className="field"><span>Unit</span><input value={line.unit} onChange={(event) => updateLine(line.key, { unit: event.target.value })} required /></label>
                  <label className="field"><span>Rate · PKR</span><input type="number" min="0" step="any" value={line.rate_pkr} onChange={(event) => updateLine(line.key, { rate_pkr: event.target.value })} required /></label>
                  <label className="field"><span>Type</span><select value={line.line_type} onChange={(event) => updateLine(line.key, { line_type: event.target.value as LineDraft["line_type"] })}><option value="material">Material</option><option value="labour">Labour</option><option value="material_labour">Material and labour</option></select></label>
                </div>
                <p className="quote-line-total">Line total <strong>{formatPKR((Number(line.quantity) || 0) * (Number(line.rate_pkr) || 0))}</strong></p>
              </article>;
            })}
            <div className="quote-total"><span>Total</span><strong>{formatPKR(total)}</strong></div>
          </section>
          <div className="field-grid">
            <label className="field"><span>Notes</span><textarea name="notes" rows={3} defaultValue={quote?.notes ?? ""} /></label>
            <label className="field"><span>Payment terms</span><textarea name="terms" rows={3} defaultValue={quote?.terms ?? ""} /></label>
          </div>
        </fieldset>
        {!locked && <div className="form-actions no-print"><Link className="button button-quiet" href="/quotes">Cancel</Link><button className="button button-dark" type="submit" disabled={saving || loadFailed}>{saving ? "Saving…" : "Save draft"}</button></div>}
      </form>
      {quote && <section className="quote-print">
        <header><div className="quote-print-contractor">{profile?.photo_path && <Image src={getContractorImageUrl(profile.photo_path) ?? ""} width={64} height={64} unoptimized alt="" />}<div><h1>{profile?.business_name || profile?.full_name}</h1><p>{profile?.phone} · {profile?.city}</p></div></div><div><strong>QUOTE {quote.number}</strong><p>Issued {new Date(quote.created_at).toLocaleDateString("en-PK")}</p><p>Valid until {new Date(`${quote.valid_until}T00:00:00`).toLocaleDateString("en-PK")}</p></div></header>
        <section><h2>Prepared for</h2><p>{quote.client_name}{quote.client_phone ? ` · ${quote.client_phone}` : ""}</p><p>{quote.project_name}{quote.site_location ? ` · ${quote.site_location}` : ""}</p></section>
        <table><thead><tr><th>Description</th><th>Qty</th><th>Unit</th><th>Rate</th><th>Amount</th></tr></thead><tbody>{lines.filter((line) => line.description.trim()).map((line) => <tr key={line.key}><td>{line.description}<small>{line.line_type.replace("_", " ")}</small></td><td>{line.quantity}</td><td>{line.unit}</td><td>{formatPKR(Number(line.rate_pkr) || 0)}</td><td>{formatPKR((Number(line.quantity) || 0) * (Number(line.rate_pkr) || 0))}</td></tr>)}</tbody><tfoot><tr><th colSpan={4}>Total</th><th>{formatPKR(total)}</th></tr></tfoot></table>
        {quote.notes && <section><h2>Notes</h2><p>{quote.notes}</p></section>}{quote.terms && <section><h2>Payment terms</h2><p>{quote.terms}</p></section>}
      </section>}
    </>}
  </ContractorShell>;
}

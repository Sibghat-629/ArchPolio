"use client";

import Link from "next/link";
import Image from "next/image";
import { useState } from "react";
import type { CatalogueVariant } from "@/lib/database.types";
import { itemForVariant, photoUrl, priceRange, rateForVariant, unitLabel, type PlannerCatalogue } from "@/lib/home-planner";
import { LoadState, PlannerShell, RateText, usePackageRates, usePlannerCatalogue, usePlannerItems, usePlannerLooks, VariantCard } from "@/components/home-planner-shell";

const stages = [
  { key: "grey_structure", name: "Grey structure" },
  { key: "finishing", name: "Finishing" },
  { key: "services", name: "Services" },
] as const;

export function HomeCostLanding() {
  const [query, setQuery] = useState("");
  const { data: items, error, retry } = usePlannerItems();
  const results = query.trim() && items
    ? items.filter((item) => item.name.toLowerCase().includes(query.trim().toLowerCase()))
    : [];
  return <PlannerShell><p className="hp-eyebrow">Plan with clarity</p>
    <h1>A better way to plan your home.</h1>
    <p className="hp-intro">Explore materials, understand local price ranges and build a plan that fits your budget.</p>
    <div className="hp-controls"><label>Search materials<input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Try flooring" /></label></div>
    {error && <LoadState error={error} retry={retry} />}
    {query.trim() && items && <div className="hp-stack">{results.length ? results.map((item) => <Link className="hp-card" key={item.id} href={`/explore/${item.slug}`} prefetch={false}>{item.name} →</Link>) : <p>No matching items.</p>}</div>}
    {query.trim() && !items && !error && <p className="hp-muted" role="status">Loading materials…</p>}
    <div className="hp-actions"><Link className="hp-button" href="/explore">Explore materials</Link><Link className="hp-button hp-secondary" href="/estimate">Quick estimate</Link><Link className="hp-button hp-secondary" href="/plan">Build a plan</Link></div>
  </PlannerShell>;
}

function sortedVariants(variants: CatalogueVariant[], catalogue: PlannerCatalogue, descending = false) {
  return [...variants].sort((a, b) => {
    const av = rateForVariant(catalogue, a.id)?.installed_high;
    const bv = rateForVariant(catalogue, b.id)?.installed_high;
    if (av == null) return bv == null ? a.name.localeCompare(b.name) : 1;
    if (bv == null) return -1;
    return (descending ? bv - av : av - bv) || a.name.localeCompare(b.name);
  });
}

export function Explore({ itemSlug, lookSlug }: { itemSlug?: string; lookSlug?: string }) {
  return itemSlug || lookSlug ? <ExploreDetail itemSlug={itemSlug} lookSlug={lookSlug} /> : <ExploreIndex />;
}

function ExploreIndex() {
  const { data: items, error: itemsError, retry: retryItems } = usePlannerItems();
  const { data: looks, error: looksError, retry: retryLooks } = usePlannerLooks();
  if (!items || !looks) return <PlannerShell><LoadState error={itemsError || looksError} retry={() => {
    if (itemsError) retryItems();
    if (looksError) retryLooks();
  }} /></PlannerShell>;
  return <PlannerShell><p className="hp-eyebrow">Material catalogue</p><h1>Explore by stage.</h1><p className="hp-intro">Discover choices for every part of your home.</p>
    {stages.map((stage) => <section className="hp-section" key={stage.key}><h2>{stage.name}</h2><div className="hp-grid">
      {items.filter((item) => item.stage === stage.key).map((item) => <Link className="hp-card" href={`/explore/${item.slug}`} key={item.id} prefetch={false}><h3>{item.name}</h3><span>Explore options →</span></Link>)}
    </div></section>)}
    <section className="hp-section"><h2>Explore by look</h2><div className="hp-actions">{looks.map((entry) => <Link className="hp-button hp-secondary" href={`/looks/${entry.slug}`} key={entry.id} prefetch={false}>{entry.name}</Link>)}</div></section>
  </PlannerShell>;
}

function ExploreDetail({ itemSlug, lookSlug }: { itemSlug?: string; lookSlug?: string }) {
  const { catalogue, error, retry } = usePlannerCatalogue();
  const [tier, setTier] = useState("");
  const [look, setLook] = useState("");
  const [sort, setSort] = useState("low");
  if (!catalogue) return <PlannerShell><LoadState error={error} retry={retry} /></PlannerShell>;
  const item = catalogue.items.find((entry) => entry.slug === itemSlug);
  const selectedLook = catalogue.looks.find((entry) => entry.slug === lookSlug);
  if ((itemSlug && !item) || (lookSlug && !selectedLook)) return <PlannerShell><h1>Not found</h1><Link href="/explore">Back to explore</Link></PlannerShell>;
  const lookId = selectedLook?.id || look;
  const matchingLook = lookId ? new Set(catalogue.variantLooks.filter((entry) => entry.look_id === lookId).map((entry) => entry.variant_id)) : null;
  const filtered = sortedVariants(catalogue.variants.filter((variant) => variant.is_active &&
    (!item || itemForVariant(catalogue, variant)?.id === item.id) &&
    (!tier || variant.tier === tier) &&
    (!matchingLook || matchingLook.has(variant.id))), catalogue, sort === "high");
  const variantsByMaterial = new Map<string, CatalogueVariant[]>();
  for (const variant of filtered) {
    const variants = variantsByMaterial.get(variant.material_id) ?? [];
    variants.push(variant);
    variantsByMaterial.set(variant.material_id, variants);
  }
  return <PlannerShell><Link href="/explore">← Explore</Link><section className="hp-section"><p className="hp-eyebrow">{selectedLook ? "Explore by look" : "Explore materials"}</p><h1>{item?.name ?? selectedLook?.name}</h1>
    {item && <div className="hp-controls">
      <label>Tier<select value={tier} onChange={(event) => setTier(event.target.value)}><option value="">All tiers</option><option>basic</option><option>standard</option><option>premium</option></select></label>
      <label>Look<select value={look} onChange={(event) => setLook(event.target.value)}><option value="">All looks</option>{catalogue.looks.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select></label>
      <label>Sort by price<select value={sort} onChange={(event) => setSort(event.target.value)}><option value="low">Lowest first</option><option value="high">Highest first</option></select></label>
    </div>}
    {!filtered.length && <p>No matching options yet.</p>}
    {item ? catalogue.materials.filter((material) => material.item_id === item.id).map((material) => {
      const variants = variantsByMaterial.get(material.id);
      return variants?.length ? <section className="hp-section" key={material.id}><h2>{material.name}</h2><div className="hp-grid">{variants.map((variant) => <VariantCard key={variant.id} variant={variant} catalogue={catalogue} />)}</div></section> : null;
    }) : <div className="hp-grid">{filtered.map((variant) => <VariantCard key={variant.id} variant={variant} catalogue={catalogue} />)}</div>}
  </section></PlannerShell>;
}

export function VariantDetail({ slug }: { slug: string }) {
  const { catalogue, error, retry } = usePlannerCatalogue();
  if (!catalogue) return <PlannerShell><LoadState error={error} retry={retry} /></PlannerShell>;
  const variant = catalogue.variants.find((entry) => entry.slug === slug && entry.is_active);
  if (!variant) return <PlannerShell><h1>Variant not found</h1><Link href="/explore">Back to explore</Link></PlannerShell>;
  const rate = rateForVariant(catalogue, variant.id);
  const material = catalogue.materials.find((entry) => entry.id === variant.material_id);
  const photos = catalogue.photos.filter((entry) => entry.variant_id === variant.id);
  return <PlannerShell><Link href={`/explore/${itemForVariant(catalogue, variant)?.slug ?? ""}`}>← Back to options</Link>
    <section className="hp-section"><p className="hp-eyebrow">{material?.name} · {variant.tier}</p><h1>{variant.name}</h1><RateText rate={rate} unit={variant.unit} />
      <div className="hp-actions"><Link className="hp-button" href={`/plan?variant=${encodeURIComponent(variant.id)}`}>Add to my plan</Link></div>
      {photos.length > 0 && <div className="hp-grid">{photos.map((photo) => { const url = photoUrl(photo.storage_path); return url ? <div className="hp-card" key={photo.id}><div className="hp-photo"><Image src={url} alt={variant.name} fill sizes="(max-width: 700px) 100vw, 33vw" unoptimized /></div>{photo.credit && <small>{photo.credit}</small>}</div> : null; })}</div>}
      <div className="hp-grid hp-section">
        <div className="hp-card"><h3>Price breakdown</h3><p>Material: {rate?.material_low != null && rate.material_high != null ? `${priceRange(rate.material_low, rate.material_high)} per ${unitLabel(variant.unit)}` : "Unavailable"}</p><p>Labour: {rate && rate.data_points > 0 ? `${priceRange(rate.labour_low, rate.labour_high)} per ${unitLabel(variant.unit)}` : "Unavailable"}</p><p>Wastage: {variant.wastage_pct}%</p><RateText rate={rate} unit={variant.unit} /></div>
        <div className="hp-card"><h3>Good for</h3><p>{variant.good_for.join(", ") || "Not specified"}</p><h3>Avoid in</h3><p>{variant.avoid_in.join(", ") || "Not specified"}</p><h3>Upkeep</h3><p>{variant.upkeep || "Not specified"}</p><h3>Styles</h3><p>{variant.styles.join(", ") || "Not specified"}</p></div>
      </div>
      {(["cheaper", "premium"] as const).map((kind) => { const ids = catalogue.alternatives.filter((entry) => entry.variant_id === variant.id && entry.kind === kind).map((entry) => entry.alternative_id); const alternatives = catalogue.variants.filter((entry) => entry.is_active && ids.includes(entry.id)); return alternatives.length ? <section className="hp-section" key={kind}><h2>{kind === "cheaper" ? "Cheaper alternatives" : "Premium alternatives"}</h2><div className="hp-grid">{alternatives.map((entry) => <VariantCard key={entry.id} variant={entry} catalogue={catalogue} />)}</div></section> : null; })}
    </section>
  </PlannerShell>;
}

export function Estimate() {
  const { data: packages, error, retry } = usePackageRates();
  const [area, setArea] = useState("");
  const [tier, setTier] = useState("standard");
  const [selected, setSelected] = useState<string[]>(stages.map((stage) => stage.key));
  if (!packages) return <PlannerShell><LoadState error={error} retry={retry} /></PlannerShell>;
  const amount = Number(area);
  const rows = stages.filter((stage) => selected.includes(stage.key)).map((stage) => ({ stage, rate: packages.find((entry) => entry.stage === stage.key && entry.tier === tier) }));
  const complete = amount > 0 && rows.length > 0 && rows.every((row) => row.rate);
  const low = rows.reduce((sum, row) => sum + (row.rate?.rate_low_pkr ?? 0) * amount, 0);
  const high = rows.reduce((sum, row) => sum + (row.rate?.rate_high_pkr ?? 0) * amount, 0);
  return <PlannerShell><p className="hp-eyebrow">Quick project estimate</p><h1>Start with the big picture.</h1><p className="hp-intro">Use covered area and finish level for a rough project range.</p>
    <div className="hp-controls"><label>Covered area (sq ft)<input type="number" min="1" value={area} onChange={(event) => setArea(event.target.value)} placeholder="e.g. 2000" /></label><label>Finish level<select value={tier} onChange={(event) => setTier(event.target.value)}><option>basic</option><option>standard</option><option>premium</option></select></label></div>
    <div className="hp-row">{stages.map((stage) => <label key={stage.key}><span><input type="checkbox" checked={selected.includes(stage.key)} onChange={(event) => setSelected(event.target.checked ? [...selected, stage.key] : selected.filter((entry) => entry !== stage.key))} /> {stage.name}</span></label>)}</div>
    <section className="hp-section hp-stack">{rows.map(({ stage, rate }) => <div className="hp-card" key={stage.key}><h3>{stage.name}</h3>{rate ? <><p>{priceRange(rate.rate_low_pkr, rate.rate_high_pkr)} per sq ft · updated {rate.updated_on}</p><strong>{amount > 0 ? priceRange(amount * rate.rate_low_pkr, amount * rate.rate_high_pkr) : "Enter an area to estimate"}</strong></> : <p>Rate unavailable</p>}</div>)}
    <div className="hp-card"><h2>Total estimate</h2><strong>{complete ? priceRange(low, high) : "Complete the inputs and select stages with available rates."}</strong></div></section>
  </PlannerShell>;
}

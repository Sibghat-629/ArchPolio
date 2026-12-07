"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { WorkspaceHeader, WorkspaceSidebar } from "@/components/workspace-navigation";
import type { CatalogueVariant, VariantRate } from "@/lib/database.types";
import { itemForVariant, loadPackageRates, loadPlannerCatalogue, loadPlannerItems, loadPlannerLooks, photoForVariant, photoUrl, priceRange, rateForVariant, unitLabel, type PlannerCatalogue } from "@/lib/home-planner";
import "./home-planner.css";

export function PlannerShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const title = pathname === "/home-cost" ? "Overview" : pathname.startsWith("/explore") || pathname.startsWith("/looks") || pathname.startsWith("/v/") ? "Explore materials" : pathname === "/estimate" ? "Quick estimate" : pathname === "/plan" ? "My plan" : pathname.startsWith("/p/") ? "Shared plan" : "Saved plans";
  return <div className="hp dashboard-layout workspace-planner">
    <WorkspaceSidebar module="planner" />
    <div className="planner-content">
      <WorkspaceHeader module="planner" title={title} />
      <main className="hp-main">{children}</main>
      <footer className="hp-footer">Islamabad &amp; Rawalpindi · Prices are estimates, not quotes.</footer>
    </div>
  </div>;
}

function usePlannerData<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    load().then((result) => { if (active) setData(result); })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : "Could not load catalogue."); });
    return () => { active = false; };
  }, [load, attempt]);
  function retry() {
    setError("");
    setAttempt((current) => current + 1);
  }
  return { data, error, retry };
}

export function usePlannerCatalogue() {
  const { data, error, retry } = usePlannerData(loadPlannerCatalogue);
  return { catalogue: data, error, retry };
}

export function usePlannerItems() { return usePlannerData(loadPlannerItems); }
export function usePlannerLooks() { return usePlannerData(loadPlannerLooks); }
export function usePackageRates() { return usePlannerData(loadPackageRates); }

export function RateText({ rate, unit, variantId }: { rate: VariantRate | undefined; unit: string; variantId?: string }) {
  if (!rate || rate.installed_low == null || rate.installed_high == null) return <p className="hp-muted">Price range unavailable: no recent material price is recorded for Islamabad &amp; Rawalpindi. {variantId && <Link href={`/prices/new?variantId=${encodeURIComponent(variantId)}`}>Record a price →</Link>}</p>;
  return <div className="hp-price">
    <strong>{priceRange(rate.installed_low, rate.installed_high)} per {unitLabel(unit)}</strong>
    <small>Based on {rate.data_points} {rate.data_points === 1 ? "price" : "prices"} · latest {rate.latest_on ?? "unknown"}
      {rate.limited_data && " · Limited data"}{rate.is_stale && " · Older prices"}</small>
  </div>;
}

export function VariantCard({ variant, catalogue }: { variant: CatalogueVariant; catalogue: PlannerCatalogue }) {
  const photo = photoForVariant(catalogue, variant.id);
  const url = photo && photoUrl(photo.storage_path);
  return <Link className="hp-card hp-variant" href={`/v/${variant.slug}`} prefetch={false}>
    {url ? <div className="hp-photo"><Image src={url} alt={variant.name} fill sizes="(max-width: 700px) 100vw, 33vw" unoptimized /></div> : <div className="hp-photo hp-placeholder">No photo yet</div>}
    <span className="hp-tag">{variant.tier}</span>
    <h3>{variant.name}</h3>
    <p className="hp-muted">{itemForVariant(catalogue, variant)?.name}</p>
    <RateText rate={rateForVariant(catalogue, variant.id)} unit={variant.unit} />
  </Link>;
}

export function LoadState({ error, retry }: { error: string; retry?: () => void }) {
  return error ? <div><p className="hp-error" role="alert">{error}</p>{retry && <button className="hp-secondary" type="button" onClick={retry}>Try again</button>}</div> : <p role="status">Loading catalogue…</p>;
}

"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CatalogueShell } from "@/components/catalogue-shell";
import {
  importCatalogueRows,
  parseCsv,
  type ImportSummary,
} from "@/lib/catalogue-import";
import { loadActiveVariants, loadCatalogueRates, type CatalogueVariantSummary } from "@/lib/catalogue-data";
import type {
  PackageRate,
  VariantRate,
} from "@/lib/database.types";
import { createClient } from "@/lib/supabase/client";
import { invalidatePlannerCatalogue } from "@/lib/home-planner";

function fetchCatalogueData() {
  const supabase = createClient();
  return Promise.all([
    loadActiveVariants(),
    loadCatalogueRates(),
    supabase
      .from("package_rates")
      .select("*")
      .eq("region", "isb-rwp")
      .order("stage")
      .order("tier"),
    supabase
      .from("rate_observations")
      .select(
        `id, kind, rate_pkr, area, observed_on, source, created_at,
         catalogue_variants (
           name,
           catalogue_materials ( name )
         )`
      )
      .order("created_at", { ascending: false })
      .limit(10),
  ]);
}

export default function CatalogueDashboardPage() {
  const [variants, setVariants] = useState<CatalogueVariantSummary[]>([]);
  const [rates, setRates] = useState<VariantRate[]>([]);
  const [packageRates, setPackageRates] = useState<PackageRate[]>([]);
  const [recentObservations, setRecentObservations] = useState<{
    id: string;
    kind: string;
    rate_pkr: number;
    area: string | null;
    observed_on: string;
    source: string;
    catalogue_variants: {
      name: string;
      catalogue_materials: { name: string } | null;
    } | null;
  }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [dataVersion, setDataVersion] = useState(0);

  // CSV import state
  const [showImport, setShowImport] = useState(false);
  const [csvContent, setCsvContent] = useState("");
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<ImportSummary | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [variantRows, rateRows, pkgRes, obsRes] = await fetchCatalogueData();
        const queryError = pkgRes.error || obsRes.error;
        if (queryError) throw new Error(queryError.message);
        if (!active) return;
        setVariants(variantRows);
        setRates(rateRows);
        setPackageRates(pkgRes.data ?? []);
        setRecentObservations(obsRes.data ?? []);
        setLoadError("");
        setLoading(false);
      } catch (cause: unknown) {
        if (active) {
          setLoadError(cause instanceof Error ? cause.message : "Could not load catalogue dashboard.");
          setLoading(false);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [dataVersion]);

  async function handleCsvUpload(file: File) {
    const text = await file.text();
    setCsvContent(text);
  }

  async function handleRunImport() {
    if (!csvContent.trim()) {
      setError("Please paste CSV content or upload a CSV file.");
      return;
    }

    setImporting(true);
    setImportResult(null);
    setError("");

    const { rows, parseErrors } = parseCsv(csvContent);
    if (parseErrors.length > 0) {
      setImportResult({
        totalRows: 0,
        importedVariants: 0,
        updatedVariants: 0,
        errors: parseErrors,
      });
      setImporting(false);
      return;
    }

    const supabase = createClient();
    const summary = await importCatalogueRows(supabase, rows);
    invalidatePlannerCatalogue();
    setImportResult(summary);
    setImporting(false);
    setLoading(true);
    setDataVersion((version) => version + 1);
  }

  async function handleLoadStarter30() {
    setImporting(true);
    setError("");
    setImportResult(null);

    try {
      const response = await fetch("/catalogue-starter-30.csv");
      if (!response.ok) {
        throw new Error(`Starter CSV request failed (${response.status}).`);
      }
      const text = await response.text();
      setCsvContent(text);

      const { rows, parseErrors } = parseCsv(text);
      if (parseErrors.length > 0) {
        setImportResult({
          totalRows: 0,
          importedVariants: 0,
          updatedVariants: 0,
          errors: parseErrors,
        });
        setImporting(false);
        return;
      }

      const supabase = createClient();
      const summary = await importCatalogueRows(supabase, rows);
      invalidatePlannerCatalogue();
      setImportResult(summary);
      setLoading(true);
      setDataVersion((version) => version + 1);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      setError(`Failed to load starter CSV: ${message}`);
    } finally {
      setImporting(false);
    }
  }

  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
  const thirtyDaysAgoStr = thirtyDaysAgo.toISOString().split("T")[0];

  const ratesByVariant = new Map(rates.map((rate) => [rate.variant_id, rate]));
  const variantsNeedingPrices = variants.filter((variant) => {
    const rate = ratesByVariant.get(variant.id);
    return !rate || rate.installed_low == null || rate.installed_high == null ||
      rate.data_points < 3 || !rate.latest_on || rate.latest_on < thirtyDaysAgoStr;
  }).length;

  const totalObservationsCount = rates.reduce(
    (acc, cur) => acc + (cur.data_points || 0),
    0
  );

  return (
    <CatalogueShell title="Overview">
      <div className="page-heading">
        <div>
          <p className="eyebrow">NEURONAQ MATERIAL CATALOGUE</p>
          <h1>Catalogue Dashboard</h1>
          <p>
            Standardised materials, variant specifications and dynamic price ranges for
            Islamabad & Rawalpindi.
          </p>
        </div>
        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
          <button
            type="button"
            className="button button-quiet"
            onClick={() => setShowImport(!showImport)}
          >
            {showImport ? "Close CSV Tool" : "Import CSV"}
          </button>
          <Link className="button button-dark" href="/prices/new">
            ＋ Record price
          </Link>
        </div>
      </div>

      {error && <p className="form-error" role="alert">{error}</p>}
      {loadError && <p className="form-error" role="alert">{loadError}</p>}

      {/* Metrics Row */}
      <div className="stats-grid">
        <article className="stat-card">
          <span>Active variants</span>
          <strong>{loading || loadError ? "—" : variants.length}</strong>
          <small>Standardised specifications</small>
        </article>

        <article className="stat-card">
          <span>Price observations</span>
          <strong>{loading || loadError ? "—" : totalObservationsCount}</strong>
          <small>Field, quotes & published data</small>
        </article>

        <article className="stat-card">
          <span>Needs pricing attention</span>
          <strong style={{ color: variantsNeedingPrices > 0 ? "#a05549" : "inherit" }}>
            {loading || loadError ? "—" : variantsNeedingPrices}
          </strong>
          <small>Missing material range, &lt;3 prices or stale (&gt;30 days)</small>
        </article>
      </div>

      {/* Action Cards */}
      <div className="workspace-cards">
        <article className="workspace-card">
          <p className="eyebrow">FIELD OBSERVATIONS</p>
          <h2>Record Shop Prices</h2>
          <p>
            Add prices collected in under 20 seconds. Record material, labour or both
            with date and source.
          </p>
          <Link className="button button-dark" href="/prices/new">
            Add price observation →
          </Link>
        </article>

        <article className="workspace-card">
          <p className="eyebrow">COVERAGE LIST</p>
          <h2>Coverage Checklist</h2>
          <p>
            Variants that need immediate pricing observations sorted oldest first. Work
            through top to bottom.
          </p>
          <Link className="button button-quiet" href="/coverage">
            Open coverage list →
          </Link>
        </article>
      </div>

      {/* CSV Import Drawer / Panel */}
      {showImport && (
        <div className="panel" style={{ margin: "20px 0" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h2 className="panel-title">Spreadsheet CSV Import (F2)</h2>
            <button
              type="button"
              className="button button-quiet"
              onClick={handleLoadStarter30}
              disabled={importing}
            >
              {importing ? "Importing…" : "Auto-import 30 Starter Variants"}
            </button>
          </div>
          <p className="catalogue-muted" style={{ marginBottom: "14px" }}>
            Import spreadsheet with columns:{" "}
            <code>
              stage, item, material, variant, unit, tier, wastage_pct, looks, styles,
              good_for, avoid_in, upkeep
            </code>
            . Semicolon-separated lists inside cells.
          </p>

          <label className="field">
            <span>Upload .csv file</span>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => {
                if (e.target.files?.[0]) void handleCsvUpload(e.target.files[0]);
              }}
            />
          </label>

          <label className="field">
            <span>Or paste CSV rows</span>
            <textarea
              rows={6}
              placeholder="stage,item,material,variant,unit,tier,wastage_pct,looks,styles,good_for,avoid_in,upkeep..."
              value={csvContent}
              onChange={(e) => setCsvContent(e.target.value)}
            />
          </label>

          <div style={{ display: "flex", gap: "10px", marginTop: "12px" }}>
            <button
              type="button"
              className="button button-dark"
              disabled={importing || !csvContent.trim()}
              onClick={handleRunImport}
            >
              {importing ? "Importing rows…" : "Run CSV Import"}
            </button>
          </div>

          {importResult && (
            <div className={`catalogue-import-result${importResult.errors.length > 0 ? " has-errors" : ""}`} role={importResult.errors.length > 0 ? "alert" : "status"}>
              <strong>
                Import finished: {importResult.importedVariants} created,{" "}
                {importResult.updatedVariants} updated.
              </strong>

              {importResult.errors.length > 0 && (
                <div className="catalogue-attention" style={{ marginTop: "10px" }}>
                  <strong>Errors reported ({importResult.errors.length}):</strong>
                  <ul style={{ margin: "6px 0 0", paddingLeft: "20px" }}>
                    {importResult.errors.map((err, i) => (
                      <li key={i}>
                        Row {err.rowNumber}: {err.message}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {!loading && !loadError && <>
      {/* Package Rates (F5) */}
      <div className="panel" style={{ margin: "24px 0" }}>
        <h2 className="panel-title">Package Rates (per sq ft covered area · isb-rwp)</h2>
        <p className="catalogue-muted" style={{ marginBottom: "16px" }}>
          Reference rates for whole-project estimates across 3 stages and 3 tiers (9 rows).
        </p>

        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12px" }}>
            <thead>
              <tr style={{ borderBottom: "1px solid var(--line, #e1e3de)", textAlign: "left" }}>
                <th style={{ padding: "8px 10px" }}>Stage</th>
                <th style={{ padding: "8px 10px" }}>Tier</th>
                <th style={{ padding: "8px 10px" }}>Rate Low (PKR)</th>
                <th style={{ padding: "8px 10px" }}>Rate High (PKR)</th>
                <th style={{ padding: "8px 10px" }}>Updated on</th>
              </tr>
            </thead>
            <tbody>
              {packageRates.map((pkg) => (
                <tr key={pkg.id} style={{ borderBottom: "1px solid #f0efe9" }}>
                  <td style={{ padding: "10px", textTransform: "capitalize" }}>
                    {pkg.stage.replace("_", " ")}
                  </td>
                  <td style={{ padding: "10px", textTransform: "capitalize" }}>
                    {pkg.tier}
                  </td>
                  <td style={{ padding: "10px", fontWeight: 600 }}>
                    Rs {pkg.rate_low_pkr}
                  </td>
                  <td style={{ padding: "10px", fontWeight: 600 }}>
                    Rs {pkg.rate_high_pkr}
                  </td>
                  <td className="catalogue-muted" style={{ padding: "10px" }}>{pkg.updated_on}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recent Observations */}
      <div className="panel" style={{ margin: "24px 0" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h2 className="panel-title">Recent Rate Observations</h2>
          <Link href="/variants" className="small-link">
            View all variants →
          </Link>
        </div>

        {recentObservations.length === 0 ? (
          <div className="empty-state">No price observations recorded yet.</div>
        ) : (
          <div className="list">
            {recentObservations.map((obs) => (
              <div
                key={obs.id}
                className="list-row"
                style={{ padding: "12px 6px" }}
              >
                <div>
                  <strong>
                    {obs.catalogue_variants?.catalogue_materials?.name} —{" "}
                    {obs.catalogue_variants?.name}
                  </strong>
                  <small>
                    Kind: {obs.kind} · Area: {obs.area || "Unspecified"} · Source:{" "}
                    {obs.source} · Date: {obs.observed_on}
                  </small>
                </div>
                <div>
                  <span
                    className="status-pill"
                    style={{ fontWeight: 600, fontSize: "11px" }}
                  >
                    Rs {obs.rate_pkr}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      </>}
    </CatalogueShell>
  );
}

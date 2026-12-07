"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { CatalogueShell } from "@/components/catalogue-shell";
import { WORKSPACE_PAGE_SIZE, WorkspacePagination } from "@/components/workspace-pagination";
import { loadActiveVariants, loadCatalogueRates, type CatalogueVariantSummary } from "@/lib/catalogue-data";
import type { VariantRate } from "@/lib/database.types";

type VariantRow = CatalogueVariantSummary & {
  rate?: VariantRate;
};

export default function VariantsListPage() {
  const [variants, setVariants] = useState<VariantRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [search, setSearch] = useState("");
  const [selectedStage, setSelectedStage] = useState("all");
  const [selectedTier, setSelectedTier] = useState("all");
  const [page, setPage] = useState(0);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [rows, rates] = await Promise.all([loadActiveVariants(), loadCatalogueRates()]);
        if (!active) return;
        const ratesMap = new Map(rates.map((rate) => [rate.variant_id, rate]));
        setVariants(rows.map((row) => ({ ...row, rate: ratesMap.get(row.id) })));
        setLoading(false);
      } catch (cause: unknown) {
        if (active) {
          setError(cause instanceof Error ? cause.message : "Could not load variants.");
          setLoading(false);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const filteredVariants = useMemo(() => {
    const q = search.trim().toLowerCase();
    return variants.filter((v) => {
      if (selectedStage !== "all" && v.stage !== selectedStage) return false;
      if (selectedTier !== "all" && v.tier !== selectedTier) return false;
      if (!q) return true;
      return (
        v.name.toLowerCase().includes(q) ||
        v.material_name.toLowerCase().includes(q) ||
        v.item_name.toLowerCase().includes(q) ||
        v.styles.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [variants, search, selectedStage, selectedTier]);

  return (
    <CatalogueShell title="Catalogue Variants">
      <div className="page-heading">
        <div>
          <p className="eyebrow">MASTER CATALOGUE DIRECTORY</p>
          <h1>All Variants ({loading || error ? "—" : variants.length})</h1>
          <p>
            Current installed price ranges, percentile calculations and observation counts.
          </p>
        </div>
        <div className="catalogue-heading-actions">
          <Link className="button button-quiet" href="/coverage">
            View coverage list →
          </Link>
          <Link className="button button-dark" href="/prices/new">
            ＋ Add price
          </Link>
        </div>
      </div>

      {error && <p className="form-error" role="alert">{error}</p>}

      {/* Search and Filters */}
      <div
        className="panel catalogue-filters"
      >
        <label className="field" style={{ margin: 0 }}>
          <span>Search variant or material</span>
          <input
            type="text"
            placeholder="Search by name, item, style..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(0); }}
          />
        </label>

        <label className="field" style={{ margin: 0 }}>
          <span>Stage</span>
          <select
            value={selectedStage}
            onChange={(e) => { setSelectedStage(e.target.value); setPage(0); }}
          >
            <option value="all">All stages</option>
            <option value="grey_structure">Grey structure</option>
            <option value="finishing">Finishing</option>
            <option value="services">Services</option>
          </select>
        </label>

        <label className="field" style={{ margin: 0 }}>
          <span>Tier</span>
          <select
            value={selectedTier}
            onChange={(e) => { setSelectedTier(e.target.value); setPage(0); }}
          >
            <option value="all">All tiers</option>
            <option value="basic">Basic</option>
            <option value="standard">Standard</option>
            <option value="premium">Premium</option>
          </select>
        </label>
      </div>

      {loading ? (
        <main className="loading-screen" style={{ minHeight: "200px" }}>
          Loading variants catalogue…
        </main>
      ) : error ? null : filteredVariants.length === 0 ? (
        <div className="empty-state">
          No variants matched your search criteria.
        </div>
      ) : (
        <>
        <div className="list">
          {filteredVariants.slice(page * WORKSPACE_PAGE_SIZE, (page + 1) * WORKSPACE_PAGE_SIZE).map((variant, index) => {
            const rate = variant.rate;
            const points = rate?.data_points ?? 0;
            const hasRange = rate && rate.installed_low !== null && rate.installed_high !== null;

            return (
              <div
                key={variant.id}
                className="list-row catalogue-list-row"
                style={{
                  padding: "18px 14px",
                  background: index % 2 === 0 ? "transparent" : "var(--surface-soft, #f8faf7)",
                }}
              >
                <div className="catalogue-list-details">
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                    <strong>
                      {variant.material_name} — {variant.name}
                    </strong>
                    <span className="status-pill status-draft">{variant.item_name}</span>
                    <span className="status-pill">{variant.tier}</span>
                    <span className="catalogue-muted">
                      Wastage: {variant.wastage_pct}%
                    </span>
                  </div>

                  <div style={{ marginTop: "8px", display: "flex", gap: "14px", flexWrap: "wrap", fontSize: "14px" }}>
                    <span>
                      Installed range:{" "}
                      <strong style={{ color: "var(--green, #335c4e)" }}>
                        {hasRange
                          ? `Rs ${rate.installed_low} – Rs ${rate.installed_high} / ${variant.unit}`
                          : "Pending data"}
                      </strong>
                    </span>

                    {rate && rate.material_low !== null && rate.material_high !== null && (
                      <span className="catalogue-muted">
                        Material: Rs {rate.material_low} – {rate.material_high}
                      </span>
                    )}

                    {rate && (
                      <span className="catalogue-muted">
                        Labour: Rs {rate.labour_low} – {rate.labour_high}
                      </span>
                    )}
                  </div>

                  <div style={{ marginTop: "6px", display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                    <span className="catalogue-muted">
                      {points} {points === 1 ? "price point" : "price points"} recorded
                    </span>

                    {rate?.limited_data && (
                      <span
                        className="status-pill catalogue-warning"
                      >
                        Limited data (&lt;3 prices)
                      </span>
                    )}

                    {rate?.is_stale && points > 0 && (
                      <span
                        className="status-pill catalogue-danger"
                      >
                        Stale (&gt;90 days)
                      </span>
                    )}

                    {rate?.latest_on && (
                      <span className="catalogue-muted">
                        Latest: {rate.latest_on}
                      </span>
                    )}
                  </div>
                </div>

                <div style={{ flexShrink: 0 }}>
                  <Link
                    href={`/prices/new?variantId=${variant.id}`}
                    prefetch={false}
                    className="button button-quiet"
                    style={{ padding: "0 14px" }}
                  >
                    ＋ Add price
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
        <WorkspacePagination page={page} hasMore={(page + 1) * WORKSPACE_PAGE_SIZE < filteredVariants.length} loading={false} previous={() => setPage(page - 1)} next={() => setPage(page + 1)} />
        </>
      )}
    </CatalogueShell>
  );
}

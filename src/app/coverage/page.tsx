"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { CatalogueShell } from "@/components/catalogue-shell";
import { WORKSPACE_PAGE_SIZE, WorkspacePagination } from "@/components/workspace-pagination";
import { loadActiveVariants, loadCatalogueRates } from "@/lib/catalogue-data";
import type { VariantRate } from "@/lib/database.types";

type CoverageVariant = {
  id: string;
  name: string;
  unit: string;
  tier: string;
  wastage_pct: number;
  material_name: string;
  item_name: string;
  stage: string;
  rate?: VariantRate;
  reason: string;
  daysSinceLastPrice: number | null;
};

export default function CoveragePage() {
  const [items, setItems] = useState<CoverageVariant[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [stageFilter, setStageFilter] = useState<string>("all");
  const [page, setPage] = useState(0);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [variants, rates] = await Promise.all([loadActiveVariants(), loadCatalogueRates()]);
        if (!active) return;
        const ratesMap = new Map(rates.map((rate) => [rate.variant_id, rate]));

        const today = new Date();
        const thirtyDaysAgo = new Date();
        thirtyDaysAgo.setDate(today.getDate() - 30);
        const thirtyDaysAgoStr = thirtyDaysAgo.toISOString().split("T")[0];

        const pending: CoverageVariant[] = [];

        for (const row of variants) {
          const rate = ratesMap.get(row.id);
          const dataPoints = rate?.data_points ?? 0;
          const latestOn = rate?.latest_on ?? null;

          const needsMorePoints = dataPoints < 3;
          const isOlderThan30Days = !latestOn || latestOn < thirtyDaysAgoStr;

          if (needsMorePoints || isOlderThan30Days || rate?.installed_low == null || rate?.installed_high == null) {
            let reason = "";
            let daysSince: number | null = null;

            if (latestOn) {
              const diffMs = today.getTime() - new Date(latestOn).getTime();
              daysSince = Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
            }

            if (dataPoints === 0) {
              reason = "No prices recorded yet";
            } else if (rate?.installed_low == null || rate?.installed_high == null) {
              reason = "No recent material price recorded";
            } else if (needsMorePoints && isOlderThan30Days) {
              reason = `Only ${dataPoints} ${dataPoints === 1 ? "price" : "prices"} · Last price ${daysSince} days ago`;
            } else if (needsMorePoints) {
              reason = `Only ${dataPoints} ${dataPoints === 1 ? "price" : "prices"} (limited data)`;
            } else {
              reason = `No recent prices (latest was ${daysSince} days ago)`;
            }

            pending.push({
              id: row.id,
              name: row.name,
              unit: row.unit,
              tier: row.tier,
              wastage_pct: row.wastage_pct,
              material_name: row.material_name,
              item_name: row.item_name,
              stage: row.stage,
              rate,
              reason,
              daysSinceLastPrice: daysSince,
            });
          }
        }

        // Oldest first: nulls first (never priced), then earliest latest_on
        pending.sort((a, b) => {
          const dateA = a.rate?.latest_on ? new Date(a.rate.latest_on).getTime() : 0;
          const dateB = b.rate?.latest_on ? new Date(b.rate.latest_on).getTime() : 0;
          if (dateA !== dateB) return dateA - dateB;
          return a.name.localeCompare(b.name);
        });

        setItems(pending);
        setLoading(false);
      } catch (cause: unknown) {
        if (active) {
          setError(cause instanceof Error ? cause.message : "Could not load pricing coverage.");
          setLoading(false);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const filteredItems = useMemo(() => {
    if (stageFilter === "all") return items;
    return items.filter((item) => item.stage === stageFilter);
  }, [items, stageFilter]);

  return (
    <CatalogueShell title="Price Coverage">
      <div className="page-heading">
        <div>
          <p className="eyebrow">FIELD PRICE COLLECTION</p>
          <h1>Coverage Checklist</h1>
          <p>
            Variants with no material range, fewer than 3 prices, or no prices
            recorded in the last 30 days. Work through top to bottom.
          </p>
        </div>
        <Link className="button button-dark" href="/prices/new">
          ＋ Add price
        </Link>
      </div>

      {error && <p className="form-error" role="alert">{error}</p>}

      {/* Filter Tabs */}
      {!loading && !error && <div style={{ display: "flex", gap: "8px", margin: "16px 0 24px", flexWrap: "wrap" }}>
        {[
          { key: "all", label: `All pending (${items.length})` },
          {
            key: "finishing",
            label: `Finishing (${items.filter((i) => i.stage === "finishing").length})`,
          },
          {
            key: "grey_structure",
            label: `Grey structure (${items.filter((i) => i.stage === "grey_structure").length})`,
          },
          {
            key: "services",
            label: `Services (${items.filter((i) => i.stage === "services").length})`,
          },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            className={stageFilter === tab.key ? "button button-dark" : "button button-quiet"}
            style={{ padding: "0 12px" }}
            onClick={() => { setStageFilter(tab.key); setPage(0); }}
          >
            {tab.label}
          </button>
        ))}
      </div>}

      {loading ? (
        <main className="loading-screen" style={{ minHeight: "200px" }}>
          Scanning pricing coverage…
        </main>
      ) : error ? null : filteredItems.length === 0 ? (
        <div className="panel" style={{ textAlign: "center", padding: "40px" }}>
          <h2>All variants are covered!</h2>
          <p className="catalogue-muted" style={{ marginTop: "8px" }}>
            Every active variant has a material range, at least 3 price points and
            an observation within the last 30 days.
          </p>
          <Link
            className="button button-quiet"
            href="/variants"
            style={{ marginTop: "16px" }}
          >
            View all variants →
          </Link>
        </div>
      ) : (
        <>
        <div className="list">
          {filteredItems.slice(page * WORKSPACE_PAGE_SIZE, (page + 1) * WORKSPACE_PAGE_SIZE).map((variant, index) => {
            const installedLow = variant.rate?.installed_low;
            const installedHigh = variant.rate?.installed_high;

            return (
              <div
                key={variant.id}
                className="list-row catalogue-list-row"
                style={{
                  padding: "16px 14px",
                  background: index % 2 === 0 ? "transparent" : "var(--surface-soft, #f7f9f6)",
                }}
              >
                <div className="catalogue-list-details">
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                    <strong>
                      {variant.material_name} — {variant.name}
                    </strong>
                    <span className="status-pill status-draft">
                      {variant.item_name}
                    </span>
                    <span className="status-pill">
                      Tier: {variant.tier}
                    </span>
                  </div>

                  <div className="catalogue-attention" style={{ marginTop: "6px", fontWeight: 500 }}>
                    ⚠ {variant.reason}
                  </div>

                  <div className="catalogue-muted" style={{ marginTop: "4px" }}>
                    Unit: {variant.unit} · Wastage: {variant.wastage_pct}% · Current range:{" "}
                    {installedLow != null && installedHigh != null
                      ? `Rs ${installedLow} – Rs ${installedHigh}`
                      : "No range calculated yet"}
                  </div>
                </div>

                <div style={{ flexShrink: 0 }}>
                  <Link
                    href={`/prices/new?variantId=${variant.id}`}
                    prefetch={false}
                    className="button button-dark"
                    style={{ padding: "0 14px" }}
                  >
                    ＋ Add price
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
        <WorkspacePagination page={page} hasMore={(page + 1) * WORKSPACE_PAGE_SIZE < filteredItems.length} loading={false} previous={() => setPage(page - 1)} next={() => setPage(page + 1)} />
        </>
      )}
    </CatalogueShell>
  );
}

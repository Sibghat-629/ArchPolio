"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { CatalogueShell } from "@/components/catalogue-shell";
import { loadActiveVariants, loadCatalogueRates, type CatalogueVariantSummary } from "@/lib/catalogue-data";
import type { RateObservationSource, VariantRate } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/client";
import { invalidatePlannerCatalogue } from "@/lib/home-planner";

function PricesNewForm() {
  const searchParams = useSearchParams();
  const initialVariantId = searchParams.get("variantId") || "";

  const [variants, setVariants] = useState<CatalogueVariantSummary[]>([]);
  const [ratesMap, setRatesMap] = useState<Record<string, VariantRate>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Form fields
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedVariantId, setSelectedVariantId] = useState(initialVariantId);
  const [materialRate, setMaterialRate] = useState("");
  const [labourRate, setLabourRate] = useState("");
  const [area, setArea] = useState("");
  const [source, setSource] = useState<RateObservationSource>("field");
  const todayStr = useMemo(() => new Date().toISOString().split("T")[0], []);
  const [observedOn, setObservedOn] = useState(todayStr);
  const [sourceNote, setSourceNote] = useState("");

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [rows, rates] = await Promise.all([loadActiveVariants(), loadCatalogueRates()]);
        if (!active) return;
        setVariants(rows);
        const map: Record<string, VariantRate> = {};
        for (const r of rates) {
          map[r.variant_id] = r;
        }
        setRatesMap(map);
        setLoading(false);
      } catch (cause: unknown) {
        if (active) {
          setError(cause instanceof Error ? cause.message : "Could not load catalogue.");
          setLoading(false);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const selectedVariant = useMemo(
    () => variants.find((v) => v.id === selectedVariantId) ?? null,
    [variants, selectedVariantId]
  );

  const selectedRate = selectedVariantId ? ratesMap[selectedVariantId] : null;

  const filteredVariants = useMemo(() => {
    const q = searchQuery.toLowerCase();
    const matches = !q.trim() ? variants.slice(0, 50) : variants
      .filter(
        (v) =>
          v.name.toLowerCase().includes(q) ||
          v.material_name.toLowerCase().includes(q) ||
          v.item_name.toLowerCase().includes(q)
      )
      .slice(0, 30);
    const selected = variants.find((variant) => variant.id === selectedVariantId);
    return selected && !matches.some((variant) => variant.id === selected.id) ? [selected, ...matches] : matches;
  }, [variants, searchQuery, selectedVariantId]);

  async function handleSave(keepContextForNext: boolean) {
    setError("");
    setSuccess("");

    if (!selectedVariant) {
      setError("Please search and select a variant first.");
      return;
    }

    const matNum = materialRate.trim() ? Number(materialRate.trim()) : null;
    const labNum = labourRate.trim() ? Number(labourRate.trim()) : null;

    if (matNum === null && labNum === null) {
      setError("Please enter at least a Material rate, a Labour rate, or both.");
      return;
    }

    if (matNum !== null && (!Number.isFinite(matNum) || matNum <= 0)) {
      setError("Material rate must be a valid number greater than zero.");
      return;
    }

    if (labNum !== null && (!Number.isFinite(labNum) || labNum <= 0)) {
      setError("Labour rate must be a valid number greater than zero.");
      return;
    }

    if (!observedOn || observedOn > todayStr) {
      setError("Enter an observation date that is not in the future.");
      return;
    }

    setSaving(true);
    const supabase = createClient();
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError || !auth.user) {
      setSaving(false);
      setError(authError?.message || "Please sign in again before saving.");
      return;
    }

    const observationsToInsert = [];

    if (matNum !== null) {
      observationsToInsert.push({
        variant_id: selectedVariantId,
        kind: "material" as const,
        rate_pkr: matNum,
        region: "isb-rwp",
        area: area.trim() || null,
        observed_on: observedOn,
        source,
        source_note: sourceNote.trim() || null,
        entered_by: auth.user.id,
      });
    }

    if (labNum !== null) {
      observationsToInsert.push({
        variant_id: selectedVariantId,
        kind: "labour" as const,
        rate_pkr: labNum,
        region: "isb-rwp",
        area: area.trim() || null,
        observed_on: observedOn,
        source,
        source_note: sourceNote.trim() || null,
        entered_by: auth.user.id,
      });
    }

    const { error: insertErr } = await supabase
      .from("rate_observations")
      .insert(observationsToInsert);

    if (insertErr) {
      setSaving(false);
      setError(insertErr.message);
      return;
    }
    invalidatePlannerCatalogue();

    const savedVariantTitle = `${selectedVariant.material_name} ${selectedVariant.name}`;
    const rateSummary = [
      matNum ? `Material: Rs ${matNum}` : null,
      labNum ? `Labour: Rs ${labNum}` : null,
    ]
      .filter(Boolean)
      .join(", ");

    setSuccess(`Saved rate for "${savedVariantTitle}" (${rateSummary}).`);

    const { data: updatedRate, error: rateError } = await supabase
      .from("variant_rates")
      .select("*")
      .eq("variant_id", selectedVariantId)
      .eq("region", "isb-rwp")
      .maybeSingle();
    if (rateError) {
      setError(`Price saved, but the updated range could not be loaded: ${rateError.message}`);
    } else if (updatedRate) {
      setRatesMap((current) => ({ ...current, [selectedVariantId]: updatedRate }));
    }
    setSaving(false);

    // Reset fields
    setMaterialRate("");
    setLabourRate("");
    setSelectedVariantId("");
    setSearchQuery("");

    if (!keepContextForNext) {
      setArea("");
      setSourceNote("");
      setSource("field");
      setObservedOn(todayStr);
    }
  }

  return (
    <CatalogueShell title="Add Price Observation">
      <div className="page-heading">
        <div>
          <p className="eyebrow">FIELD PRICING TOOL</p>
          <h1>Record Material Price</h1>
          <p>
            Quickly record shop quotes and field observations in Islamabad & Rawalpindi.
          </p>
        </div>
      </div>

      {error && <p className="form-error" role="alert">{error}</p>}
      {success && <p className="form-success" role="status">{success}</p>}

      <div className="form-card" style={{ maxWidth: "680px" }}>
        {/* Step 1: Search Variant */}
        <div className="form-section">
          <h2>1. Select Variant</h2>
          <p>Search by material name, variant option, or category.</p>

          <label className="field">
            <span>Search catalogue</span>
            <input
              type="text"
              placeholder="e.g. Porcelain tile, 60x120, Margalla..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </label>

          <label className="field">
            <span>Matching variant ({filteredVariants.length} available)</span>
            <select
              value={selectedVariantId}
              onChange={(e) => {
                setSelectedVariantId(e.target.value);
                setSuccess("");
              }}
            >
              <option value="">— Select variant from list —</option>
              {filteredVariants.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.material_name} · {v.name} ({v.item_name} / {v.unit})
                </option>
              ))}
            </select>
          </label>

          {selectedVariant && (
            <div
              style={{
                marginTop: "12px",
                padding: "12px 14px",
                background: "var(--surface-soft, #f4f6f3)",
                border: "1px solid var(--line, #e2e5e0)",
                borderRadius: "3px",
                fontSize: "12px",
                display: "grid",
                gap: "4px",
              }}
            >
              <div>
                <strong>
                  {selectedVariant.material_name} — {selectedVariant.name}
                </strong>
              </div>
              <div className="catalogue-muted">
                Stage: {selectedVariant.stage} · Unit: {selectedVariant.unit} ·
                Tier: {selectedVariant.tier} · Wastage: {selectedVariant.wastage_pct}%
              </div>
              {selectedRate && (
                <div style={{ marginTop: "4px", color: "var(--green, #335c4e)" }}>
                  Current range:{" "}
                  <strong>
                    {selectedRate.installed_low != null && selectedRate.installed_high != null
                      ? `Rs ${selectedRate.installed_low} – Rs ${selectedRate.installed_high} / ${selectedVariant.unit}`
                      : "Pending observations"}
                  </strong>{" "}
                  ({selectedRate.data_points} observations recorded)
                </div>
              )}
            </div>
          )}
        </div>

        {/* Step 2: Enter Rates */}
        <div className="form-section">
          <h2>2. Enter Price Rates</h2>
          <p>
            Enter material rate, labour rate, or both. Must be greater than 0.
          </p>

          <div className="field-grid">
            <label className="field">
              <span>
                Material rate (PKR / {selectedVariant?.unit || "unit"})
              </span>
              <input
                type="number"
                step="any"
                min="0.01"
                placeholder="e.g. 280"
                value={materialRate}
                onChange={(e) => setMaterialRate(e.target.value)}
              />
            </label>

            <label className="field">
              <span>
                Labour rate (PKR / {selectedVariant?.unit || "unit"})
              </span>
              <input
                type="number"
                step="any"
                min="0.01"
                placeholder="e.g. 45"
                value={labourRate}
                onChange={(e) => setLabourRate(e.target.value)}
              />
            </label>
          </div>
        </div>

        {/* Step 3: Source, Area & Date */}
        <div className="form-section">
          <h2>3. Observation Details</h2>
          <p>Field location and source context.</p>

          <div className="field-grid">
            <label className="field">
              <span>Area / Shop name</span>
              <input
                type="text"
                placeholder="e.g. Golra Road, I-9, DHA Phase 2"
                value={area}
                onChange={(e) => setArea(e.target.value)}
              />
            </label>

            <label className="field">
              <span>Source</span>
              <select
                value={source}
                onChange={(e) =>
                  setSource(e.target.value as RateObservationSource)
                }
              >
                <option value="field">Field observation (Shop)</option>
                <option value="quote">Contractor / Supplier Quote</option>
                <option value="published">Published price list</option>
                <option value="schedule">Official schedule of rates</option>
                <option value="upload">Spreadsheet upload</option>
              </select>
            </label>

            <label className="field">
              <span>Date observed</span>
              <input
                type="date"
                max={todayStr}
                value={observedOn}
                onChange={(e) => setObservedOn(e.target.value)}
              />
            </label>

            <label className="field">
              <span>Source note (optional)</span>
              <input
                type="text"
                placeholder="e.g. Wholesale discount, cash payment"
                value={sourceNote}
                onChange={(e) => setSourceNote(e.target.value)}
              />
            </label>
          </div>
        </div>

        {/* Actions */}
        <div
          className="form-actions"
          style={{ justifyContent: "space-between", flexWrap: "wrap", gap: "10px" }}
        >
          <button
            type="button"
            className="button button-quiet"
            disabled={saving || loading}
            onClick={() => handleSave(false)}
          >
            {saving ? "Saving…" : "Save price"}
          </button>

          <button
            type="button"
            className="button button-dark"
            disabled={saving || loading}
            onClick={() => handleSave(true)}
            style={{ minWidth: "150px" }}
          >
            {saving ? "Saving…" : "Save and next →"}
          </button>
        </div>
      </div>
    </CatalogueShell>
  );
}

export default function PricesNewPage() {
  return (
    <Suspense fallback={<main className="loading-screen">Loading price form…</main>}>
      <PricesNewForm />
    </Suspense>
  );
}

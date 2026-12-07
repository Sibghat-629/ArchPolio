"use client";

import Link from "next/link";
import { useEffect, useEffectEvent, useRef, useState, type ChangeEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { compareBudget, fitBudget, type BudgetOption, type BudgetResult } from "@/lib/home-budget";
import { createPlannerBackup, isPlannerDraft, MAX_BACKUP_BYTES, readPlannerBackup } from "@/lib/planner-backup";
import {
  PLANNER_STORAGE_KEY, formatAmount, itemForVariant, lineRange, newDraft, priceRange, rateForVariant, totalRange, unitLabel, variantById, variantsForItem,
  type PlannerCatalogue, type PlannerDraft, type PlannerLine, type PlannerRoom,
} from "@/lib/home-planner";
import { createClient } from "@/lib/supabase/client";
import { LoadState, PlannerShell, RateText, usePlannerCatalogue } from "@/components/home-planner-shell";

function referralCode() {
  const cookie = document.cookie.split("; ").find((entry) => entry.startsWith("home_planner_ref="));
  return cookie ? decodeURIComponent(cookie.slice("home_planner_ref=".length)) : null;
}

export async function initializeHomeowner() {
  const { error } = await createClient().rpc("initialize_homeowner", { referral_code: referralCode() });
  if (error) throw new Error(error.message);
}

function reorder<T>(entries: T[], index: number, direction: number): T[] {
  const next = index + direction;
  if (next < 0 || next >= entries.length) return entries;
  const result = [...entries];
  [result[index], result[next]] = [result[next], result[index]];
  return result;
}

function optionsFor(catalogue: PlannerCatalogue): BudgetOption[] {
  return catalogue.variants.flatMap((variant) => {
    const item = itemForVariant(catalogue, variant);
    const rate = rateForVariant(catalogue, variant.id);
    return variant.is_active && item && rate?.installed_low != null && rate.installed_high != null
      ? [{ itemId: item.id, materialId: variant.material_id, variantId: variant.id, unit: variant.unit, tier: variant.tier, low: rate.installed_low, high: rate.installed_high }]
      : [];
  });
}

function savePayload(draft: PlannerDraft) {
  return {
    id: draft.id, title: draft.title.trim(), covered_area_sqft: draft.coveredArea, budget_pkr: draft.budget,
    rooms: draft.rooms.map((room, position) => ({
      name: room.name.trim(), position,
      lines: room.lines.map((line, linePosition) => ({
        item_id: line.itemId, variant_id: line.variantId, quantity: line.quantity, position: linePosition,
      })),
    })),
  };
}

function validationError(draft: PlannerDraft, catalogue: PlannerCatalogue): string | null {
  if (!draft.title.trim() || draft.rooms.some((room) => !room.name.trim()) ||
      draft.rooms.some((room) => room.lines.some((line) => {
        const variant = variantById(catalogue, line.variantId);
        return !variant || itemForVariant(catalogue, variant)?.id !== line.itemId || !Number.isFinite(line.quantity) || line.quantity <= 0;
      }))) return "Enter a plan title and room names, and select a variant with a positive quantity for every line.";
  if ((draft.budget !== null && (!Number.isFinite(draft.budget) || draft.budget <= 0)) ||
      (draft.coveredArea !== null && (!Number.isFinite(draft.coveredArea) || draft.coveredArea <= 0))) {
    return "Covered area and budget must be positive when provided.";
  }
  return null;
}

export function PlanBuilder() {
  const { catalogue, error: catalogueError, retry: retryCatalogue } = usePlannerCatalogue();
  const params = useSearchParams();
  const router = useRouter();
  const [draft, setDraft] = useState<PlannerDraft | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [syncStatus, setSyncStatus] = useState<"local" | "pending" | "saving" | "saved" | "signed-out" | "error">("local");
  const [syncError, setSyncError] = useState("");
  const [syncBlocked, setSyncBlocked] = useState(false);
  const [otherTab, setOtherTab] = useState(false);
  const [fit, setFit] = useState<BudgetResult | null>(null);
  const [addRoom, setAddRoom] = useState("");
  const autoSaveStarted = useRef(false);
  const latestDraft = useRef<PlannerDraft | null>(null);
  const latestStorage = useRef<string | null>(null);
  const savingRef = useRef(false);
  const needsAdoption = useRef(false);

  useEffect(() => {
    Promise.resolve().then(() => { try {
      const stored = localStorage.getItem(PLANNER_STORAGE_KEY);
      latestStorage.current = stored;
      if (!stored) { const initial = newDraft(); latestDraft.current = initial; setDraft(initial); return; }
      const parsed: unknown = JSON.parse(stored);
      if (!isPlannerDraft(parsed)) throw new Error("The stored plan is invalid.");
      needsAdoption.current = !parsed.id && !parsed.ownerId;
      const initial = { ...parsed, dirty: parsed.dirty ?? true };
      latestDraft.current = initial;
      setDraft(initial);
    } catch (cause) {
      setError(cause instanceof Error ? `Could not open your saved browser plan: ${cause.message}` : "Could not open your saved browser plan.");
    } });
  }, []);

  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (event.storageArea === localStorage && (event.key === PLANNER_STORAGE_KEY || event.key === null) && event.newValue !== latestStorage.current) {
        setOtherTab(true);
        setSyncBlocked(true);
        setSyncStatus("error");
        setSyncError("The browser draft changed in another tab. Download a backup of this tab's work, then reload before continuing.");
      }
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  function changeDraft(next: PlannerDraft, markDirty = true) {
    try {
      if (localStorage.getItem(PLANNER_STORAGE_KEY) !== latestStorage.current) {
        setOtherTab(true);
        setSyncBlocked(true);
        setSyncStatus("error");
        setSyncError("The browser draft changed in another tab. Download a backup of this tab's work, then reload before continuing.");
        return false;
      }
      const updated = markDirty ? { ...next, dirty: true } : next;
      const serialized = JSON.stringify(updated);
      localStorage.setItem(PLANNER_STORAGE_KEY, serialized);
      latestStorage.current = serialized;
      latestDraft.current = updated;
      setDraft(updated);
      if (markDirty && !syncBlocked) setSyncStatus("pending");
      setFit(null);
      setError("");
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? `Could not save your plan in this browser: ${cause.message}` : "Could not save your plan in this browser.");
      return false;
    }
  }

  function updateRoom(roomId: string, update: (room: PlannerRoom) => PlannerRoom) {
    if (draft) changeDraft({ ...draft, rooms: draft.rooms.map((room) => room.id === roomId ? update(room) : room) });
  }

  function updateLine(roomId: string, lineId: string, update: (line: PlannerLine) => PlannerLine) {
    updateRoom(roomId, (room) => ({ ...room, lines: room.lines.map((line) => line.id === lineId ? update(line) : line) }));
  }

  async function savePlan(automatic = false) {
    const snapshot = latestDraft.current;
    if (!snapshot || !catalogue || restoring || savingRef.current || otherTab) return;
    const invalid = validationError(snapshot, catalogue);
    if (invalid) { if (!automatic) setError(invalid); return; }
    setError("");
    setSyncError("");
    savingRef.current = true;
    setSaving(true);
    setSyncStatus("saving");
    try {
      const supabase = createClient();
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError && authError.name !== "AuthSessionMissingError") throw authError;
      if (!user) {
        setSyncStatus("signed-out");
        setSyncBlocked(true);
        if (!automatic) router.push("/login?next=%2Fplan%3Fautosave%3D1");
        return;
      }
      if (automatic && needsAdoption.current && params.get("autosave") !== "1") {
        throw new Error("This existing browser draft is not linked to an account. Select Retry save to save it to the account currently signed in.");
      }
      if (snapshot.id && (snapshot.revision == null || !snapshot.ownerId)) {
        throw new Error("This older browser draft has no saved version. Open the saved plan or save this draft as a new copy.");
      }
      if (snapshot.ownerId && snapshot.ownerId !== user.id) {
        throw new Error("This browser draft belongs to another account. Sign in to that account or save a new copy.");
      }
      await initializeHomeowner();
      const { data, error: saveError } = await supabase.rpc("save_home_plan_checked", {
        plan_data: savePayload(snapshot), expected_revision: snapshot.revision ?? null,
      });
      if (saveError) {
        if (saveError.message.includes("PLAN_VERSION_CONFLICT")) throw new Error("This plan changed elsewhere. Open the latest saved plan or save this draft as a new copy.");
        throw new Error(saveError.message);
      }
      if (!data || typeof data !== "object" || Array.isArray(data) ||
          typeof data.id !== "string" || typeof data.share_id !== "string" || data.owner_id !== user.id ||
          typeof data.revision !== "number" || !Number.isSafeInteger(data.revision)) throw new Error("The server returned an invalid saved plan.");
      const current = latestDraft.current;
      if (!current) throw new Error("Plan saved, but the browser draft could not be updated.");
      if (!changeDraft({ ...current, id: data.id, shareId: data.share_id, ownerId: user.id, revision: data.revision, dirty: current !== snapshot }, false)) {
        setSyncBlocked(true);
        setSyncStatus("error");
        return;
      }
      needsAdoption.current = false;
      setSyncBlocked(false);
      setSyncStatus(current === snapshot ? "saved" : "pending");
      if (params.get("autosave")) router.replace("/plan");
    } catch (cause) {
      setSyncError(cause instanceof Error ? cause.message : "Could not save your plan.");
      setSyncStatus("error");
      setSyncBlocked(true);
    } finally { savingRef.current = false; setSaving(false); }
  }

  const autoSave = useEffectEvent(() => { void savePlan(true); });
  useEffect(() => {
    if (draft && catalogue && params.get("autosave") === "1" && !autoSaveStarted.current) {
      autoSaveStarted.current = true;
      autoSave();
    }
  }, [draft, catalogue, params]);

  useEffect(() => {
    if (!draft?.dirty || !catalogue || saving || restoring || syncBlocked || otherTab || validationError(draft, catalogue)) return;
    const timer = window.setTimeout(() => autoSave(), 1500);
    return () => window.clearTimeout(timer);
  }, [draft, catalogue, saving, restoring, syncBlocked, otherTab]);

  function runFit() {
    if (!draft || !catalogue) return;
    try {
      const lines = draft.rooms.flatMap((room) => room.lines);
      const budgetLines = lines.map((line) => {
        const variant = variantById(catalogue, line.variantId);
        if (!variant || itemForVariant(catalogue, variant)?.id !== line.itemId) throw new Error("Select an item and variant for every line.");
        return { id: line.id, itemId: line.itemId, materialId: variant.material_id, unit: variant.unit, quantity: line.quantity };
      });
      setFit(fitBudget(budgetLines, optionsFor(catalogue), draft.budget ?? 0));
      setError("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not fit the plan to your budget."); }
  }

  function downloadBackup() {
    if (!draft) return;
    try {
      const url = URL.createObjectURL(new Blob([createPlannerBackup(draft)], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "home-plan-backup.json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setError("");
      setNotice("Backup download started. It is not automatically saved to your account.");
    } catch (cause) {
      setError(cause instanceof Error ? `Could not download backup: ${cause.message}` : "Could not download backup.");
    }
  }

  async function restoreBackup(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    setRestoring(true);
    try {
      if (file.size > MAX_BACKUP_BYTES) throw new Error("The backup exceeds the 2 MB limit.");
      const restored = readPlannerBackup(await file.text());
      if (!window.confirm("Restore this backup? It will replace your current browser draft. Save or download the current draft first if needed.")) return;
      autoSaveStarted.current = true;
      if (changeDraft(restored)) {
        needsAdoption.current = false;
        setSyncBlocked(false);
        setSyncError("");
        setNotice("Backup restored as a new draft. If signed in, a complete draft will save as a new plan.");
        router.replace("/plan");
      }
    } catch (cause) {
      setError(cause instanceof Error ? `Could not restore backup: ${cause.message}` : "Could not restore backup.");
    } finally { setRestoring(false); }
  }

  if (!catalogue || !draft) return <PlannerShell>
    {error ? <p className="hp-error" role="alert">{error}</p> : <LoadState error={catalogueError} retry={retryCatalogue} />}
    {!draft && <label>Restore a backup<input type="file" accept=".json,application/json" disabled={saving || restoring} onChange={(event) => void restoreBackup(event)} /></label>}
  </PlannerShell>;
  const pendingVariantId = params.get("variant");
  const selectedVariant = pendingVariantId ? variantById(catalogue, pendingVariantId) : undefined;
  const pendingVariant = selectedVariant?.is_active ? selectedVariant : undefined;
  const allLines = draft.rooms.flatMap((room) => room.lines);
  const total = totalRange(allLines, catalogue);
  const invalid = validationError(draft, catalogue);
  return <PlannerShell><p className="hp-eyebrow">Room by room</p><h1>Your home plan.</h1><p className="hp-intro">Your draft is stored in this browser. Complete changes automatically sync to your account when you are signed in.</p>
    {error && <p className="hp-error" role="alert">{error}</p>}{notice && <p className="hp-success" role="status">{notice}</p>}
    {syncError && <p className="hp-error" role="alert">{syncError}</p>}
    <p className="hp-muted" role="status">{otherTab ? "Automatic saving paused." :
      saving ? "Saving to your account…" :
      syncStatus === "signed-out" ? "Saved in this browser only. Sign in to sync." :
      syncStatus === "error" ? "Automatic saving paused. Your draft is still in this browser." :
      draft.dirty && invalid ? "Saved in this browser only. Complete the required fields to sync." :
      draft.dirty ? "Saved in this browser; waiting to sync…" :
      syncStatus === "saved" ? "Saved to your account." : draft.id ? "Previously saved to an account." : "Your new draft is in this browser."}</p>
    <div className="hp-controls"><label>Plan title<input value={draft.title} onChange={(event) => changeDraft({ ...draft, title: event.target.value })} /></label>
      <label>Covered area (sq ft, optional)<input type="number" min="1" value={draft.coveredArea ?? ""} onChange={(event) => changeDraft({ ...draft, coveredArea: event.target.value ? Number(event.target.value) : null })} /></label>
      <label>Budget (PKR)<input type="number" min="1" value={draft.budget ?? ""} onChange={(event) => changeDraft({ ...draft, budget: event.target.value ? Number(event.target.value) : null })} /></label>
    </div>
    {pendingVariant && <div className="hp-card"><h3>Add {pendingVariant.name}</h3><p>Choose a room, or add one below first.</p><div className="hp-row"><label>Room<select value={addRoom} onChange={(event) => setAddRoom(event.target.value)}><option value="">Select a room</option>{draft.rooms.map((room) => <option value={room.id} key={room.id}>{room.name}</option>)}</select></label><button type="button" disabled={!draft.rooms.some((room) => room.id === addRoom)} onClick={() => {
      const item = itemForVariant(catalogue, pendingVariant);
      if (!item) { setError("This variant has no catalogue item."); return; }
      updateRoom(addRoom, (room) => ({ ...room, lines: [...room.lines, { id: crypto.randomUUID(), itemId: item.id, variantId: pendingVariant.id, quantity: 1 }] }));
      router.replace("/plan");
    }}>Add to room</button></div></div>}
    <div className="hp-stack hp-section">{draft.rooms.map((room, roomIndex) => {
      const roomTotal = totalRange(room.lines, catalogue);
      return <section className="hp-card" key={room.id}>
        <div className="hp-room-header"><label>Room name<input value={room.name} onChange={(event) => updateRoom(room.id, (entry) => ({ ...entry, name: event.target.value }))} /></label>
          <div className="hp-row hp-room-actions">
          <button className="hp-secondary" type="button" disabled={roomIndex === 0} onClick={() => changeDraft({ ...draft, rooms: reorder(draft.rooms, roomIndex, -1) })}>↑ Room</button>
          <button className="hp-secondary" type="button" disabled={roomIndex === draft.rooms.length - 1} onClick={() => changeDraft({ ...draft, rooms: reorder(draft.rooms, roomIndex, 1) })}>↓ Room</button>
          <button className="hp-secondary" type="button" onClick={() => changeDraft({ ...draft, rooms: draft.rooms.filter((entry) => entry.id !== room.id) })}>Remove room</button></div></div>
        {room.lines.map((line, lineIndex) => {
          const variant = variantById(catalogue, line.variantId);
          const range = lineRange(line, catalogue);
          return <div key={line.id}><hr className="hp-divider" /><div className="hp-row">
            <label>Item<select value={line.itemId} onChange={(event) => updateLine(room.id, line.id, (entry) => ({ ...entry, itemId: event.target.value, variantId: "" }))}><option value="">Select item</option>{catalogue.items.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            <label>Variant<select value={line.variantId} onChange={(event) => updateLine(room.id, line.id, (entry) => ({ ...entry, variantId: event.target.value }))}><option value="">Select variant</option>{variantsForItem(catalogue, line.itemId).filter((entry) => entry.is_active || entry.id === line.variantId).map((entry) => <option key={entry.id} value={entry.id}>{entry.name} · {entry.tier}{!entry.is_active ? " · no longer offered" : ""}</option>)}</select></label>
            <label>Quantity{variant ? ` (${unitLabel(variant.unit)})` : ""}<input type="number" min="0.01" step="any" value={line.quantity || ""} onChange={(event) => updateLine(room.id, line.id, (entry) => ({ ...entry, quantity: Number(event.target.value) }))} /></label>
          </div>{variant && <RateText rate={rateForVariant(catalogue, variant.id)} unit={variant.unit} variantId={variant.id} />}<p>Line total: <strong>{range ? priceRange(range.low, range.high) : "Unavailable"}</strong></p>
            <div className="hp-row"><button type="button" className="hp-secondary" disabled={lineIndex === 0} onClick={() => updateRoom(room.id, (entry) => ({ ...entry, lines: reorder(entry.lines, lineIndex, -1) }))}>↑ Line</button><button type="button" className="hp-secondary" disabled={lineIndex === room.lines.length - 1} onClick={() => updateRoom(room.id, (entry) => ({ ...entry, lines: reorder(entry.lines, lineIndex, 1) }))}>↓ Line</button><button type="button" className="hp-secondary" onClick={() => updateRoom(room.id, (entry) => ({ ...entry, lines: entry.lines.filter((value) => value.id !== line.id) }))}>Remove line</button></div>
          </div>;
        })}
        <hr className="hp-divider" /><p>Room total: <strong>{roomTotal ? priceRange(roomTotal.low, roomTotal.high) : "Unavailable until every line is priced"}</strong></p>
        <button type="button" className="hp-secondary" onClick={() => updateRoom(room.id, (entry) => ({ ...entry, lines: [...entry.lines, { id: crypto.randomUUID(), itemId: "", variantId: "", quantity: 1 }] }))}>Add line</button>
      </section>;
    })}</div>
    <div className="hp-actions"><button type="button" className="hp-secondary" onClick={() => changeDraft({ ...draft, rooms: [...draft.rooms, { id: crypto.randomUUID(), name: `Room ${draft.rooms.length + 1}`, lines: [] }] })}>Add room</button></div>
    <div className="hp-card"><h2>Plan total</h2><strong>{total ? priceRange(total.low, total.high) : "Unavailable until every line is priced"}</strong>
      <div className="hp-actions"><button type="button" onClick={runFit}>Fit to my budget</button><button type="button" className="hp-secondary" disabled={saving || restoring || otherTab} onClick={() => void savePlan()}>{saving ? "Saving…" : syncStatus === "signed-out" ? "Sign in to save" : syncBlocked ? "Retry save" : "Save now"}</button>
        {syncBlocked && draft.id && !otherTab && <button type="button" className="hp-secondary" disabled={saving || restoring} onClick={() => {
          if (window.confirm("Save this browser draft as a new plan? The original saved plan will not be changed.")) {
            if (changeDraft({ ...draft, id: null, shareId: null, ownerId: null, revision: null })) { needsAdoption.current = false; setSyncBlocked(false); setSyncError(""); setSyncStatus("pending"); }
          }
        }}>Save as new copy</button>}
        <button type="button" className="hp-secondary" disabled={saving || restoring || otherTab} onClick={() => { if (window.confirm("Start a new plan? The current browser draft will be replaced. Save or download it first if needed.")) { if (changeDraft(newDraft(), false)) { needsAdoption.current = false; setSyncBlocked(false); setSyncError(""); setSyncStatus("local"); setNotice(""); router.replace("/plan"); } } }}>Start a new plan</button></div>
      {draft.shareId && <p>Share read-only: <Link href={`/p/${draft.shareId}`}>{typeof window !== "undefined" ? window.location.origin : ""}/p/{draft.shareId}</Link></p>}
    </div>
    <section className="hp-card hp-section"><h2>Back up your draft</h2>
      <p>Download a private JSON backup or restore one on this device. Restoring replaces the browser draft and, when signed in, automatically saves a complete draft as a new plan; it does not update the original plan.</p>
      <div className="hp-actions"><button type="button" className="hp-secondary" onClick={downloadBackup}>Download backup</button><label>Restore backup<input type="file" accept=".json,application/json" disabled={saving || restoring || otherTab} onChange={(event) => void restoreBackup(event)} /></label></div>
    </section>
    {fit && <section className="hp-card hp-section"><h2>Budget suggestions</h2>
      <p>Suggested total: <strong>{priceRange(fit.low, fit.high)}</strong></p>
      <p className="hp-muted">Rule-based suggestions, not AI or a quote. They use current Islamabad &amp; Rawalpindi catalogue ranges and your quantities, comparing the high estimate to your budget. Suggestions stay within the same catalogue material and unit; lines are prioritised in their displayed order. Check suitability before applying.</p>
      {(() => {
        const comparison = compareBudget(total?.high ?? null, fit.high, draft.budget ?? 0);
        return <p>{comparison.over > 0 ? `Over budget by ${formatAmount(comparison.over)}.` : `${formatAmount(comparison.remaining)} remains against the high estimate.`}
          {comparison.change !== null && ` Compared with your current high estimate, this is ${comparison.change === 0 ? "unchanged" : `${formatAmount(Math.abs(comparison.change))} ${comparison.change < 0 ? "less" : "more"}`}.`}
        </p>;
      })()}
      {fit.overBy > 0 && <p className="hp-error">Starting options exceed your budget by {formatAmount(fit.overBy)}. Reduce quantities or remove lines.</p>}
      {fit.choices.map((choice, index) => {
        const line = allLines.find((entry) => entry.id === choice.lineId);
        const room = draft.rooms.find((entry) => entry.lines.some((item) => item.id === choice.lineId));
        const current = line ? variantById(catalogue, line.variantId) : undefined;
        const suggestion = variantById(catalogue, choice.option.variantId);
        return <div key={choice.lineId}><hr className="hp-divider" /><h3>{room?.name} · Line {index + 1}</h3>
          <p>Current: {current?.name ?? "Unavailable"}<br />Suggested: <strong>{suggestion?.name ?? "Unavailable"}</strong> · {choice.option.tier} · {line?.quantity} {unitLabel(choice.option.unit)}</p>
          <RateText rate={rateForVariant(catalogue, choice.option.variantId)} unit={choice.option.unit} variantId={choice.option.variantId} />
        </div>;
      })}
      {fit.missed.map((missed) => <p key={`${missed.lineId}-${missed.tier}`}>Line {allLines.findIndex((line) => line.id === missed.lineId) + 1}: {missed.tier} upgrade did not fit; adds {formatAmount(missed.additional)} to the high total.</p>)}
      <div className="hp-actions"><button type="button" onClick={() => changeDraft({ ...draft, rooms: draft.rooms.map((room) => ({ ...room, lines: room.lines.map((line) => ({ ...line, variantId: fit.choices.find((choice) => choice.lineId === line.id)?.option.variantId ?? line.variantId })) })) })}>Apply</button><button type="button" className="hp-secondary" onClick={() => setFit(null)}>Discard</button></div>
    </section>}
  </PlannerShell>;
}

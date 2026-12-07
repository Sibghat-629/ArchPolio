"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { HomePlan, Json } from "@/lib/database.types";
import { PLANNER_STORAGE_KEY, lineRange, priceRange, rateForVariant, totalRange, unitLabel, variantById, type PlannerDraft, type PlannerLine, type PlannerRoom } from "@/lib/home-planner";
import { loadAllRows } from "@/lib/paged-rows";
import { createClient } from "@/lib/supabase/client";
import { initializeHomeowner } from "@/components/home-plan";
import { LoadState, PlannerShell, RateText, usePlannerCatalogue } from "@/components/home-planner-shell";

export function SavedPlans() {
  const [plans, setPlans] = useState<HomePlan[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        await initializeHomeowner();
        const { data, error: queryError } = await createClient().from("plans").select("*").order("updated_at", { ascending: false });
        if (queryError) throw queryError;
        if (active) setPlans(data);
      } catch (cause) { if (active) setError(cause instanceof Error ? cause.message : "Could not load saved plans."); }
    }
    void load();
    return () => { active = false; };
  }, []);

  async function open(plan: HomePlan) {
    if (localStorage.getItem(PLANNER_STORAGE_KEY) && !window.confirm("Opening this plan replaces the current browser draft. Continue?")) return;
    setBusy(true);
    setError("");
    try {
      const db = createClient();
      const rooms = await loadAllRows((start, end) => db.from("plan_rooms").select("*", { count: "exact" }).eq("plan_id", plan.id).order("position").order("id").range(start, end));
      const lines = rooms.length
        ? await loadAllRows((start, end) => db.from("plan_lines").select("*", { count: "exact" }).in("room_id", rooms.map((room) => room.id)).order("position").order("id").range(start, end))
        : [];
      const { data: latest, error: revisionError } = await db.from("plans").select("revision").eq("id", plan.id).single();
      if (revisionError) throw new Error(revisionError.message);
      if (latest.revision !== plan.revision) throw new Error("This plan changed while it was opening. Refresh the list and try again.");
      const draft: PlannerDraft = {
        id: plan.id, shareId: plan.share_id, ownerId: plan.owner_id, revision: plan.revision, dirty: false,
        title: plan.title, coveredArea: plan.covered_area_sqft, budget: plan.budget_pkr,
        rooms: rooms.map((room) => ({
          id: room.id, name: room.name,
          lines: lines.filter((line) => line.room_id === room.id).map((line) => ({
            id: line.id, itemId: line.item_id, variantId: line.variant_id, quantity: line.quantity,
          })),
        })),
      };
      localStorage.setItem(PLANNER_STORAGE_KEY, JSON.stringify(draft));
      router.push("/plan");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not open this plan."); }
    finally { setBusy(false); }
  }

  return <PlannerShell><p className="hp-eyebrow">Your account</p><h1>Saved plans.</h1>
    <p className="hp-intro">Open a saved plan or share a read-only link.</p>
    {error && <p className="hp-error" role="alert">{error}</p>}
    {!plans && !error && <p>Loading plans…</p>}
    {plans?.length === 0 && <p>You have no saved plans yet. <Link href="/plan">Create a plan →</Link></p>}
    <div className="hp-stack">{plans?.map((plan) => <div className="hp-card" key={plan.id}><h3>{plan.title}</h3><p className="hp-muted">Updated {new Date(plan.updated_at).toLocaleDateString("en-PK")}</p><div className="hp-row"><button type="button" disabled={busy} onClick={() => void open(plan)}>Open plan</button><Link className="hp-button hp-secondary" href={`/p/${plan.share_id}`}>View share link</Link></div></div>)}</div>
  </PlannerShell>;
}

function parseSharedPlan(data: Json): { title: string; rooms: PlannerRoom[] } {
  if (!data || typeof data !== "object" || Array.isArray(data) || typeof data.title !== "string" || !Array.isArray(data.rooms)) throw new Error("Shared plan not found or invalid.");
  const rooms = data.rooms.map((room, roomIndex): PlannerRoom => {
    if (!room || typeof room !== "object" || Array.isArray(room) || typeof room.name !== "string" || !Array.isArray(room.lines)) throw new Error("Shared plan contains invalid rooms.");
    const lines = room.lines.map((line, lineIndex): PlannerLine => {
      if (!line || typeof line !== "object" || Array.isArray(line) || typeof line.item_id !== "string" ||
          typeof line.variant_id !== "string" || typeof line.quantity !== "number" || line.quantity <= 0) throw new Error("Shared plan contains invalid lines.");
      return { id: `${roomIndex}-${lineIndex}`, itemId: line.item_id, variantId: line.variant_id, quantity: line.quantity };
    });
    return { id: String(roomIndex), name: room.name, lines };
  });
  return { title: data.title, rooms };
}

export function SharedPlan({ shareId }: { shareId: string }) {
  const { catalogue, error: catalogueError, retry: retryCatalogue } = usePlannerCatalogue();
  const [plan, setPlan] = useState<{ title: string; rooms: PlannerRoom[] } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const { data, error: queryError } = await createClient().rpc("get_shared_plan", { share_id: shareId });
        if (queryError) throw queryError;
        const result = parseSharedPlan(data);
        if (active) setPlan(result);
      } catch (cause) { if (active) setError(cause instanceof Error ? cause.message : "Could not load shared plan."); }
    }
    void load();
    return () => { active = false; };
  }, [shareId]);
  if (!catalogue || !plan) return <PlannerShell><LoadState error={error || catalogueError} retry={!error && catalogueError ? retryCatalogue : undefined} /></PlannerShell>;
  const total = totalRange(plan.rooms.flatMap((room) => room.lines), catalogue);
  return <PlannerShell><p className="hp-eyebrow">Shared plan · read only</p><h1>{plan.title}</h1><p className="hp-intro">Prices are current catalogue ranges, not saved quotes.</p>
    <div className="hp-stack">{plan.rooms.map((room) => {
      const roomTotal = totalRange(room.lines, catalogue);
      return <section className="hp-card" key={room.id}><h2>{room.name}</h2>
        {room.lines.map((line) => {
          const variant = variantById(catalogue, line.variantId);
          const range = lineRange(line, catalogue);
          return <div key={line.id}><hr className="hp-divider" /><h3>{variant?.name ?? "Variant unavailable"}</h3><p>{line.quantity} {variant ? unitLabel(variant.unit) : "units"}</p>{variant && <RateText rate={rateForVariant(catalogue, variant.id)} unit={variant.unit} />}<p>Line total: <strong>{range ? priceRange(range.low, range.high) : "Unavailable"}</strong></p></div>;
        })}
        <p>Room total: <strong>{roomTotal ? priceRange(roomTotal.low, roomTotal.high) : "Unavailable"}</strong></p>
      </section>;
    })}<div className="hp-card"><h2>Plan total</h2><strong>{total ? priceRange(total.low, total.high) : "Unavailable"}</strong></div></div>
  </PlannerShell>;
}

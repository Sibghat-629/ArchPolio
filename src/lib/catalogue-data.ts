import type { CatalogueVariant, VariantRate } from "@/lib/database.types";
import { cacheFor } from "@/lib/in-flight";
import { loadAllRows } from "@/lib/paged-rows";
import { createClient } from "@/lib/supabase/client";

export type CatalogueVariantSummary = Pick<CatalogueVariant, "id" | "name" | "unit" | "tier" | "wastage_pct" | "styles"> & {
  material_name: string;
  item_name: string;
  stage: string;
};

const activeVariants = cacheFor(async (): Promise<CatalogueVariantSummary[]> => {
  const db = createClient();
  const rows = await loadAllRows((start, end) => db.from("catalogue_variants").select(
    `id, name, unit, tier, wastage_pct, styles,
     catalogue_materials!inner ( name, catalogue_items!inner ( name, stage ) )`,
    { count: "exact" },
  ).eq("is_active", true).order("name").order("id").range(start, end));
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    unit: row.unit,
    tier: row.tier,
    wastage_pct: row.wastage_pct,
    styles: row.styles,
    material_name: row.catalogue_materials.name,
    item_name: row.catalogue_materials.catalogue_items.name,
    stage: row.catalogue_materials.catalogue_items.stage,
  }));
}, 30_000);

const rates = cacheFor(async (): Promise<VariantRate[]> => {
  const db = createClient();
  return loadAllRows((start, end) => db.from("variant_rates").select("*", { count: "exact" }).eq("region", "isb-rwp").order("variant_id").range(start, end));
}, 30_000);

export const loadActiveVariants = activeVariants.load;
export const loadCatalogueRates = rates.load;

export function invalidateCatalogueData() {
  activeVariants.invalidate();
  rates.invalidate();
}

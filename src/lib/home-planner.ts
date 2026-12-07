import type {
  CatalogueItem, CatalogueMaterial, CatalogueVariant, Look, PackageRate,
  VariantAlternative, VariantLook, VariantPhoto, VariantRate,
} from "@/lib/database.types";
import { createClient } from "@/lib/supabase/client";
import { cacheFor } from "@/lib/in-flight";
import { loadAllRows } from "@/lib/paged-rows";
import { invalidateCatalogueData } from "@/lib/catalogue-data";
import { formatAmount } from "@/lib/utils";
export { formatAmount } from "@/lib/utils";

export type PlannerCatalogue = {
  items: readonly CatalogueItem[];
  materials: readonly CatalogueMaterial[];
  variants: readonly CatalogueVariant[];
  photos: readonly VariantPhoto[];
  looks: readonly Look[];
  variantLooks: readonly VariantLook[];
  alternatives: readonly VariantAlternative[];
  rates: readonly VariantRate[];
};

export type PlannerLine = {
  id: string;
  itemId: string;
  variantId: string;
  quantity: number;
};

export type PlannerRoom = { id: string; name: string; lines: PlannerLine[] };

export type PlannerDraft = {
  id: string | null;
  shareId: string | null;
  ownerId?: string | null;
  revision?: number | null;
  dirty?: boolean;
  title: string;
  coveredArea: number | null;
  budget: number | null;
  rooms: PlannerRoom[];
};

export const PLANNER_STORAGE_KEY = "neuronaq.home-planner.draft.v1";

export function newDraft(): PlannerDraft {
  return { id: null, shareId: null, ownerId: null, revision: null, dirty: false, title: "My home plan", coveredArea: null, budget: null, rooms: [] };
}

const catalogueItems = cacheFor(async (): Promise<CatalogueItem[]> => {
  try {
    return await loadAllRows((start, end) => createClient().from("catalogue_items").select("*", { count: "exact" }).order("position").order("name").order("id").range(start, end));
  } catch (cause: unknown) {
    throw new Error(`Could not load catalogue: ${cause instanceof Error ? cause.message : "Unknown error."}`);
  }
}, 30_000);

const catalogueLooks = cacheFor(async (): Promise<Look[]> => {
  try {
    return await loadAllRows((start, end) => createClient().from("looks").select("*", { count: "exact" }).order("name").order("id").range(start, end));
  } catch (cause: unknown) {
    throw new Error(`Could not load looks: ${cause instanceof Error ? cause.message : "Unknown error."}`);
  }
}, 30_000);

const packageRates = cacheFor(async (): Promise<PackageRate[]> => {
  try {
    return await loadAllRows((start, end) => createClient().from("package_rates").select("*", { count: "exact" }).eq("region", "isb-rwp").order("id").range(start, end));
  } catch (cause: unknown) {
    throw new Error(`Could not load package rates: ${cause instanceof Error ? cause.message : "Unknown error."}`);
  }
}, 30_000);

const plannerCatalogue = cacheFor(async (): Promise<PlannerCatalogue> => {
  const db = createClient();
  const [items, looks, materials, variants, photos, variantLooks, alternatives, rates] = await Promise.all([
    catalogueItems.load(),
    catalogueLooks.load(),
    loadAllRows((start, end) => db.from("catalogue_materials").select("*", { count: "exact" }).order("name").order("id").range(start, end)),
    loadAllRows((start, end) => db.from("catalogue_variants").select("*", { count: "exact" }).order("name").order("id").range(start, end)),
    loadAllRows((start, end) => db.from("variant_photos").select("*", { count: "exact" }).order("position").order("id").range(start, end)),
    loadAllRows((start, end) => db.from("variant_looks").select("*", { count: "exact" }).order("variant_id").order("look_id").range(start, end)),
    loadAllRows((start, end) => db.from("variant_alternatives").select("*", { count: "exact" }).order("variant_id").order("alternative_id").range(start, end)),
    loadAllRows((start, end) => db.from("variant_rates").select("*", { count: "exact" }).eq("region", "isb-rwp").order("variant_id").range(start, end)),
  ]);
  return {
    items,
    materials,
    variants,
    photos,
    looks,
    variantLooks,
    alternatives,
    rates,
  };
}, 30_000);

export const loadPlannerItems = catalogueItems.load;
export const loadPlannerLooks = catalogueLooks.load;
export const loadPackageRates = packageRates.load;
export const loadPlannerCatalogue = plannerCatalogue.load;

export function invalidatePlannerCatalogue() {
  invalidateCatalogueData();
  catalogueItems.invalidate();
  catalogueLooks.invalidate();
  packageRates.invalidate();
  plannerCatalogue.invalidate();
}

type CatalogueIndex = {
  items: Map<string, CatalogueItem>;
  materials: Map<string, CatalogueMaterial>;
  variants: Map<string, CatalogueVariant>;
  variantsByItem: Map<string, CatalogueVariant[]>;
  rates: Map<string, VariantRate>;
  photos: Map<string, VariantPhoto>;
};

const indexes = new WeakMap<PlannerCatalogue, CatalogueIndex>();

function catalogueIndex(catalogue: PlannerCatalogue) {
  let index = indexes.get(catalogue);
  if (!index) {
    index = { items: new Map(), materials: new Map(), variants: new Map(), variantsByItem: new Map(), rates: new Map(), photos: new Map() };
    for (const item of catalogue.items) if (!index.items.has(item.id)) index.items.set(item.id, item);
    for (const material of catalogue.materials) if (!index.materials.has(material.id)) index.materials.set(material.id, material);
    for (const variant of catalogue.variants) {
      if (!index.variants.has(variant.id)) index.variants.set(variant.id, variant);
      const itemId = index.materials.get(variant.material_id)?.item_id;
      if (itemId && index.items.has(itemId)) {
        const variants = index.variantsByItem.get(itemId) ?? [];
        variants.push(variant);
        index.variantsByItem.set(itemId, variants);
      }
    }
    for (const rate of catalogue.rates) if (!index.rates.has(rate.variant_id)) index.rates.set(rate.variant_id, rate);
    for (const photo of catalogue.photos) if (!index.photos.has(photo.variant_id)) index.photos.set(photo.variant_id, photo);
    indexes.set(catalogue, index);
  }
  return index;
}

export function itemForVariant(catalogue: PlannerCatalogue, variant: CatalogueVariant) {
  const index = catalogueIndex(catalogue);
  const material = index.materials.get(variant.material_id);
  return material ? index.items.get(material.item_id) : undefined;
}

export function rateForVariant(catalogue: PlannerCatalogue, variantId: string) {
  return catalogueIndex(catalogue).rates.get(variantId);
}

export function variantById(catalogue: PlannerCatalogue, variantId: string) {
  return catalogueIndex(catalogue).variants.get(variantId);
}

export function variantsForItem(catalogue: PlannerCatalogue, itemId: string): readonly CatalogueVariant[] {
  return catalogueIndex(catalogue).variantsByItem.get(itemId) ?? [];
}

export function photoForVariant(catalogue: PlannerCatalogue, variantId: string) {
  return catalogueIndex(catalogue).photos.get(variantId);
}

export function priceRange(low: number, high: number) {
  return `${formatAmount(low)} to ${formatAmount(high)}`;
}

export function unitLabel(unit: string) {
  return unit.replaceAll("_", " ");
}

export function photoUrl(path: string) {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!base) return null;
  return `${base.replace(/\/$/, "")}/storage/v1/object/public/catalogue/${path.split("/").map(encodeURIComponent).join("/")}`;
}

export function lineRange(line: PlannerLine, catalogue: PlannerCatalogue) {
  const variant = variantById(catalogue, line.variantId);
  const rate = rateForVariant(catalogue, line.variantId);
  if (!variant || itemForVariant(catalogue, variant)?.id !== line.itemId ||
      !rate || rate.installed_low == null || rate.installed_high == null ||
      !Number.isFinite(line.quantity) || line.quantity <= 0) return null;
  return { low: line.quantity * rate.installed_low, high: line.quantity * rate.installed_high };
}

export function totalRange(lines: PlannerLine[], catalogue: PlannerCatalogue) {
  let low = 0;
  let high = 0;
  for (const line of lines) {
    const range = lineRange(line, catalogue);
    if (!range) return null;
    low += range.low;
    high += range.high;
  }
  return { low, high };
}

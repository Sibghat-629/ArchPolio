import type { Material, RatedMaterial, VariantRate } from "@/lib/database.types";

export function getSupabasePublicKey() {
  return process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
    || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
}

export function isSupabaseConfigured() {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && getSupabasePublicKey());
}

export function safeNextPath(value: string | null | undefined) {
  return value && /^\/(?!\/)[^\u0000-\u001f\u007f\\]*$/.test(value) ? value : "/dashboard";
}

export function authCallbackUrl(origin: string, next: string | null | undefined) {
  const callback = new URL("/auth/callback", origin);
  callback.searchParams.set("next", safeNextPath(next));
  return callback.toString();
}

export const BUILDING_TYPES = [
  "Houses",
  "Apartments",
  "Commercial",
  "Interiors",
] as const;
export const DESIGN_STYLES = [
  "Modern",
  "Contemporary",
  "Classic",
  "Industrial",
  "Minimal",
  "Traditional",
] as const;
export const SOFTWARE = [
  "AutoCAD",
  "Revit",
  "SketchUp",
  "3ds Max",
  "Lumion",
  "Other",
] as const;
export const MATERIAL_CATEGORIES = [
  "Flooring",
  "Walls",
  "Ceilings",
  "Kitchen",
  "Bathroom",
] as const;

export const CONTRACTOR_TRADES = [
  "Grey structure",
  "Tiling and flooring",
  "Marble and granite",
  "False ceilings",
  "Paint and wall finishes",
  "Plumbing",
  "Electrical",
  "Carpentry and woodwork",
  "Kitchens and cabinets",
  "Glass and aluminium",
  "Steel and railings",
] as const;
export const CONSTRUCTION_TYPES = ["Houses", "Apartments", "Commercial fit-outs", "Renovation"] as const;
export const CONTRACTOR_STYLES = ["Modern", "Contemporary", "Classic", "Industrial", "Minimal", "Traditional"] as const;

export function slugify(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 70);
}

export function formatPKR(amount: number) {
  return new Intl.NumberFormat("en-PK", {
    style: "currency",
    currency: "PKR",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatRange(low: number, high: number) {
  return `${formatAmount(low)} to ${formatAmount(high)}`;
}

export function formatAmount(amount: number) {
  const format = (value: number) => new Intl.NumberFormat("en-PK", { maximumFractionDigits: 2 }).format(value);
  if (Math.abs(amount) >= 10000000) return `Rs ${format(amount / 10000000)} crore`;
  if (Math.abs(amount) >= 100000) return `Rs ${format(amount / 100000)} lakh`;
  return `Rs ${format(amount)}`;
}

export function attachMaterialRates(materials: Material[], rates: VariantRate[]): RatedMaterial[] {
  const ratesById = new Map(rates.map((rate) => [rate.variant_id, rate]));
  return materials.map((material) => {
    const rate = ratesById.get(material.id);
    return {
      ...material,
      rate_low_pkr: rate?.installed_low ?? null,
      rate_high_pkr: rate?.installed_high ?? null,
      updated_on: rate?.latest_on ?? null,
      data_points: rate?.data_points ?? null,
      limited_data: rate?.limited_data ?? null,
      is_stale: rate?.is_stale ?? null,
    };
  });
}

export function getMaterialRange(material: RatedMaterial, quantity: number) {
  if (material.rate_low_pkr == null || material.rate_high_pkr == null ||
      material.data_points == null || material.data_points < 1 || !Number.isFinite(quantity) || quantity < 0) return null;
  return {
    low: material.rate_low_pkr * quantity,
    high: material.rate_high_pkr * quantity,
  };
}

export function sumMaterialRanges(lines: { material: RatedMaterial | undefined; quantity: number }[]) {
  let low = 0;
  let high = 0;
  for (const { material, quantity } of lines) {
    const range = material && getMaterialRange(material, quantity);
    if (!range) return null;
    low += range.low;
    high += range.high;
  }
  return { low, high };
}

export function materialRateBasis(material: RatedMaterial) {
  if (!getMaterialRange(material, 1)) return "Price range unavailable";
  const count = material.data_points;
  return `Based on ${count} ${count === 1 ? "price" : "prices"} · latest ${material.updated_on ?? "unknown"}${material.limited_data ? " · Limited data" : ""}${material.is_stale ? " · Older prices" : ""}`;
}

export function getPublicImageUrl(path: string | null) {
  if (!path) return null;
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!base) return null;
  return `${base.replace(/\/$/, "")}/storage/v1/object/public/architect-assets/${path
    .split("/")
    .map(encodeURIComponent)
    .join("/")}`;
}

export function getContractorImageUrl(path: string | null) {
  if (!path) return null;
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!base) return null;
  return `${base.replace(/\/$/, "")}/storage/v1/object/public/contractor-assets/${path
    .split("/")
    .map(encodeURIComponent)
    .join("/")}`;
}

export function isValidWebUrl(value: string) {
  if (!value.trim()) return true;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

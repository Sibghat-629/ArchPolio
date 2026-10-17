import type { Material } from "@/lib/database.types";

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
  return `${formatPKR(low)} – ${formatPKR(high)}`;
}

export function getMaterialRange(material: Material, quantity: number) {
  return {
    low: Number(material.rate_low_pkr) * quantity,
    high: Number(material.rate_high_pkr) * quantity,
  };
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

export function isValidWebUrl(value: string) {
  if (!value.trim()) return true;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

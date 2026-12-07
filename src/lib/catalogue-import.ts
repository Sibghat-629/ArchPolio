import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  CatalogueStage,
  CatalogueTier,
  CatalogueUnit,
  CatalogueStyle,
} from "./database.types";

export type CsvRowInput = {
  stage: string;
  item: string;
  material: string;
  variant: string;
  unit: string;
  tier: string;
  wastage_pct: string;
  looks: string;
  styles: string;
  good_for: string;
  avoid_in: string;
  upkeep: string;
};

export type RowError = {
  rowNumber: number;
  message: string;
};

export type ImportSummary = {
  totalRows: number;
  importedVariants: number;
  updatedVariants: number;
  errors: RowError[];
};

export const ALLOWED_STAGES: CatalogueStage[] = [
  "grey_structure",
  "finishing",
  "services",
];

export const ALLOWED_UNITS: CatalogueUnit[] = [
  "sq_ft",
  "rft",
  "piece",
  "set",
  "bag",
  "tonne",
  "cft",
];

export const ALLOWED_TIERS: CatalogueTier[] = ["basic", "standard", "premium"];

export const ALLOWED_STYLES: CatalogueStyle[] = [
  "Modern",
  "Contemporary",
  "Classic",
  "Industrial",
  "Minimal",
  "Traditional",
];

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function parseCsv(content: string): { rows: CsvRowInput[]; parseErrors: RowError[] } {
  const lines = content.split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (lines.length < 2) return { rows: [], parseErrors: [{ rowNumber: 1, message: "File is empty or has no data rows" }] };

  const parseCsvLine = (line: string): string[] => {
    const result: string[] = [];
    let cur = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (char === "," && !inQuotes) {
        result.push(cur.trim());
        cur = "";
      } else {
        cur += char;
      }
    }
    result.push(cur.trim());
    return result;
  };

  const header = parseCsvLine(lines[0]).map((col) => col.toLowerCase());
  const requiredCols = [
    "stage",
    "item",
    "material",
    "variant",
    "unit",
    "tier",
    "wastage_pct",
    "looks",
    "styles",
    "good_for",
    "avoid_in",
    "upkeep",
  ];

  const colIndexMap: Record<string, number> = {};
  for (const col of requiredCols) {
    const idx = header.indexOf(col);
    if (idx === -1) {
      return {
        rows: [],
        parseErrors: [{ rowNumber: 1, message: `Missing required column: ${col}` }],
      };
    }
    colIndexMap[col] = idx;
  }

  const rows: CsvRowInput[] = [];
  const parseErrors: RowError[] = [];

  for (let i = 1; i < lines.length; i++) {
    const rowNum = i + 1;
    const values = parseCsvLine(lines[i]);
    if (values.length < requiredCols.length) {
      parseErrors.push({ rowNumber: rowNum, message: "Row has fewer columns than header" });
      continue;
    }
    rows.push({
      stage: values[colIndexMap.stage] ?? "",
      item: values[colIndexMap.item] ?? "",
      material: values[colIndexMap.material] ?? "",
      variant: values[colIndexMap.variant] ?? "",
      unit: values[colIndexMap.unit] ?? "",
      tier: values[colIndexMap.tier] ?? "",
      wastage_pct: values[colIndexMap.wastage_pct] ?? "0",
      looks: values[colIndexMap.looks] ?? "",
      styles: values[colIndexMap.styles] ?? "",
      good_for: values[colIndexMap.good_for] ?? "",
      avoid_in: values[colIndexMap.avoid_in] ?? "",
      upkeep: values[colIndexMap.upkeep] ?? "",
    });
  }

  return { rows, parseErrors };
}

export async function importCatalogueRows(
  supabase: SupabaseClient,
  rows: CsvRowInput[]
): Promise<ImportSummary> {
  const summary: ImportSummary = {
    totalRows: rows.length,
    importedVariants: 0,
    updatedVariants: 0,
    errors: [],
  };

  for (let idx = 0; idx < rows.length; idx++) {
    const rowNumber = idx + 2;
    const row = rows[idx];

    if (!row.stage || !row.item || !row.material || !row.variant || !row.unit || !row.tier) {
      summary.errors.push({
        rowNumber,
        message: "Missing mandatory fields (stage, item, material, variant, unit, or tier)",
      });
      continue;
    }

    const stage = row.stage.trim().toLowerCase() as CatalogueStage;
    if (!ALLOWED_STAGES.includes(stage)) {
      summary.errors.push({
        rowNumber,
        message: `Invalid stage '${row.stage}'. Must be one of: ${ALLOWED_STAGES.join(", ")}`,
      });
      continue;
    }

    const unit = row.unit.trim().toLowerCase() as CatalogueUnit;
    if (!ALLOWED_UNITS.includes(unit)) {
      summary.errors.push({
        rowNumber,
        message: `Invalid unit '${row.unit}'. Must be one of: ${ALLOWED_UNITS.join(", ")}`,
      });
      continue;
    }

    const tier = row.tier.trim().toLowerCase() as CatalogueTier;
    if (!ALLOWED_TIERS.includes(tier)) {
      summary.errors.push({
        rowNumber,
        message: `Invalid tier '${row.tier}'. Must be one of: ${ALLOWED_TIERS.join(", ")}`,
      });
      continue;
    }

    const wastagePct = parseFloat(row.wastage_pct || "0");
    if (isNaN(wastagePct) || wastagePct < 0 || wastagePct > 100) {
      summary.errors.push({
        rowNumber,
        message: `Invalid wastage_pct '${row.wastage_pct}'. Must be a number between 0 and 100.`,
      });
      continue;
    }

    const rawStyles = row.styles
      ? row.styles.split(";").map((s) => s.trim()).filter(Boolean)
      : [];
    const validStyles = rawStyles.filter((s) => ALLOWED_STYLES.includes(s as CatalogueStyle)) as CatalogueStyle[];

    const rawLooks = row.looks
      ? row.looks.split(";").map((l) => l.trim()).filter(Boolean)
      : [];

    const goodFor = row.good_for
      ? row.good_for.split(";").map((g) => g.trim()).filter(Boolean)
      : [];

    const avoidIn = row.avoid_in
      ? row.avoid_in.split(";").map((a) => a.trim()).filter(Boolean)
      : [];

    const upkeep = row.upkeep?.trim() ?? "";

    const itemSlug = slugify(row.item);
    const materialSlug = slugify(row.material);
    const variantSlug = slugify(`${materialSlug}-${slugify(row.variant)}`);

    try {
      // 1. Upsert catalogue item
      let itemId: string;
      const { data: existingItem, error: itemSelectErr } = await supabase
        .from("catalogue_items")
        .select("id")
        .eq("slug", itemSlug)
        .maybeSingle();

      if (itemSelectErr) throw itemSelectErr;

      if (existingItem) {
        itemId = existingItem.id;
        const { error: itemUpdateErr } = await supabase
          .from("catalogue_items")
          .update({ stage, name: row.item.trim() })
          .eq("id", itemId);
        if (itemUpdateErr) throw itemUpdateErr;
      } else {
        const { data: newItem, error: itemInsertErr } = await supabase
          .from("catalogue_items")
          .insert({ stage, name: row.item.trim(), slug: itemSlug })
          .select("id")
          .single();
        if (itemInsertErr) throw itemInsertErr;
        itemId = newItem.id;
      }

      // 2. Upsert catalogue material
      let materialId: string;
      const { data: existingMaterial, error: matSelectErr } = await supabase
        .from("catalogue_materials")
        .select("id")
        .eq("slug", materialSlug)
        .maybeSingle();

      if (matSelectErr) throw matSelectErr;

      if (existingMaterial) {
        materialId = existingMaterial.id;
        const { error: materialUpdateErr } = await supabase
          .from("catalogue_materials")
          .update({ name: row.material.trim(), item_id: itemId })
          .eq("id", materialId);
        if (materialUpdateErr) throw materialUpdateErr;
      } else {
        const { data: newMat, error: matInsertErr } = await supabase
          .from("catalogue_materials")
          .insert({ item_id: itemId, name: row.material.trim(), slug: materialSlug })
          .select("id")
          .single();
        if (matInsertErr) throw matInsertErr;
        materialId = newMat.id;
      }

      // 3. Upsert catalogue variant
      let variantId: string;
      const { data: existingVariant, error: varSelectErr } = await supabase
        .from("catalogue_variants")
        .select("id")
        .eq("slug", variantSlug)
        .maybeSingle();

      if (varSelectErr) throw varSelectErr;

      if (existingVariant) {
        variantId = existingVariant.id;
        const { error: updateErr } = await supabase
          .from("catalogue_variants")
          .update({
            material_id: materialId,
            name: row.variant.trim(),
            unit,
            tier,
            wastage_pct: wastagePct,
            good_for: goodFor,
            avoid_in: avoidIn,
            upkeep,
            styles: validStyles,
            is_active: true,
          })
          .eq("id", variantId);
        if (updateErr) throw updateErr;
        summary.updatedVariants++;
      } else {
        const { data: newVar, error: insertErr } = await supabase
          .from("catalogue_variants")
          .insert({
            material_id: materialId,
            name: row.variant.trim(),
            slug: variantSlug,
            unit,
            tier,
            wastage_pct: wastagePct,
            good_for: goodFor,
            avoid_in: avoidIn,
            upkeep,
            styles: validStyles,
            is_active: true,
          })
          .select("id")
          .single();
        if (insertErr) throw insertErr;
        variantId = newVar.id;
        summary.importedVariants++;
      }

      // 4. Upsert looks and attach to variant
      for (const lookName of rawLooks) {
        const lookSlug = slugify(lookName);
        if (!lookSlug) continue;

        let lookId: string;
        const { data: existingLook, error: lookSelectErr } = await supabase
          .from("looks")
          .select("id")
          .eq("slug", lookSlug)
          .maybeSingle();

        if (lookSelectErr) throw lookSelectErr;
        if (existingLook) {
          lookId = existingLook.id;
        } else {
          const { data: newLook, error: lookErr } = await supabase
            .from("looks")
            .insert({ name: lookName, slug: lookSlug })
            .select("id")
            .single();
          if (lookErr) throw lookErr;
          lookId = newLook.id;
        }

        // Link variant look
        const { error: linkErr } = await supabase
          .from("variant_looks")
          .upsert({ variant_id: variantId, look_id: lookId });
        if (linkErr) throw linkErr;
      }
    } catch (err: unknown) {
      const message =
        typeof err === "object" && err !== null && "message" in err && typeof err.message === "string"
          ? err.message
          : String(err);
      summary.errors.push({ rowNumber, message });
    }
  }

  return summary;
}

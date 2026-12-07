#!/usr/bin/env node

/**
 * Material Catalogue CSV Import Script (Neuronaq MVP Brief - F2)
 *
 * Usage:
 *   node scripts/import-catalogue.mjs [path-to-file.csv]
 *
 * Example:
 *   node scripts/import-catalogue.mjs catalogue-starter-30.csv
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Read .env or environment variables
function loadEnv() {
  const envPath = path.resolve(__dirname, "../.env");
  if (fs.existsSync(envPath)) {
    const lines = fs.readFileSync(envPath, "utf-8").split("\n");
    for (const line of lines) {
      const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
      if (match) {
        const key = match[1];
        let val = match[2] || "";
        val = val.replace(/(^['"]|['"]$)/g, "").trim();
        process.env[key] = val;
      }
    }
  }
}

loadEnv();

const supabaseUrl =
  process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
const supabaseKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.error(
    "Error: Missing Supabase URL or Key in environment variables (.env)."
  );
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

function slugify(text) {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function parseCsvLine(line) {
  const result = [];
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
}

const ALLOWED_STAGES = ["grey_structure", "finishing", "services"];
const ALLOWED_UNITS = [
  "sq_ft",
  "rft",
  "piece",
  "set",
  "bag",
  "tonne",
  "cft",
];
const ALLOWED_TIERS = ["basic", "standard", "premium"];
const ALLOWED_STYLES = [
  "Modern",
  "Contemporary",
  "Classic",
  "Industrial",
  "Minimal",
  "Traditional",
];

async function main() {
  const targetFile =
    process.argv[2] || path.resolve(__dirname, "../catalogue-starter-30.csv");

  if (!fs.existsSync(targetFile)) {
    console.error(`Error: File not found: ${targetFile}`);
    process.exit(1);
  }

  console.log(`Reading CSV file: ${targetFile}`);
  const content = fs.readFileSync(targetFile, "utf-8");
  const lines = content.split(/\r?\n/).filter((l) => l.trim().length > 0);

  if (lines.length < 2) {
    console.error("Error: CSV file must contain a header and at least one data row.");
    process.exit(1);
  }

  const header = parseCsvLine(lines[0]).map((c) => c.toLowerCase());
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

  const colMap = {};
  for (const c of requiredCols) {
    const idx = header.indexOf(c);
    if (idx === -1) {
      console.error(`Error: Header missing required column '${c}'.`);
      process.exit(1);
    }
    colMap[c] = idx;
  }

  let importedCount = 0;
  let updatedCount = 0;
  const errors = [];

  console.log(`Processing ${lines.length - 1} rows...`);

  for (let i = 1; i < lines.length; i++) {
    const rowNum = i + 1;
    const vals = parseCsvLine(lines[i]);
    if (vals.length < requiredCols.length) {
      errors.push({ rowNum, message: "Row has fewer columns than header" });
      continue;
    }

    const row = {
      stage: vals[colMap.stage] || "",
      item: vals[colMap.item] || "",
      material: vals[colMap.material] || "",
      variant: vals[colMap.variant] || "",
      unit: vals[colMap.unit] || "",
      tier: vals[colMap.tier] || "",
      wastage_pct: vals[colMap.wastage_pct] || "0",
      looks: vals[colMap.looks] || "",
      styles: vals[colMap.styles] || "",
      good_for: vals[colMap.good_for] || "",
      avoid_in: vals[colMap.avoid_in] || "",
      upkeep: vals[colMap.upkeep] || "",
    };

    if (
      !row.stage ||
      !row.item ||
      !row.material ||
      !row.variant ||
      !row.unit ||
      !row.tier
    ) {
      errors.push({
        rowNum,
        message: "Missing mandatory fields (stage, item, material, variant, unit, or tier)",
      });
      continue;
    }

    const stage = row.stage.trim().toLowerCase();
    if (!ALLOWED_STAGES.includes(stage)) {
      errors.push({
        rowNum,
        message: `Invalid stage '${row.stage}'. Must be one of: ${ALLOWED_STAGES.join(", ")}`,
      });
      continue;
    }

    const unit = row.unit.trim().toLowerCase();
    if (!ALLOWED_UNITS.includes(unit)) {
      errors.push({
        rowNum,
        message: `Invalid unit '${row.unit}'. Must be one of: ${ALLOWED_UNITS.join(", ")}`,
      });
      continue;
    }

    const tier = row.tier.trim().toLowerCase();
    if (!ALLOWED_TIERS.includes(tier)) {
      errors.push({
        rowNum,
        message: `Invalid tier '${row.tier}'. Must be one of: ${ALLOWED_TIERS.join(", ")}`,
      });
      continue;
    }

    const wastagePct = parseFloat(row.wastage_pct || "0");
    if (isNaN(wastagePct) || wastagePct < 0 || wastagePct > 100) {
      errors.push({
        rowNum,
        message: `Invalid wastage_pct '${row.wastage_pct}'. Must be 0-100.`,
      });
      continue;
    }

    const rawStyles = row.styles
      ? row.styles.split(";").map((s) => s.trim()).filter(Boolean)
      : [];
    const validStyles = rawStyles.filter((s) => ALLOWED_STYLES.includes(s));

    const rawLooks = row.looks
      ? row.looks.split(";").map((l) => l.trim()).filter(Boolean)
      : [];
    const goodFor = row.good_for
      ? row.good_for.split(";").map((g) => g.trim()).filter(Boolean)
      : [];
    const avoidIn = row.avoid_in
      ? row.avoid_in.split(";").map((a) => a.trim()).filter(Boolean)
      : [];
    const upkeep = row.upkeep.trim();

    const itemSlug = slugify(row.item);
    const materialSlug = slugify(row.material);
    const variantSlug = slugify(`${materialSlug}-${slugify(row.variant)}`);

    try {
      // 1. Item
      let itemId;
      const { data: exItem } = await supabase
        .from("catalogue_items")
        .select("id")
        .eq("slug", itemSlug)
        .maybeSingle();

      if (exItem) {
        itemId = exItem.id;
        await supabase
          .from("catalogue_items")
          .update({ stage, name: row.item.trim() })
          .eq("id", itemId);
      } else {
        const { data: ni, error: ie } = await supabase
          .from("catalogue_items")
          .insert({ stage, name: row.item.trim(), slug: itemSlug })
          .select("id")
          .single();
        if (ie) throw ie;
        itemId = ni.id;
      }

      // 2. Material
      let materialId;
      const { data: exMat } = await supabase
        .from("catalogue_materials")
        .select("id")
        .eq("slug", materialSlug)
        .maybeSingle();

      if (exMat) {
        materialId = exMat.id;
        await supabase
          .from("catalogue_materials")
          .update({ item_id: itemId, name: row.material.trim() })
          .eq("id", materialId);
      } else {
        const { data: nm, error: me } = await supabase
          .from("catalogue_materials")
          .insert({ item_id: itemId, name: row.material.trim(), slug: materialSlug })
          .select("id")
          .single();
        if (me) throw me;
        materialId = nm.id;
      }

      // 3. Variant
      let variantId;
      const { data: exVar } = await supabase
        .from("catalogue_variants")
        .select("id")
        .eq("slug", variantSlug)
        .maybeSingle();

      if (exVar) {
        variantId = exVar.id;
        const { error: ue } = await supabase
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
        if (ue) throw ue;
        updatedCount++;
      } else {
        const { data: nv, error: ve } = await supabase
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
        if (ve) throw ve;
        variantId = nv.id;
        importedCount++;
      }

      // 4. Looks
      for (const lookName of rawLooks) {
        const lookSlug = slugify(lookName);
        if (!lookSlug) continue;

        let lookId;
        const { data: exLook } = await supabase
          .from("looks")
          .select("id")
          .eq("slug", lookSlug)
          .maybeSingle();

        if (exLook) {
          lookId = exLook.id;
        } else {
          const { data: nl, error: le } = await supabase
            .from("looks")
            .insert({ name: lookName, slug: lookSlug })
            .select("id")
            .single();
          if (le) continue;
          lookId = nl.id;
        }

        await supabase
          .from("variant_looks")
          .upsert({ variant_id: variantId, look_id: lookId });
      }
    } catch (err) {
      errors.push({ rowNum, message: err.message || String(err) });
    }
  }

  console.log("----------------------------------------");
  console.log(`Import Complete:`);
  console.log(`- New variants created: ${importedCount}`);
  console.log(`- Existing variants updated: ${updatedCount}`);
  console.log(`- Bad rows / errors: ${errors.length}`);

  if (errors.length > 0) {
    console.log("----------------------------------------");
    console.log("Reported Errors:");
    for (const e of errors) {
      console.log(`  Row ${e.rowNum}: ${e.message}`);
    }
  }
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});

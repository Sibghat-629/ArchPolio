import { strict as assert } from "node:assert";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { test } from "node:test";
import ts from "typescript";
import { cacheFor } from "../src/lib/in-flight.ts";
import { loadAllRows } from "../src/lib/paged-rows.ts";

const require = createRequire(import.meta.url);
const source = await readFile(new URL("../src/lib/home-planner.ts", import.meta.url), "utf8");
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;

function createPlanner(tables = {}, fail = "") {
  const calls = [];
  const db = {
    from(table) {
      calls.push(table);
      let start = 0;
      let end = Infinity;
      return {
        select() { return this; },
        order() { return this; },
        eq() { return this; },
        range(from, to) { start = from; end = to; return this; },
        then(resolve, reject) {
          const rows = tables[table] ?? [{ source: table }];
          const result = table === fail && start > 0
            ? { data: null, count: null, error: { message: "page failed" } }
            : { data: rows.slice(start, Math.min(end + 1, start + 300)), count: rows.length, error: null };
          return Promise.resolve(result).then(resolve, reject);
        },
      };
    },
  };
  const modules = {
    "@/lib/supabase/client": { createClient: () => db },
    "@/lib/in-flight": { cacheFor },
    "@/lib/paged-rows": { loadAllRows },
    "@/lib/catalogue-data": { invalidateCatalogueData() { calls.push("invalidateCatalogueData"); } },
    "@/lib/utils": {},
  };
  const exports = {};
  runInNewContext(code, { exports, Error, require: (id) => modules[id] ?? require(id) });
  return { planner: exports, calls };
}

test("explore overview loads only items and looks, shared with the full catalogue", async () => {
  const { planner, calls } = createPlanner();
  const [items, looks] = await Promise.all([planner.loadPlannerItems(), planner.loadPlannerLooks()]);
  assert.equal(items[0].source, "catalogue_items");
  assert.equal(looks[0].source, "looks");
  assert.deepEqual(calls, ["catalogue_items", "looks"]);
  const catalogue = await planner.loadPlannerCatalogue();
  assert.equal(calls.filter((table) => table === "catalogue_items").length, 1);
  assert.equal(calls.filter((table) => table === "looks").length, 1);
  for (const [field, table] of Object.entries({
    items: "catalogue_items", looks: "looks", materials: "catalogue_materials",
    variants: "catalogue_variants", photos: "variant_photos", variantLooks: "variant_looks",
    alternatives: "variant_alternatives", rates: "variant_rates",
  })) assert.equal(catalogue[field][0].source, table);
  planner.invalidatePlannerCatalogue();
  assert.ok(calls.includes("invalidateCatalogueData"));
  await planner.loadPlannerLooks();
  assert.equal(calls.filter((table) => table === "looks").length, 2);
});

test("catalogue reads all capped pages and refuses a partial result on failure", async () => {
  const rows = Array.from({ length: 1201 }, (_, id) => ({ id }));
  const { planner } = createPlanner({ catalogue_variants: rows, looks: rows });
  const catalogue = await planner.loadPlannerCatalogue();
  assert.equal(catalogue.variants.length, 1201);
  assert.equal(catalogue.looks.length, 1201);
  const failed = createPlanner({ catalogue_variants: rows }, "catalogue_variants");
  await assert.rejects(failed.planner.loadPlannerCatalogue(), /page failed/);
});

test("indexed catalogue lookups preserve first matches and update for a new snapshot", () => {
  const { planner } = createPlanner();
  const item = { id: "i1", name: "First" };
  const variant = { id: "v1", material_id: "m1" };
  const catalogue = {
    items: [item], materials: [{ id: "m1", item_id: "i1" }], variants: [variant],
    rates: [{ variant_id: "v1", installed_low: 10, installed_high: 20 }, { variant_id: "v1", installed_low: 99, installed_high: 99 }],
    photos: [{ variant_id: "v1", storage_path: "first" }, { variant_id: "v1", storage_path: "second" }],
    looks: [], variantLooks: [], alternatives: [],
  };
  assert.equal(planner.itemForVariant(catalogue, variant), item);
  assert.equal(planner.variantById(catalogue, "v1"), variant);
  assert.equal(planner.variantsForItem(catalogue, "i1")[0], variant);
  assert.equal(planner.variantsForItem(catalogue, "missing").length, 0);
  assert.equal(planner.rateForVariant(catalogue, "v1").installed_low, 10);
  assert.equal(planner.photoForVariant(catalogue, "v1").storage_path, "first");
  assert.equal(planner.lineRange({ itemId: "i1", variantId: "v1", quantity: 2 }, catalogue).high, 40);
  assert.equal(planner.lineRange({ itemId: "wrong", variantId: "v1", quantity: 2 }, catalogue), null);
  assert.equal(planner.itemForVariant(catalogue, { material_id: "missing" }), undefined);
  const next = { ...catalogue, rates: [{ variant_id: "v1", installed_low: 5, installed_high: 6 }] };
  assert.equal(planner.rateForVariant(next, "v1").installed_high, 6);
});

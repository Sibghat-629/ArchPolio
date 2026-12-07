import { strict as assert } from "node:assert";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { test } from "node:test";
import ts from "typescript";
import { cacheFor } from "../src/lib/in-flight.ts";
import { loadAllRows } from "../src/lib/paged-rows.ts";

const require = createRequire(import.meta.url);
const source = await readFile(new URL("../src/lib/catalogue-data.ts", import.meta.url), "utf8");
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;

function createCatalogue(failPage = false) {
  const calls = [];
  const variants = Array.from({ length: 1001 }, (_, id) => ({
    id: String(id), name: `Variant ${id}`, unit: "sqft", tier: "basic",
    wastage_pct: 5, styles: [], good_for: [],
    catalogue_materials: { name: "Tile", catalogue_items: { name: "Floor", stage: "finishing" } },
  }));
  const db = {
    from(table) {
      let start = 0;
      let end = Infinity;
      let region;
      calls.push(table);
      return {
        select() { return this; },
        order() { return this; },
        eq(field, value) { if (field === "region") region = value; return this; },
        range(from, to) { start = from; end = to; return this; },
        then(resolve, reject) {
          const rows = table === "catalogue_variants" ? variants : [{ variant_id: "0", region }];
          const result = failPage && table === "catalogue_variants" && start > 0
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
  };
  const exports = {};
  runInNewContext(code, { exports, require: (id) => modules[id] ?? require(id) });
  return { catalogue: exports, calls };
}

test("catalogue reads every capped page, shares loads, and refreshes after invalidation", async () => {
  const { catalogue, calls } = createCatalogue();
  const [first, second, rates] = await Promise.all([
    catalogue.loadActiveVariants(), catalogue.loadActiveVariants(), catalogue.loadCatalogueRates(),
  ]);
  assert.equal(first, second);
  assert.equal(first.length, 1001);
  assert.equal(first[1000].material_name, "Tile");
  assert.equal(first[1000].item_name, "Floor");
  assert.equal(first[1000].stage, "finishing");
  assert.equal(rates[0].region, "isb-rwp");
  assert.equal(calls.filter((table) => table === "catalogue_variants").length, 4);
  await Promise.all([catalogue.loadActiveVariants(), catalogue.loadCatalogueRates()]);
  assert.equal(calls.length, 5);
  catalogue.invalidateCatalogueData();
  await Promise.all([catalogue.loadActiveVariants(), catalogue.loadCatalogueRates()]);
  assert.equal(calls.length, 10);
});

test("catalogue rejects incomplete pages rather than caching partial results", async () => {
  const { catalogue, calls } = createCatalogue(true);
  await assert.rejects(catalogue.loadActiveVariants(), /page failed/);
  await assert.rejects(catalogue.loadActiveVariants(), /page failed/);
  assert.equal(calls.length, 4);
});

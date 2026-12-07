import { strict as assert } from "node:assert";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { test } from "node:test";
import ts from "typescript";
import React from "react";
import { loadAllRows } from "../src/lib/paged-rows.ts";

const require = createRequire(import.meta.url);
const source = await readFile(new URL("../src/components/home-saved-plans.tsx", import.meta.url), "utf8");
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;

function setup(failLines = false) {
  const states = [];
  let stateIndex = 0;
  let effectStarted = false;
  let saved;
  let destination;
  const plan = { id: "p1", share_id: "s1", owner_id: "u1", revision: 1, title: "Test", covered_area_sqft: null, budget_pkr: null, updated_at: "2026-01-01" };
  const tables = {
    plans: [plan],
    plan_rooms: [{ id: "r1", name: "Room" }],
    plan_lines: Array.from({ length: 1001 }, (_, id) => ({ id: `${id}`, room_id: "r1", item_id: "item", variant_id: "variant", quantity: 1 })),
  };
  const db = {
    from(table) {
      let start = 0;
      let end = Infinity;
      let single = false;
      return {
        select() { return this; },
        eq() { return this; },
        in() { return this; },
        order() { return this; },
        range(from, to) { start = from; end = to; return this; },
        single() { single = true; return this; },
        then(resolve, reject) {
          const rows = tables[table];
          const result = failLines && table === "plan_lines" && start > 0
            ? { data: null, count: null, error: { message: "page failed" } }
            : { data: single ? rows[0] : rows.slice(start, Math.min(end + 1, start + 300)), count: rows.length, error: null };
          return Promise.resolve(result).then(resolve, reject);
        },
      };
    },
  };
  const modules = {
    react: {
      ...React,
      useState(initial) {
        const index = stateIndex++;
        if (!(index in states)) states[index] = initial;
        return [states[index], (value) => { states[index] = typeof value === "function" ? value(states[index]) : value; }];
      },
      useEffect(callback) { if (!effectStarted) { effectStarted = true; callback(); } },
    },
    "next/link": { __esModule: true, default: () => null },
    "next/navigation": { useRouter: () => ({ push: (path) => { destination = path; } }) },
    "@/lib/home-planner": { PLANNER_STORAGE_KEY: "draft" },
    "@/lib/paged-rows": { loadAllRows },
    "@/lib/supabase/client": { createClient: () => db },
    "@/components/home-plan": { initializeHomeowner: async () => {} },
    "@/components/home-planner-shell": { PlannerShell: () => null },
  };
  const exports = {};
  runInNewContext(code, {
    exports, Error,
    require: (id) => modules[id] ?? require(id),
    localStorage: { getItem: () => null, setItem: (_key, value) => { saved = JSON.parse(value); } },
    window: { confirm: () => true },
  });
  return {
    render() { stateIndex = 0; return exports.SavedPlans(); },
    saved: () => saved,
    destination: () => destination,
    states,
  };
}

function findOpen(node) {
  if (!node || typeof node !== "object") return null;
  if (node.type === "button" && node.props.children === "Open plan") return node;
  const children = React.Children.toArray(node.props?.children);
  for (const child of children) {
    const result = findOpen(child);
    if (result) return result;
  }
  return null;
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 30));

test("opening a saved plan preserves every line beyond the server row cap", async () => {
  const app = setup();
  app.render();
  await settle();
  findOpen(app.render()).props.onClick();
  await settle();
  assert.equal(app.saved().rooms[0].lines.length, 1001);
  assert.equal(app.destination(), "/plan");
});

test("a failed saved-plan page never overwrites the local draft", async () => {
  const app = setup(true);
  app.render();
  await settle();
  findOpen(app.render()).props.onClick();
  await settle();
  assert.equal(app.saved(), undefined);
  assert.equal(app.destination(), undefined);
  assert.equal(app.states[1], "page failed");
});

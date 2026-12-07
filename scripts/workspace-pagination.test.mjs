import { strict as assert } from "node:assert";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import { test } from "node:test";
import ts from "typescript";
import { loadAllRows } from "../src/lib/paged-rows.ts";

const require = createRequire(import.meta.url);
const compilerOptions = { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true };

async function loadModule(path, modules, extra = "") {
  const source = await readFile(new URL(path, import.meta.url), "utf8");
  const code = ts.transpileModule(source, { compilerOptions }).outputText + extra;
  const exports = {};
  runInNewContext(code, { exports, Error, require: (id) => modules[id] ?? require(id) });
  return exports;
}

const pagination = await loadModule("../src/components/workspace-pagination.tsx", {
  "@/lib/supabase/client": {},
  "@/lib/utils": {},
});

function fakeClient(tables, calls, failure = "") {
  return {
    from(table) {
      const state = { table, filters: [], orders: [], range: null, count: false };
      const builder = {
        select(_columns, options) { state.count = options?.count === "exact"; return this; },
        eq(key, value) { state.filters.push([key, value]); return this; },
        in(key, values) { state.in = [key, values]; return this; },
        order(key) { state.orders.push(key); return this; },
        range(start, end) { state.range = [start, end]; return this; },
        maybeSingle() { state.single = true; return this; },
        then(resolve, reject) {
          calls.push(state);
          if (table === failure) return Promise.resolve({ data: null, count: null, error: { message: "test failure" } }).then(resolve, reject);
          let rows = (tables[table] ?? []).filter((row) => state.filters.every(([key, value]) => row[key] === value));
          if (state.in) rows = rows.filter((row) => state.in[1].includes(row[state.in[0]]));
          const count = state.count ? rows.length : null;
          if (state.range) rows = rows.slice(state.range[0], Math.min(state.range[1] + 1, state.range[0] + 100));
          return Promise.resolve({ data: state.single ? rows[0] ?? null : rows, count, error: null }).then(resolve, reject);
        },
      };
      return builder;
    },
  };
}

async function loader(page, name) {
  const modules = {
    "@/components/workspace-pagination": pagination,
    "@/components/dashboard-shell": {},
    "@/components/contractor-shell": {},
    "@/lib/supabase/client": {},
    "@/lib/paged-rows": { loadAllRows },
    "@/lib/utils": {},
  };
  return (await loadModule(`../src/app/${page}/page.tsx`, modules, `\nexports.testLoader = ${name};`)).testLoader;
}

test("workspace page boundaries include one lookahead and stable ordering", async () => {
  const configurations = [
    ["projects", "loadProjects", "projects", "architect_id", "created_at"],
    ["sheets", "loadSheets", "option_sheets", "architect_id", "updated_at"],
    ["jobs", "loadJobs", "past_jobs", "contractor_id", "created_at"],
    ["quotes", "loadQuotes", "quotes", "contractor_id", "updated_at"],
  ];
  for (const [page, name, table, owner, sort] of configurations) {
    const records = Array.from({ length: 41 }, (_, index) => ({ id: `${index}`, [owner]: "user" }));
    const calls = [];
    const result = await (await loader(page, name))(fakeClient({ [table]: records }, calls), "user", 1);
    assert.equal(result.items.length, 20, page);
    assert.equal(result.items[0].id, "20", page);
    assert.equal(result.hasMore, true, page);
    const request = calls.find((call) => call.table === table);
    assert.deepEqual(request.range, [20, 40], page);
    assert.deepEqual(request.orders, [sort, "id"], page);
    assert.deepEqual(request.filters, [[owner, "user"]], page);
    for (const child of calls.filter((call) => call.in)) {
      assert.equal(child.in[1].length, 20, page);
      assert.equal(child.in[1].includes("40"), false, page);
    }
  }
});

test("exactly one page has no next page and the final page retains its records", () => {
  const exact = pagination.pageRecords(Array.from({ length: 20 }, (_, id) => id));
  assert.equal(exact.items.length, 20);
  assert.equal(exact.hasMore, false);
  const last = pagination.pageRecords([20]);
  assert.equal(last.items[0], 20);
  assert.equal(last.hasMore, false);
});

test("child rows are fully loaded even when the server caps responses", async () => {
  const calls = [];
  const rows = Array.from({ length: 245 }, (_, id) => ({ id }));
  const result = await loadAllRows((start, end) => {
    calls.push([start, end]);
    return Promise.resolve({ data: rows.slice(start, Math.min(end + 1, start + 100)), count: rows.length, error: null });
  });
  assert.equal(result.length, 245);
  assert.deepEqual(calls.map(([start]) => start), [0, 100, 200]);
});

test("rejects paged results when the total changes between requests", async () => {
  for (const changedCount of [2, 4]) {
    let page = 0;
    await assert.rejects(loadAllRows(() => {
      page++;
      return Promise.resolve(page === 1
        ? { data: ["a"], count: 3, error: null }
        : { data: ["b"], count: changedCount, error: null });
    }), /result changed/);
    assert.equal(page, 2);
  }
});

test("quote totals include all lines across capped responses", async () => {
  const quotes = [{ id: "q1", contractor_id: "user" }];
  const quote_lines = Array.from({ length: 245 }, (_, id) => ({ id, quote_id: "q1", quantity: 2, rate_pkr: 3 }));
  const calls = [];
  const result = await (await loader("quotes", "loadQuotes"))(fakeClient({ quotes, quote_lines }, calls), "user", 0);
  assert.equal(result.meta.totals.q1, 1470);
  assert.equal(calls.filter((call) => call.table === "quote_lines").length, 3);
});

test("incomplete or failed child loads cannot produce partial totals", async () => {
  await assert.rejects(loadAllRows(() => Promise.resolve({ data: [], count: 2, error: null })), /result changed/);
  const calls = [];
  const quotes = [{ id: "q1", contractor_id: "user" }];
  const result = await (await loader("quotes", "loadQuotes"))(fakeClient({ quotes }, calls, "quote_lines"), "user", 0);
  assert.equal(result.meta.totals, null);
  assert.match(result.meta.error, /test failure/);
});

test("project photo failure prevents unsafe deletion from incomplete photo data", async () => {
  const projects = [{ id: "p1", architect_id: "user" }];
  const client = fakeClient({ projects }, [], "project_photos");
  await assert.rejects((await loader("projects", "loadProjects"))(client, "user", 0), /test failure/);
});

test("page navigation retries failures and returns to a previous page after deletion", async () => {
  const states = [];
  let index = 0;
  let effect;
  let previousDependencies;
  const react = {
    useState(initial) {
      const current = index++;
      if (!(current in states)) states[current] = initial;
      return [states[current], (value) => { states[current] = typeof value === "function" ? value(states[current]) : value; }];
    },
    useEffect(callback, dependencies) {
      if (!previousDependencies || dependencies.some((value, i) => value !== previousDependencies[i])) {
        effect?.();
        previousDependencies = dependencies;
        effect = callback();
      }
    },
  };
  const paginationModule = await loadModule("../src/components/workspace-pagination.tsx", {
    react,
    "@/lib/supabase/client": { getVerifiedUser: async () => ({ data: { user: { id: "u" } }, error: null }), createClient: () => ({}) },
    "@/lib/utils": { isSupabaseConfigured: () => true },
  });
  let mode = "normal";
  async function fetch(_client, _user, page) {
    if (mode === "fail") throw new Error("failed");
    return { items: page === 1 && mode === "empty" ? [] : [page], hasMore: page === 0, meta: null };
  }
  function render() { index = 0; return paginationModule.useWorkspacePage(fetch); }
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  let view = render();
  await settle();
  view = render();
  assert.equal(view.result.items[0], 0);
  view.next();
  mode = "fail";
  view = render();
  await settle();
  view = render();
  assert.equal(view.page, 1);
  assert.equal(view.error, "failed");
  mode = "normal";
  view.refresh();
  view = render();
  await settle();
  view = render();
  assert.equal(view.result.items[0], 1);
  mode = "empty";
  view.refresh();
  view = render();
  await settle();
  view = render();
  await settle();
  view = render();
  assert.equal(view.page, 0);
  assert.equal(view.result.items[0], 0);
  assert.equal(view.loading, false);
});

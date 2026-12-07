import { strict as assert } from "node:assert";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import { test } from "node:test";
import ts from "typescript";

const require = createRequire(import.meta.url);
const compilerOptions = { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true };
const variants = Array.from({ length: 41 }, (_, id) => ({
  id: String(id), name: `Variant ${id}`, material_name: "Tile", item_name: "Floor",
  stage: id === 40 ? "services" : "finishing", tier: "basic",
  unit: "sqft", wastage_pct: 5, styles: [], good_for: [],
}));

async function createPage(path, fail = false) {
  const states = [];
  let stateIndex = 0;
  let effectStarted = false;
  const react = {
    useState(initial) {
      const index = stateIndex++;
      if (!(index in states)) states[index] = initial;
      return [states[index], (value) => { states[index] = typeof value === "function" ? value(states[index]) : value; }];
    },
    useMemo(callback) { return callback(); },
    useEffect(callback) {
      if (!effectStarted) { effectStarted = true; callback(); }
    },
  };
  function Pagination() {}
  const modules = {
    react,
    "next/link": () => null,
    "@/components/catalogue-shell": {},
    "@/components/workspace-pagination": { WORKSPACE_PAGE_SIZE: 20, WorkspacePagination: Pagination },
    "@/lib/catalogue-data": {
      loadActiveVariants: async () => { if (fail) throw new Error("load failed"); return variants; },
      loadCatalogueRates: async () => [],
    },
  };
  const source = await readFile(new URL(path, import.meta.url), "utf8");
  const code = ts.transpileModule(source, { compilerOptions }).outputText;
  const exports = {};
  runInNewContext(code, { exports, Error, Date, Map, require: (id) => modules[id] ?? require(id) });
  const render = () => { stateIndex = 0; return exports.default(); };
  render();
  await new Promise((resolve) => setImmediate(resolve));
  return { render, Pagination };
}

function elements(node, predicate, found = []) {
  if (Array.isArray(node)) {
    for (const child of node) elements(child, predicate, found);
  } else if (node && typeof node === "object" && node.props) {
    if (predicate(node)) found.push(node);
    elements(node.props.children, predicate, found);
  }
  return found;
}

test("variant list renders one page, navigates, and resets page for a search", async () => {
  const { render, Pagination } = await createPage("../src/app/variants/page.tsx");
  let tree = render();
  assert.equal(elements(tree, (element) => element.props.className?.split(" ").includes("list-row")).length, 20);
  let pagination = elements(tree, (element) => element.type === Pagination)[0];
  assert.equal(pagination.props.hasMore, true);
  pagination.props.next();
  tree = render();
  assert.equal(elements(tree, (element) => element.props.className?.split(" ").includes("list-row")).length, 20);
  elements(tree, (element) => element.type === "input")[0].props.onChange({ target: { value: "Variant 40" } });
  tree = render();
  assert.equal(elements(tree, (element) => element.props.className?.split(" ").includes("list-row")).length, 1);
  pagination = elements(tree, (element) => element.type === Pagination)[0];
  assert.equal(pagination.props.page, 0);
  assert.equal(pagination.props.hasMore, false);
});

test("coverage list resets pagination when switching stage and never reports success on load failure", async () => {
  const { render, Pagination } = await createPage("../src/app/coverage/page.tsx");
  let tree = render();
  assert.equal(elements(tree, (element) => element.props.className?.split(" ").includes("list-row")).length, 20);
  elements(tree, (element) => element.type === Pagination)[0].props.next();
  tree = render();
  const services = elements(tree, (element) => element.type === "button" &&
    typeof element.props.children === "string" && element.props.children.startsWith("Services"))[0];
  services.props.onClick();
  tree = render();
  assert.equal(elements(tree, (element) => element.props.className?.split(" ").includes("list-row")).length, 1);
  assert.equal(elements(tree, (element) => element.type === Pagination)[0].props.page, 0);
  const failed = (await createPage("../src/app/coverage/page.tsx", true)).render();
  assert.equal(elements(failed, (element) => element.props.role === "alert").length, 1);
  assert.equal(elements(failed, (element) => element.type === "h2" && element.props.children === "All variants are covered!").length, 0);
});

import { strict as assert } from "node:assert";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import { test } from "node:test";
import ts from "typescript";

const require = createRequire(import.meta.url);
const source = await readFile(new URL("../src/components/project-form.tsx", import.meta.url), "utf8");
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
}).outputText;

function elements(node, predicate, found = []) {
  if (Array.isArray(node)) {
    for (const child of node) elements(child, predicate, found);
  } else if (node && typeof node === "object" && node.props) {
    if (predicate(node)) found.push(node);
    elements(node.props.children, predicate, found);
  }
  return found;
}

function createForm(photos, pending = [], cover = photos[0]?.id ?? "") {
  const states = [{ id: "owner" }, null, photos, pending, [], cover, "", false, false, false];
  const revoked = [];
  let index = 0;
  const react = {
    useState() {
      const current = index++;
      return [states[current], (value) => { states[current] = typeof value === "function" ? value(states[current]) : value; }];
    },
    useRef: () => ({ current: pending }),
    useEffect() {},
  };
  const modules = {
    react,
    "next/link": () => null,
    "next/navigation": { useRouter: () => ({}) },
    "@/components/choice-group": {},
    "@/components/dashboard-shell": {},
    "@/lib/supabase/client": {},
    "@/lib/utils": { BUILDING_TYPES: ["House"], DESIGN_STYLES: [] },
  };
  const exports = {};
  runInNewContext(code, { exports, URL: { revokeObjectURL: (url) => revoked.push(url) }, require: (id) => modules[id] ?? require(id) });
  return {
    render() { index = 0; return exports.ProjectForm({}); },
    revoked,
  };
}

test("cover selection and photo removal are separate controls and retain a valid cover", () => {
  const form = createForm([{ id: "one", url: "one" }, { id: "two", url: "two" }]);
  let tiles = elements(form.render(), (element) => element.props.className === "project-photo-tile");
  assert.equal(tiles.length, 2);
  const label = elements(tiles[1], (element) => element.props.className === "project-photo-cover")[0];
  assert.equal(elements(label, (element) => element.type === "button").length, 0);
  elements(label, (element) => element.type === "input")[0].props.onChange();
  tiles = elements(form.render(), (element) => element.props.className === "project-photo-tile");
  assert.equal(elements(tiles[1], (element) => element.type === "input")[0].props.checked, true);
  elements(tiles[1], (element) => element.type === "button")[0].props.onClick();
  tiles = elements(form.render(), (element) => element.props.className === "project-photo-tile");
  assert.equal(tiles.length, 1);
  assert.equal(elements(tiles[0], (element) => element.type === "input")[0].props.checked, true);
});

test("removing a pending cover revokes its preview and selects a remaining photo", () => {
  const form = createForm([{ id: "saved", url: "saved" }], [{ id: "pending", url: "blob:pending" }], "new-pending");
  let tiles = elements(form.render(), (element) => element.props.className === "project-photo-tile");
  elements(tiles[1], (element) => element.type === "button")[0].props.onClick();
  tiles = elements(form.render(), (element) => element.props.className === "project-photo-tile");
  assert.equal(tiles.length, 1);
  assert.equal(elements(tiles[0], (element) => element.type === "input")[0].props.checked, true);
  assert.deepEqual(form.revoked, ["blob:pending"]);
});

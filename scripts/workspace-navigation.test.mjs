import { strict as assert } from "node:assert";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import { test } from "node:test";
import ts from "typescript";

const require = createRequire(import.meta.url);
const source = await readFile(new URL("../src/components/workspace-navigation.tsx", import.meta.url), "utf8");
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
}).outputText;

function find(node, predicate) {
  if (Array.isArray(node)) {
    for (const child of node) {
      const result = find(child, predicate);
      if (result) return result;
    }
  } else if (node && typeof node === "object" && node.props) {
    if (predicate(node)) return node;
    return find(node.props.children, predicate);
  }
}

test("active workspace navigation is revealed on mobile and after resizing", () => {
  let effect;
  let resize;
  const ref = { current: null };
  const react = {
    useRef: () => ref,
    useEffect: (callback) => { effect = callback; },
  };
  const win = {
    addEventListener(name, callback) { if (name === "resize") resize = callback; },
    removeEventListener(name, callback) { if (name === "resize" && resize === callback) resize = null; },
  };
  const modules = { react, "next/link": () => null, "next/navigation": { usePathname: () => "/plan" } };
  const exports = {};
  runInNewContext(code, { exports, window: win, require: (id) => modules[id] ?? require(id) });
  const tree = exports.WorkspaceSidebar({ module: "planner" });
  const nav = find(tree, (element) => element.type === "nav" && element.props.ref === ref);
  assert.ok(nav);

  const navigation = {
    clientWidth: 300, scrollWidth: 600, scrollLeft: 0,
    getBoundingClientRect: () => ({ left: 0, right: 300 }),
    querySelector: () => ({ getBoundingClientRect: () => ({ left: 400 - navigation.scrollLeft, right: 500 - navigation.scrollLeft }) }),
  };
  ref.current = navigation;
  const cleanup = effect();
  assert.equal(navigation.scrollLeft, 200);
  resize();
  assert.equal(navigation.scrollLeft, 200);
  navigation.scrollLeft = 350;
  resize();
  assert.equal(navigation.scrollLeft, 350);
  navigation.scrollLeft = 450;
  resize();
  assert.equal(navigation.scrollLeft, 400);
  cleanup();
  assert.equal(resize, null);
});

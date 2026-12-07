import { strict as assert } from "node:assert";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { test } from "node:test";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const require = createRequire(import.meta.url);
const source = await readFile(new URL("../src/app/quotes/page.tsx", import.meta.url), "utf8");
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
}).outputText;

function renderQuotes(totals, error) {
  const quotes = [{
    id: "q1", number: "Q1", project_name: "Project", client_name: "Client",
    status: "draft", updated_at: "2026-01-01T00:00:00Z",
  }];
  const modules = {
    react: { ...React, useState: () => ["", () => {}] },
    "next/link": { __esModule: true, default: ({ children, href }) => React.createElement("a", { href }, children) },
    "@/components/contractor-shell": { ContractorShell: ({ children }) => React.createElement("main", null, children) },
    "@/components/workspace-pagination": {
      useWorkspacePage: () => ({ result: { items: quotes, hasMore: false, meta: { totals, error } }, loading: false, error: "", page: 0 }),
      WorkspacePagination: () => null,
    },
    "@/lib/supabase/client": {},
    "@/lib/paged-rows": {},
    "@/lib/utils": { formatPKR: (amount) => `Rs ${amount}` },
  };
  const exports = {};
  runInNewContext(code, { exports, require: (id) => modules[id] ?? require(id) });
  return renderToStaticMarkup(React.createElement(exports.default));
}

test("failed quote totals are unavailable instead of appearing as zero", () => {
  const html = renderQuotes(null, "Could not load quote totals");
  assert.match(html, /Could not load quote totals/);
  assert.match(html, /Total unavailable/);
  assert.doesNotMatch(html, /Rs 0/);
});

test("successfully loaded quotes with no lines show a zero total", () => {
  assert.match(renderQuotes({}, ""), /Rs 0/);
});

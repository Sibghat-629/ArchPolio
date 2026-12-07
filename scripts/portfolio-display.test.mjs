import { strict as assert } from "node:assert";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { test } from "node:test";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const require = createRequire(import.meta.url);

async function loadPage(path, data, options = {}) {
  const source = await readFile(new URL(path, import.meta.url), "utf8");
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  const db = {
    from(table) {
      if (!(table in data)) throw new Error(`Unexpected table: ${table}`);
      if (options.calls) options.calls[table] = (options.calls[table] ?? 0) + 1;
      const result = { data: data[table], error: null };
      return {
        select() { return this; },
        eq() { return this; },
        in() { return this; },
        maybeSingle() { return Promise.resolve(result); },
        order() { return Promise.resolve(result); },
      };
    },
  };
  const modules = {
    react: options.cache ? { ...React, cache: options.cache } : React,
    "next/link": { __esModule: true, default: ({ children, href }) => React.createElement("a", { href }, children) },
    "next/image": { __esModule: true, default: ({ src, alt, loading }) => React.createElement("img", { src, alt, loading: loading ?? "lazy" }) },
    "next/navigation": { notFound: () => { throw new Error("Not found"); } },
    "@/lib/supabase/server": { createClient: async () => db },
    "@/lib/utils": { isSupabaseConfigured: () => true, getPublicImageUrl: (path) => path && options.images ? `https://images.example.invalid/${path}` : null, getContractorImageUrl: (path) => path && options.images ? `https://images.example.invalid/${path}` : null },
    "@/components/copy-link-button": { CopyLinkButton: () => null },
  };
  const exports = {};
  runInNewContext(code, {
    exports,
    require: (id) => modules[id] ?? require(id),
  });
  return options.exports ? exports : exports.default;
}

function cacheWithinRequest(fn) {
  const values = new Map();
  return (...args) => {
    const key = JSON.stringify(args);
    if (!values.has(key)) values.set(key, fn(...args));
    return values.get(key);
  };
}

test("architect portfolio displays saved software", async () => {
  const page = await loadPage("../src/app/a/[username]/page.tsx", {
    architects: {
      id: "architect", username: "test", full_name: "Architect", firm_name: null, city: "City",
      registration_no: null, phone: null, contact_email: "test@example.invalid", bio: "",
      building_types: [], styles: [], typical_size: null, software: ["Software A", "Software B"],
      instagram_url: null, behance_url: null, linkedin_url: null, website_url: null, photo_path: null,
    },
    projects: [],
  });
  const html = renderToStaticMarkup(await page({ params: Promise.resolve({ username: "test" }) }));
  assert.match(html, /Software · Software A, Software B/);
});

test("published contractor job displays both saved location and city", async () => {
  const page = await loadPage("../src/app/c/[username]/[slug]/page.tsx", {
    contractors: { id: "contractor", username: "test", full_name: "Contractor", phone: "123", whatsapp: null },
    past_jobs: { title: "Job", location: "Area A", city: "City B", year: 2024, description: "", trades: [] },
    past_job_photos: [],
    past_job_materials: [],
  });
  const html = renderToStaticMarkup(await page({ params: Promise.resolve({ username: "test", slug: "job" }) }));
  assert.match(html, /Area A · City B · 2024/);
});

test("architect project shares metadata data and defers later gallery photos", async () => {
  const calls = {};
  const page = await loadPage("../src/app/a/[username]/[slug]/page.tsx", {
    architects: { id: "a1", username: "test", full_name: "Architect", firm_name: null, phone: null, contact_email: "test@example.invalid" },
    projects: { id: "p1", title: "Project", building_type: "House", city: null, year_completed: null, description: "", styles: [], materials: [], cover_photo_id: "photo1" },
    project_photos: [{ id: "photo1", storage_path: "one.jpg", position: 0 }, { id: "photo2", storage_path: "two.jpg", position: 1 }],
  }, { calls, cache: cacheWithinRequest, images: true, exports: true });
  const params = Promise.resolve({ username: "test", slug: "project" });
  const [metadata, element] = await Promise.all([page.generateMetadata({ params }), page.default({ params })]);
  const html = renderToStaticMarkup(element);
  assert.equal(metadata.title, "Project · Architect");
  assert.deepEqual(calls, { architects: 1, projects: 1, project_photos: 1 });
  assert.match(html, /src="https:\/\/images\.example\.invalid\/one\.jpg"[^>]*loading="eager"/);
  assert.match(html, /src="https:\/\/images\.example\.invalid\/two\.jpg"[^>]*loading="lazy"/);
});

test("public portfolio covers use lazy images and retain an empty placeholder", async () => {
  const page = await loadPage("../src/app/a/[username]/page.tsx", {
    architects: {
      id: "a1", username: "test", full_name: "Architect", firm_name: null, city: "City",
      registration_no: null, phone: null, contact_email: "test@example.invalid", bio: "",
      building_types: [], styles: [], typical_size: null, software: [],
      instagram_url: null, behance_url: null, linkedin_url: null, website_url: null, photo_path: null,
    },
    projects: [
      { id: "p1", slug: "first", title: "First", building_type: "House", cover_photo_id: "photo" },
      { id: "p2", slug: "second", title: "Second", building_type: "House", cover_photo_id: null },
    ],
    project_photos: [{ id: "photo", project_id: "p1", storage_path: "cover.jpg" }],
  }, { images: true });
  const html = renderToStaticMarkup(await page({ params: Promise.resolve({ username: "test" }) }));
  assert.match(html, /src="https:\/\/images\.example\.invalid\/cover\.jpg"[^>]*loading="lazy"/);
  assert.match(html, /class="public-project-cover"><\/div>/);
});

test("contractor job shares its profile and job queries with metadata", async () => {
  const calls = {};
  const page = await loadPage("../src/app/c/[username]/[slug]/page.tsx", {
    contractors: { id: "c1", username: "test", full_name: "Contractor", phone: "123", whatsapp: null },
    past_jobs: { id: "j1", title: "Job", location: null, city: null, year: null, description: "", trades: [] },
    past_job_photos: [],
    past_job_materials: [],
  }, { calls, cache: cacheWithinRequest, exports: true });
  const params = Promise.resolve({ username: "test", slug: "job" });
  const [metadata, element] = await Promise.all([page.generateMetadata({ params }), page.default({ params })]);
  renderToStaticMarkup(element);
  assert.equal(metadata.title, "Job");
  assert.equal(calls.contractors, 1);
  assert.equal(calls.past_jobs, 1);
});

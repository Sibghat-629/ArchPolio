import { strict as assert } from "node:assert";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

test("workspace data saves, reads and respects visibility and ownership", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role;
      create schema auth;
      create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;
      grant usage on schema auth to anon, authenticated;
      grant execute on function auth.uid() to anon, authenticated;
      create schema storage;
      create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
      create table storage.objects (bucket_id text, name text);
      alter table storage.objects enable row level security;
    `);
    const initial = await readFile(new URL("../supabase/migrations/0001_initial_schema.sql", import.meta.url), "utf8");
    await db.exec(initial.replace("create extension if not exists pgcrypto;", "").split("insert into storage.buckets")[0]);
    const contractors = await readFile(new URL("../supabase/migrations/0002_contractor_workspace.sql", import.meta.url), "utf8");
    await db.exec(contractors.split("insert into storage.buckets")[0]);
    for (const migration of ["0003_material_catalogue.sql", "0004_home_cost_planner.sql", "0005_shared_material_rate_basis.sql", "0006_restore_materials_contract.sql"]) {
      await db.exec(await readFile(new URL(`../supabase/migrations/${migration}`, import.meta.url), "utf8"));
    }
    await db.exec("alter default privileges in schema public grant execute on functions to anon, authenticated;");
    await db.exec(await readFile(new URL("../supabase/migrations/0007_atomic_option_sheets.sql", import.meta.url), "utf8"));
    await db.exec(await readFile(new URL("../supabase/migrations/0008_atomic_quotes.sql", import.meta.url), "utf8"));
    await db.exec(await readFile(new URL("../supabase/migrations/0009_home_plan_autosave.sql", import.meta.url), "utf8"));
    const user = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const other = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const material = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    await db.exec(`
      insert into auth.users values ('${user}'), ('${other}');
      insert into public.architects (id, username, full_name, city, bio, contact_email)
      values ('${user}', 'first', 'First', 'City', '', ''), ('${other}', 'second', 'Second', 'City', '', '');
      insert into public.contractors (id, username, full_name, phone, city)
      values ('${user}', 'first', 'First', '123', 'City'), ('${other}', 'second', 'Second', '123', 'City');
      insert into public.catalogue_items (id, stage, name, slug)
      values ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'finishing', 'Flooring', 'flooring');
      insert into public.catalogue_materials (id, item_id, name, slug)
      values ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'Tile', 'tile');
      insert into public.catalogue_variants (id, material_id, name, slug, unit, tier)
      values ('${material}', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'Tile', 'tile-variant', 'sq_ft', 'basic');
      set role authenticated;
      select set_config('request.jwt.claim.sub', '${user}', false);
    `);
    await db.exec(`
      update public.architects set full_name = 'Architect Updated', software = array['Software A'] where id = '${user}';
      update public.contractors set full_name = 'Contractor Updated', areas_served = array['Area A'] where id = '${user}';
      insert into public.contractor_materials (contractor_id, material_id) values ('${user}', '${material}');
      insert into public.projects (id, architect_id, slug, title, building_type, description, materials, status)
      values ('11111111-1111-4111-8111-111111111111', '${user}', 'test-project', 'Project', 'House', 'Project details', array['Tile'], 'draft');
      insert into public.project_photos (id, project_id, storage_path)
      values ('22222222-2222-4222-8222-222222222222', '11111111-1111-4111-8111-111111111111', 'test/project.jpg');
      update public.projects set cover_photo_id = '22222222-2222-4222-8222-222222222222'
      where id = '11111111-1111-4111-8111-111111111111';
      insert into public.past_jobs (id, contractor_id, slug, title, location, city, status)
      values ('33333333-3333-4333-8333-333333333333', '${user}', 'test-job', 'Job', 'Area A', 'City', 'draft');
      insert into public.past_job_photos (id, job_id, storage_path)
      values ('44444444-4444-4444-8444-444444444444', '33333333-3333-4333-8333-333333333333', 'test/job.jpg');
      insert into public.past_job_materials (job_id, material_id)
      values ('33333333-3333-4333-8333-333333333333', '${material}');
      update public.past_jobs set cover_photo_id = '44444444-4444-4444-8444-444444444444'
      where id = '33333333-3333-4333-8333-333333333333';
      insert into public.accounts (id, role) values ('${user}', 'collector');
      insert into public.rate_observations (variant_id, kind, rate_pkr, entered_by)
      values ('${material}', 'material', 100, '${user}'), ('${material}', 'labour', 20, '${user}');
    `);
    const saved = (await db.query(`
      select a.full_name as architect, a.software, c.full_name as contractor, c.areas_served,
        p.description, p.materials, p.cover_photo_id as project_cover, j.location, j.city,
        j.cover_photo_id as job_cover, vr.installed_low
      from public.architects a join public.contractors c on c.id = a.id
      join public.projects p on p.architect_id = a.id join public.past_jobs j on j.contractor_id = c.id
      join public.variant_rates vr on vr.variant_id = '${material}' and vr.region = 'isb-rwp'
      where a.id = '${user}'
    `)).rows[0];
    assert.equal(saved.architect, "Architect Updated");
    assert.deepEqual(saved.software, ["Software A"]);
    assert.equal(saved.contractor, "Contractor Updated");
    assert.deepEqual(saved.areas_served, ["Area A"]);
    assert.equal(saved.description, "Project details");
    assert.deepEqual(saved.materials, ["Tile"]);
    assert.equal(saved.project_cover, "22222222-2222-4222-8222-222222222222");
    assert.equal(saved.job_cover, "44444444-4444-4444-8444-444444444444");
    assert.equal(saved.location, "Area A");
    assert.equal(saved.city, "City");
    assert.equal(Number(saved.installed_low), 120);
    await db.exec("reset role; set role anon; select set_config('request.jwt.claim.sub', '', false);");
    assert.equal((await db.query("select id from public.projects where slug = 'test-project'")).rows.length, 0);
    assert.equal((await db.query("select id from public.past_jobs where slug = 'test-job'")).rows.length, 0);
    await db.exec(`
      reset role; set role authenticated; select set_config('request.jwt.claim.sub', '${user}', false);
      update public.projects set status = 'published' where slug = 'test-project';
      update public.past_jobs set status = 'published' where slug = 'test-job';
      reset role; set role anon; select set_config('request.jwt.claim.sub', '', false);
    `);
    assert.equal((await db.query("select id from public.projects where slug = 'test-project'")).rows.length, 1);
    assert.equal((await db.query("select id from public.past_jobs where slug = 'test-job'")).rows.length, 1);
    assert.equal((await db.query("select id from public.project_photos where storage_path = 'test/project.jpg'")).rows.length, 1);
    assert.equal((await db.query("select id from public.past_job_photos where storage_path = 'test/job.jpg'")).rows.length, 1);
    assert.equal((await db.query("select material_id from public.past_job_materials where job_id = '33333333-3333-4333-8333-333333333333'")).rows.length, 1);
    await db.exec(`reset role; set role authenticated; select set_config('request.jwt.claim.sub', '${user}', false);`);
    const payload = {
      id: null, client_name: "Client", project_name: "Project",
      rooms: [{ name: "Room", items: [{
        name: "Floor", quantity: 5, unit: "sq ft",
        options: [{ material_id: material, recommended: true }],
      }] }],
    };
    const save = async (input) => (await db.query("select public.save_option_sheet($1::jsonb) as id", [JSON.stringify(input)])).rows[0].id;
    const id = await save(payload);
    const rows = async () => (await db.query(
      "select s.client_name, r.name, i.item_name, o.material_id from option_sheets s join sheet_rooms r on r.sheet_id=s.id join sheet_items i on i.room_id=r.id join sheet_options o on o.item_id=i.id where s.id=$1", [id],
    )).rows;
    const before = await rows();
    assert.equal(before.length, 1);
    const bad = structuredClone(payload);
    bad.id = id;
    bad.client_name = "Changed";
    bad.rooms[0].items[0].options.push({ material_id: material, recommended: false });
    await assert.rejects(() => save(bad));
    assert.deepEqual(await rows(), before);
    payload.id = id;
    payload.client_name = "Updated";
    payload.rooms[0].name = "Updated room";
    assert.equal(await save(payload), id);
    assert.equal((await rows())[0].name, "Updated room");
    await db.exec(`select set_config('request.jwt.claim.sub', '${other}', false);`);
    await assert.rejects(() => save(payload), /not found or access denied/);
    assert.deepEqual(await rows(), []);
    await db.exec("reset role; set role anon;");
    await assert.rejects(() => save({ ...payload, id: null }), /permission denied/);

    await db.exec(`reset role; set role authenticated; select set_config('request.jwt.claim.sub', '${user}', false);`);
    const quote = {
      id: null, client_name: "Client", project_name: "Project", valid_until: "2030-01-01",
      lines: [{ description: "Floor", quantity: 5, unit: "sq ft", rate_pkr: 10, line_type: "material", variant_id: material }],
    };
    const saveQuote = async (input) => (await db.query("select public.save_contractor_quote($1::jsonb) as id", [JSON.stringify(input)])).rows[0].id;
    const quoteId = await saveQuote(quote);
    const quoteRows = async () => (await db.query(
      "select q.client_name, l.description, l.rate_pkr from quotes q join quote_lines l on l.quote_id=q.id where q.id=$1", [quoteId],
    )).rows;
    const quoteBefore = await quoteRows();
    assert.equal(quoteBefore.length, 1);
    const invalidQuote = structuredClone(quote);
    invalidQuote.id = quoteId;
    invalidQuote.client_name = "Changed";
    invalidQuote.lines[0].variant_id = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    await assert.rejects(() => saveQuote(invalidQuote));
    assert.deepEqual(await quoteRows(), quoteBefore);
    quote.id = quoteId;
    quote.lines[0].description = "Updated line";
    assert.equal(await saveQuote(quote), quoteId);
    assert.equal((await quoteRows())[0].description, "Updated line");
    await db.exec(`select set_config('request.jwt.claim.sub', '${other}', false);`);
    await assert.rejects(() => saveQuote(quote), /not found or access denied/);
    await db.exec(`select set_config('request.jwt.claim.sub', '${user}', false);`);
    await db.query("update quotes set status='final' where id=$1", [quoteId]);
    await assert.rejects(() => saveQuote(quote), /Final quotes are locked/);

    await db.exec("select public.initialize_homeowner(null)");
    const plan = {
      id: null, title: "Plan", covered_area_sqft: null, budget_pkr: null,
      rooms: [{ name: "Kitchen", position: 0, lines: [{ item_id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", variant_id: material, quantity: 1, position: 0 }] }],
    };
    const savePlan = async (input, revision = null) => (await db.query("select public.save_home_plan_checked($1::jsonb,$2::integer) as result", [JSON.stringify(input), revision])).rows[0].result;
    const first = await savePlan(plan);
    assert.equal(first.revision, 0);
    assert.equal(first.owner_id, user);
    plan.id = first.id;
    plan.title = "Updated plan";
    const second = await savePlan(plan, first.revision);
    assert.equal(second.revision, 1);
    await assert.rejects(() => savePlan({ ...plan, title: "Stale edit" }, first.revision), /PLAN_VERSION_CONFLICT/);
    await assert.rejects(() => savePlan(plan, null), /PLAN_VERSION_CONFLICT/);
    const invalidPlan = structuredClone(plan);
    invalidPlan.rooms[0].lines[0].quantity = -1;
    await assert.rejects(() => savePlan(invalidPlan, second.revision));
    const current = (await db.query("select title, revision from plans where id=$1", [first.id])).rows[0];
    assert.deepEqual(current, { title: "Updated plan", revision: 1 });
    await db.exec(`select set_config('request.jwt.claim.sub', '${other}', false);`);
    await assert.rejects(() => savePlan(plan, second.revision), /not found or access denied/);
    await db.exec("reset role; set role anon;");
    await assert.rejects(() => saveQuote({ ...quote, id: null }), /permission denied/);
    await assert.rejects(() => savePlan(plan, second.revision), /permission denied/);
  } finally {
    await db.close();
  }
});

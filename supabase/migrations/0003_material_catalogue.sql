-- Migration 0003: Material Catalogue
-- Supports Neuronaq Material Catalogue MVP Brief (13 October 2026)
-- Stage, Item, Material, Variant hierarchy with price observations, percentiles, installed ranges, and package rates.

-- 1. Accounts with roles (admin, collector)
create table if not exists public.accounts (
  id uuid primary key references auth.users (id) on delete cascade,
  role text not null check (role in ('admin', 'collector')),
  created_at timestamptz not null default now()
);

-- 2. Catalogue Items (Hierarchy Level 2: Stage -> Item)
create table if not exists public.catalogue_items (
  id uuid primary key default gen_random_uuid(),
  stage text not null check (stage in ('grey_structure', 'finishing', 'services')),
  name text not null,
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  position integer not null default 0,
  created_at timestamptz not null default now()
);

-- 3. Catalogue Materials (Hierarchy Level 3: Item -> Material)
create table if not exists public.catalogue_materials (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.catalogue_items (id) on delete cascade,
  name text not null,
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  description text not null default '',
  created_at timestamptz not null default now()
);

-- 4. Catalogue Variants (Hierarchy Level 4: Material -> Variant)
create table if not exists public.catalogue_variants (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.catalogue_materials (id) on delete cascade,
  name text not null,
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  unit text not null check (unit in ('sq_ft', 'rft', 'piece', 'set', 'bag', 'tonne', 'cft')),
  tier text not null check (tier in ('basic', 'standard', 'premium')),
  wastage_pct numeric not null default 0 check (wastage_pct >= 0 and wastage_pct <= 100),
  good_for text[] not null default '{}',
  avoid_in text[] not null default '{}',
  upkeep text not null default '',
  styles text[] not null default '{}' check (styles <@ array['Modern', 'Contemporary', 'Classic', 'Industrial', 'Minimal', 'Traditional']::text[]),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 5. Variant Photos
create table if not exists public.variant_photos (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null references public.catalogue_variants (id) on delete cascade,
  storage_path text not null,
  credit text,
  position integer not null default 0 check (position >= 0),
  created_at timestamptz not null default now()
);

-- 6. Looks (e.g. Wood look, Marble look, Concrete look)
create table if not exists public.looks (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  created_at timestamptz not null default now()
);

-- 7. Variant Looks junction
create table if not exists public.variant_looks (
  variant_id uuid not null references public.catalogue_variants (id) on delete cascade,
  look_id uuid not null references public.looks (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (variant_id, look_id)
);

-- 8. Variant Alternatives (cheaper or premium alternatives)
create table if not exists public.variant_alternatives (
  variant_id uuid not null references public.catalogue_variants (id) on delete cascade,
  alternative_id uuid not null references public.catalogue_variants (id) on delete cascade,
  kind text not null check (kind in ('cheaper', 'premium')),
  created_at timestamptz not null default now(),
  primary key (variant_id, alternative_id),
  check (variant_id <> alternative_id)
);

-- 9. Rate Observations (field, schedule, published, quote, upload)
create table if not exists public.rate_observations (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null references public.catalogue_variants (id) on delete cascade,
  kind text not null check (kind in ('material', 'labour')),
  rate_pkr numeric not null check (rate_pkr > 0),
  region text not null default 'isb-rwp' check (region = 'isb-rwp'),
  area text,
  observed_on date not null default current_date check (observed_on <= current_date),
  source text not null default 'field' check (source in ('field', 'schedule', 'published', 'quote', 'upload')),
  source_note text,
  entered_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

-- 10. Package Rates (per sq ft of covered area across stage and tier)
create table if not exists public.package_rates (
  id uuid primary key default gen_random_uuid(),
  stage text not null check (stage in ('grey_structure', 'finishing', 'services')),
  tier text not null check (tier in ('basic', 'standard', 'premium')),
  region text not null default 'isb-rwp' check (region = 'isb-rwp'),
  rate_low_pkr numeric not null check (rate_low_pkr >= 0),
  rate_high_pkr numeric not null check (rate_high_pkr >= rate_low_pkr),
  updated_on date not null default current_date,
  created_at timestamptz not null default now(),
  unique (stage, tier, region)
);

-- Seed all 9 package rates for region isb-rwp
insert into public.package_rates (stage, tier, region, rate_low_pkr, rate_high_pkr, updated_on)
values
  ('grey_structure', 'basic', 'isb-rwp', 1800, 2200, current_date),
  ('grey_structure', 'standard', 'isb-rwp', 2300, 2800, current_date),
  ('grey_structure', 'premium', 'isb-rwp', 2900, 3600, current_date),
  ('finishing', 'basic', 'isb-rwp', 2000, 2600, current_date),
  ('finishing', 'standard', 'isb-rwp', 2700, 3800, current_date),
  ('finishing', 'premium', 'isb-rwp', 3900, 5500, current_date),
  ('services', 'basic', 'isb-rwp', 450, 650, current_date),
  ('services', 'standard', 'isb-rwp', 700, 950, current_date),
  ('services', 'premium', 'isb-rwp', 1000, 1500, current_date)
on conflict (stage, tier, region) do update set
  rate_low_pkr = excluded.rate_low_pkr,
  rate_high_pkr = excluded.rate_high_pkr,
  updated_on = excluded.updated_on;

-- Performance Indexes
create index if not exists catalogue_items_stage_pos_idx on public.catalogue_items (stage, position);
create index if not exists catalogue_materials_item_idx on public.catalogue_materials (item_id);
create index if not exists catalogue_variants_material_idx on public.catalogue_variants (material_id);
create index if not exists catalogue_variants_active_idx on public.catalogue_variants (is_active);
create index if not exists rate_observations_variant_window_idx on public.rate_observations (variant_id, region, observed_on desc);
create index if not exists variant_photos_variant_pos_idx on public.variant_photos (variant_id, position);

-- 11. View: variant_rates (Feature F4)
-- Returns 1 row per variant and region:
-- - Uses last 90 days. If none, uses last 365 days and sets is_stale to true.
-- - 5+ prices -> 10th and 90th percentiles. Fewer -> min and max.
-- - limited_data is true when fewer than 3 prices were used.
-- - Zero labour prices count as 0.
-- - Installed rate = material * (1 + wastage_pct/100) + labour, rounded to whole rupee.
create or replace view public.variant_rates
with (security_invoker = false)
as
with regions as (
  select 'isb-rwp'::text as region
),
variant_regions as (
  select
    v.id as variant_id,
    v.wastage_pct,
    r.region
  from public.catalogue_variants v
  cross join regions r
),
observations_90 as (
  select
    variant_id,
    region,
    count(*) as obs_count
  from public.rate_observations
  where observed_on >= (current_date - 90)
  group by variant_id, region
),
filtered_observations as (
  select
    o.*,
    case
      when coalesce(o90.obs_count, 0) > 0 then false
      else true
    end as is_stale_flag
  from public.rate_observations o
  left join observations_90 o90
    on o90.variant_id = o.variant_id
   and o90.region = o.region
  where (
    (coalesce(o90.obs_count, 0) > 0 and o.observed_on >= (current_date - 90))
    or
    (coalesce(o90.obs_count, 0) = 0 and o.observed_on >= (current_date - 365))
  )
),
stats as (
  select
    fo.variant_id,
    fo.region,
    fo.is_stale_flag,
    count(*) as data_points,
    max(fo.observed_on) as latest_on,
    count(*) filter (where fo.kind = 'material') as mat_count,
    min(fo.rate_pkr) filter (where fo.kind = 'material') as mat_min,
    max(fo.rate_pkr) filter (where fo.kind = 'material') as mat_max,
    percentile_cont(0.10) within group (order by fo.rate_pkr) filter (where fo.kind = 'material') as mat_p10,
    percentile_cont(0.90) within group (order by fo.rate_pkr) filter (where fo.kind = 'material') as mat_p90,
    count(*) filter (where fo.kind = 'labour') as lab_count,
    min(fo.rate_pkr) filter (where fo.kind = 'labour') as lab_min,
    max(fo.rate_pkr) filter (where fo.kind = 'labour') as lab_max,
    percentile_cont(0.10) within group (order by fo.rate_pkr) filter (where fo.kind = 'labour') as lab_p10,
    percentile_cont(0.90) within group (order by fo.rate_pkr) filter (where fo.kind = 'labour') as lab_p90
  from filtered_observations fo
  group by fo.variant_id, fo.region, fo.is_stale_flag
)
select
  vr.variant_id,
  vr.region,
  case
    when s.mat_count >= 5 then round(s.mat_p10::numeric, 2)
    when s.mat_count > 0 then s.mat_min
    else null
  end as material_low,
  case
    when s.mat_count >= 5 then round(s.mat_p90::numeric, 2)
    when s.mat_count > 0 then s.mat_max
    else null
  end as material_high,
  case
    when s.lab_count >= 5 then round(s.lab_p10::numeric, 2)
    when s.lab_count > 0 then s.lab_min
    else 0
  end as labour_low,
  case
    when s.lab_count >= 5 then round(s.lab_p90::numeric, 2)
    when s.lab_count > 0 then s.lab_max
    else 0
  end as labour_high,
  case
    when s.mat_count > 0 then
      round(
        (case when s.mat_count >= 5 then s.mat_p10 else s.mat_min end) * (1.0 + vr.wastage_pct / 100.0)
        + coalesce(case when s.lab_count >= 5 then s.lab_p10 when s.lab_count > 0 then s.lab_min else 0 end, 0)
      )
    else null
  end as installed_low,
  case
    when s.mat_count > 0 then
      round(
        (case when s.mat_count >= 5 then s.mat_p90 else s.mat_max end) * (1.0 + vr.wastage_pct / 100.0)
        + coalesce(case when s.lab_count >= 5 then s.lab_p90 when s.lab_count > 0 then s.lab_max else 0 end, 0)
      )
    else null
  end as installed_high,
  coalesce(s.data_points, 0)::integer as data_points,
  s.latest_on,
  (coalesce(s.data_points, 0) < 3) as limited_data,
  coalesce(s.is_stale_flag, true) as is_stale
from variant_regions vr
left join stats s on s.variant_id = vr.variant_id and s.region = vr.region;

-- 12. Migrate existing references & replace placeholder table with shared view 'materials' (Feature F5)
do $$
begin
  -- Drop foreign keys referencing placeholder materials table if it existed as a physical table
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'materials' and table_type = 'BASE TABLE'
  ) then
    alter table if exists public.sheet_options drop constraint if exists sheet_options_material_id_fkey;
    alter table if exists public.contractor_materials drop constraint if exists contractor_materials_material_id_fkey;
    alter table if exists public.past_job_materials drop constraint if exists past_job_materials_material_id_fkey;
    alter table if exists public.quote_lines drop constraint if exists quote_lines_variant_id_fkey;
    drop view if exists public.contractor_public_materials cascade;
    drop table public.materials cascade;
  end if;
end $$;

-- Shared read-only view 'materials'
-- Columns: id (variant id), name (material name + variant name), category (item name), unit,
-- rate_low_pkr (installed low), rate_high_pkr (installed high), updated_on (latest price date)
-- Active variants in region 'isb-rwp' only.
create or replace view public.materials
with (security_invoker = false)
as
select
  v.id as id,
  (m.name || ' ' || v.name) as name,
  i.name as category,
  v.unit,
  coalesce(vr.installed_low, 0) as rate_low_pkr,
  coalesce(vr.installed_high, 0) as rate_high_pkr,
  coalesce(vr.latest_on, v.created_at::date) as updated_on
from public.catalogue_variants v
join public.catalogue_materials m on m.id = v.material_id
join public.catalogue_items i on i.id = m.item_id
left join public.variant_rates vr on vr.variant_id = v.id and vr.region = 'isb-rwp'
where v.is_active = true;

-- Remove legacy material references that cannot point to catalogue variants.
delete from public.sheet_options so
where not exists (
  select 1 from public.catalogue_variants v where v.id = so.material_id
);

delete from public.contractor_materials cm
where not exists (
  select 1 from public.catalogue_variants v where v.id = cm.material_id
);

delete from public.past_job_materials pjm
where not exists (
  select 1 from public.catalogue_variants v where v.id = pjm.material_id
);

update public.quote_lines ql
set variant_id = null
where ql.variant_id is not null
  and not exists (
    select 1 from public.catalogue_variants v where v.id = ql.variant_id
  );

-- Recreate contractor public materials view over shared materials view
create or replace view public.contractor_public_materials
with (security_invoker = false)
as
select id, name
from public.materials;

-- Foreign key constraints pointing to real catalogue variants table
alter table if exists public.sheet_options
  add constraint sheet_options_material_id_fkey
  foreign key (material_id) references public.catalogue_variants (id) on delete cascade;

alter table if exists public.contractor_materials
  add constraint contractor_materials_material_id_fkey
  foreign key (material_id) references public.catalogue_variants (id) on delete cascade;

alter table if exists public.past_job_materials
  add constraint past_job_materials_material_id_fkey
  foreign key (material_id) references public.catalogue_variants (id) on delete cascade;

alter table if exists public.quote_lines
  add constraint quote_lines_variant_id_fkey
  foreign key (variant_id) references public.catalogue_variants (id) on delete set null;

-- 13. Public Storage Bucket for catalogue photos
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('catalogue', 'catalogue', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- 14. Row Level Security and Permissions
alter table public.accounts enable row level security;
alter table public.catalogue_items enable row level security;
alter table public.catalogue_materials enable row level security;
alter table public.catalogue_variants enable row level security;
alter table public.variant_photos enable row level security;
alter table public.looks enable row level security;
alter table public.variant_looks enable row level security;
alter table public.variant_alternatives enable row level security;
alter table public.rate_observations enable row level security;
alter table public.package_rates enable row level security;

-- Grants
grant select on public.accounts to authenticated;
grant insert, update on public.accounts to authenticated;

grant select on public.catalogue_items, public.catalogue_materials, public.catalogue_variants,
  public.variant_photos, public.looks, public.variant_looks, public.variant_alternatives,
  public.package_rates, public.variant_rates, public.materials, public.contractor_public_materials
  to anon, authenticated;

grant insert, update, delete on public.catalogue_items, public.catalogue_materials,
  public.catalogue_variants, public.variant_photos, public.looks, public.variant_looks,
  public.variant_alternatives, public.package_rates to authenticated;

grant select, insert on public.rate_observations to authenticated;
grant update, delete on public.rate_observations to authenticated;

create or replace function public.has_catalogue_role(required_roles text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.accounts a
    where a.id = (select auth.uid())
      and a.role = any (required_roles)
  );
$$;

revoke all on function public.has_catalogue_role(text[]) from public;
grant execute on function public.has_catalogue_role(text[]) to authenticated;

-- Policies for accounts
create policy "Users read their account or admins read all" on public.accounts
for select to authenticated
using (
  id = (select auth.uid())
  or public.has_catalogue_role(array['admin'])
);

create policy "Users join as collectors or admins manage accounts" on public.accounts
for insert to authenticated
with check (
  (id = (select auth.uid()) and role = 'collector')
  or public.has_catalogue_role(array['admin'])
);

create policy "Admins update accounts" on public.accounts
for update to authenticated
using (
  public.has_catalogue_role(array['admin'])
)
with check (
  public.has_catalogue_role(array['admin'])
);

-- Policies for catalogue tables (anyone can read, admin can change)
create policy "Anyone can read catalogue items" on public.catalogue_items
for select using (true);
create policy "Admins manage catalogue items" on public.catalogue_items
for all to authenticated
using (public.has_catalogue_role(array['admin']))
with check (public.has_catalogue_role(array['admin']));

create policy "Anyone can read catalogue materials" on public.catalogue_materials
for select using (true);
create policy "Admins manage catalogue materials" on public.catalogue_materials
for all to authenticated
using (public.has_catalogue_role(array['admin']))
with check (public.has_catalogue_role(array['admin']));

create policy "Anyone can read catalogue variants" on public.catalogue_variants
for select using (true);
create policy "Admins manage catalogue variants" on public.catalogue_variants
for all to authenticated
using (public.has_catalogue_role(array['admin']))
with check (public.has_catalogue_role(array['admin']));

create policy "Anyone can read variant photos" on public.variant_photos
for select using (true);
create policy "Admins manage variant photos" on public.variant_photos
for all to authenticated
using (public.has_catalogue_role(array['admin']))
with check (public.has_catalogue_role(array['admin']));

create policy "Anyone can read looks" on public.looks
for select using (true);
create policy "Admins manage looks" on public.looks
for all to authenticated
using (public.has_catalogue_role(array['admin']))
with check (public.has_catalogue_role(array['admin']));

create policy "Anyone can read variant looks" on public.variant_looks
for select using (true);
create policy "Admins manage variant looks" on public.variant_looks
for all to authenticated
using (public.has_catalogue_role(array['admin']))
with check (public.has_catalogue_role(array['admin']));

create policy "Anyone can read variant alternatives" on public.variant_alternatives
for select using (true);
create policy "Admins manage variant alternatives" on public.variant_alternatives
for all to authenticated
using (public.has_catalogue_role(array['admin']))
with check (public.has_catalogue_role(array['admin']));

create policy "Anyone can read package rates" on public.package_rates
for select using (true);
create policy "Admins manage package rates" on public.package_rates
for all to authenticated
using (public.has_catalogue_role(array['admin']))
with check (public.has_catalogue_role(array['admin']));

-- Policies for rate observations:
-- Only team members (admin, collector) can view raw observations
create policy "Team members read rate observations" on public.rate_observations
for select to authenticated
using (
  public.has_catalogue_role(array['admin', 'collector'])
);

-- Admin and collector accounts can add observations
create policy "Admins and collectors add rate observations" on public.rate_observations
for insert to authenticated
with check (
  public.has_catalogue_role(array['admin', 'collector'])
);

-- Mistakes are fixed by the admin in the dashboard (no user delete from normal app)
create policy "Admins update rate observations" on public.rate_observations
for update to authenticated
using (public.has_catalogue_role(array['admin']))
with check (public.has_catalogue_role(array['admin']));

create policy "Admins delete rate observations" on public.rate_observations
for delete to authenticated
using (public.has_catalogue_role(array['admin']));

-- Storage policies for catalogue bucket
create policy "Anyone can read catalogue photos" on storage.objects
for select using (bucket_id = 'catalogue');

create policy "Admins manage catalogue photo uploads" on storage.objects
for all to authenticated
using (
  bucket_id = 'catalogue' and public.has_catalogue_role(array['admin'])
)
with check (
  bucket_id = 'catalogue' and public.has_catalogue_role(array['admin'])
);

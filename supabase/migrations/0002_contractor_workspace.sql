create table public.contractors (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9-]{3,30}$'),
  full_name text not null,
  business_name text,
  photo_path text,
  phone text not null,
  whatsapp text,
  city text not null,
  areas_served text[] not null default '{}',
  trades text[] not null default '{}',
  construction_types text[] not null default '{}',
  styles text[] not null default '{}',
  years_experience integer check (years_experience is null or years_experience >= 0),
  team_size integer check (team_size is null or team_size >= 0),
  bio text not null default '' check (char_length(bio) <= 500),
  instagram_url text,
  facebook_url text,
  tiktok_url text,
  website_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.contractor_materials (
  contractor_id uuid not null references public.contractors (id) on delete cascade,
  material_id uuid not null references public.materials (id),
  created_at timestamptz not null default now(),
  primary key (contractor_id, material_id)
);

create table public.past_jobs (
  id uuid primary key default gen_random_uuid(),
  contractor_id uuid not null references public.contractors (id) on delete cascade,
  slug text not null check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  title text not null,
  location text,
  city text,
  year integer check (year is null or year between 1900 and 2200),
  trades text[] not null default '{}',
  description text not null default '' check (char_length(description) <= 1000),
  cover_photo_id uuid,
  status text not null default 'draft' check (status in ('draft', 'published')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (contractor_id, slug)
);

create table public.past_job_photos (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.past_jobs (id) on delete cascade,
  storage_path text not null,
  position integer not null default 0 check (position >= 0),
  created_at timestamptz not null default now()
);

alter table public.past_jobs
  add constraint past_jobs_cover_photo_fk
  foreign key (cover_photo_id) references public.past_job_photos (id) on delete set null;

create table public.past_job_materials (
  job_id uuid not null references public.past_jobs (id) on delete cascade,
  material_id uuid not null references public.materials (id),
  created_at timestamptz not null default now(),
  primary key (job_id, material_id)
);

create table public.quotes (
  id uuid primary key default gen_random_uuid(),
  contractor_id uuid not null references public.contractors (id) on delete cascade,
  number text not null,
  client_name text not null,
  client_phone text,
  site_location text not null default '',
  project_name text not null,
  valid_until date not null default (current_date + 15),
  notes text not null default '',
  terms text not null default '',
  status text not null default 'draft' check (status in ('draft', 'final')),
  finalised_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (contractor_id, number)
);

create table public.quote_lines (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references public.quotes (id) on delete cascade,
  description text not null,
  variant_id uuid references public.materials (id) on delete set null,
  quantity numeric not null check (quantity > 0),
  unit text not null,
  rate_pkr numeric not null check (rate_pkr >= 0),
  line_type text not null check (line_type in ('material', 'labour', 'material_labour')),
  position integer not null default 0 check (position >= 0),
  created_at timestamptz not null default now()
);

create index past_jobs_contractor_status_idx on public.past_jobs (contractor_id, status);
create index past_job_photos_job_position_idx on public.past_job_photos (job_id, position);
create index past_job_materials_job_idx on public.past_job_materials (job_id);
create index quotes_contractor_updated_idx on public.quotes (contractor_id, updated_at desc);
create index quote_lines_quote_position_idx on public.quote_lines (quote_id, position);

create or replace view public.contractor_public_materials
with (security_invoker = false)
as
select id, name
from public.materials;

create trigger contractors_updated_at before update on public.contractors
for each row execute function public.set_updated_at();
create trigger past_jobs_updated_at before update on public.past_jobs
for each row execute function public.set_updated_at();
create trigger quotes_updated_at before update on public.quotes
for each row execute function public.set_updated_at();

create or replace function public.prepare_contractor_quote()
returns trigger
language plpgsql
as $$
declare
  next_number integer;
begin
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtext(new.contractor_id::text));
    if new.number is null or new.number = '' then
      select coalesce(max(substring(number from 3)::integer), 0) + 1
      into next_number
      from public.quotes
      where contractor_id = new.contractor_id
        and number ~ '^Q-[0-9]+$';
      new.number := 'Q-' || lpad(next_number::text, 4, '0');
    end if;
    if new.status <> 'draft' then
      raise exception 'New quotes must start as drafts';
    end if;
    return new;
  end if;

  if old.status = 'final' then
    raise exception 'Final quotes are locked; duplicate the quote to make changes';
  end if;
  if new.status = 'final' then
    if not exists (select 1 from public.quote_lines where quote_id = old.id) then
      raise exception 'A quote must have at least one line before it can be finalised';
    end if;
    new.finalised_at := now();
  end if;
  return new;
end;
$$;

create trigger quotes_prepare before insert or update on public.quotes
for each row execute function public.prepare_contractor_quote();

create or replace function public.prevent_final_quote_line_changes()
returns trigger
language plpgsql
as $$
declare
  target_quote_id uuid;
begin
  if tg_op = 'DELETE' then
    target_quote_id := old.quote_id;
  else
    target_quote_id := new.quote_id;
  end if;

  perform 1 from public.quotes
  where id = target_quote_id
  for update;

  if exists (
    select 1 from public.quotes q
    where q.id = target_quote_id and q.status = 'final'
  ) then
    raise exception 'Lines on a final quote cannot be changed';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger quote_lines_lock_final
before insert or update or delete on public.quote_lines
for each row execute function public.prevent_final_quote_line_changes();

alter table public.contractors enable row level security;
alter table public.contractor_materials enable row level security;
alter table public.past_jobs enable row level security;
alter table public.past_job_photos enable row level security;
alter table public.past_job_materials enable row level security;
alter table public.quotes enable row level security;
alter table public.quote_lines enable row level security;

grant select on public.contractors, public.contractor_materials, public.past_jobs,
  public.past_job_photos, public.past_job_materials to anon, authenticated;
grant insert, update, delete on public.contractors, public.contractor_materials,
  public.past_jobs, public.past_job_photos, public.past_job_materials to authenticated;
grant select, insert, update, delete on public.quotes, public.quote_lines to authenticated;
grant select on public.contractor_public_materials to anon, authenticated;

create policy "Anyone can read contractor profiles" on public.contractors
for select using (true);
create policy "Contractors create their own profile" on public.contractors
for insert to authenticated with check (id = (select auth.uid()));
create policy "Contractors update their own profile" on public.contractors
for update to authenticated using (id = (select auth.uid()))
with check (id = (select auth.uid()));
create policy "Contractors delete their own profile" on public.contractors
for delete to authenticated using (id = (select auth.uid()));

create policy "Anyone can read contractor materials" on public.contractor_materials
for select using (true);
create policy "Contractors manage their own materials" on public.contractor_materials
for all to authenticated using (contractor_id = (select auth.uid()))
with check (contractor_id = (select auth.uid()));

create policy "Read published jobs or owned jobs" on public.past_jobs
for select using (status = 'published' or contractor_id = (select auth.uid()));
create policy "Contractors create their own jobs" on public.past_jobs
for insert to authenticated with check (contractor_id = (select auth.uid()));
create policy "Contractors update their own jobs" on public.past_jobs
for update to authenticated using (contractor_id = (select auth.uid()))
with check (contractor_id = (select auth.uid()));
create policy "Contractors delete their own jobs" on public.past_jobs
for delete to authenticated using (contractor_id = (select auth.uid()));

create policy "Read photos for published jobs or owned jobs" on public.past_job_photos
for select using (
  exists (select 1 from public.past_jobs j where j.id = job_id
    and (j.status = 'published' or j.contractor_id = (select auth.uid())))
);
create policy "Contractors manage photos on their own jobs" on public.past_job_photos
for all to authenticated using (
  exists (select 1 from public.past_jobs j where j.id = job_id
    and j.contractor_id = (select auth.uid()))
) with check (
  exists (select 1 from public.past_jobs j where j.id = job_id
    and j.contractor_id = (select auth.uid()))
);

create policy "Read materials for published jobs or owned jobs" on public.past_job_materials
for select using (
  exists (select 1 from public.past_jobs j where j.id = job_id
    and (j.status = 'published' or j.contractor_id = (select auth.uid())))
);
create policy "Contractors manage materials on their own jobs" on public.past_job_materials
for all to authenticated using (
  exists (select 1 from public.past_jobs j where j.id = job_id
    and j.contractor_id = (select auth.uid()))
) with check (
  exists (select 1 from public.past_jobs j where j.id = job_id
    and j.contractor_id = (select auth.uid()))
);

create policy "Contractors read their own quotes" on public.quotes
for select to authenticated using (contractor_id = (select auth.uid()));
create policy "Contractors create their own draft quotes" on public.quotes
for insert to authenticated with check (
  contractor_id = (select auth.uid()) and status = 'draft'
);
create policy "Contractors update their own quotes" on public.quotes
for update to authenticated using (contractor_id = (select auth.uid()))
with check (contractor_id = (select auth.uid()));
create policy "Contractors delete their own quotes" on public.quotes
for delete to authenticated using (contractor_id = (select auth.uid()) and status = 'draft');

create policy "Contractors read lines on their own quotes" on public.quote_lines
for select to authenticated using (
  exists (select 1 from public.quotes q where q.id = quote_id
    and q.contractor_id = (select auth.uid()))
);
create policy "Contractors manage lines on their own draft quotes" on public.quote_lines
for all to authenticated using (
  exists (select 1 from public.quotes q where q.id = quote_id
    and q.contractor_id = (select auth.uid()) and q.status = 'draft')
) with check (
  exists (select 1 from public.quotes q where q.id = quote_id
    and q.contractor_id = (select auth.uid()) and q.status = 'draft')
);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('contractor-assets', 'contractor-assets', true, 5242880,
  array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "Anyone can read contractor images" on storage.objects
for select using (bucket_id = 'contractor-assets');
create policy "Contractors upload to their own folder" on storage.objects
for insert to authenticated with check (
  bucket_id = 'contractor-assets' and (storage.foldername(name))[1] = (select auth.uid())::text
);
create policy "Contractors update their own images" on storage.objects
for update to authenticated using (
  bucket_id = 'contractor-assets' and (storage.foldername(name))[1] = (select auth.uid())::text
) with check (
  bucket_id = 'contractor-assets' and (storage.foldername(name))[1] = (select auth.uid())::text
);
create policy "Contractors delete their own images" on storage.objects
for delete to authenticated using (
  bucket_id = 'contractor-assets' and (storage.foldername(name))[1] = (select auth.uid())::text
);

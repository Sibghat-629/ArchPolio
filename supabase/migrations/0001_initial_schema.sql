create extension if not exists pgcrypto;

create table public.architects (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9-]{3,30}$'),
  full_name text not null,
  firm_name text,
  photo_path text,
  city text not null,
  bio text not null check (char_length(bio) <= 500),
  registration_no text,
  building_types text[] not null default '{}',
  typical_size text,
  styles text[] not null default '{}',
  software text[] not null default '{}',
  phone text,
  contact_email text not null,
  instagram_url text,
  behance_url text,
  linkedin_url text,
  website_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  architect_id uuid not null references public.architects (id) on delete cascade,
  slug text not null check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  title text not null,
  building_type text not null,
  city text,
  year_completed integer,
  covered_area_sqft numeric,
  styles text[] not null default '{}',
  description text not null default '' check (char_length(description) <= 1000),
  materials text[] not null default '{}',
  cover_photo_id uuid,
  status text not null default 'draft' check (status in ('draft', 'published')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (architect_id, slug)
);

create table public.project_photos (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  storage_path text not null,
  position integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.projects
  add constraint projects_cover_photo_fk
  foreign key (cover_photo_id) references public.project_photos (id) on delete set null;

create table public.materials (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text not null,
  unit text not null,
  rate_low_pkr numeric not null check (rate_low_pkr >= 0),
  rate_high_pkr numeric not null check (rate_high_pkr >= rate_low_pkr),
  updated_on date not null default current_date,
  created_at timestamptz not null default now(),
  unique (name, category)
);

create table public.option_sheets (
  id uuid primary key default gen_random_uuid(),
  architect_id uuid not null references public.architects (id) on delete cascade,
  client_name text not null,
  project_name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.sheet_rooms (
  id uuid primary key default gen_random_uuid(),
  sheet_id uuid not null references public.option_sheets (id) on delete cascade,
  name text not null,
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create table public.sheet_items (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.sheet_rooms (id) on delete cascade,
  item_name text not null,
  quantity numeric not null check (quantity >= 0),
  unit text not null,
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create table public.sheet_options (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.sheet_items (id) on delete cascade,
  material_id uuid not null references public.materials (id),
  is_recommended boolean not null default false,
  created_at timestamptz not null default now(),
  unique (item_id, material_id)
);

create index projects_architect_status_idx on public.projects (architect_id, status);
create index project_photos_project_position_idx on public.project_photos (project_id, position);
create index sheet_rooms_sheet_position_idx on public.sheet_rooms (sheet_id, position);
create index sheet_items_room_position_idx on public.sheet_items (room_id, position);
create index sheet_options_item_idx on public.sheet_options (item_id);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger architects_updated_at before update on public.architects
for each row execute function public.set_updated_at();
create trigger projects_updated_at before update on public.projects
for each row execute function public.set_updated_at();
create trigger option_sheets_updated_at before update on public.option_sheets
for each row execute function public.set_updated_at();

alter table public.architects enable row level security;
alter table public.projects enable row level security;
alter table public.project_photos enable row level security;
alter table public.materials enable row level security;
alter table public.option_sheets enable row level security;
alter table public.sheet_rooms enable row level security;
alter table public.sheet_items enable row level security;
alter table public.sheet_options enable row level security;

grant usage on schema public to anon, authenticated;
grant select on public.architects, public.projects, public.project_photos to anon, authenticated;
grant insert, update, delete on public.architects, public.projects, public.project_photos to authenticated;
grant select on public.materials to authenticated;
grant select, insert, update, delete on
  public.option_sheets, public.sheet_rooms, public.sheet_items, public.sheet_options
  to authenticated;

create policy "Anyone can read architect profiles" on public.architects
for select using (true);
create policy "Architects create their own profile" on public.architects
for insert to authenticated with check (id = (select auth.uid()));
create policy "Architects update their own profile" on public.architects
for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy "Architects delete their own profile" on public.architects
for delete to authenticated using (id = (select auth.uid()));

create policy "Anyone can read published projects" on public.projects
for select using (status = 'published' or architect_id = (select auth.uid()));
create policy "Architects create their own projects" on public.projects
for insert to authenticated with check (architect_id = (select auth.uid()));
create policy "Architects update their own projects" on public.projects
for update to authenticated using (architect_id = (select auth.uid())) with check (architect_id = (select auth.uid()));
create policy "Architects delete their own projects" on public.projects
for delete to authenticated using (architect_id = (select auth.uid()));

create policy "Read photos for published projects or owned projects" on public.project_photos
for select using (
  exists (
    select 1 from public.projects p
    where p.id = project_id
      and (p.status = 'published' or p.architect_id = (select auth.uid()))
  )
);
create policy "Architects add photos to their own projects" on public.project_photos
for insert to authenticated with check (
  exists (select 1 from public.projects p where p.id = project_id and p.architect_id = (select auth.uid()))
);
create policy "Architects update photos on their own projects" on public.project_photos
for update to authenticated using (
  exists (select 1 from public.projects p where p.id = project_id and p.architect_id = (select auth.uid()))
) with check (
  exists (select 1 from public.projects p where p.id = project_id and p.architect_id = (select auth.uid()))
);
create policy "Architects delete photos from their own projects" on public.project_photos
for delete to authenticated using (
  exists (select 1 from public.projects p where p.id = project_id and p.architect_id = (select auth.uid()))
);

create policy "Authenticated users can read materials" on public.materials
for select to authenticated using (true);

create policy "Architects read their own sheets" on public.option_sheets
for select to authenticated using (architect_id = (select auth.uid()));
create policy "Architects create their own sheets" on public.option_sheets
for insert to authenticated with check (architect_id = (select auth.uid()));
create policy "Architects update their own sheets" on public.option_sheets
for update to authenticated using (architect_id = (select auth.uid())) with check (architect_id = (select auth.uid()));
create policy "Architects delete their own sheets" on public.option_sheets
for delete to authenticated using (architect_id = (select auth.uid()));

create policy "Architects read rooms in their own sheets" on public.sheet_rooms
for select to authenticated using (
  exists (select 1 from public.option_sheets s where s.id = sheet_id and s.architect_id = (select auth.uid()))
);
create policy "Architects add rooms to their own sheets" on public.sheet_rooms
for insert to authenticated with check (
  exists (select 1 from public.option_sheets s where s.id = sheet_id and s.architect_id = (select auth.uid()))
);
create policy "Architects update rooms in their own sheets" on public.sheet_rooms
for update to authenticated using (
  exists (select 1 from public.option_sheets s where s.id = sheet_id and s.architect_id = (select auth.uid()))
) with check (
  exists (select 1 from public.option_sheets s where s.id = sheet_id and s.architect_id = (select auth.uid()))
);
create policy "Architects delete rooms in their own sheets" on public.sheet_rooms
for delete to authenticated using (
  exists (select 1 from public.option_sheets s where s.id = sheet_id and s.architect_id = (select auth.uid()))
);

create policy "Architects read items in their own sheets" on public.sheet_items
for select to authenticated using (
  exists (
    select 1 from public.sheet_rooms r
    join public.option_sheets s on s.id = r.sheet_id
    where r.id = room_id and s.architect_id = (select auth.uid())
  )
);
create policy "Architects add items to their own sheets" on public.sheet_items
for insert to authenticated with check (
  exists (
    select 1 from public.sheet_rooms r
    join public.option_sheets s on s.id = r.sheet_id
    where r.id = room_id and s.architect_id = (select auth.uid())
  )
);
create policy "Architects update items in their own sheets" on public.sheet_items
for update to authenticated using (
  exists (
    select 1 from public.sheet_rooms r
    join public.option_sheets s on s.id = r.sheet_id
    where r.id = room_id and s.architect_id = (select auth.uid())
  )
) with check (
  exists (
    select 1 from public.sheet_rooms r
    join public.option_sheets s on s.id = r.sheet_id
    where r.id = room_id and s.architect_id = (select auth.uid())
  )
);
create policy "Architects delete items in their own sheets" on public.sheet_items
for delete to authenticated using (
  exists (
    select 1 from public.sheet_rooms r
    join public.option_sheets s on s.id = r.sheet_id
    where r.id = room_id and s.architect_id = (select auth.uid())
  )
);

create policy "Architects read options in their own sheets" on public.sheet_options
for select to authenticated using (
  exists (
    select 1 from public.sheet_items i
    join public.sheet_rooms r on r.id = i.room_id
    join public.option_sheets s on s.id = r.sheet_id
    where i.id = item_id and s.architect_id = (select auth.uid())
  )
);
create policy "Architects add options to their own sheets" on public.sheet_options
for insert to authenticated with check (
  exists (
    select 1 from public.sheet_items i
    join public.sheet_rooms r on r.id = i.room_id
    join public.option_sheets s on s.id = r.sheet_id
    where i.id = item_id and s.architect_id = (select auth.uid())
  )
);
create policy "Architects update options in their own sheets" on public.sheet_options
for update to authenticated using (
  exists (
    select 1 from public.sheet_items i
    join public.sheet_rooms r on r.id = i.room_id
    join public.option_sheets s on s.id = r.sheet_id
    where i.id = item_id and s.architect_id = (select auth.uid())
  )
) with check (
  exists (
    select 1 from public.sheet_items i
    join public.sheet_rooms r on r.id = i.room_id
    join public.option_sheets s on s.id = r.sheet_id
    where i.id = item_id and s.architect_id = (select auth.uid())
  )
);
create policy "Architects delete options in their own sheets" on public.sheet_options
for delete to authenticated using (
  exists (
    select 1 from public.sheet_items i
    join public.sheet_rooms r on r.id = i.room_id
    join public.option_sheets s on s.id = r.sheet_id
    where i.id = item_id and s.architect_id = (select auth.uid())
  )
);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('architect-assets', 'architect-assets', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "Anyone can read portfolio images"
on storage.objects for select using (bucket_id = 'architect-assets');
create policy "Architects upload into their own folder"
on storage.objects for insert to authenticated
with check (bucket_id = 'architect-assets' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Architects update files in their own folder"
on storage.objects for update to authenticated
using (bucket_id = 'architect-assets' and (storage.foldername(name))[1] = (select auth.uid())::text)
with check (bucket_id = 'architect-assets' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Architects delete files in their own folder"
on storage.objects for delete to authenticated
using (bucket_id = 'architect-assets' and (storage.foldername(name))[1] = (select auth.uid())::text);

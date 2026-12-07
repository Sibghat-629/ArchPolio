-- Home Cost Planner: independent homeowner plans, using the shared catalogue read-only.
alter table public.accounts drop constraint accounts_role_check;
alter table public.accounts add constraint accounts_role_check
  check (role in ('admin', 'collector', 'homeowner'));

create policy "Homeowners can join as collectors" on public.accounts
for update to authenticated
using (id = (select auth.uid()) and role = 'homeowner')
with check (id = (select auth.uid()) and role = 'collector');

create table public.homeowners (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  city text not null default '',
  referred_by_code text,
  created_at timestamptz not null default now()
);

create table public.plans (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.homeowners (id) on delete cascade,
  title text not null default 'My home plan',
  covered_area_sqft numeric check (covered_area_sqft is null or covered_area_sqft > 0),
  budget_pkr numeric check (budget_pkr is null or budget_pkr > 0),
  share_id uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.plan_rooms (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.plans (id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  position integer not null check (position >= 0),
  created_at timestamptz not null default now()
);

create table public.plan_lines (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.plan_rooms (id) on delete cascade,
  item_id uuid not null references public.catalogue_items (id),
  variant_id uuid not null references public.catalogue_variants (id),
  quantity numeric not null check (quantity > 0),
  position integer not null check (position >= 0),
  created_at timestamptz not null default now()
);

create index plans_owner_idx on public.plans (owner_id, updated_at desc);
create index plan_rooms_plan_idx on public.plan_rooms (plan_id, position);
create index plan_lines_room_idx on public.plan_lines (room_id, position);
create trigger plans_updated_at before update on public.plans
for each row execute function public.set_updated_at();

alter table public.homeowners enable row level security;
alter table public.plans enable row level security;
alter table public.plan_rooms enable row level security;
alter table public.plan_lines enable row level security;

grant select, insert, update, delete on public.homeowners, public.plans,
  public.plan_rooms, public.plan_lines to authenticated;

create policy "Homeowners manage own profile" on public.homeowners
for all to authenticated
using (id = (select auth.uid()))
with check (id = (select auth.uid()));

create policy "Homeowners manage own plans" on public.plans
for all to authenticated
using (owner_id = (select auth.uid()))
with check (owner_id = (select auth.uid()));

create policy "Homeowners manage own rooms" on public.plan_rooms
for all to authenticated
using (exists (select 1 from public.plans p where p.id = plan_id and p.owner_id = (select auth.uid())))
with check (exists (select 1 from public.plans p where p.id = plan_id and p.owner_id = (select auth.uid())));

create policy "Homeowners manage own lines" on public.plan_lines
for all to authenticated
using (exists (
  select 1 from public.plan_rooms r join public.plans p on p.id = r.plan_id
  where r.id = room_id and p.owner_id = (select auth.uid())
))
with check (
  exists (
    select 1 from public.plan_rooms r join public.plans p on p.id = r.plan_id
    where r.id = room_id and p.owner_id = (select auth.uid())
  )
  and exists (
    select 1 from public.catalogue_variants v
    join public.catalogue_materials m on m.id = v.material_id
    where v.id = variant_id and m.item_id = plan_lines.item_id
  )
);

create function public.initialize_homeowner(referral_code text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  user_id uuid := auth.uid();
begin
  if user_id is null then
    raise exception 'Authentication required';
  end if;
  insert into public.homeowners (id, referred_by_code)
  values (user_id, nullif(left(trim(referral_code), 100), ''))
  on conflict (id) do nothing;
  insert into public.accounts (id, role) values (user_id, 'homeowner')
  on conflict (id) do nothing;
end;
$$;
revoke all on function public.initialize_homeowner(text) from public;
grant execute on function public.initialize_homeowner(text) to authenticated;

-- A single transaction replaces the choices, never storing catalogue prices.
create function public.save_home_plan(plan_data jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  saved_plan_id uuid;
  saved_share_id uuid;
  room jsonb;
  line jsonb;
  saved_room_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  saved_plan_id := nullif(plan_data->>'id', '')::uuid;
  if saved_plan_id is null then
    insert into public.plans (owner_id, title, covered_area_sqft, budget_pkr)
    values (auth.uid(), plan_data->>'title',
      nullif(plan_data->>'covered_area_sqft', '')::numeric,
      nullif(plan_data->>'budget_pkr', '')::numeric)
    returning id, plans.share_id into saved_plan_id, saved_share_id;
  else
    update public.plans p set
      title = plan_data->>'title',
      covered_area_sqft = nullif(plan_data->>'covered_area_sqft', '')::numeric,
      budget_pkr = nullif(plan_data->>'budget_pkr', '')::numeric
    where p.id = saved_plan_id and p.owner_id = auth.uid()
    returning p.share_id into saved_share_id;
    if not found then
      raise exception 'Plan not found or access denied';
    end if;
    delete from public.plan_rooms r where r.plan_id = saved_plan_id;
  end if;
  for room in select value from jsonb_array_elements(plan_data->'rooms') loop
    insert into public.plan_rooms (plan_id, name, position)
    values (saved_plan_id, room->>'name', (room->>'position')::integer)
    returning id into saved_room_id;
    for line in select value from jsonb_array_elements(room->'lines') loop
      insert into public.plan_lines (room_id, item_id, variant_id, quantity, position)
      values (saved_room_id, (line->>'item_id')::uuid, (line->>'variant_id')::uuid,
        (line->>'quantity')::numeric, (line->>'position')::integer);
    end loop;
  end loop;
  return jsonb_build_object('id', saved_plan_id, 'share_id', saved_share_id);
end;
$$;
revoke all on function public.save_home_plan(jsonb) from public;
grant execute on function public.save_home_plan(jsonb) to authenticated;

create function public.get_shared_plan(share_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'title', p.title,
    'covered_area_sqft', p.covered_area_sqft,
    'budget_pkr', p.budget_pkr,
    'rooms', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', r.name,
        'lines', coalesce((
          select jsonb_agg(jsonb_build_object(
            'item_id', l.item_id, 'variant_id', l.variant_id, 'quantity', l.quantity
          ) order by l.position, l.id)
          from public.plan_lines l where l.room_id = r.id
        ), '[]'::jsonb)
      ) order by r.position, r.id)
      from public.plan_rooms r where r.plan_id = p.id
    ), '[]'::jsonb)
  )
  from public.plans p
  where p.share_id = get_shared_plan.share_id;
$$;
revoke all on function public.get_shared_plan(uuid) from public;
grant execute on function public.get_shared_plan(uuid) to anon, authenticated;

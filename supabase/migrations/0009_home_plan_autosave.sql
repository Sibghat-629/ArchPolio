alter table public.plans add column revision integer not null default 0;

create function public.advance_home_plan_revision()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.revision := old.revision + 1;
  return new;
end;
$$;

create trigger plans_revision before update on public.plans
for each row execute function public.advance_home_plan_revision();

create function public.save_home_plan_checked(plan_data jsonb, expected_revision integer default null)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  plan_id uuid := nullif(plan_data->>'id', '')::uuid;
  current_revision integer;
  result jsonb;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if plan_id is not null then
    select p.revision into current_revision
    from public.plans p
    where p.id = plan_id and p.owner_id = auth.uid()
    for update;
    if not found then
      raise exception 'Plan not found or access denied';
    end if;
    if expected_revision is null or current_revision <> expected_revision then
      raise exception 'PLAN_VERSION_CONFLICT';
    end if;
  end if;
  result := public.save_home_plan(plan_data);
  select p.revision into current_revision from public.plans p
  where p.id = (result->>'id')::uuid and p.owner_id = auth.uid();
  return result || jsonb_build_object('revision', current_revision, 'owner_id', auth.uid());
end;
$$;

revoke all on function public.save_home_plan_checked(jsonb, integer) from public, anon;
grant execute on function public.save_home_plan_checked(jsonb, integer) to authenticated;

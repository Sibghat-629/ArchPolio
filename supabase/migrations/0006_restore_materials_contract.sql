-- Deploy consumers that read price details from variant_rates before this migration.
-- Do not use CASCADE: unexpected dependencies should stop the migration.
begin;

create or replace view public.contractor_public_materials
with (security_invoker = false)
as
select v.id, (m.name || ' ' || v.name) as name
from public.catalogue_variants v
join public.catalogue_materials m on m.id = v.material_id
join public.catalogue_items i on i.id = m.item_id
where v.is_active = true;

drop view public.materials;

create view public.materials
with (security_invoker = false)
as
select
  v.id as id,
  (m.name || ' ' || v.name) as name,
  i.name as category,
  v.unit,
  vr.installed_low as rate_low_pkr,
  vr.installed_high as rate_high_pkr,
  vr.latest_on as updated_on
from public.catalogue_variants v
join public.catalogue_materials m on m.id = v.material_id
join public.catalogue_items i on i.id = m.item_id
left join public.variant_rates vr on vr.variant_id = v.id and vr.region = 'isb-rwp'
where v.is_active = true;

grant select on public.materials to anon, authenticated, service_role;

create or replace view public.contractor_public_materials
with (security_invoker = false)
as
select id, name from public.materials;

commit;

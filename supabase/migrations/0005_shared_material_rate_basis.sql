-- Keep the existing materials view contract while exposing the catalogue rate basis.
-- Missing observations must not become a zero-priced material.
create or replace view public.materials
with (security_invoker = false)
as
select
  v.id as id,
  (m.name || ' ' || v.name) as name,
  i.name as category,
  v.unit,
  vr.installed_low as rate_low_pkr,
  vr.installed_high as rate_high_pkr,
  vr.latest_on as updated_on,
  vr.data_points,
  vr.limited_data,
  vr.is_stale
from public.catalogue_variants v
join public.catalogue_materials m on m.id = v.material_id
join public.catalogue_items i on i.id = m.item_id
left join public.variant_rates vr on vr.variant_id = v.id and vr.region = 'isb-rwp'
where v.is_active = true;

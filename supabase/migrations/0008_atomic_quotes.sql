create function public.save_contractor_quote(quote_data jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  saved_quote_id uuid;
  line jsonb;
  line_position integer := 0;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if nullif(trim(quote_data->>'client_name'), '') is null
    or nullif(trim(quote_data->>'project_name'), '') is null
    or jsonb_typeof(quote_data->'lines') is distinct from 'array'
    or jsonb_array_length(quote_data->'lines') = 0 then
    raise exception 'A client, project and at least one quote line are required';
  end if;
  saved_quote_id := nullif(quote_data->>'id', '')::uuid;
  if saved_quote_id is null then
    insert into public.quotes (contractor_id, client_name, client_phone, site_location, project_name, valid_until, notes, terms)
    values (auth.uid(), trim(quote_data->>'client_name'), nullif(trim(quote_data->>'client_phone'), ''),
      coalesce(quote_data->>'site_location', ''), trim(quote_data->>'project_name'),
      (quote_data->>'valid_until')::date, coalesce(quote_data->>'notes', ''), coalesce(quote_data->>'terms', ''))
    returning id into saved_quote_id;
  else
    update public.quotes
    set client_name = trim(quote_data->>'client_name'), client_phone = nullif(trim(quote_data->>'client_phone'), ''),
      site_location = coalesce(quote_data->>'site_location', ''), project_name = trim(quote_data->>'project_name'),
      valid_until = (quote_data->>'valid_until')::date, notes = coalesce(quote_data->>'notes', ''),
      terms = coalesce(quote_data->>'terms', '')
    where id = saved_quote_id and contractor_id = auth.uid();
    if not found then
      raise exception 'Quote not found or access denied';
    end if;
    delete from public.quote_lines where quote_id = saved_quote_id;
  end if;
  for line in select value from jsonb_array_elements(quote_data->'lines') loop
    if nullif(trim(line->>'description'), '') is null or nullif(trim(line->>'unit'), '') is null
      or coalesce((line->>'quantity')::numeric, 0) <= 0
      or (line->>'rate_pkr') is null or (line->>'rate_pkr')::numeric < 0 then
      raise exception 'Each quote line needs a description, positive quantity, unit and non-negative rate';
    end if;
    insert into public.quote_lines (quote_id, description, variant_id, quantity, unit, rate_pkr, line_type, position)
    values (saved_quote_id, trim(line->>'description'), nullif(line->>'variant_id', '')::uuid,
      (line->>'quantity')::numeric, trim(line->>'unit'), (line->>'rate_pkr')::numeric, line->>'line_type', line_position);
    line_position := line_position + 1;
  end loop;
  return saved_quote_id;
end;
$$;

revoke all on function public.save_contractor_quote(jsonb) from public, anon;
grant execute on function public.save_contractor_quote(jsonb) to authenticated;

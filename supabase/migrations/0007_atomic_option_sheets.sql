-- Save the sheet and all of its contents in one transaction under the caller's RLS policies.
create function public.save_option_sheet(sheet_data jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  saved_sheet_id uuid;
  saved_room_id uuid;
  saved_item_id uuid;
  room jsonb;
  item jsonb;
  option_data jsonb;
  room_position integer := 0;
  item_position integer;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if nullif(trim(sheet_data->>'client_name'), '') is null
    or nullif(trim(sheet_data->>'project_name'), '') is null
    or jsonb_typeof(sheet_data->'rooms') is distinct from 'array'
    or jsonb_array_length(sheet_data->'rooms') = 0 then
    raise exception 'A client, project and at least one room are required';
  end if;

  saved_sheet_id := nullif(sheet_data->>'id', '')::uuid;
  if saved_sheet_id is null then
    insert into public.option_sheets (architect_id, client_name, project_name)
    values (auth.uid(), trim(sheet_data->>'client_name'), trim(sheet_data->>'project_name'))
    returning id into saved_sheet_id;
  else
    update public.option_sheets
    set client_name = trim(sheet_data->>'client_name'), project_name = trim(sheet_data->>'project_name')
    where id = saved_sheet_id and architect_id = auth.uid();
    if not found then
      raise exception 'Option sheet not found or access denied';
    end if;
    delete from public.sheet_rooms where sheet_id = saved_sheet_id;
  end if;

  for room in select value from jsonb_array_elements(sheet_data->'rooms') loop
    if nullif(trim(room->>'name'), '') is null
      or jsonb_typeof(room->'items') is distinct from 'array'
      or jsonb_array_length(room->'items') = 0 then
      raise exception 'Each room needs a name and at least one item';
    end if;
    insert into public.sheet_rooms (sheet_id, name, position)
    values (saved_sheet_id, trim(room->>'name'), room_position)
    returning id into saved_room_id;
    room_position := room_position + 1;
    item_position := 0;
    for item in select value from jsonb_array_elements(room->'items') loop
      if nullif(trim(item->>'name'), '') is null or nullif(trim(item->>'unit'), '') is null
        or coalesce((item->>'quantity')::numeric, 0) <= 0
        or jsonb_typeof(item->'options') is distinct from 'array'
        or jsonb_array_length(item->'options') not between 1 and 3
        or (select count(*) from jsonb_array_elements(item->'options') o where (o->>'recommended')::boolean is true) <> 1 then
        raise exception 'Each item needs a name, positive quantity, unit and one to three options with one recommendation';
      end if;
      insert into public.sheet_items (room_id, item_name, quantity, unit, position)
      values (saved_room_id, trim(item->>'name'), (item->>'quantity')::numeric, trim(item->>'unit'), item_position)
      returning id into saved_item_id;
      item_position := item_position + 1;
      for option_data in select value from jsonb_array_elements(item->'options') loop
        insert into public.sheet_options (item_id, material_id, is_recommended)
        values (saved_item_id, (option_data->>'material_id')::uuid, coalesce((option_data->>'recommended')::boolean, false));
      end loop;
    end loop;
  end loop;
  return saved_sheet_id;
end;
$$;

revoke all on function public.save_option_sheet(jsonb) from public, anon;
grant execute on function public.save_option_sheet(jsonb) to authenticated;

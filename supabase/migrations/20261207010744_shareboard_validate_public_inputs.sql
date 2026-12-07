-- Keep database validation aligned with the browser's UUID and UTF-16 rules.
create function shareboard.valid_uuid(value text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(value ~* '^([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$', false);
$$;
create function shareboard.utf16_length(value text) returns bigint
language sql immutable strict set search_path = '' as $$
  select coalesce(sum(case when character = '' then 0 when octet_length(character) = 4 then 2 else 1 end), 0)
  from regexp_split_to_table(value, '') as character;
$$;
revoke all on function shareboard.valid_uuid(text) from public, anon, authenticated;
revoke all on function shareboard.utf16_length(text) from public, anon, authenticated;

create or replace function shareboard.valid_element(e jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare field text; point jsonb;
begin
  if jsonb_typeof(e) is distinct from 'object'
    or not (e ?& array['id','type','x','y','width','height','color','size','fill','points','text'])
    or octet_length(e::text) > 900000 then return false; end if;
  if jsonb_typeof(e->'id') is distinct from 'string' or not shareboard.valid_uuid(e->>'id')
    or jsonb_typeof(e->'type') is distinct from 'string'
    or (e->>'type') not in ('pen','rectangle','ellipse','diamond','arrow','line','text')
    or jsonb_typeof(e->'color') is distinct from 'string'
    or (e->>'color') !~* '^#[0-9a-f]{6}$'
    or jsonb_typeof(e->'fill') is distinct from 'boolean'
    or jsonb_typeof(e->'text') is distinct from 'string'
    or shareboard.utf16_length(e->>'text') > 2000
    or jsonb_typeof(e->'points') is distinct from 'array' then return false; end if;
  foreach field in array array['x','y','width','height','size'] loop
    if jsonb_typeof(e->field) is distinct from 'number'
      or abs((e->>field)::numeric) > 10000000 then return false; end if;
  end loop;
  if (e->>'size')::numeric not between 1 and 48 or jsonb_array_length(e->'points') > 12000 then return false; end if;
  for point in select value from jsonb_array_elements(e->'points') loop
    if jsonb_typeof(point) is distinct from 'array' or jsonb_array_length(point) <> 3
      or jsonb_typeof(point->0) is distinct from 'number'
      or jsonb_typeof(point->1) is distinct from 'number'
      or jsonb_typeof(point->2) is distinct from 'number'
      or abs((point->>0)::numeric) > 10000000 or abs((point->>1)::numeric) > 10000000
      or (point->>2)::numeric not between 0 and 1 then return false; end if;
  end loop;
  return true;
exception when others then return false;
end;
$$;
revoke all on function shareboard.valid_element(jsonb) from public, anon, authenticated;

create or replace function public.shareboard_apply_operation(p_code text, p_operation jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  board shareboard.boards; old_element shareboard.elements;
  op_id uuid; element_id uuid; element jsonb; new_bytes integer; next_version bigint; previous_version bigint; exists_element boolean;
begin
  if p_code is null or p_code !~ '^[a-z]{5}$'
    or jsonb_typeof(p_operation) is distinct from 'object'
    or not (p_operation ?& array['id','elementId','element']) then
    raise exception using errcode = '22023', message = 'Alteração inválida.';
  end if;
  begin op_id := (p_operation->>'id')::uuid; element_id := (p_operation->>'elementId')::uuid;
  exception when others then raise exception using errcode = '22023', message = 'Identificador inválido.'; end;
  if op_id is null or element_id is null or not shareboard.valid_uuid(p_operation->>'id') or not shareboard.valid_uuid(p_operation->>'elementId') then raise exception using errcode = '22023', message = 'Identificador inválido.'; end if;
  element := nullif(p_operation->'element', 'null'::jsonb);
  if element is not null and (not shareboard.valid_element(element) or (element->>'id')::uuid <> element_id) then
    raise exception using errcode = '22023', message = 'Desenho inválido ou acima do limite permitido.';
  end if;
  if element is not null then element := jsonb_set(element, '{id}', to_jsonb(element_id::text)); end if;
  select * into board from shareboard.boards where code = p_code for update;
  if not found then raise exception using errcode = 'P0002', message = 'Quadro não encontrado.'; end if;
  select version into previous_version from shareboard.operations where board_code = p_code and id = op_id;
  if found then return jsonb_build_object('version', previous_version, 'duplicate', true); end if;
  select * into old_element from shareboard.elements where board_code = p_code and id = element_id;
  exists_element := found;
  new_bytes := coalesce(octet_length(element::text), 0);
  if board.element_count + (case when element is null then 0 else 1 end) - (case when old_element.value is null then 0 else 1 end) > 5000
    or (not exists_element and board.slot_count >= 10000)
    or board.size_bytes + new_bytes - coalesce(old_element.size_bytes, 0) > 20971520 then
    raise exception using errcode = 'P0001', message = 'Este quadro atingiu o limite de tamanho. Crie outro quadro para continuar.';
  end if;
  next_version := board.version + 1;
  insert into shareboard.elements(board_code,id,value,version,created_version,operation_id,size_bytes)
    values (p_code,element_id,element,next_version,next_version,op_id,new_bytes)
    on conflict (board_code,id) do update set value = excluded.value, version = excluded.version, operation_id = excluded.operation_id, size_bytes = excluded.size_bytes;
  insert into shareboard.operations(board_code,id,version) values (p_code,op_id,next_version);
  update shareboard.boards set version = next_version,
    element_count = element_count + (case when element is null then 0 else 1 end) - (case when old_element.value is null then 0 else 1 end),
    slot_count = slot_count + (case when exists_element then 0 else 1 end),
    size_bytes = size_bytes + new_bytes - coalesce(old_element.size_bytes, 0) where code = p_code;
  -- Only a tiny invalidation travels through Realtime. Large strokes are fetched by RPC.
  begin perform realtime.send(jsonb_build_object('version', next_version), 'changed', 'shareboard:' || p_code, false);
  exception when others then raise warning 'Shareboard Realtime notification unavailable'; end;
  return jsonb_build_object('version', next_version, 'duplicate', false);
end;
$$;


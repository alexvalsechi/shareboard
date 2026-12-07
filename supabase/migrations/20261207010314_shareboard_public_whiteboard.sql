-- Shareboard owns only this schema and the explicitly named RPC functions below.
-- No authentication: possession of a five-letter code grants public access.
create schema if not exists shareboard;
revoke all on schema shareboard from public, anon, authenticated;

create table shareboard.boards (
  code text primary key check (code ~ '^[a-z]{5}$'),
  title text not null default 'Quadro sem título' check (char_length(title) between 1 and 80),
  version bigint not null default 0,
  element_count integer not null default 0 check (element_count between 0 and 5000),
  slot_count integer not null default 0 check (slot_count between 0 and 10000),
  size_bytes bigint not null default 0 check (size_bytes between 0 and 20971520),
  created_at timestamptz not null default now()
);
create table shareboard.elements (
  board_code text not null references shareboard.boards(code) on delete cascade,
  id uuid not null,
  value jsonb,
  version bigint not null,
  created_version bigint not null,
  operation_id uuid not null,
  size_bytes integer not null default 0,
  primary key (board_code, id)
);
create index elements_board_version_idx on shareboard.elements(board_code, version);
create table shareboard.operations (
  board_code text not null references shareboard.boards(code) on delete cascade,
  id uuid not null,
  version bigint not null,
  primary key (board_code, id)
);
create table shareboard.creation_limit (
  id boolean primary key default true check (id),
  window_start timestamptz not null default now(),
  amount integer not null default 0
);
insert into shareboard.creation_limit(id) values (true);

alter table shareboard.boards enable row level security;
alter table shareboard.elements enable row level security;
alter table shareboard.operations enable row level security;
alter table shareboard.creation_limit enable row level security;
revoke all on all tables in schema shareboard from public, anon, authenticated;

create function shareboard.valid_element(e jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare field text; point jsonb;
begin
  if jsonb_typeof(e) is distinct from 'object'
    or not (e ?& array['id','type','x','y','width','height','color','size','fill','points','text'])
    or octet_length(e::text) > 900000 then return false; end if;
  if (e->>'id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    or (e->>'type') not in ('pen','rectangle','ellipse','diamond','arrow','line','text')
    or jsonb_typeof(e->'color') is distinct from 'string'
    or (e->>'color') !~* '^#[0-9a-f]{6}$'
    or jsonb_typeof(e->'fill') is distinct from 'boolean'
    or jsonb_typeof(e->'text') is distinct from 'string'
    or char_length(e->>'text') > 2000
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

create function public.shareboard_create_board() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare candidate text; entropy bytea; attempt integer; i integer; inserted_code text; limiter shareboard.creation_limit;
begin
  select * into limiter from shareboard.creation_limit where id = true for update;
  if limiter.window_start < now() - interval '1 minute' then
    update shareboard.creation_limit set window_start = now(), amount = 0 where id = true;
  elsif limiter.amount >= 60 then
    raise exception using errcode = 'P0001', message = 'Muitos quadros criados. Aguarde um minuto e tente novamente.';
  end if;
  if (select count(*) from shareboard.boards) >= 10000 then
    raise exception using errcode = 'P0001', message = 'O projeto atingiu o limite de quadros. Contate o administrador.';
  end if;
  for attempt in 1..100 loop
    entropy := pg_catalog.uuid_send(pg_catalog.gen_random_uuid()); candidate := '';
    for i in 0..4 loop candidate := candidate || chr(97 + get_byte(entropy, i) % 26); end loop;
    insert into shareboard.boards(code) values (candidate) on conflict do nothing returning code into inserted_code;
    if inserted_code is not null then
      update shareboard.creation_limit set amount = amount + 1 where id = true;
      return jsonb_build_object('code', inserted_code);
    end if;
  end loop;
  raise exception using errcode = 'P0001', message = 'Não foi possível gerar o código. Tente novamente.';
end;
$$;

create function public.shareboard_get_board(p_code text, p_since bigint default -1) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if p_code is null or p_code !~ '^[a-z]{5}$' or p_since < -1 then
    raise exception using errcode = '22023', message = 'Código inválido.';
  end if;
  select jsonb_build_object(
    'code', b.code, 'title', b.title, 'version', b.version, 'full', p_since = -1,
    'changes', coalesce((select jsonb_agg(jsonb_build_object(
      'id', e.id, 'element', e.value, 'version', e.version, 'operationId', e.operation_id
    ) order by e.created_version) from shareboard.elements e
      where e.board_code = b.code and ((p_since = -1 and e.value is not null) or (p_since >= 0 and e.version > p_since))), '[]'::jsonb)
  ) into result from shareboard.boards b where b.code = p_code;
  if result is null then raise exception using errcode = 'P0002', message = 'Quadro não encontrado. Confira as cinco letras do código.'; end if;
  return result;
end;
$$;

create function public.shareboard_apply_operation(p_code text, p_operation jsonb) returns jsonb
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
  if op_id is null or element_id is null then raise exception using errcode = '22023', message = 'Identificador inválido.'; end if;
  element := nullif(p_operation->'element', 'null'::jsonb);
  if element is not null and (not shareboard.valid_element(element) or (element->>'id')::uuid <> element_id) then
    raise exception using errcode = '22023', message = 'Desenho inválido ou acima do limite permitido.';
  end if;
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

create function public.shareboard_rename_board(p_code text, p_title text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare next_version bigint;
begin
  if p_code is null or p_code !~ '^[a-z]{5}$' or p_title is null or char_length(btrim(p_title)) not between 1 and 80 then
    raise exception using errcode = '22023', message = 'Nome do quadro inválido.';
  end if;
  update shareboard.boards set title = btrim(p_title), version = version + 1 where code = p_code returning version into next_version;
  if not found then raise exception using errcode = 'P0002', message = 'Quadro não encontrado.'; end if;
  begin perform realtime.send(jsonb_build_object('version', next_version), 'changed', 'shareboard:' || p_code, false);
  exception when others then raise warning 'Shareboard Realtime notification unavailable'; end;
  return jsonb_build_object('version', next_version);
end;
$$;

revoke all on function public.shareboard_create_board() from public;
revoke all on function public.shareboard_get_board(text,bigint) from public;
revoke all on function public.shareboard_apply_operation(text,jsonb) from public;
revoke all on function public.shareboard_rename_board(text,text) from public;
grant execute on function public.shareboard_create_board() to anon, authenticated;
grant execute on function public.shareboard_get_board(text,bigint) to anon, authenticated;
grant execute on function public.shareboard_apply_operation(text,jsonb) to anon, authenticated;
grant execute on function public.shareboard_rename_board(text,text) to anon, authenticated;

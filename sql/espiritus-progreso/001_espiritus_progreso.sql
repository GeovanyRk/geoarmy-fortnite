-- GEO ARMY · Mundo 03 · Espíritus. Candidata para autorización.
-- Ejecutar en conjunto con el catálogo generado. El historial se purga mediante el trabajo separado de Supabase Cron.

begin;

create schema spirit_collection_private;
revoke all on schema spirit_collection_private from public, anon, authenticated, service_role;

-- El catálogo es una lista de escritura. No tiene ninguna relación que elimine marcas al retirar una entrada.
create table spirit_collection_private.catalog (
  season_id text not null,
  spirit_id text not null,
  variant_id text not null,
  primary key (season_id, spirit_id, variant_id)
);
alter table spirit_collection_private.catalog enable row level security;

-- Una fila por cuenta serializa sus guardados y conserva hasta 30 intentos de la ventana móvil.
create table spirit_collection_private.save_limits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  attempts timestamptz[] not null default '{}' check (cardinality(attempts) <= 30)
);
alter table spirit_collection_private.save_limits enable row level security;

-- ---------------------------------------------------------------------------------------------------------------------
-- 1. Tabla principal: una fila por (usuario, temporada, espíritu, variante)
-- ---------------------------------------------------------------------------------------------------------------------
create table public.spirit_collection_items (
  user_id     uuid        not null references auth.users (id) on delete cascade,
  season_id   text        not null,
  spirit_id   text        not null,
  variant_id  text        not null,
  owned       boolean     not null default false,
  mastered    boolean     not null default false,
  rev         integer     not null default 1,        -- sube en 1 con cada cambio real; base del control optimista
  device_id   text,                                  -- identificador aleatorio del navegador que hizo el último cambio (sin datos personales)
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint spirit_collection_items_pk primary key (user_id, season_id, spirit_id, variant_id),
  -- Los ids son los del catálogo JSON (letras, números, «_» y «-»; 1–64 caracteres). Evita texto libre.
  constraint spirit_items_season_id_chk  check (season_id  ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$'),
  constraint spirit_items_spirit_id_chk  check (spirit_id  ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$'),
  constraint spirit_items_variant_id_chk check (variant_id ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$'),
  -- Regla de diseño: dominar implica tenerlo.
  constraint spirit_items_mastered_owned_chk check (owned or not mastered),
  constraint spirit_items_rev_chk check (rev >= 1),
  constraint spirit_items_device_chk check (device_id is null or device_id ~ '^[A-Za-z0-9_-]{1,64}$')
);
comment on table public.spirit_collection_items is
  'Colección de Espíritus por usuario. Las marcas se conservan al retirar entradas del catálogo.';

-- ---------------------------------------------------------------------------------------------------------------------
-- 2. Registro de cambios (solo anexar): permite auditar y RECUPERAR progreso ante un error. Nadie lo lee desde el cliente.
-- ---------------------------------------------------------------------------------------------------------------------
create table public.spirit_collection_log (
  id           bigint      generated always as identity primary key,
  user_id      uuid        not null references auth.users (id) on delete cascade,
  season_id    text        not null,
  spirit_id    text        not null,
  variant_id   text        not null,
  old_owned    boolean,
  old_mastered boolean,
  new_owned    boolean     not null,
  new_mastered boolean     not null,
  device_id    text,
  at           timestamptz not null default now()
);
create index spirit_collection_log_user_at_idx on public.spirit_collection_log (user_id, at desc);
create index spirit_collection_log_at_idx on public.spirit_collection_log (at);
comment on table public.spirit_collection_log is
  'Historial de cambios de la colección (solo anexar, solo servidor). Retención: 180 días, con purga diaria.';

-- ---------------------------------------------------------------------------------------------------------------------
-- 3. RLS y privilegios
--    Supabase concede por defecto privilegios amplios a anon/authenticated en el esquema public: se retiran de forma explícita.
-- ---------------------------------------------------------------------------------------------------------------------
alter table public.spirit_collection_items enable row level security;
alter table public.spirit_collection_log   enable row level security;

revoke all on public.spirit_collection_items from public, anon, authenticated, service_role;
revoke all on public.spirit_collection_log   from public, anon, authenticated, service_role;

-- Un miembro solo puede LEER sus propias filas. No hay políticas de INSERT/UPDATE/DELETE: la escritura es solo por RPC.
grant select on public.spirit_collection_items to authenticated;
create policy spirit_items_select_own on public.spirit_collection_items
  for select to authenticated
  using (user_id = (select auth.uid()));

-- El registro no tiene políticas ni privilegios para clientes: solo el servidor (rol propietario / service_role) lo usa.

-- ---------------------------------------------------------------------------------------------------------------------
-- 4. RPC de lectura: toda la colección del usuario autenticado (una sola llamada)
-- ---------------------------------------------------------------------------------------------------------------------
create or replace function public.spirit_collection_get()
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  return jsonb_build_object(
    'server_time', now(),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
               'season', i.season_id, 'spirit', i.spirit_id, 'variant', i.variant_id,
               'owned', i.owned, 'mastered', i.mastered, 'rev', i.rev, 'updated_at', i.updated_at)
             order by i.season_id, i.spirit_id, i.variant_id)
      from public.spirit_collection_items i
      where i.user_id = v_uid
    ), '[]'::jsonb)
  );
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- 5. RPC de guardado manual
--    p_changes: arreglo de {season, spirit, variant, owned, mastered, base_rev}
--      base_rev = revisión que el navegador vio al cargar esa fila (0 = la fila no existía).
--    Devuelve {applied:[…], conflicts:[…], server_time}. Cada fila se resuelve por separado:
--      · igual a lo que ya hay en el servidor  → «applied» sin escribir (hace seguro reintentar tras un corte de red);
--      · base_rev coincide con la revisión actual → se aplica y rev+1;
--      · cambió desde otro dispositivo (rev distinta) → «conflicts» con los valores del servidor; NO se sobrescribe.
--    Nunca borra filas. Una marca desactivada se guarda como owned=false, mastered=false (conserva su revisión).
-- ---------------------------------------------------------------------------------------------------------------------
create function spirit_collection_private.apply_changes(v_uid uuid, p_changes jsonb, p_device text)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  c_max_changes constant int := 500;      -- máximo de filas por llamada
  c_max_rows    constant int := 5000;     -- máximo de filas por usuario (cota de abuso; un catálogo real es mucho menor)
  v_id_re   constant text := '^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$';
  v_applied   jsonb := '[]'::jsonb;
  v_conflicts jsonb := '[]'::jsonb;
  v_n int; v_existing int;
  e jsonb; r public.spirit_collection_items%rowtype;
  v_season text; v_spirit text; v_variant text; v_owned boolean; v_mastered boolean; v_base int;
  v_new_rows int := 0;
begin
  if p_device is not null and p_device !~ '^[A-Za-z0-9_-]{1,64}$' then
    raise exception 'invalid_device' using errcode = '22023';
  end if;
  if p_changes is null or jsonb_typeof(p_changes) <> 'array' then
    raise exception 'invalid_changes' using errcode = '22023';
  end if;
  v_n := jsonb_array_length(p_changes);
  if v_n > c_max_changes then
    raise exception 'too_many_changes' using errcode = '22023';
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_changes) as x(value)
    group by x.value ->> 'season', x.value ->> 'spirit', x.value ->> 'variant'
    having count(*) > 1
  ) then
    raise exception 'invalid_duplicate' using errcode = '22023';
  end if;

  select count(*) into v_existing from public.spirit_collection_items where user_id = v_uid;

  -- Orden estable de claves para evitar bloqueos cruzados entre dos dispositivos del mismo usuario.
  for e in
    select x.value from jsonb_array_elements(p_changes) as x(value)
    order by x.value ->> 'season', x.value ->> 'spirit', x.value ->> 'variant'
  loop
    if jsonb_typeof(e) <> 'object'
       or jsonb_typeof(e -> 'season') is distinct from 'string'
       or jsonb_typeof(e -> 'spirit') is distinct from 'string'
       or jsonb_typeof(e -> 'variant') is distinct from 'string'
       or jsonb_typeof(e -> 'owned') is distinct from 'boolean'
       or jsonb_typeof(e -> 'mastered') is distinct from 'boolean'
       or jsonb_typeof(e -> 'base_rev') is distinct from 'number' then
      raise exception 'invalid_change' using errcode = '22023';
    end if;
    v_season := e ->> 'season'; v_spirit := e ->> 'spirit'; v_variant := e ->> 'variant';
    if v_season !~ v_id_re or v_spirit !~ v_id_re or v_variant !~ v_id_re then
      raise exception 'invalid_id' using errcode = '22023';
    end if;
    if not exists (
      select 1 from spirit_collection_private.catalog c
      where (c.season_id, c.spirit_id, c.variant_id) = (v_season, v_spirit, v_variant)
    ) then
      raise exception 'invalid_catalog_item' using errcode = '22023';
    end if;
    if (e ->> 'base_rev') !~ '^[0-9]{1,9}$' then
      raise exception 'invalid_change' using errcode = '22023';
    end if;
    v_base     := (e ->> 'base_rev')::int;
    v_mastered := (e ->> 'mastered')::boolean;
    v_owned    := (e ->> 'owned')::boolean or v_mastered;      -- dominar implica tenerlo (normaliza en el servidor)

    select * into r from public.spirit_collection_items
     where user_id = v_uid and season_id = v_season and spirit_id = v_spirit and variant_id = v_variant
     for update;

    if not found then
      if v_base <> 0 then
        -- El navegador creía que la fila existía y ya no está: se informa como conflicto (estado servidor: sin marcas).
        v_conflicts := v_conflicts || jsonb_build_object('season', v_season, 'spirit', v_spirit, 'variant', v_variant,
          'owned', false, 'mastered', false, 'rev', 0, 'updated_at', null);
        continue;
      end if;
      if v_existing + v_new_rows >= c_max_rows then
        raise exception 'collection_limit' using errcode = '54000';
      end if;
      insert into public.spirit_collection_items (user_id, season_id, spirit_id, variant_id, owned, mastered, device_id)
      values (v_uid, v_season, v_spirit, v_variant, v_owned, v_mastered, p_device)
      returning * into r;
      v_new_rows := v_new_rows + 1;
      insert into public.spirit_collection_log (user_id, season_id, spirit_id, variant_id, old_owned, old_mastered, new_owned, new_mastered, device_id)
      values (v_uid, v_season, v_spirit, v_variant, null, null, v_owned, v_mastered, p_device);
      v_applied := v_applied || jsonb_build_object('season', r.season_id, 'spirit', r.spirit_id, 'variant', r.variant_id,
        'owned', r.owned, 'mastered', r.mastered, 'rev', r.rev, 'updated_at', r.updated_at);

    elsif r.owned = v_owned and r.mastered = v_mastered then
      -- Ya está así en el servidor (reintento tras un corte de red, o el mismo cambio hecho desde otro dispositivo).
      v_applied := v_applied || jsonb_build_object('season', r.season_id, 'spirit', r.spirit_id, 'variant', r.variant_id,
        'owned', r.owned, 'mastered', r.mastered, 'rev', r.rev, 'updated_at', r.updated_at);

    elsif r.rev = v_base then
      insert into public.spirit_collection_log (user_id, season_id, spirit_id, variant_id, old_owned, old_mastered, new_owned, new_mastered, device_id)
      values (v_uid, v_season, v_spirit, v_variant, r.owned, r.mastered, v_owned, v_mastered, p_device);
      update public.spirit_collection_items
         set owned = v_owned, mastered = v_mastered, rev = r.rev + 1, device_id = p_device, updated_at = now()
       where user_id = v_uid and season_id = v_season and spirit_id = v_spirit and variant_id = v_variant
       returning * into r;
      v_applied := v_applied || jsonb_build_object('season', r.season_id, 'spirit', r.spirit_id, 'variant', r.variant_id,
        'owned', r.owned, 'mastered', r.mastered, 'rev', r.rev, 'updated_at', r.updated_at);

    else
      v_conflicts := v_conflicts || jsonb_build_object('season', r.season_id, 'spirit', r.spirit_id, 'variant', r.variant_id,
        'owned', r.owned, 'mastered', r.mastered, 'rev', r.rev, 'updated_at', r.updated_at);
    end if;
  end loop;

  return jsonb_build_object('applied', v_applied, 'conflicts', v_conflicts, 'server_time', now());
end;
$$;


-- La lógica privilegiada vive en un esquema excluido de la Data API. La envoltura pública no eleva permisos.
create function spirit_collection_private.save(
  p_changes jsonb, p_expected_user uuid, p_expected_session uuid, p_device text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_attempts timestamptz[];
  v_now timestamptz;
  v_retry int;
  v_message text;
begin
  if v_uid is null or v_uid is distinct from p_expected_user or p_expected_session is null
    or (auth.jwt() ->> 'session_id') is distinct from p_expected_session::text
    or not exists (select 1 from auth.sessions s where s.id = p_expected_session and s.user_id = v_uid)
  then
    raise exception 'session_changed' using errcode = '28000';
  end if;

  insert into spirit_collection_private.save_limits (user_id) values (v_uid)
    on conflict (user_id) do nothing;
  select attempts into v_attempts from spirit_collection_private.save_limits
    where user_id = v_uid for update;

  v_now := clock_timestamp();
  select coalesce(array_agg(t order by t), '{}'::timestamptz[]) into v_attempts
    from unnest(v_attempts) as t where t > v_now - interval '1 minute';
  if cardinality(v_attempts) >= 30 then
    v_retry := greatest(1, ceil(extract(epoch from (v_attempts[1] + interval '1 minute' - v_now)))::int);
    perform set_config('response.status', '429', true);
    perform set_config('response.headers', jsonb_build_array(jsonb_build_object('Retry-After', v_retry::text))::text, true);
    return jsonb_build_object('code', 'rate_limited', 'message', 'rate_limited', 'retry_after', v_retry);
  end if;
  update spirit_collection_private.save_limits
    set attempts = array_append(v_attempts, v_now) where user_id = v_uid;

  -- Un lote inválido revierte sus cambios y conserva el intento en la cuota.
  begin
    return spirit_collection_private.apply_changes(v_uid, p_changes, p_device);
  exception when sqlstate '22023' or sqlstate '54000' then
    get stacked diagnostics v_message = MESSAGE_TEXT;
    perform set_config('response.status', case when sqlstate = '54000' then '409' else '400' end, true);
    return jsonb_build_object('code', sqlstate, 'message', v_message);
  end;
end;
$$;

create function public.spirit_collection_save(
  p_changes jsonb, p_expected_user uuid, p_expected_session uuid, p_device text default null
)
returns jsonb
language sql
security invoker
set search_path = ''
begin atomic
  select spirit_collection_private.save(p_changes, p_expected_user, p_expected_session, p_device);
end;

create function spirit_collection_private.purge_log()
returns bigint
language plpgsql
set search_path = ''
as $$
declare
  v_deleted bigint;
begin
  delete from public.spirit_collection_log where at < statement_timestamp() - interval '180 days';
  get diagnostics v_deleted = ROW_COUNT;
  return v_deleted;
end;
$$;

revoke all on all functions in schema spirit_collection_private from public, anon, authenticated, service_role;
grant usage on schema spirit_collection_private to authenticated;
grant execute on function spirit_collection_private.save(jsonb, uuid, uuid, text) to authenticated;
revoke all on function public.spirit_collection_get() from public, anon, authenticated, service_role;
revoke all on function public.spirit_collection_save(jsonb, uuid, uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.spirit_collection_get() to authenticated;
grant execute on function public.spirit_collection_save(jsonb, uuid, uuid, text) to authenticated;

commit;

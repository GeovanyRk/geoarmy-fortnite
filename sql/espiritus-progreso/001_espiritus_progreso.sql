-- =====================================================================================================================
-- GEO ARMY · Mundo 03 · Espíritus — guardado permanente de la colección por usuario
-- PROPUESTA PARA REVISIÓN. NO APLICADA en ningún Supabase (ni producción ni pruebas). Archivo de repositorio, no de despliegue web.
--
-- Qué guarda: las marcas «Conseguido» y «Dominado» de cada miembro, por (usuario, temporada, espíritu, variante).
-- Qué NO guarda: el catálogo. El catálogo (temporadas, espíritus, variantes, imágenes) vive en mundo-03/data/espiritus.json,
--   lo administra GEO ARMY y NO tiene claves foráneas desde aquí: añadir, renombrar el texto o retirar contenido del catálogo
--   nunca borra ni invalida el progreso de nadie (las marcas de elementos que ya no existen se CONSERVAN como «huérfanas»).
--
-- Identidad: auth.uid() (Supabase Auth con Twitch; es el mismo id de public.profiles.id). El navegador NUNCA envía el id de
--   usuario: el servidor usa auth.uid(). No hay lectura ni escritura entre usuarios.
-- Escritura: solo mediante la RPC spirit_collection_save (sin INSERT/UPDATE/DELETE directos para anon ni authenticated).
-- Concurrencia / varios dispositivos: control optimista por fila (columna rev). Una fila cambiada desde otro dispositivo
--   NO se sobrescribe en silencio: la RPC la devuelve como conflicto.
-- Sin pagos, sin XP, sin G-Coins, sin V-Bucks, sin relación alguna con la economía, el Tracker ni el Ranking.
--
-- Reversión: 001_espiritus_progreso.rollback.sql (ATENCIÓN: borra los datos de usuarios; ver ese archivo).
-- =====================================================================================================================

begin;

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
  'Colección de Espíritus por usuario. Sin FK al catálogo (que es un JSON): el progreso sobrevive a cualquier cambio de catálogo.';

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
comment on table public.spirit_collection_log is
  'Historial de cambios de la colección (solo anexar, solo servidor). Retención propuesta: 180 días (tarea de limpieza pendiente de decidir).';

-- ---------------------------------------------------------------------------------------------------------------------
-- 3. RLS y privilegios
--    Supabase concede por defecto privilegios amplios a anon/authenticated en el esquema public: se retiran de forma explícita.
-- ---------------------------------------------------------------------------------------------------------------------
alter table public.spirit_collection_items enable row level security;
alter table public.spirit_collection_log   enable row level security;

revoke all on public.spirit_collection_items from public, anon, authenticated;
revoke all on public.spirit_collection_log   from public, anon, authenticated;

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
security definer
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
create or replace function public.spirit_collection_save(p_changes jsonb, p_device text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_max_changes constant int := 500;      -- máximo de filas por llamada
  c_max_rows    constant int := 5000;     -- máximo de filas por usuario (cota de abuso; un catálogo real es mucho menor)
  v_uid     uuid := auth.uid();
  v_id_re   constant text := '^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$';
  v_applied   jsonb := '[]'::jsonb;
  v_conflicts jsonb := '[]'::jsonb;
  v_n int; v_existing int;
  e jsonb; r public.spirit_collection_items%rowtype;
  v_season text; v_spirit text; v_variant text; v_owned boolean; v_mastered boolean; v_base int;
  v_new_rows int := 0;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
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

-- ---------------------------------------------------------------------------------------------------------------------
-- 6. Permisos de ejecución: solo usuarios autenticados. anon y público no pueden llamar a las RPC.
-- ---------------------------------------------------------------------------------------------------------------------
revoke all on function public.spirit_collection_get()                 from public, anon;
revoke all on function public.spirit_collection_save(jsonb, text)     from public, anon;
grant execute on function public.spirit_collection_get()              to authenticated;
grant execute on function public.spirit_collection_save(jsonb, text)  to authenticated;

-- ---------------------------------------------------------------------------------------------------------------------
-- 7. OPCIONAL (no activado): sincronización en vivo entre dispositivos por Supabase Realtime.
--    El diseño base NO lo necesita: la interfaz recarga al volver a la pestaña, al recuperar la conexión y con «Actualizar».
--    Si se activa, Realtime respeta la política de lectura propia (solo llegan filas del propio usuario).
-- ---------------------------------------------------------------------------------------------------------------------
-- alter publication supabase_realtime add table public.spirit_collection_items;

commit;

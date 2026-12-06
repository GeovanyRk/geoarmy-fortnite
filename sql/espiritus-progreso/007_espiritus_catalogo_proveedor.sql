-- 007 · Catálogo de Espíritus importado del proveedor (FN Api): versiones del catálogo, registro de importaciones y combinaciones permitidas.
-- INCREMENTAL Y ADITIVA. No usa TRUNCATE, no borra ni modifica filas de progreso, de marcas ni de la lista de deseos, y NO vuelve a ejecutar 001–006.
--   · La lista de escritura del servidor (spirit_collection_private.catalog) solo CRECE: public.spirit_catalog_store_v1 inserta con ON CONFLICT DO NOTHING
--     y rechaza cualquier catálogo nuevo que no contenga todas las combinaciones ya permitidas. Un espíritu retirado conserva su combinación y el progreso de quien lo consiguió.
--   · La lista se DERIVA del propio catálogo guardado, en la misma transacción: catálogo y servidor no pueden discrepar por construcción.
--   · Se conserva la última versión válida: una importación rechazada o fallida solo deja una línea en el registro; no crea versiones.
--   · El importador (función Edge con la clave de servicio) llama a las funciones *_v1 de importación; los miembros, solo a spirit_catalog_v1 (lectura, con el candado de 006).
-- Orden: 001 → … → 006 (ya aplicadas) → 007. Reversión: 007_espiritus_catalogo_proveedor.rollback.sql (no toca la lista de escritura ni el progreso).
begin;

do $$ begin
  if to_regclass('spirit_collection_private.catalog') is null or to_regclass('spirit_collection_private.access_config') is null then
    raise exception '007 requiere haber aplicado 001–006 antes';
  end if;
end $$;

-- Versiones del catálogo: cada una es la UNIÓN acumulada (nada se elimina entre versiones). La vigente es la de mayor id.
create table spirit_collection_private.catalog_versions (
  id                bigint generated always as identity primary key,
  created_at        timestamptz not null default now(),
  provider          text        not null check (provider ~ '^[A-Za-z0-9 ._-]{1,40}$'),
  build             text,
  changelist        bigint,
  dataset           text,
  provider_complete boolean,
  payload_sha256    text        not null check (payload_sha256 ~ '^[0-9a-f]{64}$'),
  item_count        integer     not null check (item_count between 1 and 5000),
  catalog           jsonb       not null check (jsonb_typeof(catalog) = 'object'),
  mapping           jsonb       not null check (jsonb_typeof(mapping) = 'array'),
  meta              jsonb       not null default '{}'::jsonb
);
alter table spirit_collection_private.catalog_versions enable row level security;
revoke all on spirit_collection_private.catalog_versions from public, anon, authenticated, service_role;

-- Registro de importaciones (también sirve de cerrojo y de límite de frecuencia hacia el proveedor).
create table spirit_collection_private.catalog_import_log (
  id          bigint generated always as identity primary key,
  started_at  timestamptz not null default now(),
  finished_at timestamptz,
  status      text        not null check (status in ('running', 'ok', 'unchanged', 'rejected', 'error')),
  detail      jsonb       not null default '{}'::jsonb
);
alter table spirit_collection_private.catalog_import_log enable row level security;
revoke all on spirit_collection_private.catalog_import_log from public, anon, authenticated, service_role;

-- 1. Inicio de una importación: cerrojo + límite de frecuencia. Devuelve además la versión vigente (para fusionar sin perder nada).
create function public.spirit_catalog_import_begin_v1(p_min_interval_seconds integer default 900)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_last timestamptz; v_id bigint; v_prev jsonb; v_min integer := greatest(coalesce(p_min_interval_seconds, 900), 60);
begin
  perform pg_advisory_xact_lock(hashtextextended('spirit_catalog_import', 0));
  select max(started_at) into v_last from spirit_collection_private.catalog_import_log;
  if v_last is not null and v_last > now() - make_interval(secs => v_min) then
    return jsonb_build_object('ok', false, 'reason', 'too_soon',
      'retry_after', ceil(extract(epoch from (v_last + make_interval(secs => v_min) - now())))::integer);
  end if;
  insert into spirit_collection_private.catalog_import_log (status) values ('running') returning id into v_id;
  delete from spirit_collection_private.catalog_import_log where id < v_id - 300;
  select jsonb_build_object('version', v.id, 'catalog', v.catalog, 'mapping', v.mapping, 'meta', v.meta) into v_prev
    from spirit_collection_private.catalog_versions v order by v.id desc limit 1;
  return jsonb_build_object('ok', true, 'log_id', v_id, 'previous', v_prev);
end;
$$;

-- 2. Una importación que no se guarda (el proveedor falló, devolvió datos incompletos o cambió el contrato): solo se registra. La versión vigente no cambia.
create function public.spirit_catalog_import_fail_v1(p_log_id bigint, p_status text, p_detail jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_status not in ('rejected', 'error') then raise exception 'invalid_status' using errcode = '22023'; end if;
  update spirit_collection_private.catalog_import_log
     set status = p_status, finished_at = now(), detail = coalesce(p_detail, '{}'::jsonb)
   where id = p_log_id and status = 'running';
end;
$$;

-- 3. Guarda una versión válida y amplía la lista de escritura. Todo en una transacción.
create function public.spirit_catalog_store_v1(p_log_id bigint, p_catalog jsonb, p_mapping jsonb, p_meta jsonb, p_sha256 text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_id_re constant text := '^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$'; v_total integer; v_distinct integer; v_bad integer; v_lost integer; v_added integer; v_ver bigint; v_last text;
begin
  perform pg_advisory_xact_lock(hashtextextended('spirit_catalog_store', 0));
  if jsonb_typeof(p_catalog) is distinct from 'object' or (p_catalog ->> 'schema') is distinct from '3' or jsonb_typeof(p_catalog -> 'seasons') is distinct from 'array'
     or jsonb_typeof(p_mapping) is distinct from 'array' or coalesce(p_sha256, '') !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid_catalog' using errcode = '22023';
  end if;
  drop table if exists pg_temp.new_items;
  create temporary table pg_temp.new_items on commit drop as
    select s ->> 'id' as season_id, sp ->> 'id' as spirit_id, v ->> 'variant' as variant_id
      from jsonb_array_elements(p_catalog -> 'seasons') s
      cross join lateral jsonb_array_elements(case when jsonb_typeof(s -> 'spirits') = 'array' then s -> 'spirits' else '[]'::jsonb end) sp
      cross join lateral jsonb_array_elements(case when jsonb_typeof(sp -> 'variants') = 'array' then sp -> 'variants' else '[]'::jsonb end) v;
  select count(*), count(distinct (season_id, spirit_id, variant_id)),
         count(*) filter (where season_id is null or spirit_id is null or variant_id is null
                            or season_id !~ v_id_re or spirit_id !~ v_id_re or variant_id !~ v_id_re)
    into v_total, v_distinct, v_bad from pg_temp.new_items;
  if v_total < 1 or v_total > 5000 or v_total <> v_distinct or v_bad > 0 then
    raise exception 'invalid_catalog_items' using errcode = '22023';
  end if;
  -- Nunca se retira una combinación ya permitida (sería perder la posibilidad de guardar o conservar progreso).
  select count(*) into v_lost from spirit_collection_private.catalog c
   where not exists (select 1 from pg_temp.new_items n where n.season_id = c.season_id and n.spirit_id = c.spirit_id and n.variant_id = c.variant_id);
  if v_lost > 0 then raise exception 'catalog_would_drop_items' using errcode = '22023'; end if;
  select payload_sha256 into v_last from spirit_collection_private.catalog_versions order by id desc limit 1;
  if v_last = p_sha256 then
    update spirit_collection_private.catalog_import_log set status = 'unchanged', finished_at = now(), detail = jsonb_build_object('items', v_total) where id = p_log_id and status = 'running';
    return jsonb_build_object('changed', false, 'items', v_total);
  end if;
  insert into spirit_collection_private.catalog (season_id, spirit_id, variant_id)
    select season_id, spirit_id, variant_id from pg_temp.new_items on conflict do nothing;
  get diagnostics v_added = row_count;
  insert into spirit_collection_private.catalog_versions (provider, build, changelist, dataset, provider_complete, payload_sha256, item_count, catalog, mapping, meta)
  values (coalesce(nullif(p_meta ->> 'provider', ''), 'FN Api'), p_meta ->> 'build',
          case when (p_meta ->> 'changelist') ~ '^[0-9]{1,18}$' then (p_meta ->> 'changelist')::bigint end,
          p_meta ->> 'dataset', case when jsonb_typeof(p_meta -> 'complete') = 'boolean' then (p_meta ->> 'complete')::boolean end,
          p_sha256, v_total, p_catalog, p_mapping, coalesce(p_meta, '{}'::jsonb))
  returning id into v_ver;
  delete from spirit_collection_private.catalog_versions where id <= v_ver - 30;   -- cada versión es acumulativa: basta con conservar las últimas
  update spirit_collection_private.catalog_import_log set status = 'ok', finished_at = now(),
         detail = jsonb_build_object('version', v_ver, 'items', v_total, 'added_to_allowlist', v_added) where id = p_log_id and status = 'running';
  return jsonb_build_object('changed', true, 'version', v_ver, 'items', v_total, 'added', v_added);
end;
$$;

-- 4. Lectura del catálogo vigente para quien tiene acceso (candado de 006: OWNER siempre; miembros solo en modo PUBLIC).
create function public.spirit_catalog_v1()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_row spirit_collection_private.catalog_versions;
begin
  perform spirit_collection_private.assert_access();
  select * into v_row from spirit_collection_private.catalog_versions order by id desc limit 1;
  if not found then return null; end if;
  return jsonb_build_object('version', v_row.id, 'build', v_row.build, 'importedAt', v_row.meta ->> 'importedAt', 'catalog', v_row.catalog);
end;
$$;

-- 5. Estado para el propietario (solo OWNER): últimas importaciones y versión vigente, sin el contenido del catálogo.
create function public.spirit_catalog_status_v1()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform spirit_collection_private.assert_owner();
  return jsonb_build_object(
    'current', (select jsonb_build_object('version', v.id, 'created_at', v.created_at, 'build', v.build, 'changelist', v.changelist, 'items', v.item_count, 'meta', v.meta, 'sha256', v.payload_sha256)
                  from spirit_collection_private.catalog_versions v order by v.id desc limit 1),
    'allowlist', (select count(*) from spirit_collection_private.catalog),
    'log', coalesce((select jsonb_agg(to_jsonb(l) order by l.id desc) from (select * from spirit_collection_private.catalog_import_log order by id desc limit 10) l), '[]'::jsonb));
end;
$$;

-- Permisos: importación solo con la clave de servicio; lectura solo para sesiones autenticadas (y el candado decide).
revoke all on function public.spirit_catalog_import_begin_v1(integer), public.spirit_catalog_import_fail_v1(bigint, text, jsonb),
  public.spirit_catalog_store_v1(bigint, jsonb, jsonb, jsonb, text), public.spirit_catalog_v1(), public.spirit_catalog_status_v1()
  from public, anon, authenticated, service_role;
grant execute on function public.spirit_catalog_import_begin_v1(integer), public.spirit_catalog_import_fail_v1(bigint, text, jsonb),
  public.spirit_catalog_store_v1(bigint, jsonb, jsonb, jsonb, text) to service_role;
grant execute on function public.spirit_catalog_v1(), public.spirit_catalog_status_v1() to authenticated;

commit;

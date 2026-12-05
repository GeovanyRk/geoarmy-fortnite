-- GEO ARMY · Mundo 03 · Espíritus · 004 · LISTA DE DESEOS. Migración ADITIVA sobre 001 (no modifica 001).
-- NO aplicar en producción sin autorización del propietario. Orden: 001 → 002 (regenerado) → 003 → 004.
-- Qué hace:
--   · public.spirit_collection_items: columna `wished` (false por defecto) y regla «conseguido ⇒ no deseado» (constraint).
--   · public.spirit_collection_log: old_wished / new_wished (el historial sigue purgándose a los 180 días).
--   · Reemplaza spirit_collection_get y spirit_collection_private.apply_changes (mismas firmas): devuelven/aceptan `wished`.
-- Compatibilidad: un cliente que NO envía `wished` conserva el valor guardado (salvo que el espíritu pase a conseguido: entonces false).
-- No toca: catálogo permitido, límite de 30 guardados por minuto, sesión esperada, retención, Realtime (desactivado), RLS ni permisos.

begin;

alter table public.spirit_collection_items add column wished boolean not null default false;
alter table public.spirit_collection_items add constraint spirit_items_wished_owned_chk check (not (wished and owned));
comment on column public.spirit_collection_items.wished is 'Lista de deseos: el espíritu se quiere conseguir. Nunca true si ya está conseguido.';

alter table public.spirit_collection_log add column old_wished boolean;
alter table public.spirit_collection_log add column new_wished boolean not null default false;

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
               'owned', i.owned, 'mastered', i.mastered, 'wished', i.wished, 'rev', i.rev, 'updated_at', i.updated_at)
             order by i.season_id, i.spirit_id, i.variant_id)
      from public.spirit_collection_items i
      where i.user_id = v_uid
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function spirit_collection_private.apply_changes(v_uid uuid, p_changes jsonb, p_device text)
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
  v_season text; v_spirit text; v_variant text; v_owned boolean; v_mastered boolean; v_wished boolean; v_base int;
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
       or jsonb_typeof(e -> 'base_rev') is distinct from 'number'
       or (e ? 'wished' and jsonb_typeof(e -> 'wished') is distinct from 'boolean') then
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
    v_wished   := case when e ? 'wished' then (e ->> 'wished')::boolean else null end;  -- null = el cliente no lo envió (versión anterior): se conserva el valor del servidor

    select * into r from public.spirit_collection_items
     where user_id = v_uid and season_id = v_season and spirit_id = v_spirit and variant_id = v_variant
     for update;

    if not found then
      if v_base <> 0 then
        -- El navegador creía que la fila existía y ya no está: se informa como conflicto (estado servidor: sin marcas).
        v_conflicts := v_conflicts || jsonb_build_object('season', v_season, 'spirit', v_spirit, 'variant', v_variant,
          'owned', false, 'mastered', false, 'wished', false, 'rev', 0, 'updated_at', null);
        continue;
      end if;
      if v_existing + v_new_rows >= c_max_rows then
        raise exception 'collection_limit' using errcode = '54000';
      end if;
      v_wished := coalesce(v_wished, false) and not v_owned;            -- lo que ya se tiene no está en la lista de deseos
      insert into public.spirit_collection_items (user_id, season_id, spirit_id, variant_id, owned, mastered, wished, device_id)
      values (v_uid, v_season, v_spirit, v_variant, v_owned, v_mastered, v_wished, p_device)
      returning * into r;
      v_new_rows := v_new_rows + 1;
      insert into public.spirit_collection_log (user_id, season_id, spirit_id, variant_id, old_owned, old_mastered, old_wished, new_owned, new_mastered, new_wished, device_id)
      values (v_uid, v_season, v_spirit, v_variant, null, null, null, v_owned, v_mastered, v_wished, p_device);
      v_applied := v_applied || jsonb_build_object('season', r.season_id, 'spirit', r.spirit_id, 'variant', r.variant_id,
        'owned', r.owned, 'mastered', r.mastered, 'wished', r.wished, 'rev', r.rev, 'updated_at', r.updated_at);

    elsif r.owned = v_owned and r.mastered = v_mastered and r.wished = (coalesce(v_wished, r.wished) and not v_owned) then
      -- Ya está así en el servidor (reintento tras un corte de red, o el mismo cambio hecho desde otro dispositivo).
      v_applied := v_applied || jsonb_build_object('season', r.season_id, 'spirit', r.spirit_id, 'variant', r.variant_id,
        'owned', r.owned, 'mastered', r.mastered, 'wished', r.wished, 'rev', r.rev, 'updated_at', r.updated_at);

    elsif r.rev = v_base then
      v_wished := coalesce(v_wished, r.wished) and not v_owned;
      insert into public.spirit_collection_log (user_id, season_id, spirit_id, variant_id, old_owned, old_mastered, old_wished, new_owned, new_mastered, new_wished, device_id)
      values (v_uid, v_season, v_spirit, v_variant, r.owned, r.mastered, r.wished, v_owned, v_mastered, v_wished, p_device);
      update public.spirit_collection_items
         set owned = v_owned, mastered = v_mastered, wished = v_wished, rev = r.rev + 1, device_id = p_device, updated_at = now()
       where user_id = v_uid and season_id = v_season and spirit_id = v_spirit and variant_id = v_variant
       returning * into r;
      v_applied := v_applied || jsonb_build_object('season', r.season_id, 'spirit', r.spirit_id, 'variant', r.variant_id,
        'owned', r.owned, 'mastered', r.mastered, 'wished', r.wished, 'rev', r.rev, 'updated_at', r.updated_at);

    else
      v_conflicts := v_conflicts || jsonb_build_object('season', r.season_id, 'spirit', r.spirit_id, 'variant', r.variant_id,
        'owned', r.owned, 'mastered', r.mastered, 'wished', r.wished, 'rev', r.rev, 'updated_at', r.updated_at);
    end if;
  end loop;

  return jsonb_build_object('applied', v_applied, 'conflicts', v_conflicts, 'server_time', now());
end;
$$;

-- Los permisos de las funciones no cambian (create or replace conserva los grants de 001); se reafirman por seguridad.
revoke all on function public.spirit_collection_get() from public, anon, authenticated, service_role;
grant execute on function public.spirit_collection_get() to authenticated;

commit;

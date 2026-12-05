-- GEO ARMY · Mundo 03 · Espíritus · 005 · Consulta VOLUNTARIA de listas de deseos entre miembros. Candidata para autorización.
-- Requiere 001 y 004 (columna wished) y la tabla public.profiles (id = auth.users.id, display_name, avatar_url).
-- Principios: (1) por defecto NADIE comparte: cada miembro debe activarlo; (2) solo se expone la lista de deseos
-- (temporada, espíritu y variante deseados y no conseguidos): nunca lo conseguido, lo dominado, revisiones ni dispositivos;
-- (3) solo miembros con sesión; (4) cuota de 60 lecturas por minuto y cuenta; (5) sin Realtime; (6) se puede desactivar en
-- cualquier momento y la lista deja de ser visible al instante.
begin;

create table public.spirit_wishlist_sharing (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  enabled    boolean     not null default false,
  updated_at timestamptz not null default now()
);
alter table public.spirit_wishlist_sharing enable row level security;
revoke all on public.spirit_wishlist_sharing from public, anon, authenticated, service_role;
grant select on public.spirit_wishlist_sharing to authenticated;
create policy spirit_sharing_select_own on public.spirit_wishlist_sharing
  for select to authenticated using (user_id = (select auth.uid()));
comment on table public.spirit_wishlist_sharing is
  'Consentimiento explícito para que otros miembros vean SOLO la lista de deseos de Espíritus. Por defecto desactivado.';

create table spirit_collection_private.read_limits (
  user_id  uuid primary key references auth.users(id) on delete cascade,
  attempts timestamptz[] not null default '{}' check (cardinality(attempts) <= 60)
);
alter table spirit_collection_private.read_limits enable row level security;

-- Cuota de lectura compartida por las dos consultas de miembros (60 por minuto y cuenta).
create function spirit_collection_private.take_read_slot(v_uid uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare v_attempts timestamptz[]; v_now timestamptz := clock_timestamp();
begin
  insert into spirit_collection_private.read_limits (user_id) values (v_uid) on conflict (user_id) do nothing;
  select attempts into v_attempts from spirit_collection_private.read_limits where user_id = v_uid for update;
  select coalesce(array_agg(t order by t), '{}'::timestamptz[]) into v_attempts
    from unnest(v_attempts) as t where t > v_now - interval '1 minute';
  if cardinality(v_attempts) >= 60 then return false; end if;
  update spirit_collection_private.read_limits set attempts = array_append(v_attempts, v_now) where user_id = v_uid;
  return true;
end;
$$;

-- Estado propio del consentimiento.
create function public.spirit_wishlist_sharing_get()
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  return jsonb_build_object('enabled', coalesce((select s.enabled from public.spirit_wishlist_sharing s where s.user_id = v_uid), false));
end;
$$;

-- Activar o desactivar. Misma precondición de cuenta y sesión que el guardado de la colección.
create function spirit_collection_private.sharing_set(p_enabled boolean, p_expected_user uuid, p_expected_session uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null or v_uid is distinct from p_expected_user or p_expected_session is null
    or (auth.jwt() ->> 'session_id') is distinct from p_expected_session::text
    or not exists (select 1 from auth.sessions s where s.id = p_expected_session and s.user_id = v_uid)
  then raise exception 'session_changed' using errcode = '28000'; end if;
  if p_enabled is null then raise exception 'invalid_request' using errcode = '22023'; end if;
  if not spirit_collection_private.take_read_slot(v_uid) then
    perform set_config('response.status', '429', true);
    return jsonb_build_object('code', 'rate_limited', 'message', 'rate_limited', 'retry_after', 60);
  end if;
  insert into public.spirit_wishlist_sharing (user_id, enabled) values (v_uid, p_enabled)
    on conflict (user_id) do update set enabled = excluded.enabled, updated_at = now()
    where public.spirit_wishlist_sharing.enabled is distinct from excluded.enabled;
  return jsonb_build_object('enabled', p_enabled);
end;
$$;
create function public.spirit_wishlist_sharing_set(p_enabled boolean, p_expected_user uuid, p_expected_session uuid)
returns jsonb language sql security invoker set search_path = ''
begin atomic
  select spirit_collection_private.sharing_set(p_enabled, p_expected_user, p_expected_session);
end;

-- Miembros que han activado compartir y tienen al menos un deseo vigente (máximo 200, orden alfabético).
create function spirit_collection_private.members_list()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if not spirit_collection_private.take_read_slot(v_uid) then
    perform set_config('response.status', '429', true);
    return jsonb_build_object('code', 'rate_limited', 'message', 'rate_limited', 'retry_after', 60);
  end if;
  return jsonb_build_object('members', coalesce((
    select jsonb_agg(m order by lower(m ->> 'name'), m ->> 'id') from (
      select jsonb_build_object('id', p.id, 'name', coalesce(nullif(p.display_name, ''), 'Miembro'), 'avatar', p.avatar_url,
                                'wished', count(*)) as m
      from public.spirit_wishlist_sharing s
      join public.profiles p on p.id = s.user_id
      join public.spirit_collection_items i on i.user_id = s.user_id and i.wished and not i.owned
      where s.enabled and s.user_id <> v_uid
      group by p.id, p.display_name, p.avatar_url
      order by lower(coalesce(nullif(p.display_name, ''), 'Miembro')), p.id
      limit 200
    ) q
  ), '[]'::jsonb));
end;
$$;
create function public.spirit_wishlist_members()
returns jsonb language sql security invoker set search_path = ''
begin atomic
  select spirit_collection_private.members_list();
end;

-- Lista de deseos de UN miembro. «No disponible» es idéntico si no existe, no comparte o no tiene deseos (no revela cuál).
create function spirit_collection_private.member_get(p_member uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := auth.uid(); v_name text; v_avatar text; v_rows jsonb;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if p_member is null then raise exception 'invalid_request' using errcode = '22023'; end if;
  if not spirit_collection_private.take_read_slot(v_uid) then
    perform set_config('response.status', '429', true);
    return jsonb_build_object('code', 'rate_limited', 'message', 'rate_limited', 'retry_after', 60);
  end if;
  select coalesce(nullif(p.display_name, ''), 'Miembro'), p.avatar_url into v_name, v_avatar
    from public.spirit_wishlist_sharing s join public.profiles p on p.id = s.user_id
    where s.user_id = p_member and s.enabled and p_member <> v_uid;
  select jsonb_agg(jsonb_build_object('season', i.season_id, 'spirit', i.spirit_id, 'variant', i.variant_id)
                   order by i.season_id, i.spirit_id, i.variant_id) into v_rows
    from public.spirit_collection_items i
    where i.user_id = p_member and i.wished and not i.owned and v_name is not null;
  if v_name is null or v_rows is null then
    perform set_config('response.status', '404', true);
    return jsonb_build_object('code', 'not_available', 'message', 'not_available');
  end if;
  return jsonb_build_object('member', jsonb_build_object('id', p_member, 'name', v_name, 'avatar', v_avatar), 'rows', v_rows);
end;
$$;
create function public.spirit_wishlist_member_get(p_member uuid)
returns jsonb language sql security invoker set search_path = ''
begin atomic
  select spirit_collection_private.member_get(p_member);
end;

revoke all on all functions in schema spirit_collection_private from public, anon, authenticated, service_role;
grant execute on function spirit_collection_private.save(jsonb, uuid, uuid, text) to authenticated;
grant execute on function spirit_collection_private.sharing_set(boolean, uuid, uuid) to authenticated;
grant execute on function spirit_collection_private.members_list() to authenticated;
grant execute on function spirit_collection_private.member_get(uuid) to authenticated;
revoke all on function public.spirit_wishlist_sharing_get() from public, anon, authenticated, service_role;
revoke all on function public.spirit_wishlist_sharing_set(boolean, uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.spirit_wishlist_members() from public, anon, authenticated, service_role;
revoke all on function public.spirit_wishlist_member_get(uuid) from public, anon, authenticated, service_role;
grant execute on function public.spirit_wishlist_sharing_get() to authenticated;
grant execute on function public.spirit_wishlist_sharing_set(boolean, uuid, uuid) to authenticated;
grant execute on function public.spirit_wishlist_members() to authenticated;
grant execute on function public.spirit_wishlist_member_get(uuid) to authenticated;

commit;

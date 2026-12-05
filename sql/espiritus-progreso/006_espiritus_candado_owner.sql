-- 006 · Candado de acceso de las RPC de Espíritus: modos OWNER y PUBLIC, controlados solo por el propietario.
-- Ninguna RPC de Espíritus responde a quien no tenga acceso según el modo vigente, aunque conozca su nombre y llame directamente a la API.
-- El candado vive EN LA BASE DE DATOS (no solo en la interfaz) y protege también las rutas internas.
--   · Modo «owner» (valor inicial): solo la cuenta OWNER (public.ga_is_my_owner_v1(), la autoridad de producción).
--   · Modo «public»: cualquier miembro autenticado (con fila en public.profiles) gestiona SU PROPIA colección, progreso y lista de deseos;
--     el aislamiento entre cuentas, RLS, límites (30 guardados/min, 60 lecturas/min) y el consentimiento voluntario (desactivado por defecto) no cambian.
--   · Cambiar de modo SOLO lo puede hacer el OWNER, con public.spirit_access_set_v1('owner'|'public'). Es la palanca de cierre inmediato.
--   · Las funciones administrativas (cambio de modo) exigen siempre OWNER, en cualquier modo.
--
-- Cómo: cada operación pasa a llamarse «<nombre>_core» (misma lógica, sin ningún permiso para clientes) y una función nueva
-- con el nombre original, SECURITY DEFINER, comprueba primero assert_access() y solo entonces llama al núcleo. Las envolturas públicas
-- se redefinen para apuntar a las funciones con candado (una envoltura SQL «begin atomic» queda enlazada al OID de lo que llamaba al crearse).
--
-- Orden: 001 → 002 → 003 → 004 → 005 → 006. Reversión: 006_espiritus_candado_owner.rollback.sql (antes que la de 005).
begin;

do $$ begin
  if to_regprocedure('public.ga_is_my_owner_v1()') is null then
    raise exception '006 requiere public.ga_is_my_owner_v1() (autoridad OWNER de producción)';
  end if;
  if to_regclass('public.profiles') is null then
    raise exception '006 requiere public.profiles (miembros)';
  end if;
  if to_regprocedure('public.spirit_wishlist_members()') is null then
    raise exception '006 requiere haber aplicado 001–005 antes';
  end if;
end $$;

-- Configuración de acceso: una sola fila. Sin permisos para ningún cliente (solo las funciones definidas abajo la leen o escriben).
create table spirit_collection_private.access_config (
  id         boolean     primary key default true check (id),
  mode       text        not null default 'owner' check (mode in ('owner', 'public')),
  updated_at timestamptz not null default now(),
  updated_by uuid
);
alter table spirit_collection_private.access_config enable row level security;
revoke all on spirit_collection_private.access_config from public, anon, authenticated, service_role;
insert into spirit_collection_private.access_config (id, mode) values (true, 'owner');

-- Comprobación estricta de OWNER (operaciones administrativas).
create function spirit_collection_private.assert_owner()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if not coalesce(public.ga_is_my_owner_v1(), false) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end;
$$;

-- Rol del llamante según el modo vigente: 'owner', 'member' o 'none'. Falla cerrado (sin configuración → solo OWNER).
create function spirit_collection_private.access_role()
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_uid uuid := auth.uid(); v_mode text;
begin
  if v_uid is null then return 'none'; end if;
  if coalesce(public.ga_is_my_owner_v1(), false) then return 'owner'; end if;
  select c.mode into v_mode from spirit_collection_private.access_config c where c.id;
  if v_mode = 'public' and exists (select 1 from public.profiles p where p.id = v_uid) then return 'member'; end if;
  return 'none';
end;
$$;

-- Candado de todas las operaciones de datos de Espíritus.
create function spirit_collection_private.assert_access()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if spirit_collection_private.access_role() = 'none' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end;
$$;

-- 1. Lectura de la colección: la lógica actual pasa a get_core.
alter function public.spirit_collection_get() set schema spirit_collection_private;
alter function spirit_collection_private.spirit_collection_get() rename to get_core;
-- 2. Estado del consentimiento.
alter function public.spirit_wishlist_sharing_get() set schema spirit_collection_private;
alter function spirit_collection_private.spirit_wishlist_sharing_get() rename to sharing_get_core;
-- 3. Guardado, consentimiento (escritura), lista de miembros y lista de un miembro.
alter function spirit_collection_private.save(jsonb, uuid, uuid, text) rename to save_core;
alter function spirit_collection_private.sharing_set(boolean, uuid, uuid) rename to sharing_set_core;
alter function spirit_collection_private.members_list() rename to members_list_core;
alter function spirit_collection_private.member_get(uuid) rename to member_get_core;

-- Funciones con candado (nombres definitivos). Corren como el propietario; los núcleos filtran siempre por auth.uid().
create function spirit_collection_private.get() returns jsonb language plpgsql security definer set search_path = '' as $$
begin perform spirit_collection_private.assert_access(); return spirit_collection_private.get_core(); end; $$;
create function spirit_collection_private.sharing_get() returns jsonb language plpgsql security definer set search_path = '' as $$
begin perform spirit_collection_private.assert_access(); return spirit_collection_private.sharing_get_core(); end; $$;
create function spirit_collection_private.save(p_changes jsonb, p_expected_user uuid, p_expected_session uuid, p_device text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin perform spirit_collection_private.assert_access(); return spirit_collection_private.save_core(p_changes, p_expected_user, p_expected_session, p_device); end; $$;
create function spirit_collection_private.sharing_set(p_enabled boolean, p_expected_user uuid, p_expected_session uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin perform spirit_collection_private.assert_access(); return spirit_collection_private.sharing_set_core(p_enabled, p_expected_user, p_expected_session); end; $$;
create function spirit_collection_private.members_list() returns jsonb language plpgsql security definer set search_path = '' as $$
begin perform spirit_collection_private.assert_access(); return spirit_collection_private.members_list_core(); end; $$;
create function spirit_collection_private.member_get(p_member uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
begin perform spirit_collection_private.assert_access(); return spirit_collection_private.member_get_core(p_member); end; $$;

-- Envolturas públicas (misma firma que antes), ahora enlazadas a las funciones con candado.
create function public.spirit_collection_get() returns jsonb language plpgsql stable security invoker set search_path = '' as $$
begin return spirit_collection_private.get(); end; $$;
create function public.spirit_wishlist_sharing_get() returns jsonb language plpgsql stable security invoker set search_path = '' as $$
begin return spirit_collection_private.sharing_get(); end; $$;
create or replace function public.spirit_collection_save(p_changes jsonb, p_expected_user uuid, p_expected_session uuid, p_device text default null)
returns jsonb language sql security invoker set search_path = ''
begin atomic select spirit_collection_private.save(p_changes, p_expected_user, p_expected_session, p_device); end;
create or replace function public.spirit_wishlist_sharing_set(p_enabled boolean, p_expected_user uuid, p_expected_session uuid)
returns jsonb language sql security invoker set search_path = ''
begin atomic select spirit_collection_private.sharing_set(p_enabled, p_expected_user, p_expected_session); end;
create or replace function public.spirit_wishlist_members() returns jsonb language sql security invoker set search_path = ''
begin atomic select spirit_collection_private.members_list(); end;
create or replace function public.spirit_wishlist_member_get(p_member uuid) returns jsonb language sql security invoker set search_path = ''
begin atomic select spirit_collection_private.member_get(p_member); end;

-- Estado de acceso del llamante (la función de borde lo consulta con el JWT del usuario). No revela el modo a quien no es OWNER.
create function spirit_collection_private.access_state() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_role text;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  v_role := spirit_collection_private.access_role();
  return case when v_role = 'owner'
    then jsonb_build_object('allowed', true, 'role', 'owner', 'mode', (select c.mode from spirit_collection_private.access_config c where c.id))
    else jsonb_build_object('allowed', v_role = 'member', 'role', v_role) end;
end; $$;
create function spirit_collection_private.access_set(p_mode text) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform spirit_collection_private.assert_owner();
  if p_mode is null or p_mode not in ('owner', 'public') then raise exception 'invalid_mode' using errcode = '22023'; end if;
  update spirit_collection_private.access_config set mode = p_mode, updated_at = now(), updated_by = auth.uid() where id;
  return jsonb_build_object('mode', p_mode);
end; $$;
create function public.spirit_access_v1() returns jsonb language plpgsql stable security invoker set search_path = '' as $$
begin return spirit_collection_private.access_state(); end; $$;
create function public.spirit_access_set_v1(p_mode text) returns jsonb language plpgsql security invoker set search_path = '' as $$
begin return spirit_collection_private.access_set(p_mode); end; $$;

-- Permisos: los núcleos y el candado no son invocables por ningún cliente; solo las funciones con candado y las envolturas.
revoke all on all functions in schema spirit_collection_private from public, anon, authenticated, service_role;
grant execute on function spirit_collection_private.get() to authenticated;
grant execute on function spirit_collection_private.sharing_get() to authenticated;
grant execute on function spirit_collection_private.save(jsonb, uuid, uuid, text) to authenticated;
grant execute on function spirit_collection_private.sharing_set(boolean, uuid, uuid) to authenticated;
grant execute on function spirit_collection_private.members_list() to authenticated;
grant execute on function spirit_collection_private.member_get(uuid) to authenticated;
grant execute on function spirit_collection_private.access_state() to authenticated;
grant execute on function spirit_collection_private.access_set(text) to authenticated;
revoke all on function public.spirit_collection_get(), public.spirit_wishlist_sharing_get(),
  public.spirit_collection_save(jsonb, uuid, uuid, text), public.spirit_wishlist_sharing_set(boolean, uuid, uuid),
  public.spirit_wishlist_members(), public.spirit_wishlist_member_get(uuid), public.spirit_access_v1(), public.spirit_access_set_v1(text) from public, anon, authenticated, service_role;
grant execute on function public.spirit_collection_get(), public.spirit_wishlist_sharing_get(),
  public.spirit_collection_save(jsonb, uuid, uuid, text), public.spirit_wishlist_sharing_set(boolean, uuid, uuid),
  public.spirit_wishlist_members(), public.spirit_wishlist_member_get(uuid), public.spirit_access_v1(), public.spirit_access_set_v1(text) to authenticated;

-- Lectura directa de tablas: solo filas propias (RLS); las escrituras directas están cerradas, así que solo las RPC con candado escriben.
commit;

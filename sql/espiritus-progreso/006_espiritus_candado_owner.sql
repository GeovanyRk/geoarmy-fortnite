-- 006 · Candado OWNER de las RPC de Espíritus.
-- Mientras Mundo 03 esté cerrado a la comunidad, ninguna RPC de Espíritus debe responder a un usuario que no sea OWNER,
-- aunque conozca su nombre y llame directamente a la API. El candado vive EN LA BASE DE DATOS (no solo en la interfaz).
--
-- Cómo: cada operación pasa a llamarse «<nombre>_core» (misma lógica, sin ningún permiso para clientes) y una función nueva
-- con el nombre original, SECURITY DEFINER, comprueba primero public.ga_is_my_owner_v1() (la misma autoridad que usa la función
-- de borde de la vista OWNER) y solo entonces llama al núcleo. Las envolturas públicas se redefinen para apuntar a las funciones
-- con candado (una envoltura SQL «begin atomic» queda enlazada al OID de lo que llamaba al crearse, así que renombrar sin
-- redefinirlas dejaría el candado esquivado).
--
-- Para abrir Mundo 03 a la comunidad en el futuro bastaría una migración posterior que redefina spirit_collection_private.assert_owner().
-- Orden: 001 → 002 → 003 → 004 → 005 → 006. Reversión: 006_espiritus_candado_owner.rollback.sql (antes que la de 005).
begin;

do $$ begin
  if to_regprocedure('public.ga_is_my_owner_v1()') is null then
    raise exception '006 requiere public.ga_is_my_owner_v1() (autoridad OWNER de producción)';
  end if;
  if to_regprocedure('public.spirit_wishlist_members()') is null then
    raise exception '006 requiere haber aplicado 001–005 antes';
  end if;
end $$;

-- Candado: una sola definición para todas las operaciones.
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
begin perform spirit_collection_private.assert_owner(); return spirit_collection_private.get_core(); end; $$;
create function spirit_collection_private.sharing_get() returns jsonb language plpgsql security definer set search_path = '' as $$
begin perform spirit_collection_private.assert_owner(); return spirit_collection_private.sharing_get_core(); end; $$;
create function spirit_collection_private.save(p_changes jsonb, p_expected_user uuid, p_expected_session uuid, p_device text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin perform spirit_collection_private.assert_owner(); return spirit_collection_private.save_core(p_changes, p_expected_user, p_expected_session, p_device); end; $$;
create function spirit_collection_private.sharing_set(p_enabled boolean, p_expected_user uuid, p_expected_session uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin perform spirit_collection_private.assert_owner(); return spirit_collection_private.sharing_set_core(p_enabled, p_expected_user, p_expected_session); end; $$;
create function spirit_collection_private.members_list() returns jsonb language plpgsql security definer set search_path = '' as $$
begin perform spirit_collection_private.assert_owner(); return spirit_collection_private.members_list_core(); end; $$;
create function spirit_collection_private.member_get(p_member uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
begin perform spirit_collection_private.assert_owner(); return spirit_collection_private.member_get_core(p_member); end; $$;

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

-- Permisos: los núcleos y el candado no son invocables por ningún cliente; solo las funciones con candado y las envolturas.
revoke all on all functions in schema spirit_collection_private from public, anon, authenticated, service_role;
grant execute on function spirit_collection_private.get() to authenticated;
grant execute on function spirit_collection_private.sharing_get() to authenticated;
grant execute on function spirit_collection_private.save(jsonb, uuid, uuid, text) to authenticated;
grant execute on function spirit_collection_private.sharing_set(boolean, uuid, uuid) to authenticated;
grant execute on function spirit_collection_private.members_list() to authenticated;
grant execute on function spirit_collection_private.member_get(uuid) to authenticated;
revoke all on function public.spirit_collection_get(), public.spirit_wishlist_sharing_get(),
  public.spirit_collection_save(jsonb, uuid, uuid, text), public.spirit_wishlist_sharing_set(boolean, uuid, uuid),
  public.spirit_wishlist_members(), public.spirit_wishlist_member_get(uuid) from public, anon, authenticated, service_role;
grant execute on function public.spirit_collection_get(), public.spirit_wishlist_sharing_get(),
  public.spirit_collection_save(jsonb, uuid, uuid, text), public.spirit_wishlist_sharing_set(boolean, uuid, uuid),
  public.spirit_wishlist_members(), public.spirit_wishlist_member_get(uuid) to authenticated;

-- Lectura directa de tablas: solo filas propias (RLS) y, al estar cerradas las escrituras, un usuario que no sea OWNER no tiene ninguna.
commit;

-- Reversión de 006: devuelve cada operación a su nombre y envoltura anteriores (sin candado OWNER). Ejecutar ANTES que la reversión de 005.
begin;
drop function public.spirit_collection_get();
drop function public.spirit_wishlist_sharing_get();
drop function spirit_collection_private.get();
drop function spirit_collection_private.sharing_get();
drop function public.spirit_collection_save(jsonb, uuid, uuid, text);
drop function public.spirit_wishlist_sharing_set(boolean, uuid, uuid);
drop function public.spirit_wishlist_members();
drop function public.spirit_wishlist_member_get(uuid);
drop function spirit_collection_private.save(jsonb, uuid, uuid, text);
drop function spirit_collection_private.sharing_set(boolean, uuid, uuid);
drop function spirit_collection_private.members_list();
drop function spirit_collection_private.member_get(uuid);
alter function spirit_collection_private.save_core(jsonb, uuid, uuid, text) rename to save;
alter function spirit_collection_private.sharing_set_core(boolean, uuid, uuid) rename to sharing_set;
alter function spirit_collection_private.members_list_core() rename to members_list;
alter function spirit_collection_private.member_get_core(uuid) rename to member_get;
alter function spirit_collection_private.get_core() rename to spirit_collection_get;
alter function spirit_collection_private.spirit_collection_get() set schema public;
alter function spirit_collection_private.sharing_get_core() rename to spirit_wishlist_sharing_get;
alter function spirit_collection_private.spirit_wishlist_sharing_get() set schema public;
create function public.spirit_collection_save(p_changes jsonb, p_expected_user uuid, p_expected_session uuid, p_device text default null)
returns jsonb language sql security invoker set search_path = ''
begin atomic select spirit_collection_private.save(p_changes, p_expected_user, p_expected_session, p_device); end;
create function public.spirit_wishlist_sharing_set(p_enabled boolean, p_expected_user uuid, p_expected_session uuid)
returns jsonb language sql security invoker set search_path = ''
begin atomic select spirit_collection_private.sharing_set(p_enabled, p_expected_user, p_expected_session); end;
create function public.spirit_wishlist_members() returns jsonb language sql security invoker set search_path = ''
begin atomic select spirit_collection_private.members_list(); end;
create function public.spirit_wishlist_member_get(p_member uuid) returns jsonb language sql security invoker set search_path = ''
begin atomic select spirit_collection_private.member_get(p_member); end;
drop function spirit_collection_private.assert_owner();
revoke all on all functions in schema spirit_collection_private from public, anon, authenticated, service_role;
grant execute on function spirit_collection_private.save(jsonb, uuid, uuid, text) to authenticated;
grant execute on function spirit_collection_private.sharing_set(boolean, uuid, uuid) to authenticated;
grant execute on function spirit_collection_private.members_list() to authenticated;
grant execute on function spirit_collection_private.member_get(uuid) to authenticated;
grant execute on function public.spirit_collection_get(), public.spirit_wishlist_sharing_get(),
  public.spirit_collection_save(jsonb, uuid, uuid, text), public.spirit_wishlist_sharing_set(boolean, uuid, uuid),
  public.spirit_wishlist_members(), public.spirit_wishlist_member_get(uuid) to authenticated;
commit;

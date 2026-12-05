-- Reversión de 005: elimina solo lo creado por 005 (no toca las marcas de la colección).
begin;
drop function if exists public.spirit_wishlist_member_get(uuid);
drop function if exists public.spirit_wishlist_members();
drop function if exists public.spirit_wishlist_sharing_set(boolean, uuid, uuid);
drop function if exists public.spirit_wishlist_sharing_get();
drop function if exists spirit_collection_private.member_get(uuid);
drop function if exists spirit_collection_private.members_list();
drop function if exists spirit_collection_private.sharing_set(boolean, uuid, uuid);
drop function if exists spirit_collection_private.take_read_slot(uuid);
drop table if exists spirit_collection_private.read_limits;
drop table if exists public.spirit_wishlist_sharing;
commit;

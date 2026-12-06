-- Reversión de 009: restaura spirit_catalog_v1() de 007 y elimina el interruptor. No toca datos de miembros ni el catálogo.
begin;

drop function if exists public.spirit_images_set_v1(boolean);

create or replace function public.spirit_catalog_v1()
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

alter table spirit_collection_private.access_config drop column if exists images_enabled, drop column if exists images_updated_at;

revoke all on function public.spirit_catalog_v1() from public, anon, authenticated, service_role;
grant execute on function public.spirit_catalog_v1() to authenticated;

commit;

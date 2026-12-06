-- 009 · Interruptor central de imágenes de Espíritus (aditivo; no toca datos de miembros, lista de escritura ni catálogo).
-- Las imágenes de los espíritus se muestran solo si este interruptor está activo. Nace APAGADO.
-- Apagar de inmediato (SQL del propietario):  update spirit_collection_private.access_config set images_enabled = false, images_updated_at = now();
-- O desde una sesión OWNER:                   select public.spirit_images_set_v1(false);
-- El valor viaja dentro de spirit_catalog_v1() (campo «images»), que la página lee cada vez que se abre; no hay caché propia.
begin;

alter table spirit_collection_private.access_config
  add column if not exists images_enabled    boolean     not null default false,
  add column if not exists images_updated_at timestamptz;

-- spirit_catalog_v1: misma firma y mismo candado que en 007; añade «images». Con interruptor apagado el sitio no pide ni pinta imágenes.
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
  return jsonb_build_object('version', v_row.id, 'build', v_row.build, 'importedAt', v_row.meta ->> 'importedAt', 'catalog', v_row.catalog,
    'images', jsonb_build_object('enabled', coalesce((select c.images_enabled from spirit_collection_private.access_config c where c.id), false)));
end;
$$;

-- Cambio del interruptor: solo OWNER.
create function public.spirit_images_set_v1(p_enabled boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform spirit_collection_private.assert_owner();
  if p_enabled is null then raise exception 'invalid_value' using errcode = '22023'; end if;
  update spirit_collection_private.access_config set images_enabled = p_enabled, images_updated_at = now() where id;
  return jsonb_build_object('images', jsonb_build_object('enabled', p_enabled));
end;
$$;

revoke all on function public.spirit_catalog_v1(), public.spirit_images_set_v1(boolean) from public, anon, authenticated, service_role;
grant execute on function public.spirit_catalog_v1(), public.spirit_images_set_v1(boolean) to authenticated;

commit;

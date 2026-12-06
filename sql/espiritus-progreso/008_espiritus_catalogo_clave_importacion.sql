-- 008 · Clave de la tarea programada del importador de Espíritus (guardada en Vault, nunca en el código ni en el repositorio).
-- Aditiva: crea un secreto aleatorio en Vault (si no existe) y una función que SOLO la clave de servicio puede llamar para comprobarlo.
-- La función Edge `geoarmy-fortnite-catalog-import` acepta la cabecera x-import-key únicamente si coincide con ese secreto; la tarea programada
-- (pg_cron + pg_net) lo lee de Vault al lanzar la petición. Sin esta clave solo la cuenta OWNER puede lanzar el importador.
begin;
do $$ begin
  if to_regprocedure('public.spirit_catalog_store_v1(bigint,jsonb,jsonb,jsonb,text)') is null then raise exception '008 requiere 007'; end if;
  if not exists (select 1 from vault.secrets where name = 'spirit_catalog_import_key') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'spirit_catalog_import_key', 'Clave de la tarea programada del importador de Espíritus (FN Api)');
  end if;
end $$;

create function public.spirit_catalog_import_key_ok_v1(p_key text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(length(p_key) between 24 and 200, false)
     and exists (select 1 from vault.decrypted_secrets s where s.name = 'spirit_catalog_import_key' and s.decrypted_secret = p_key);
$$;
revoke all on function public.spirit_catalog_import_key_ok_v1(text) from public, anon, authenticated, service_role;
grant execute on function public.spirit_catalog_import_key_ok_v1(text) to service_role;
commit;

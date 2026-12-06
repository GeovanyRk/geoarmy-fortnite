-- Reversión de 007. Elimina las funciones y tablas del importador. NO toca la lista de escritura (spirit_collection_private.catalog), el progreso ni la lista de deseos.
begin;
drop function if exists public.spirit_catalog_status_v1();
drop function if exists public.spirit_catalog_v1();
drop function if exists public.spirit_catalog_store_v1(bigint, jsonb, jsonb, jsonb, text);
drop function if exists public.spirit_catalog_import_fail_v1(bigint, text, jsonb);
drop function if exists public.spirit_catalog_import_begin_v1(integer);
drop table if exists spirit_collection_private.catalog_import_log;
drop table if exists spirit_collection_private.catalog_versions;
commit;

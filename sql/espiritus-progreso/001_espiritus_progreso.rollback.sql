-- Reversión de 001_espiritus_progreso.sql.
-- ATENCIÓN: BORRA TODAS LAS COLECCIONES GUARDADAS (tablas y registro de cambios). Antes de ejecutarla en un entorno con datos
-- reales, exportar public.spirit_collection_items y public.spirit_collection_log. No toca ninguna otra tabla.
begin;
drop function if exists public.spirit_collection_save(jsonb, text);
drop function if exists public.spirit_collection_get();
drop table if exists public.spirit_collection_log;
drop table if exists public.spirit_collection_items;
-- Si se activó la sección opcional de Realtime, la tabla sale sola de la publicación al borrarse.
commit;

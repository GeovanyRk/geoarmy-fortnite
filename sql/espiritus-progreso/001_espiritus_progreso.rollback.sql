-- Reversión destructiva. Exportar primero progreso e historial si contienen datos que deban conservarse.
begin;
do $$
begin
  if to_regclass('cron.job') is not null then
    execute 'select cron.unschedule(jobid) from cron.job where jobname = $1'
      using 'geoarmy-espiritus-retencion-180d';
  end if;
end;
$$;
drop function if exists public.spirit_collection_save(jsonb, uuid, uuid, text);
drop function if exists public.spirit_collection_get();
drop function if exists spirit_collection_private.purge_log();
drop function if exists spirit_collection_private.save(jsonb, uuid, uuid, text);
drop function if exists spirit_collection_private.apply_changes(uuid, jsonb, text);
drop table if exists spirit_collection_private.save_limits;
drop table if exists spirit_collection_private.catalog;
drop schema if exists spirit_collection_private;
drop table if exists public.spirit_collection_log;
drop table if exists public.spirit_collection_items;
commit;

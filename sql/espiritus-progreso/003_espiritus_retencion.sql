-- Ejecutar desde la conexión administrativa con pg_cron habilitado.
-- Nombre estable para que repetir el alta actualice la programación.
select cron.schedule(
  'geoarmy-espiritus-retencion-180d',
  '25 4 * * *',
  $$select spirit_collection_private.purge_log()$$
);

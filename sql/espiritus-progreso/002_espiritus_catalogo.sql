-- Generado por tools/generate-espiritus-catalog-sql.cjs a partir de mundo-03/data/espiritus.json.
-- Reemplaza solo la lista de escritura del catálogo. Conserva las marcas y el historial.
begin;
truncate table spirit_collection_private.catalog;
insert into spirit_collection_private.catalog (season_id, spirit_id, variant_id) values
  ('infinite-s1', 'burdie', 'infinito'),
  ('infinite-s1', 'cammo', 'infinito'),
  ('infinite-s1', 'dirk', 'infinito'),
  ('infinite-s1', 'durrry', 'infinito'),
  ('infinite-s1', 'fin', 'infinito'),
  ('infinite-s1', 'fixem', 'infinito'),
  ('infinite-s1', 'maddival', 'infinito'),
  ('infinite-s1', 'nox', 'infinito'),
  ('infinite-s1', 'specks', 'infinito'),
  ('infinite-s1', 'stitchup', 'infinito');
commit;

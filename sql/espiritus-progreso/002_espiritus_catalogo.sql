-- Generado por tools/generate-espiritus-catalog-sql.cjs a partir de mundo-03/data/espiritus.json.
-- Reemplaza solo la lista de escritura del catálogo. Conserva las marcas y el historial.
begin;
truncate table spirit_collection_private.catalog;
-- El catálogo vigente no contiene combinaciones publicadas.
commit;

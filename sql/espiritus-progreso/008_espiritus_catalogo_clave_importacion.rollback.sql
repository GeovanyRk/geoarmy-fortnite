-- Reversión de 008: elimina la función y el secreto de Vault. No toca catálogo, progreso ni la lista de escritura.
begin;
drop function if exists public.spirit_catalog_import_key_ok_v1(text);
delete from vault.secrets where name = 'spirit_catalog_import_key';
commit;

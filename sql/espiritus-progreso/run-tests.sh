#!/usr/bin/env bash
# Ejecuta las pruebas SQL en una base DESECHABLE de Postgres local (nunca contra Supabase).
# Uso: PGHOST=/tmp PGPORT=54329 PGUSER=postgres ./run-tests.sh
set -euo pipefail
cd "$(dirname "$0")"
DB="espiritus_test_$$"
createdb "$DB"
trap 'dropdb --if-exists "$DB"' EXIT
psql -v ON_ERROR_STOP=1 -q -d "$DB" -f test/00_supabase_stub.sql
psql -v ON_ERROR_STOP=1 -q -d "$DB" -f 001_espiritus_progreso.sql
psql -v ON_ERROR_STOP=1 -q -t -A -d "$DB" -f test/01_tests.sql
bash test/02_concurrency.sh "$DB"
# Paridad del adaptador simulado del navegador con el SQL real (semilla fija, base desechable propia)
node test/03_parity.js 7 150
node test/03_parity.js 11 250 wishlist
# Lista de deseos (004): base propia con 001 + 004; las pruebas reutilizan los asistentes de 01_tests.sql
DB4="${DB}_w"
createdb "$DB4"
trap 'dropdb --if-exists "$DB"; dropdb --if-exists "$DB4"' EXIT
psql -v ON_ERROR_STOP=1 -q -d "$DB4" -f test/00_supabase_stub.sql
psql -v ON_ERROR_STOP=1 -q -d "$DB4" -f 001_espiritus_progreso.sql
psql -v ON_ERROR_STOP=1 -q -d "$DB4" -f 003_espiritus_retencion.sql 2>/dev/null || true
psql -v ON_ERROR_STOP=1 -q -d "$DB4" -f 004_espiritus_deseos.sql
(sed '/^insert into spirit_collection_private.catalog values/,$d' test/01_tests.sql; cat test/05_wishlist.sql) | psql -v ON_ERROR_STOP=1 -q -t -A -d "$DB4"
# Reversión de 004 y de 001
psql -v ON_ERROR_STOP=1 -q -d "$DB4" -f 004_espiritus_deseos.rollback.sql
psql -q -t -A -d "$DB4" -c "select case when not exists (select 1 from information_schema.columns where table_name='spirit_collection_items' and column_name='wished') and to_regprocedure('public.spirit_collection_get()') is not null then 'reversión 004 OK' else 'REVERSIÓN 004 INCOMPLETA' end"
# Listas de deseos de miembros (005): base propia con 001 + 004 + 005
DB5="${DB}_m"
createdb "$DB5"
trap 'dropdb --if-exists "$DB"; dropdb --if-exists "$DB4"; dropdb --if-exists "$DB5"' EXIT
psql -v ON_ERROR_STOP=1 -q -d "$DB5" -f test/00_supabase_stub.sql
psql -v ON_ERROR_STOP=1 -q -d "$DB5" -f 001_espiritus_progreso.sql
psql -v ON_ERROR_STOP=1 -q -d "$DB5" -f 004_espiritus_deseos.sql
psql -v ON_ERROR_STOP=1 -q -d "$DB5" -f 005_espiritus_deseos_miembros.sql
(sed '/^insert into spirit_collection_private.catalog values/,$d' test/01_tests.sql; cat test/06_members.sql) | psql -v ON_ERROR_STOP=1 -q -t -A -d "$DB5"
psql -v ON_ERROR_STOP=1 -q -d "$DB5" -f 005_espiritus_deseos_miembros.rollback.sql
psql -q -t -A -d "$DB5" -c "select case when to_regclass('public.spirit_wishlist_sharing') is null and to_regprocedure('public.spirit_wishlist_members()') is null and to_regprocedure('public.spirit_collection_save(jsonb,uuid,uuid,text)') is not null then 'reversión 005 OK' else 'REVERSIÓN 005 INCOMPLETA' end"
# Candado OWNER (006): base propia con 001 + 004 + 005 + 006; las pruebas de 005 se repiten como regresión con usuarios OWNER
DB6="${DB}_o"
createdb "$DB6"
trap 'dropdb --if-exists "$DB"; dropdb --if-exists "$DB4"; dropdb --if-exists "$DB5"; dropdb --if-exists "$DB6"' EXIT
psql -v ON_ERROR_STOP=1 -q -d "$DB6" -f test/00_supabase_stub.sql
for f in 001_espiritus_progreso.sql 004_espiritus_deseos.sql 005_espiritus_deseos_miembros.sql; do psql -v ON_ERROR_STOP=1 -q -d "$DB6" -f "$f"; done
# public.profiles ya existe en producción (006 lo exige); aquí la crea la prueba con la misma forma
psql -v ON_ERROR_STOP=1 -q -d "$DB6" -c "create table public.profiles (id uuid primary key, display_name text, avatar_url text)"
psql -v ON_ERROR_STOP=1 -q -d "$DB6" -f 006_espiritus_candado_owner.sql
(sed '/^insert into spirit_collection_private.catalog values/,$d' test/01_tests.sql; cat test/06_members.sql test/07_candado.sql) | psql -v ON_ERROR_STOP=1 -q -t -A -d "$DB6"
psql -v ON_ERROR_STOP=1 -q -d "$DB6" -f 006_espiritus_candado_owner.rollback.sql
psql -q -t -A -d "$DB6" -c "select case when to_regprocedure('spirit_collection_private.assert_owner()') is null and to_regclass('spirit_collection_private.access_config') is null and to_regprocedure('public.spirit_access_set_v1(text)') is null and to_regprocedure('spirit_collection_private.get_core()') is null and to_regprocedure('public.spirit_collection_get()') is not null and to_regprocedure('spirit_collection_private.save(jsonb,uuid,uuid,text)') is not null then 'reversión 006 OK' else 'REVERSIÓN 006 INCOMPLETA' end"
# Reversión limpia
psql -v ON_ERROR_STOP=1 -q -d "$DB" -f 001_espiritus_progreso.rollback.sql
psql -q -t -A -d "$DB" -c "select case when to_regclass('public.spirit_collection_items') is null and to_regclass('public.spirit_collection_log') is null and not exists (select 1 from pg_proc where proname like 'spirit_collection%') then 'reversión OK' else 'REVERSIÓN INCOMPLETA' end"
# Catálogo del proveedor (007): base propia con 001 + 004 + 005 + 006 + 007; las pruebas reutilizan los asistentes de 01_tests.sql, 06_members.sql y 07_candado.sql
DB7="${DB}_c"
createdb "$DB7"
trap 'dropdb --if-exists "$DB"; dropdb --if-exists "$DB4"; dropdb --if-exists "$DB5"; dropdb --if-exists "$DB6"; dropdb --if-exists "$DB7"' EXIT
psql -v ON_ERROR_STOP=1 -q -d "$DB7" -f test/00_supabase_stub.sql
for f in 001_espiritus_progreso.sql 004_espiritus_deseos.sql 005_espiritus_deseos_miembros.sql; do psql -v ON_ERROR_STOP=1 -q -d "$DB7" -f "$f"; done
psql -v ON_ERROR_STOP=1 -q -d "$DB7" -c "create table public.profiles (id uuid primary key, display_name text, avatar_url text)"
psql -v ON_ERROR_STOP=1 -q -d "$DB7" -f 006_espiritus_candado_owner.sql
psql -v ON_ERROR_STOP=1 -q -d "$DB7" -f 007_espiritus_catalogo_proveedor.sql
(sed '/^insert into spirit_collection_private.catalog values/,$d' test/01_tests.sql; cat test/06_members.sql; sed -n '1,/^do \$\$/p' test/07_candado.sql | sed '$d'; cat test/08_catalogo.sql) | psql -v ON_ERROR_STOP=1 -q -t -A -d "$DB7"
# Interruptor de imágenes (009) sobre la misma base: se aplica tras las pruebas de 007, se prueba, se revierte y se comprueba que 007 sigue igual
psql -v ON_ERROR_STOP=1 -q -d "$DB7" -f 009_espiritus_interruptor_imagenes.sql
psql -v ON_ERROR_STOP=1 -q -t -A -d "$DB7" -f test/09_imagenes.sql
psql -v ON_ERROR_STOP=1 -q -d "$DB7" -f 009_espiritus_interruptor_imagenes.rollback.sql
psql -q -t -A -d "$DB7" -c "select case when not exists (select 1 from information_schema.columns where table_schema='spirit_collection_private' and table_name='access_config' and column_name like 'images%') and to_regprocedure('public.spirit_images_set_v1(boolean)') is null and to_regprocedure('public.spirit_catalog_v1()') is not null and not (pg_get_functiondef('public.spirit_catalog_v1()'::regprocedure) like '%images%') and (select count(*) from spirit_collection_private.catalog) = 7 then 'reversión 009 OK' else 'FALLO reversión 009' end" | tee /dev/stderr | grep -q 'reversión 009 OK'
psql -v ON_ERROR_STOP=1 -q -d "$DB7" -f 007_espiritus_catalogo_proveedor.rollback.sql
psql -q -t -A -d "$DB7" -c "select case when to_regclass('spirit_collection_private.catalog_versions') is null and to_regprocedure('public.spirit_catalog_v1()') is null and (select count(*) from spirit_collection_private.catalog) = 7 then 'reversión 007 OK (la lista de escritura se conserva)' else 'REVERSIÓN 007 INCOMPLETA' end"

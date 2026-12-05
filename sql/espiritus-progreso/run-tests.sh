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
# Reversión limpia
psql -v ON_ERROR_STOP=1 -q -d "$DB" -f 001_espiritus_progreso.rollback.sql
psql -q -t -A -d "$DB" -c "select case when to_regclass('public.spirit_collection_items') is null and to_regclass('public.spirit_collection_log') is null and not exists (select 1 from pg_proc where proname like 'spirit_collection%') then 'reversión OK' else 'REVERSIÓN INCOMPLETA' end"

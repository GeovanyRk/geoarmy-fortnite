#!/usr/bin/env bash
# Dos dispositivos del MISMO usuario guardan a la vez la misma fila con la misma revisión base: exactamente uno se aplica y el otro recibe conflicto.
set -euo pipefail
DB="$1"; U='00000000-0000-4000-8000-00000000000b'
psql -q -d "$DB" -c "insert into public.spirit_collection_items (user_id, season_id, spirit_id, variant_id) values ('$U','c','e','v') on conflict do nothing"
psql -q -d "$DB" -c "insert into spirit_collection_private.catalog values ('c','e','v') on conflict do nothing"
call() { # $1 = dispositivo, $2 = owned, $3 = pausa antes de confirmar
  psql -q -t -A -d "$DB" <<SQL
begin;
select set_config('request.jwt.claim.sub', '$U', true);
set local role authenticated;
select (public.spirit_collection_save('[{"season":"c","spirit":"e","variant":"v","owned":$2,"mastered":false,"base_rev":1}]'::jsonb, '$U', '$U', '$1')->'applied')::jsonb != '[]'::jsonb;
select pg_sleep($3);
commit;
SQL
}
R1=$(mktemp); R2=$(mktemp)
call d1 true 1.2 > "$R1" &
sleep 0.4
call d2 false 0 > "$R2" &
wait
APPLIED=$(cat "$R1" "$R2" | grep -c '^t$' || true)
FINAL=$(psql -q -t -A -d "$DB" -c "select rev from public.spirit_collection_items where user_id='$U' and season_id='c'")
if [ "$APPLIED" = "1" ] && [ "$FINAL" = "2" ]; then echo "concurrencia OK (1 aplicado, 1 conflicto, rev 2)"; else echo "FALLO concurrencia: aplicados=$APPLIED rev=$FINAL"; exit 1; fi

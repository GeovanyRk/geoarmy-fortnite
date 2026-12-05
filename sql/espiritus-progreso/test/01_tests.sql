-- Pruebas de la migración 001 con usuarios sintéticos TEST_Ana (…0a) y TEST_Beto (…0b). Cada fallo detiene la ejecución.
\set ON_ERROR_STOP on
\set QUIET on
create schema t;
create table t.results (n serial, name text);
create function t.ok(cond boolean, name text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'FALLO: %', name; end if;
  insert into t.results (name) values (name);
end $$;
grant usage on schema t to anon, authenticated;
grant all on t.results to anon, authenticated;
grant usage, select on all sequences in schema t to anon, authenticated;
grant execute on function t.ok(boolean, text) to anon, authenticated;
-- Ejecuta sql_text con el rol y usuario dados y devuelve el mensaje de error (o null si no falló).
create function t.err(role_name text, uid text, sql_text text) returns text language plpgsql as $$
declare m text;
begin
  perform set_config('request.jwt.claim.sub', coalesce(uid, ''), true);
  execute 'set local role ' || role_name;
  begin
    execute sql_text;
    reset role; return null;
  exception when others then
    m := sqlerrm; reset role; return m;
  end;
end $$;
create function t.as_user(uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(uid, ''), true);
  set local role authenticated;
end $$;

create function t.save(changes jsonb, device text default null) returns jsonb language plpgsql as $$
declare response jsonb;
begin
  response := public.spirit_collection_save(changes, auth.uid(), auth.uid(), device);
  -- El SQL unitario vuelve a exponer el mensaje como excepción. HTTP comprueba códigos y persistencia de cuota.
  if response ? 'code' then raise exception '%', response ->> 'message'; end if;
  return response;
end $$;
grant execute on function t.save(jsonb,text) to authenticated;
insert into spirit_collection_private.catalog values
  ('infinite-s1','fantasma','base'), ('infinite-s1','fantasma','oro'),
  ('infinite-s1','otro','base'), ('infinite-s1','nueva','base'),
  ('infinite-s2','nuevo','base'), ('s','e','v'), ('lim2','x','v');

-- ===== Estructura y seguridad =====
do $$ declare A text := '00000000-0000-4000-8000-00000000000a'; B text := '00000000-0000-4000-8000-00000000000b';
 r jsonb; m text; n int;
begin
  perform t.ok((select relrowsecurity from pg_class where oid = 'public.spirit_collection_items'::regclass), 'RLS activa en items');
  perform t.ok((select relrowsecurity from pg_class where oid = 'public.spirit_collection_log'::regclass), 'RLS activa en log');
  perform t.ok((select not bool_or(prosecdef) from pg_proc where proname in ('spirit_collection_get','spirit_collection_save')), 'RPC públicas con security invoker');
  perform t.ok((select bool_and(array_to_string(proconfig, ',') = 'search_path=""') from pg_proc where proname in ('spirit_collection_get','spirit_collection_save')), 'search_path vacío fijado en las RPC');
  perform t.ok(not has_function_privilege('anon', 'public.spirit_collection_get()', 'execute'), 'anon no ejecuta get');
  perform t.ok(not has_function_privilege('anon', 'public.spirit_collection_save(jsonb,uuid,uuid,text)', 'execute'), 'anon no ejecuta save');
  perform t.ok(has_function_privilege('authenticated', 'public.spirit_collection_save(jsonb,uuid,uuid,text)', 'execute'), 'authenticated ejecuta save');
  perform t.ok(not has_table_privilege('authenticated', 'public.spirit_collection_items', 'insert'), 'authenticated sin INSERT directo');
  perform t.ok(not has_table_privilege('authenticated', 'public.spirit_collection_items', 'update'), 'authenticated sin UPDATE directo');
  perform t.ok(not has_table_privilege('authenticated', 'public.spirit_collection_items', 'delete'), 'authenticated sin DELETE directo');
  perform t.ok(not has_table_privilege('anon', 'public.spirit_collection_items', 'select'), 'anon sin SELECT');
  perform t.ok(not has_table_privilege('authenticated', 'public.spirit_collection_log', 'select'), 'authenticated no lee el registro');
  perform t.ok(not has_table_privilege('anon', 'public.spirit_collection_log', 'select'), 'anon no lee el registro');
  m := t.err('anon', null, 'select public.spirit_collection_get()');
  perform t.ok(m like 'permission denied%', 'anon: get denegado (' || coalesce(m,'sin error') || ')');
  m := t.err('authenticated', null, 'select public.spirit_collection_get()');
  perform t.ok(m = 'not_authenticated', 'sin sesión: not_authenticated (' || coalesce(m,'sin error') || ')');
  m := t.err('authenticated', null, $q$select t.save('[]'::jsonb)$q$);
  perform t.ok(m = 'session_changed', 'sin sesión: save rechazado');
end $$;

-- ===== Guardar, leer y aislamiento entre usuarios =====
do $$ declare A text := '00000000-0000-4000-8000-00000000000a'; B text := '00000000-0000-4000-8000-00000000000b';
 r jsonb; m text; n int;
begin
  perform t.as_user(A);
  r := t.save('[
     {"season":"infinite-s1","spirit":"fantasma","variant":"base","owned":true,"mastered":false,"base_rev":0},
     {"season":"infinite-s1","spirit":"fantasma","variant":"oro","owned":false,"mastered":true,"base_rev":0}]'::jsonb, 'disp-a1');
  reset role;
  perform t.ok(jsonb_array_length(r->'applied') = 2 and jsonb_array_length(r->'conflicts') = 0, 'Ana guarda 2 filas nuevas');
  perform t.ok((select owned from public.spirit_collection_items where user_id = A::uuid and variant_id = 'oro'), 'dominado implica conseguido (servidor)');
  perform t.ok((select bool_and(rev = 1) from public.spirit_collection_items where user_id = A::uuid), 'rev inicial = 1');

  perform t.as_user(A); r := public.spirit_collection_get(); reset role;
  perform t.ok(jsonb_array_length(r->'rows') = 2, 'Ana lee sus 2 filas');

  perform t.as_user(B); r := public.spirit_collection_get(); reset role;
  perform t.ok(jsonb_array_length(r->'rows') = 0, 'Beto NO ve nada de Ana (RPC)');
  perform t.as_user(B); select count(*) into n from public.spirit_collection_items; reset role;
  perform t.ok(n = 0, 'Beto NO ve nada de Ana (SELECT con RLS)');
  perform t.as_user(A); select count(*) into n from public.spirit_collection_items; reset role;
  perform t.ok(n = 2, 'Ana ve solo sus filas por SELECT');

  m := t.err('authenticated', B, $q$insert into public.spirit_collection_items (user_id, season_id, spirit_id, variant_id) values ('00000000-0000-4000-8000-00000000000b','s','e','v')$q$);
  perform t.ok(m like 'permission denied%', 'INSERT directo denegado');
  m := t.err('authenticated', B, $q$update public.spirit_collection_items set owned = true$q$);
  perform t.ok(m like 'permission denied%', 'UPDATE directo denegado');
  m := t.err('authenticated', B, $q$delete from public.spirit_collection_items$q$);
  perform t.ok(m like 'permission denied%', 'DELETE directo denegado');
  m := t.err('authenticated', B, $q$select * from public.spirit_collection_log$q$);
  perform t.ok(m like 'permission denied%', 'registro ilegible para clientes');

  -- Beto guarda la MISMA clave: es su propia fila; la de Ana no cambia.
  perform t.as_user(B);
  r := t.save('[{"season":"infinite-s1","spirit":"fantasma","variant":"base","owned":false,"mastered":false,"base_rev":0}]'::jsonb, 'disp-b1');
  reset role;
  perform t.ok(jsonb_array_length(r->'applied') = 1, 'Beto crea su propia fila con la misma clave');
  perform t.ok((select owned from public.spirit_collection_items where user_id = A::uuid and variant_id = 'base'), 'la fila de Ana no cambió');
  -- Un user_id extra en el elemento se ignora. El usuario se deriva del JWT.
  perform t.as_user(B);
  r := t.save(('[{"season":"infinite-s1","spirit":"otro","variant":"base","owned":true,"mastered":false,"base_rev":0,"user_id":"' || A || '"}]')::jsonb);
  reset role;
  perform t.ok((select count(*) from public.spirit_collection_items where user_id = A::uuid) = 2, 'user_id enviado por el cliente se ignora');
  perform t.ok((select count(*) from public.spirit_collection_items where user_id = B::uuid and spirit_id = 'otro') = 1, 'la fila se crea siempre con auth.uid()');
end $$;

-- ===== Varios dispositivos: conflictos, reintentos y base_rev =====
do $$ declare A text := '00000000-0000-4000-8000-00000000000a'; r jsonb; rev1 int; rev2 int;
begin
  perform t.as_user(A);
  -- dispositivo 1 y 2 cargan la fila (rev 1)
  r := public.spirit_collection_get();
  rev1 := (select (x->>'rev')::int from jsonb_array_elements(r->'rows') x where x->>'variant' = 'base');
  perform t.ok(rev1 = 1, 'ambos dispositivos ven rev 1');
  -- dispositivo 2 quita «conseguido»
  r := t.save('[{"season":"infinite-s1","spirit":"fantasma","variant":"base","owned":false,"mastered":false,"base_rev":1}]'::jsonb, 'disp-a2');
  perform t.ok((r->'applied'->0->>'rev')::int = 2, 'dispositivo 2 aplica y sube a rev 2');
  -- dispositivo 1 (aún con rev 1) intenta marcar dominado: conflicto, NO sobrescribe
  r := t.save('[{"season":"infinite-s1","spirit":"fantasma","variant":"base","owned":true,"mastered":true,"base_rev":1}]'::jsonb, 'disp-a1');
  perform t.ok(jsonb_array_length(r->'conflicts') = 1 and jsonb_array_length(r->'applied') = 0, 'dispositivo 1: conflicto, no aplica');
  perform t.ok((r->'conflicts'->0->>'owned')::boolean = false and (r->'conflicts'->0->>'rev')::int = 2, 'el conflicto devuelve el valor del servidor');
  reset role;
  perform t.ok(not (select owned from public.spirit_collection_items where user_id = A::uuid and variant_id = 'base'), 'el servidor conserva el cambio del dispositivo 2');
  -- tras rebasar (base_rev 2) se aplica
  perform t.as_user(A);
  r := t.save('[{"season":"infinite-s1","spirit":"fantasma","variant":"base","owned":true,"mastered":true,"base_rev":2}]'::jsonb, 'disp-a1');
  perform t.ok((r->'applied'->0->>'rev')::int = 3 and jsonb_array_length(r->'conflicts') = 0, 'con la base actualizada se aplica (rev 3)');
  -- reintento idéntico tras un corte de red: éxito sin subir rev
  r := t.save('[{"season":"infinite-s1","spirit":"fantasma","variant":"base","owned":true,"mastered":true,"base_rev":2}]'::jsonb, 'disp-a1');
  perform t.ok((r->'applied'->0->>'rev')::int = 3 and jsonb_array_length(r->'conflicts') = 0, 'reintento idempotente: sigue rev 3');
  -- cambios en filas distintas desde dos dispositivos NO chocan
  r := t.save('[{"season":"infinite-s1","spirit":"fantasma","variant":"oro","owned":true,"mastered":false,"base_rev":1}]'::jsonb, 'disp-a2');
  perform t.ok(jsonb_array_length(r->'applied') = 1, 'filas distintas no entran en conflicto');
  -- fila que el cliente creía existente pero no existe: conflicto
  r := t.save('[{"season":"infinite-s1","spirit":"nueva","variant":"base","owned":true,"mastered":false,"base_rev":4}]'::jsonb);
  perform t.ok(jsonb_array_length(r->'conflicts') = 1, 'base_rev>0 sobre fila inexistente: conflicto');
  -- base_rev 0 sobre fila existente con otro valor: conflicto
  r := t.save('[{"season":"infinite-s1","spirit":"fantasma","variant":"base","owned":false,"mastered":false,"base_rev":0}]'::jsonb);
  perform t.ok(jsonb_array_length(r->'conflicts') = 1, 'base_rev 0 sobre fila existente: conflicto');
  reset role;
end $$;

-- ===== Conservación: desmarcar no borra, catálogo cambiado no borra =====
do $$ declare A text := '00000000-0000-4000-8000-00000000000a'; r jsonb; n_before int; n_after int; rv int;
begin
  perform t.as_user(A);
  r := t.save('[{"season":"infinite-s1","spirit":"fantasma","variant":"base","owned":false,"mastered":false,"base_rev":3}]'::jsonb);
  reset role;
  perform t.ok((select count(*) from public.spirit_collection_items where user_id = A::uuid and variant_id = 'base' and owned = false and mastered = false and rev = 4) = 1, 'desmarcar conserva la fila (rev 4)');
  select count(*) into n_before from public.spirit_collection_items where user_id = A::uuid;
  -- Un guardado que solo habla de OTROS elementos (el catálogo cambió y el cliente no conoce los antiguos) no toca las filas huérfanas.
  perform t.as_user(A);
  r := t.save('[{"season":"infinite-s2","spirit":"nuevo","variant":"base","owned":true,"mastered":false,"base_rev":0}]'::jsonb);
  reset role;
  select count(*) into n_after from public.spirit_collection_items where user_id = A::uuid;
  perform t.ok(n_after = n_before + 1, 'un guardado nunca borra filas existentes (huérfanas conservadas)');
  perform t.as_user(A); r := t.save('[]'::jsonb); reset role;
  perform t.ok(jsonb_array_length(r->'applied') = 0, 'guardar sin cambios no hace nada');
  select count(*) into n_after from public.spirit_collection_items where user_id = A::uuid;
  perform t.ok(n_after = n_before + 1, 'guardar [] no borra nada');
  -- Registro de cambios
  perform t.ok((select count(*) from public.spirit_collection_log where user_id = A::uuid) >= 5, 'el registro anota los cambios');
  perform t.ok((select count(*) from public.spirit_collection_log where user_id = A::uuid and old_owned is true and new_owned is false) >= 1, 'el registro guarda el valor anterior (recuperable)');
end $$;

-- ===== Validación de entradas =====
do $$ declare A text := '00000000-0000-4000-8000-00000000000a'; m text; many jsonb; base text;
begin
  base := '"season":"s","spirit":"e","variant":"v","owned":true,"mastered":false,"base_rev":0';
  m := t.err('authenticated', A, $q$select t.save('{"a":1}'::jsonb)$q$); perform t.ok(m = 'invalid_changes', 'no-arreglo rechazado');
  m := t.err('authenticated', A, $q$select t.save(null)$q$); perform t.ok(m = 'invalid_changes', 'null rechazado');
  m := t.err('authenticated', A, format($q$select t.save('[{%s,"season":"../x"}]'::jsonb)$q$, replace(base, '"season":"s",', '')) ); perform t.ok(m = 'invalid_id', 'id con ../ rechazado (' || coalesce(m,'sin error') || ')');
  m := t.err('authenticated', A, $q$select t.save('[{"season":"s","spirit":"e e","variant":"v","owned":true,"mastered":false,"base_rev":0}]'::jsonb)$q$); perform t.ok(m = 'invalid_id', 'id con espacio rechazado');
  m := t.err('authenticated', A, $q$select t.save('[{"season":"s","spirit":"e'';drop table x;--","variant":"v","owned":true,"mastered":false,"base_rev":0}]'::jsonb)$q$); perform t.ok(m = 'invalid_id', 'intento de inyección rechazado');
  m := t.err('authenticated', A, format($q$select t.save('[{"season":"%s","spirit":"e","variant":"v","owned":true,"mastered":false,"base_rev":0}]'::jsonb)$q$, repeat('a', 65))); perform t.ok(m = 'invalid_id', 'id de 65 caracteres rechazado');
  m := t.err('authenticated', A, $q$select t.save('[{"season":"s","spirit":"e","variant":"v","owned":"si","mastered":false,"base_rev":0}]'::jsonb)$q$); perform t.ok(m = 'invalid_change', 'owned no booleano rechazado');
  m := t.err('authenticated', A, $q$select t.save('[{"season":"s","spirit":"e","variant":"v","owned":true,"mastered":false}]'::jsonb)$q$); perform t.ok(m = 'invalid_change', 'falta base_rev rechazado');
  m := t.err('authenticated', A, $q$select t.save('[{"season":"s","spirit":"e","variant":"v","owned":true,"mastered":false,"base_rev":-1}]'::jsonb)$q$); perform t.ok(m = 'invalid_change', 'base_rev negativo rechazado');
  m := t.err('authenticated', A, $q$select t.save('[{"season":"s","spirit":"e","variant":"v","owned":true,"mastered":false,"base_rev":1.5}]'::jsonb)$q$); perform t.ok(m = 'invalid_change', 'base_rev decimal rechazado');
  m := t.err('authenticated', A, $q$select t.save('["texto"]'::jsonb)$q$); perform t.ok(m = 'invalid_change', 'elemento no objeto rechazado');
  m := t.err('authenticated', A, $q$select t.save('[]'::jsonb, 'dispositivo con espacios')$q$); perform t.ok(m = 'invalid_device', 'device_id inválido rechazado');
  select jsonb_agg(jsonb_build_object('season','s','spirit','e'||g,'variant','v','owned',true,'mastered',false,'base_rev',0)) into many from generate_series(1, 501) g;
  m := t.err('authenticated', A, format($q$select t.save(%L::jsonb)$q$, many::text)); perform t.ok(m = 'too_many_changes', 'más de 500 cambios rechazado');
  -- check constraints a nivel de tabla (como propietario, saltando las RPC)
  begin insert into public.spirit_collection_items (user_id, season_id, spirit_id, variant_id, owned, mastered) values ('00000000-0000-4000-8000-00000000000a','z','z','z',false,true); perform t.ok(false, 'CHECK dominado⇒conseguido');
  exception when check_violation then perform t.ok(true, 'CHECK: dominado sin conseguido imposible en la tabla'); end;
  begin insert into public.spirit_collection_items (user_id, season_id, spirit_id, variant_id) values ('00000000-0000-4000-8000-0000000000ff','z','z','z'); perform t.ok(false, 'FK a auth.users');
  exception when foreign_key_violation then perform t.ok(true, 'FK: no hay filas de usuarios inexistentes'); end;
end $$;

-- ===== Límite por usuario =====
do $$ declare B text := '00000000-0000-4000-8000-00000000000b'; m text;
begin
  insert into public.spirit_collection_items (user_id, season_id, spirit_id, variant_id)
    select B::uuid, 'lim', 'e' || g, 'v' from generate_series(1, 5000) g on conflict do nothing;
  m := t.err('authenticated', B, $q$select t.save('[{"season":"lim2","spirit":"x","variant":"v","owned":true,"mastered":false,"base_rev":0}]'::jsonb)$q$);
  perform t.ok(m = 'collection_limit', 'límite de filas por usuario (' || coalesce(m,'sin error') || ')');
  delete from public.spirit_collection_items where user_id = B::uuid and season_id = 'lim';
end $$;

-- ===== Cierre de sesión y borrado de cuenta =====
do $$ declare A text := '00000000-0000-4000-8000-00000000000a'; r jsonb; n int;
begin
  -- «Cerrar sesión» no toca el servidor: sin sesión no se puede leer, pero los datos siguen; al volver a entrar reaparecen.
  perform t.ok((select count(*) from public.spirit_collection_items where user_id = A::uuid) > 0, 'los datos siguen en el servidor sin sesión');
  perform t.as_user(A); r := public.spirit_collection_get(); reset role;
  perform t.ok(jsonb_array_length(r->'rows') > 0, 'al volver a iniciar sesión la colección reaparece');
  -- Borrar la cuenta borra sus datos (privacidad), solo los suyos.
  select count(*) into n from public.spirit_collection_items where user_id <> A::uuid;
  delete from auth.users where id = A::uuid;
  perform t.ok((select count(*) from public.spirit_collection_items where user_id = A::uuid) = 0, 'borrar la cuenta borra sus filas');
  perform t.ok((select count(*) from public.spirit_collection_log where user_id = A::uuid) = 0, 'borrar la cuenta borra su registro');
  perform t.ok((select count(*) from public.spirit_collection_items where user_id <> A::uuid) = n, 'los datos de otros usuarios no cambian');
end $$;

select count(*) || ' pruebas SQL OK' as resultado from t.results;

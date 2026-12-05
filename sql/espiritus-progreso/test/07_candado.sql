-- Pruebas de la migración 006 (candado de acceso, modos OWNER y PUBLIC). Tras 001 + 004 + 005 + 006, los asistentes de 01_tests.sql y 06_members.sql.
-- Un usuario normal (Dani, …0d) autenticado y con sesión real NO puede usar ninguna RPC de Espíritus aunque conozca su nombre.
insert into auth.users (id, email) values ('00000000-0000-4000-8000-00000000000d', 'test_dani@example.invalid');
insert into auth.sessions (id, user_id) values ('00000000-0000-4000-8000-00000000000d', '00000000-0000-4000-8000-00000000000d');
insert into public.profiles values ('00000000-0000-4000-8000-00000000000d', 'TEST_Dani', null);
-- Eli (…0e) es OWNER sintética para comprobar que el candado no estorba a quien sí tiene acceso.
insert into auth.users (id, email) values ('00000000-0000-4000-8000-00000000000e', 'test_eli@example.invalid');
insert into auth.sessions (id, user_id) values ('00000000-0000-4000-8000-00000000000e', '00000000-0000-4000-8000-00000000000e');
insert into geoarmy_owner_private.owner_account values ('00000000-0000-4000-8000-00000000000e');

do $$ declare A text := '00000000-0000-4000-8000-00000000000a'; E text := '00000000-0000-4000-8000-00000000000e'; D text := '00000000-0000-4000-8000-00000000000d';
 m text; calls text[]; c text; r jsonb;
begin
  calls := array[
    'select public.spirit_collection_get()',
    format($q$select public.spirit_collection_save('[{"season":"infinite-s1","spirit":"fin","variant":"infinito","owned":true,"mastered":false,"base_rev":0}]'::jsonb, %L::uuid, %L::uuid, null)$q$, D, D),
    'select public.spirit_wishlist_sharing_get()',
    format('select public.spirit_wishlist_sharing_set(true, %L::uuid, %L::uuid)', D, D),
    'select public.spirit_wishlist_members()',
    format('select public.spirit_wishlist_member_get(%L::uuid)', A),
    -- rutas internas por si alguien lograra invocarlas con una conexión directa: también llevan candado
    'select spirit_collection_private.get()',
    'select spirit_collection_private.sharing_get()',
    format($q$select spirit_collection_private.save('[]'::jsonb, %L::uuid, %L::uuid, null)$q$, D, D),
    format('select spirit_collection_private.sharing_set(true, %L::uuid, %L::uuid)', D, D),
    'select spirit_collection_private.members_list()',
    format('select spirit_collection_private.member_get(%L::uuid)', A)];
  foreach c in array calls loop
    m := t.err('authenticated', D, c);
    perform t.ok(m = 'forbidden', 'usuario normal bloqueado: ' || left(c, 60) || ' → ' || coalesce(m, 'SIN ERROR'));
  end loop;
  -- los núcleos y el candado no son invocables por ningún cliente
  foreach c in array array['select spirit_collection_private.get_core()', 'select spirit_collection_private.sharing_get_core()',
    format($q$select spirit_collection_private.save_core('[]'::jsonb, %L::uuid, %L::uuid, null)$q$, D, D),
    format('select spirit_collection_private.sharing_set_core(true, %L::uuid, %L::uuid)', D, D),
    'select spirit_collection_private.members_list_core()', format('select spirit_collection_private.member_get_core(%L::uuid)', A),
    'select spirit_collection_private.assert_owner()'] loop
    m := t.err('authenticated', D, c);
    perform t.ok(m like 'permission denied%', 'núcleo no invocable por clientes: ' || left(c, 50) || ' → ' || coalesce(m, 'SIN ERROR'));
  end loop;
  -- anon y service_role tampoco
  foreach c in array array['select public.spirit_collection_get()', 'select public.spirit_wishlist_members()', 'select spirit_collection_private.get()'] loop
    m := t.err('anon', null, c); perform t.ok(m like 'permission denied%', 'anon sin acceso: ' || c);
    m := t.err('service_role', null, c); perform t.ok(m like 'permission denied%', 'service_role sin acceso: ' || c);
  end loop;
  -- ni siquiera la sesión de un usuario normal escribe filas ni consentimiento por las tablas
  perform t.as_user(D);
  m := t.err('authenticated', D, $q$insert into public.spirit_collection_items (user_id, season_id, spirit_id, variant_id) values ('00000000-0000-4000-8000-00000000000d','infinite-s1','fin','infinito')$q$);
  perform t.ok(m like 'permission denied%', 'sin escritura directa en la tabla de progreso: ' || coalesce(m, 'SIN ERROR'));
  m := t.err('authenticated', D, $q$insert into public.spirit_wishlist_sharing (user_id, enabled) values ('00000000-0000-4000-8000-00000000000d', true)$q$);
  perform t.ok(m like 'permission denied%', 'sin escritura directa del consentimiento: ' || coalesce(m, 'SIN ERROR'));
  reset role;
  perform t.ok(not exists (select 1 from public.spirit_collection_items where user_id = D::uuid)
    and not exists (select 1 from public.spirit_wishlist_sharing where user_id = D::uuid), 'el usuario normal no dejó rastro');
  -- el OWNER conserva todo
  perform t.as_user(E);
  r := public.spirit_collection_get(); perform t.ok(r ? 'rows', 'OWNER: lectura funciona');
  r := public.spirit_wishlist_sharing_get(); perform t.ok(r ? 'enabled', 'OWNER: consentimiento funciona');
  r := public.spirit_collection_save('[{"season":"infinite-s1","spirit":"fin","variant":"infinito","owned":true,"mastered":false,"base_rev":0}]'::jsonb, E::uuid, E::uuid, null);
  perform t.ok(jsonb_array_length(r -> 'applied') = 1, 'OWNER: guardado funciona (envoltura → candado → núcleo)');
  reset role;
end $$;

-- ===== Modo PUBLIC =====
insert into auth.users (id, email) values ('00000000-0000-4000-8000-000000000010', 'test_gabi@example.invalid');
insert into auth.sessions (id, user_id) values ('00000000-0000-4000-8000-000000000010', '00000000-0000-4000-8000-000000000010');
insert into public.profiles values ('00000000-0000-4000-8000-000000000010', 'TEST_Gabi', null);
insert into auth.users (id, email) values ('00000000-0000-4000-8000-00000000000f', 'test_fran_sin_perfil@example.invalid');
insert into auth.sessions (id, user_id) values ('00000000-0000-4000-8000-00000000000f', '00000000-0000-4000-8000-00000000000f');
do $$ declare A text := '00000000-0000-4000-8000-000000000010'; E text := '00000000-0000-4000-8000-00000000000e'; D text := '00000000-0000-4000-8000-00000000000d'; F text := '00000000-0000-4000-8000-00000000000f';
 m text; r jsonb; n int;
begin
  -- el modo inicial es owner y el estado de acceso lo refleja
  perform t.as_user(D); r := public.spirit_access_v1(); reset role;
  perform t.ok((r ->> 'allowed') = 'false' and (r ->> 'role') = 'none' and not (r ? 'mode'), 'modo inicial owner: miembro sin acceso y sin ver el modo');
  perform t.as_user(E); r := public.spirit_access_v1(); reset role;
  perform t.ok((r ->> 'allowed') = 'true' and (r ->> 'role') = 'owner' and (r ->> 'mode') = 'owner', 'OWNER ve su rol y el modo owner');
  -- un miembro NO puede cambiar el modo; ni siquiera conociendo el nombre
  m := t.err('authenticated', D, $q$select public.spirit_access_set_v1('public')$q$); perform t.ok(m = 'forbidden', 'miembro no cambia el modo: ' || coalesce(m, 'SIN ERROR'));
  m := t.err('authenticated', D, $q$select spirit_collection_private.access_set('public')$q$); perform t.ok(m = 'forbidden', 'ruta interna access_set tampoco: ' || coalesce(m, 'SIN ERROR'));
  m := t.err('anon', null, $q$select public.spirit_access_set_v1('public')$q$); perform t.ok(m like 'permission denied%', 'anon no cambia el modo');
  m := t.err('service_role', null, $q$select public.spirit_access_set_v1('public')$q$); perform t.ok(m like 'permission denied%', 'service_role no cambia el modo');
  m := t.err('anon', null, $q$select public.spirit_access_v1()$q$); perform t.ok(m like 'permission denied%', 'anon no consulta el acceso');
  m := t.err('authenticated', D, $q$select spirit_collection_private.access_role()$q$); perform t.ok(m like 'permission denied%', 'access_role no invocable por clientes');
  m := t.err('authenticated', D, $q$select spirit_collection_private.assert_access()$q$); perform t.ok(m like 'permission denied%', 'assert_access no invocable por clientes');
  m := t.err('authenticated', D, $q$select * from spirit_collection_private.access_config$q$); perform t.ok(m like 'permission denied%', 'la configuración no se lee directamente: ' || coalesce(m, 'SIN ERROR'));
  m := t.err('authenticated', D, $q$update spirit_collection_private.access_config set mode = 'public'$q$); perform t.ok(m like 'permission denied%', 'la configuración no se escribe directamente');
  -- el OWNER valida el valor y cambia el modo
  m := t.err('authenticated', E, $q$select public.spirit_access_set_v1('todos')$q$); perform t.ok(m = 'invalid_mode', 'valor de modo inválido rechazado: ' || coalesce(m, 'SIN ERROR'));
  m := t.err('authenticated', E, $q$select public.spirit_access_set_v1(null)$q$); perform t.ok(m = 'invalid_mode', 'modo nulo rechazado');
  perform t.as_user(E); r := public.spirit_access_set_v1('public'); reset role;
  perform t.ok((r ->> 'mode') = 'public', 'OWNER abre el modo public');
  -- PUBLIC: un miembro gestiona lo suyo
  perform t.as_user(D); r := public.spirit_access_v1(); reset role;
  perform t.ok((r ->> 'allowed') = 'true' and (r ->> 'role') = 'member' and not (r ? 'mode'), 'PUBLIC: el miembro tiene acceso y no ve el modo');
  perform t.as_user(D);
  r := public.spirit_collection_get(); perform t.ok(r ? 'rows', 'PUBLIC: el miembro lee su colección');
  r := public.spirit_collection_save('[{"season":"infinite-s1","spirit":"fin","variant":"infinito","owned":true,"mastered":false,"base_rev":0}]'::jsonb, D::uuid, D::uuid, null);
  perform t.ok(jsonb_array_length(r -> 'applied') = 1, 'PUBLIC: el miembro guarda su progreso');
  r := public.spirit_wishlist_sharing_get(); perform t.ok((r ->> 'enabled') = 'false', 'PUBLIC: el consentimiento está desactivado por defecto');
  reset role;
  -- aislamiento: Dani no ve ni toca lo de otros; otros no ven lo de Dani
  perform t.as_user(D);
  perform t.ok(not exists (select 1 from jsonb_array_elements(public.spirit_collection_get() -> 'rows') x where x ->> 'spirit' is null), 'PUBLIC: filas propias bien formadas');
  m := t.err('authenticated', D, format($q$select public.spirit_collection_save('[]'::jsonb, %L::uuid, %L::uuid, null)$q$, A, D));
  perform t.ok(m is not null, 'PUBLIC: no se puede guardar en nombre de otro usuario: ' || coalesce(m, 'SIN ERROR'));
  r := public.spirit_wishlist_member_get(A::uuid);
  perform t.ok(r ->> 'code' = 'not_available', 'PUBLIC: lista de otro miembro sin consentimiento → no disponible');
  reset role;
  select count(*) into n from public.spirit_collection_items where user_id = D::uuid; perform t.ok(n = 1, 'PUBLIC: una fila del miembro');
  perform t.as_user(A);
  perform t.ok(jsonb_array_length(public.spirit_collection_get() -> 'rows') = 0, 'PUBLIC: otra cuenta no ve por la RPC el progreso de Dani');
  perform t.ok((select count(*) from public.spirit_collection_items where user_id <> A::uuid) = 0, 'PUBLIC: RLS de lectura directa no muestra filas ajenas');
  reset role;
  -- una cuenta autenticada SIN perfil de miembro sigue bloqueada
  m := t.err('authenticated', F, 'select public.spirit_collection_get()'); perform t.ok(m = 'forbidden', 'PUBLIC: sin perfil de miembro → forbidden: ' || coalesce(m, 'SIN ERROR'));
  m := t.err('authenticated', F, 'select public.spirit_wishlist_members()'); perform t.ok(m = 'forbidden', 'PUBLIC: sin perfil no lista miembros');
  -- límite de guardados por minuto sigue vigente (30/min)
  n := 0;
  for i in 1..40 loop
    perform t.as_user(D);
    r := public.spirit_collection_save('[]'::jsonb, D::uuid, D::uuid, null);
    reset role;
    if r ->> 'code' = 'rate_limited' then n := i; exit; end if;
  end loop;
  perform t.ok(n between 20 and 36, 'PUBLIC: límite de guardados por minuto activo (corte en la llamada ' || n || ')');
  -- consentimiento voluntario: solo lo activa el propio miembro; entonces su lista de deseos es visible
  perform t.as_user(D);
  r := public.spirit_wishlist_sharing_set(true, D::uuid, D::uuid); reset role;
  perform t.ok((r ->> 'enabled') = 'true', 'PUBLIC: el miembro activa su propio consentimiento');
  perform t.as_user(A); r := public.spirit_wishlist_members(); reset role;
  perform t.ok(jsonb_array_length(r -> 'members') >= 1, 'PUBLIC: otro miembro ve la lista de quien consintió');
  perform t.as_user(D);
  r := public.spirit_wishlist_sharing_set(false, D::uuid, D::uuid); reset role;
  perform t.ok((r ->> 'enabled') = 'false', 'PUBLIC: el miembro retira su consentimiento');
  -- vuelta a owner: cierre inmediato
  perform t.as_user(E); r := public.spirit_access_set_v1('owner'); reset role;
  m := t.err('authenticated', D, 'select public.spirit_collection_get()'); perform t.ok(m = 'forbidden', 'vuelta a owner: el miembro vuelve a quedar bloqueado');
  m := t.err('authenticated', D, 'select public.spirit_wishlist_members()'); perform t.ok(m = 'forbidden', 'vuelta a owner: listas de miembros bloqueadas');
  perform t.as_user(E); r := public.spirit_collection_get(); reset role; perform t.ok(r ? 'rows', 'vuelta a owner: el OWNER conserva el acceso');
end $$;
select 'PRUEBAS 006 OK: ' || count(*) from t.results;

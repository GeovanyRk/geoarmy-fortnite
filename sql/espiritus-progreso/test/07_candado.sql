-- Pruebas de la migración 006 (candado OWNER). Tras 001 + 004 + 005 + 006, los asistentes de 01_tests.sql y 06_members.sql.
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
select 'PRUEBAS 006 OK: ' || count(*) from t.results;

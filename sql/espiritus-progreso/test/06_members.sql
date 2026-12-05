-- Pruebas de la migración 005 (consulta voluntaria de listas de deseos). Tras 001 + 004 + 005 y los asistentes de 01_tests.sql.
-- Usuarios SINTÉTICOS: Ana (…0a), Beto (…0b), Cleo (…0c).
insert into spirit_collection_private.catalog values ('infinite-s1','fin','infinito'), ('infinite-s1','nox','infinito'), ('infinite-s1','cammo','infinito');
create table if not exists public.profiles (id uuid primary key, display_name text, avatar_url text);
insert into auth.users (id, email) values ('00000000-0000-4000-8000-00000000000c', 'test_cleo@example.invalid');
insert into auth.sessions (id, user_id) values ('00000000-0000-4000-8000-00000000000c', '00000000-0000-4000-8000-00000000000c');
insert into public.profiles values
  ('00000000-0000-4000-8000-00000000000a', 'TEST_Ana', null), ('00000000-0000-4000-8000-00000000000b', 'TEST_Beto', null),
  ('00000000-0000-4000-8000-00000000000c', '', null);

do $$ declare A text := '00000000-0000-4000-8000-00000000000a'; B text := '00000000-0000-4000-8000-00000000000b'; C text := '00000000-0000-4000-8000-00000000000c';
 r jsonb; m text; n int;
begin
  -- estructura y permisos
  perform t.ok(has_function_privilege('authenticated', 'public.spirit_wishlist_members()', 'execute')
    and not has_function_privilege('anon', 'public.spirit_wishlist_members()', 'execute')
    and not has_function_privilege('anon', 'public.spirit_wishlist_member_get(uuid)', 'execute')
    and not has_function_privilege('anon', 'public.spirit_wishlist_sharing_set(boolean,uuid,uuid)', 'execute')
    and not has_function_privilege('anon', 'public.spirit_wishlist_sharing_get()', 'execute'), 'solo authenticated ejecuta las RPC de miembros');
  perform t.ok(not has_function_privilege('authenticated', 'spirit_collection_private.take_read_slot(uuid)', 'execute'), 'la cuota no es invocable por clientes');
  perform t.ok(not has_table_privilege('authenticated', 'public.spirit_wishlist_sharing', 'insert') and not has_table_privilege('authenticated', 'public.spirit_wishlist_sharing', 'update')
    and not has_table_privilege('anon', 'public.spirit_wishlist_sharing', 'select'), 'el consentimiento solo se escribe por RPC');
  perform t.ok(not exists (select 1 from pg_publication_tables where tablename in ('spirit_wishlist_sharing','spirit_collection_items')), 'Realtime desactivado');

  -- Ana guarda un deseo (fin), un conseguido (nox) y un dominado (cammo); Beto guarda un deseo propio
  perform t.as_user(A);
  perform t.save('[{"season":"infinite-s1","spirit":"fin","variant":"infinito","owned":false,"mastered":false,"wished":true,"base_rev":0},
                   {"season":"infinite-s1","spirit":"nox","variant":"infinito","owned":true,"mastered":false,"base_rev":0},
                   {"season":"infinite-s1","spirit":"cammo","variant":"infinito","owned":true,"mastered":true,"base_rev":0}]'::jsonb, 'disp-a');
  perform t.as_user(B);
  perform t.save('[{"season":"infinite-s1","spirit":"nox","variant":"infinito","owned":false,"mastered":false,"wished":true,"base_rev":0}]'::jsonb, 'disp-b');

  -- por defecto nadie comparte
  r := public.spirit_wishlist_sharing_get();
  perform t.ok((r->>'enabled')::boolean = false, 'por defecto el consentimiento está desactivado');
  r := public.spirit_wishlist_members();
  perform t.ok(jsonb_array_length(r->'members') = 0, 'sin consentimiento nadie aparece en la lista');
  r := public.spirit_wishlist_member_get(A::uuid);
  perform t.ok(r ->> 'code' = 'not_available' and not (r ? 'rows'), 'sin consentimiento: no disponible');

  -- Ana activa compartir (precondición de cuenta y sesión)
  perform t.as_user(A);
  m := t.err('authenticated', A, format($q$select public.spirit_wishlist_sharing_set(true, %L::uuid, %L::uuid)$q$, B, A));
  perform t.ok(m = 'session_changed', 'otra cuenta esperada ⇒ session_changed');
  m := t.err('authenticated', A, format($q$select public.spirit_wishlist_sharing_set(true, %L::uuid, %L::uuid)$q$, A, B));
  perform t.ok(m = 'session_changed', 'otra sesión esperada ⇒ session_changed');
  m := t.err('authenticated', A, format($q$select public.spirit_wishlist_sharing_set(null, %L::uuid, %L::uuid)$q$, A, A));
  perform t.ok(m = 'invalid_request', 'valor nulo rechazado');
  m := t.err('anon', null, format($q$select public.spirit_wishlist_sharing_set(true, %L::uuid, %L::uuid)$q$, A, A));
  perform t.ok(m like 'permission denied%', 'anon no puede activar');
  perform t.as_user(A);
  r := public.spirit_wishlist_sharing_set(true, A::uuid, A::uuid);
  perform t.ok((r->>'enabled')::boolean, 'Ana activa compartir');
  perform t.ok((public.spirit_wishlist_sharing_get()->>'enabled')::boolean, 'el estado propio refleja el consentimiento');

  -- Beto ve solo lo permitido
  perform t.as_user(B);
  r := public.spirit_wishlist_members();
  perform t.ok(jsonb_array_length(r->'members') = 1 and r->'members'->0->>'name' = 'TEST_Ana' and (r->'members'->0->>'wished')::int = 1, 'la lista cuenta solo deseos vigentes (no conseguidos)');
  perform t.ok(not ((r->'members'->0) ? 'owned') and not ((r->'members'->0) ? 'mastered'), 'la lista no expone conseguidos ni dominados');
  r := public.spirit_wishlist_member_get(A::uuid);
  perform t.ok(jsonb_array_length(r->'rows') = 1 and r->'rows'->0 = '{"season":"infinite-s1","spirit":"fin","variant":"infinito"}'::jsonb, 'solo se devuelve el deseo (sin owned, rev ni dispositivo)');
  perform t.ok(not (r ? 'server_time') and not ((r->'rows'->0) ? 'owned'), 'sin campos privados');
  -- Beto no está en su propia lista y no puede consultarse a sí mismo por esta vía
  perform t.as_user(B);
  r := public.spirit_wishlist_member_get(B::uuid);
  perform t.ok(r ->> 'code' = 'not_available', 'consulta de uno mismo ⇒ no disponible (usa spirit_collection_get)');
  -- Cleo sin nombre público y sin consentimiento; un miembro inexistente da la MISMA respuesta
  r := public.spirit_wishlist_member_get('00000000-0000-4000-8000-0000000000ff'::uuid);
  perform t.ok(r = jsonb_build_object('code','not_available','message','not_available'), 'inexistente = no comparte (misma respuesta)');
  m := t.err('authenticated', B, $q$select public.spirit_wishlist_member_get(null)$q$);
  perform t.ok(m = 'invalid_request', 'miembro nulo rechazado');
  m := t.err('anon', null, format($q$select public.spirit_wishlist_member_get(%L::uuid)$q$, A));
  perform t.ok(m like 'permission denied%', 'anon no consulta');
  -- la colección de Ana sigue siendo privada (RLS)
  perform t.as_user(B);
  select count(*) into n from public.spirit_collection_items where user_id = A::uuid;
  perform t.ok(n = 0, 'Beto sigue sin poder leer las filas de Ana directamente');
  select count(*) into n from public.spirit_wishlist_sharing where user_id = A::uuid;
  perform t.ok(n = 0, 'Beto no lee el consentimiento de Ana directamente');

  -- Ana consigue su deseo ⇒ sale de la lista; sin deseos vigentes deja de aparecer
  perform t.as_user(A);
  perform t.save('[{"season":"infinite-s1","spirit":"fin","variant":"infinito","owned":true,"mastered":false,"base_rev":1}]'::jsonb, 'disp-a');
  perform t.as_user(B);
  perform t.ok(jsonb_array_length(public.spirit_wishlist_members()->'members') = 0, 'sin deseos vigentes no aparece');
  perform t.ok(public.spirit_wishlist_member_get(A::uuid) ->> 'code' = 'not_available', 'sin deseos vigentes: no disponible');
  -- vuelve a desear (otro item) y luego desactiva ⇒ desaparece al instante
  perform t.as_user(A);
  perform t.save('[{"season":"infinite-s1","spirit":"nox","variant":"infinito","owned":false,"mastered":false,"wished":true,"base_rev":1}]'::jsonb, 'disp-a');
  perform t.as_user(B);
  perform t.ok(jsonb_array_length(public.spirit_wishlist_members()->'members') = 1, 'reaparece con un deseo vigente');
  perform t.as_user(A);
  r := public.spirit_wishlist_sharing_set(false, A::uuid, A::uuid);
  perform t.ok(not (r->>'enabled')::boolean, 'Ana desactiva');
  perform t.as_user(B);
  perform t.ok(jsonb_array_length(public.spirit_wishlist_members()->'members') = 0 and public.spirit_wishlist_member_get(A::uuid) ->> 'code' = 'not_available', 'desactivar oculta la lista al instante');

  -- cuenta sin nombre: se muestra «Miembro»
  perform t.as_user(C);
  perform t.save('[{"season":"infinite-s1","spirit":"cammo","variant":"infinito","owned":false,"mastered":false,"wished":true,"base_rev":0}]'::jsonb, 'disp-c');
  perform public.spirit_wishlist_sharing_set(true, C::uuid, C::uuid);
  perform t.as_user(B);
  perform t.ok(public.spirit_wishlist_members()->'members'->0->>'name' = 'Miembro', 'nombre vacío ⇒ «Miembro»');

  -- cuota de 60 lecturas por minuto
  perform t.as_user(B);
  for n in 1..70 loop
    r := public.spirit_wishlist_members();
    exit when r ? 'code';
  end loop;
  perform t.ok(r ->> 'code' = 'rate_limited' and n <= 61, 'cuota de 60 lecturas/minuto');
  reset role;

  -- borrar la cuenta elimina su consentimiento (cascada)
  delete from auth.users where id = A::uuid;
  perform t.ok(not exists (select 1 from public.spirit_wishlist_sharing where user_id = A::uuid), 'cascada al borrar la cuenta');
end $$;
select 'PRUEBAS 005 OK: ' || count(*) from t.results;

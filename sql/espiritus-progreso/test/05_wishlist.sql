-- Pruebas de la migración 004 (lista de deseos). Se ejecuta tras 001 + 004 con los asistentes de 01_tests.sql.
insert into spirit_collection_private.catalog values ('infinite-s1','fantasma','base'), ('infinite-s1','fantasma','oro'), ('infinite-s1','otro','base');

do $$ declare A text := '00000000-0000-4000-8000-00000000000a'; B text := '00000000-0000-4000-8000-00000000000b';
 r jsonb; m text; n int; row_ jsonb;
begin
  -- estructura
  perform t.ok((select count(*) = 1 from information_schema.columns where table_name = 'spirit_collection_items' and column_name = 'wished' and is_nullable = 'NO'), 'columna wished NOT NULL');
  perform t.ok((select count(*) = 2 from information_schema.columns where table_name = 'spirit_collection_log' and column_name in ('old_wished','new_wished')), 'log con old_wished/new_wished');
  perform t.ok(has_function_privilege('authenticated', 'public.spirit_collection_save(jsonb,uuid,uuid,text)', 'execute') and not has_function_privilege('anon', 'public.spirit_collection_get()', 'execute'), 'permisos intactos tras 004');
  perform t.ok(not has_table_privilege('authenticated', 'public.spirit_collection_items', 'update'), 'sin UPDATE directo tras 004');

  -- guardar un deseo (fila nueva)
  perform t.as_user(A);
  r := t.save('[{"season":"infinite-s1","spirit":"otro","variant":"base","owned":false,"mastered":false,"wished":true,"base_rev":0}]'::jsonb, 'disp-a1');
  perform t.ok((r->'applied'->0->>'wished')::boolean = true and (r->'applied'->0->>'owned')::boolean = false, 'deseo nuevo: wished=true');
  r := public.spirit_collection_get();
  perform t.ok((select (x->>'wished')::boolean from jsonb_array_elements(r->'rows') x where x->>'spirit' = 'otro'), 'get devuelve wished');

  -- conseguido ⇒ ya no está en deseos (el servidor lo impone aunque el cliente envíe wished=true)
  r := t.save('[{"season":"infinite-s1","spirit":"otro","variant":"base","owned":true,"mastered":false,"wished":true,"base_rev":1}]'::jsonb, 'disp-a1');
  perform t.ok((r->'applied'->0->>'owned')::boolean and not (r->'applied'->0->>'wished')::boolean and (r->'applied'->0->>'rev')::int = 2, 'conseguido fuerza wished=false (rev 2)');
  -- dominado nuevo con wished=true ⇒ wished=false
  r := t.save('[{"season":"infinite-s1","spirit":"fantasma","variant":"oro","owned":false,"mastered":true,"wished":true,"base_rev":0}]'::jsonb);
  perform t.ok((r->'applied'->0->>'owned')::boolean and not (r->'applied'->0->>'wished')::boolean, 'dominado nuevo con deseo ⇒ wished=false');

  -- compatibilidad: cliente antiguo (sin wished) conserva el deseo guardado
  r := t.save('[{"season":"infinite-s1","spirit":"fantasma","variant":"base","owned":false,"mastered":false,"wished":true,"base_rev":0}]'::jsonb);
  perform t.ok((r->'applied'->0->>'wished')::boolean, 'deseo en fila nueva');
  r := t.save('[{"season":"infinite-s1","spirit":"fantasma","variant":"base","owned":false,"mastered":false,"base_rev":1}]'::jsonb);
  perform t.ok(jsonb_array_length(r->'applied') = 1 and (r->'applied'->0->>'wished')::boolean and (r->'applied'->0->>'rev')::int = 1, 'sin wished en la petición: se conserva el servidor y no cambia rev');
  -- quitar deseo
  r := t.save('[{"season":"infinite-s1","spirit":"fantasma","variant":"base","owned":false,"mastered":false,"wished":false,"base_rev":1}]'::jsonb);
  perform t.ok(not (r->'applied'->0->>'wished')::boolean and (r->'applied'->0->>'rev')::int = 2, 'quitar deseo sube rev');
  -- conflicto entre dispositivos por el deseo
  r := t.save('[{"season":"infinite-s1","spirit":"fantasma","variant":"base","owned":false,"mastered":false,"wished":true,"base_rev":1}]'::jsonb);
  perform t.ok(jsonb_array_length(r->'conflicts') = 1 and not (r->'conflicts'->0->>'wished')::boolean, 'base_rev viejo en un deseo ⇒ conflicto con el valor del servidor');

  -- validación de tipo y catálogo
  m := t.err('authenticated', A, $q$select t.save('[{"season":"infinite-s1","spirit":"otro","variant":"base","owned":false,"mastered":false,"wished":"si","base_rev":2}]'::jsonb)$q$);
  perform t.ok(m = 'invalid_change', 'wished no booleano rechazado (' || coalesce(m,'sin error') || ')');
  m := t.err('authenticated', A, $q$select t.save('[{"season":"infinite-s1","spirit":"inventado","variant":"base","owned":false,"mastered":false,"wished":true,"base_rev":0}]'::jsonb)$q$);
  perform t.ok(m = 'invalid_catalog_item', 'no se pueden desear elementos fuera del catálogo permitido');
  -- constraint directo
  reset role;
  m := t.err('postgres', null, $q$update public.spirit_collection_items set wished = true where owned limit 1$q$);
  perform t.ok(m is not null, 'la base rechaza wished y owned a la vez');

  -- historial con old/new wished
  perform t.ok((select count(*) from public.spirit_collection_log where user_id = A::uuid and new_wished) >= 1, 'el historial registra new_wished');
  perform t.ok((select count(*) from public.spirit_collection_log where user_id = A::uuid and old_wished) >= 1, 'el historial registra old_wished');

  -- aislamiento
  perform t.as_user(B); r := public.spirit_collection_get(); reset role;
  perform t.ok(jsonb_array_length(r->'rows') = 0, 'Beto no ve deseos de Ana');

  -- límite de 30/min sigue activo: Ana ya hizo varios; completar hasta rate_limited
  perform t.as_user(A);
  for n in 1..40 loop
    r := public.spirit_collection_save('[]'::jsonb, A::uuid, A::uuid, null);
    exit when r ? 'code';
  end loop;
  perform t.ok(r ->> 'code' = 'rate_limited', 'el límite de 30 guardados/minuto sigue vigente tras 004');
  reset role;
end $$;
select 'PRUEBAS 004 OK: ' || count(*) from t.results;

-- Pruebas de la migración 007 (catálogo del proveedor). Tras 001 + 004 + 005 + 006 + 007 y los asistentes de 01_tests.sql, 06_members.sql y 07_candado.sql.
-- Ana (…0a) es OWNER; Dani (…0d) es miembro con perfil; Fran (…0f) NO tiene perfil.
create table t.mark08 as select count(*) as n from t.results;
insert into auth.users (id, email) values ('00000000-0000-4000-8000-00000000000f', 'test_fran@example.invalid');
insert into auth.sessions (id, user_id) values ('00000000-0000-4000-8000-00000000000f', '00000000-0000-4000-8000-00000000000f');
create function t.cat(extra jsonb default '[]') returns jsonb language sql as $$
  select jsonb_build_object('schema', 3, 'seasons', jsonb_build_array(
    jsonb_build_object('id', 'infinite-s1', 'spirits', jsonb_build_array(
      jsonb_build_object('id', 'fin', 'variants', jsonb_build_array(jsonb_build_object('variant', 'base'), jsonb_build_object('variant', 'infinito'))),
      jsonb_build_object('id', 'nox', 'variants', jsonb_build_array(jsonb_build_object('variant', 'base'), jsonb_build_object('variant', 'infinito'))),
      jsonb_build_object('id', 'cammo', 'variants', jsonb_build_array(jsonb_build_object('variant', 'infinito'))))),
    jsonb_build_object('id', 'ch7s3', 'spirits', jsonb_build_array(
      jsonb_build_object('id', 'ghostsprite', 'variants', jsonb_build_array(jsonb_build_object('variant', 'a')) || extra)))))
$$;
create function t.sha(n integer) returns text language sql as $$ select lpad(to_hex(n), 64, '0') $$;
grant usage on schema t to service_role;
grant execute on function t.cat(jsonb), t.sha(integer), t.err(text, text, text) to service_role;
do $$ declare A text := '00000000-0000-4000-8000-00000000000a'; D text := '00000000-0000-4000-8000-00000000000d'; F text := '00000000-0000-4000-8000-00000000000f';
 m text; r jsonb; c text; n integer; log1 bigint;
begin
  -- ningún cliente puede llamar a las funciones de importación: ni anon, ni usuarios, ni siquiera el OWNER (solo la clave de servicio)
  foreach c in array array['select public.spirit_catalog_import_begin_v1(900)', $q$select public.spirit_catalog_import_fail_v1(1, 'error', '{}')$q$,
    $q$select public.spirit_catalog_store_v1(1, '{}', '[]', '{}', repeat('a', 64))$q$] loop
    foreach m in array array['anon', 'authenticated'] loop
      perform t.ok(t.err(m, A, c) like 'permission denied%', 'sin permiso para ' || m || ': ' || left(c, 45));
    end loop;
  end loop;
  -- sin catálogo todavía: la lectura devuelve null para quien tiene acceso y falla cerrada para el resto
  perform t.ok(t.err('authenticated', A, 'select public.spirit_catalog_v1()') is null, 'OWNER puede leer (aún vacío)');
  perform set_config('request.jwt.claim.sub', A, true); set local role authenticated;
  perform t.ok(public.spirit_catalog_v1() is null, 'sin versiones → null');
  reset role;
  -- importación 1
  set local role service_role;
  r := public.spirit_catalog_import_begin_v1(900);
  reset role;
  perform t.ok((r ->> 'ok')::boolean and r -> 'previous' = 'null'::jsonb, 'begin: ok y sin versión previa');
  log1 := (r ->> 'log_id')::bigint;
  -- límite de frecuencia: una segunda llamada inmediata se rechaza
  set local role service_role; r := public.spirit_catalog_import_begin_v1(900); reset role;
  perform t.ok((r ->> 'ok')::boolean is false and r ->> 'reason' = 'too_soon' and (r ->> 'retry_after')::int > 0, 'límite de frecuencia hacia el proveedor');
  set local role service_role;
  r := public.spirit_catalog_store_v1(log1, t.cat(), '[{"providerVariant":"x"}]', '{"provider":"FN Api","build":"44.00","changelist":61084164,"complete":false}', t.sha(1));
  reset role;
  perform t.ok((r ->> 'changed')::boolean and (r ->> 'items')::int = 6 and (r ->> 'added')::int = 3, 'store: 6 combinaciones, 3 nuevas (las 3 de 06 ya estaban)');
  perform t.ok((select count(*) from spirit_collection_private.catalog) = 6, 'lista de escritura = catálogo');
  -- el registro cierra la importación
  perform t.ok((select status from spirit_collection_private.catalog_import_log where id = log1) = 'ok', 'registro: ok');
  -- lectura: OWNER sí; miembro solo en modo PUBLIC; sin perfil nunca; anon nunca
  perform t.ok(t.err('authenticated', D, 'select public.spirit_catalog_v1()') = 'forbidden', 'miembro bloqueado en modo owner');
  update spirit_collection_private.access_config set mode = 'public';
  perform t.ok(t.err('authenticated', D, 'select public.spirit_catalog_v1()') is null, 'miembro lee en modo public');
  perform t.ok(t.err('authenticated', F, 'select public.spirit_catalog_v1()') = 'forbidden', 'usuario sin perfil bloqueado en modo public');
  perform t.ok(t.err('anon', null, 'select public.spirit_catalog_v1()') like 'permission denied%', 'anon sin acceso');
  perform t.ok(t.err('authenticated', D, 'select public.spirit_catalog_status_v1()') = 'forbidden', 'estado: solo OWNER');
  perform set_config('request.jwt.claim.sub', D, true); set local role authenticated;
  r := public.spirit_catalog_v1(); reset role;
  perform t.ok((r ->> 'version')::int = 1 and r ->> 'build' = '44.00' and jsonb_typeof(r -> 'catalog' -> 'seasons') = 'array', 'miembro recibe versión, compilación y catálogo');
  perform set_config('request.jwt.claim.sub', A, true); set local role authenticated;
  r := public.spirit_catalog_status_v1(); reset role;
  perform t.ok((r ->> 'allowlist')::int = 6 and jsonb_array_length(r -> 'log') = 1 and (r -> 'current' ->> 'items')::int = 6, 'estado del OWNER');
  -- el progreso es posible sobre las combinaciones nuevas y NO sobre las demás
  perform t.as_user(D); perform t.ok(t.save('[{"season":"ch7s3","spirit":"ghostsprite","variant":"a","owned":true,"mastered":true,"base_rev":0}]') is not null, 'D guarda una combinación importada');
  reset role;
  perform t.ok(t.err('authenticated', D, $q$select t.save('[{"season":"ch7s3","spirit":"ghostsprite","variant":"zzz","owned":true,"mastered":false,"base_rev":0}]')$q$) = 'invalid_catalog_item', 'una combinación que no está en el catálogo se rechaza');
  -- misma huella: sin versión nueva
  update spirit_collection_private.catalog_import_log set started_at = now() - interval '2 hours';
  set local role service_role; r := public.spirit_catalog_import_begin_v1(900); reset role;
  set local role service_role; r := public.spirit_catalog_store_v1((r ->> 'log_id')::bigint, t.cat(), '[]', '{}', t.sha(1)); reset role;
  perform t.ok((r ->> 'changed')::boolean is false, 'misma huella: sin versión nueva');
  -- el catálogo crece (variante nueva) y un espíritu retirado/ausente se CONSERVA
  update spirit_collection_private.catalog_import_log set started_at = now() - interval '2 hours';
  set local role service_role; r := public.spirit_catalog_import_begin_v1(900); reset role;
  perform t.ok((r -> 'previous' ->> 'version')::int = 1 and jsonb_typeof(r -> 'previous' -> 'catalog') = 'object', 'begin devuelve la versión vigente para fusionar');
  set local role service_role;
  r := public.spirit_catalog_store_v1((r ->> 'log_id')::bigint, t.cat('[{"variant":"candy"}]'), '[]', '{"build":"44.10"}', t.sha(2)); reset role;
  perform t.ok((r ->> 'changed')::boolean and (r ->> 'added')::int = 1 and (r ->> 'items')::int = 7, 'variante nueva: solo se añade 1 a la lista de escritura');
  -- un catálogo que perdería combinaciones (p. ej. una respuesta incompleta) se rechaza ENTERO y no cambia nada
  update spirit_collection_private.catalog_import_log set started_at = now() - interval '2 hours';
  set local role service_role; r := public.spirit_catalog_import_begin_v1(900); reset role;
  m := t.err('service_role', null, format($q$select public.spirit_catalog_store_v1(%s, '{"schema":3,"seasons":[{"id":"infinite-s1","spirits":[{"id":"fin","variants":[{"variant":"base"}]}]}]}', '[]', '{}', t.sha(3))$q$, r ->> 'log_id'));
  perform t.ok(m = 'catalog_would_drop_items', 'rechaza un catálogo que retira combinaciones: ' || coalesce(m, 'SIN ERROR'));
  perform t.ok((select count(*) from spirit_collection_private.catalog) = 7 and (select count(*) from spirit_collection_private.catalog_versions) = 2, 'tras el rechazo todo sigue igual');
  perform t.ok((select count(*) from public.spirit_collection_items where user_id = D::uuid and season_id = 'ch7s3') = 1, 'el progreso de D sigue intacto');
  -- entradas inválidas
  foreach c in array array[
    $q$'{"schema":3,"seasons":[{"id":"bad id","spirits":[{"id":"a","variants":[{"variant":"b"}]}]}]}'$q$,
    $q$'{"schema":2,"seasons":[]}'$q$, $q$'{"schema":3,"seasons":[]}'$q$,
    $q$'{"schema":3,"seasons":[{"id":"s","spirits":[{"id":"a","variants":[{"variant":"b"},{"variant":"b"}]}]}]}'$q$] loop
    m := t.err('service_role', null, format('select public.spirit_catalog_store_v1(%s, %s::jsonb, %L::jsonb, %L::jsonb, t.sha(9))', r ->> 'log_id', c, '[]', '{}'));
    perform t.ok(m in ('invalid_catalog_items', 'invalid_catalog'), 'catálogo inválido rechazado: ' || left(c, 50) || ' → ' || coalesce(m, 'SIN ERROR'));
  end loop;
  -- fallo del proveedor: solo se registra
  set local role service_role; perform public.spirit_catalog_import_fail_v1((r ->> 'log_id')::bigint, 'rejected', '{"code":"incomplete_sprites"}'); reset role;
  perform t.ok((select status from spirit_collection_private.catalog_import_log where id = (r ->> 'log_id')::bigint) = 'rejected', 'registro: rechazada');
  perform t.ok((select count(*) from spirit_collection_private.catalog_versions) = 2, 'una importación rechazada no crea versión');
  -- la lista de escritura de 001–006 conserva todo lo anterior y nunca se vació
  perform t.ok((select count(*) from spirit_collection_private.catalog) = 7, 'lista de escritura intacta (7)');
end $$;
select 'PRUEBAS 007 OK: ' || (select count(*) from t.results) - (select n from t.mark08);

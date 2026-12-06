-- Pruebas de la migración 009 (interruptor central de imágenes). Se ejecutan sobre la misma base que 08 (001–007 + 009 aplicadas; los asistentes t.* y los usuarios ya existen).
-- Ana (…0a) es OWNER; Dani (…0d) es miembro con perfil; Fran (…0f) NO tiene perfil.
create table t.mark09 as select count(*) as n from t.results;
do $$ declare A text := '00000000-0000-4000-8000-00000000000a'; D text := '00000000-0000-4000-8000-00000000000d'; F text := '00000000-0000-4000-8000-00000000000f';
 r jsonb; before_cat jsonb; allow_before integer;
begin
  update spirit_collection_private.access_config set mode = 'public';
  allow_before := (select count(*) from spirit_collection_private.catalog);
  -- nace APAGADO
  perform t.ok((select c.images_enabled from spirit_collection_private.access_config c where c.id) is false, 'el interruptor nace apagado');
  perform set_config('request.jwt.claim.sub', D, true); set local role authenticated;
  r := public.spirit_catalog_v1(); reset role;
  before_cat := r -> 'catalog';
  perform t.ok(r -> 'images' = '{"enabled": false}'::jsonb, 'el miembro recibe images.enabled = false por defecto');
  perform t.ok(jsonb_typeof(before_cat -> 'seasons') = 'array' and (r ->> 'version')::int = 2, 'el catálogo y su versión no cambian');
  -- solo el OWNER puede cambiarlo
  perform t.ok(t.err('authenticated', D, 'select public.spirit_images_set_v1(true)') = 'forbidden', 'un miembro no puede encenderlo');
  perform t.ok(t.err('authenticated', F, 'select public.spirit_images_set_v1(true)') is not null, 'un usuario sin perfil no puede encenderlo');
  perform t.ok(t.err('anon', null, 'select public.spirit_images_set_v1(true)') like 'permission denied%', 'anon no puede encenderlo');
  perform t.ok(t.err('service_role', null, 'select public.spirit_images_set_v1(true)') like 'permission denied%', 'ni siquiera la clave de servicio usa la función de cliente');
  perform t.ok(t.err('authenticated', A, 'update spirit_collection_private.access_config set images_enabled = true') like 'permission denied%', 'no hay acceso directo a la tabla');
  perform t.ok((select c.images_enabled from spirit_collection_private.access_config c where c.id) is false, 'sigue apagado tras los intentos');
  -- el OWNER lo enciende y lo apaga
  perform set_config('request.jwt.claim.sub', A, true); set local role authenticated;
  r := public.spirit_images_set_v1(true); reset role;
  perform t.ok(r = '{"images":{"enabled":true}}'::jsonb, 'OWNER enciende');
  perform t.ok((select c.images_updated_at is not null from spirit_collection_private.access_config c where c.id), 'queda la hora del cambio');
  perform set_config('request.jwt.claim.sub', D, true); set local role authenticated;
  r := public.spirit_catalog_v1(); reset role;
  perform t.ok(r -> 'images' = '{"enabled": true}'::jsonb and r -> 'catalog' = before_cat, 'el miembro ve images.enabled = true y el mismo catálogo');
  perform t.ok(t.err('authenticated', A, 'select public.spirit_images_set_v1(null)') = 'invalid_value', 'valor nulo rechazado');
  perform set_config('request.jwt.claim.sub', A, true); set local role authenticated;
  r := public.spirit_images_set_v1(false); reset role;
  perform set_config('request.jwt.claim.sub', D, true); set local role authenticated;
  r := public.spirit_catalog_v1(); reset role;
  perform t.ok(r -> 'images' = '{"enabled": false}'::jsonb, 'apagado inmediato: la siguiente lectura ya viene apagada');
  -- el candado de acceso de 006 no cambia
  update spirit_collection_private.access_config set mode = 'owner';
  perform t.ok(t.err('authenticated', D, 'select public.spirit_catalog_v1()') = 'forbidden', 'modo owner: el miembro sigue bloqueado');
  perform t.ok(t.err('authenticated', F, 'select public.spirit_catalog_v1()') = 'forbidden', 'sin perfil: bloqueado');
  perform t.ok(t.err('anon', null, 'select public.spirit_catalog_v1()') like 'permission denied%', 'anon sin acceso');
  update spirit_collection_private.access_config set mode = 'public';
  -- nada de miembros ni de la lista de escritura se tocó
  perform t.ok((select count(*) from spirit_collection_private.catalog) = allow_before, 'lista de escritura intacta');
  perform t.ok((select count(*) from public.spirit_collection_items where user_id = D::uuid and season_id = 'ch7s3') = 1, 'el progreso de D sigue intacto');
end $$;
select 'PRUEBAS 009 OK: ' || (select count(*) from t.results) - (select n from t.mark09);

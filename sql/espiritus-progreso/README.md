# Espíritus · candidata de migración Supabase

Validada en un Supabase TEST local independiente. Para producción se requiere autorización. [Diseño y secuencia de aplicación](../../docs/ESPIRITUS-PROGRESO.md).

| Archivo | Función |
|---|---|
| `001_espiritus_progreso.sql` | Tablas, RLS, RPC y función de purga |
| `002_espiritus_catalogo.sql` | Lista de escritura generada desde el catálogo de la página |
| `003_espiritus_retencion.sql` | Tarea de `pg_cron` diaria a las 04:25 según `cron.timezone`, UTC por defecto |
| `004_espiritus_deseos.sql` | **Lista de deseos** (aditiva sobre 001): columna `wished`, regla «conseguido ⇒ no deseado», historial `old/new_wished`; reemplaza `spirit_collection_get` y `apply_changes` con las mismas firmas. Un cliente que no envía `wished` conserva el valor guardado |
| `004_espiritus_deseos.rollback.sql` | Restaura las funciones de 001 y elimina las columnas de deseos (se pierden las marcas de deseo: exportarlas antes) |
| `006_espiritus_candado_owner.sql` | **Candado de acceso con modos `owner`/`public`** (valor inicial `owner`): toda RPC exige acceso según el modo; en `public` cualquier miembro autenticado (con fila en `public.profiles`) gestiona SOLO lo suyo. Solo el OWNER cambia el modo con `public.spirit_access_set_v1('owner'\|'public')`. Núcleos `*_core`, `assert_*` y la configuración sin permisos para clientes. Aplicar tras 001–005 |
| `006_espiritus_candado_owner.rollback.sql` | Deshace el candado y la configuración (aplicar antes que la reversión de 005; tras revertir, las RPC quedan abiertas a todo usuario autenticado) |
| `test/07_candado.sql` | 95 pruebas: usuario normal bloqueado en las 12 rutas (modo owner), núcleos inaccesibles, anon/service_role, cambio de modo solo OWNER, modo public (acceso propio, aislamiento entre cuentas, sin perfil bloqueado, límite 30/min, consentimiento voluntario desactivado por defecto) y vuelta a owner |
| `test/05_wishlist.sql` | 19 pruebas de 004 (se ejecutan en `run-tests.sh` sobre una base con 001+004; incluye 30 guardados/minuto, aislamiento y reversión) |
| `001_espiritus_progreso.rollback.sql` | Retira la tarea y borra tablas, marcas e historial de Espíritus. Exportar los datos antes de revertir |
| `test/04_http.mjs` | Supabase Auth real, PostgREST y pruebas de concurrencia, RLS y sesiones |
| `run-tests.sh` | Pruebas auxiliares en PostgreSQL local desechable con un sustituto mínimo de Auth |

## Prueba de las RPC por HTTP

Arrancar un laboratorio de loopback con PostgreSQL 17, Supabase Auth 2.199.0 y PostgREST 16.7. La instancia probada usó Auth con su migración oficial y registro por correo con confirmación automática solo en TEST. Exponer únicamente el esquema `public` en PostgREST. Mantener `spirit_collection_private` fuera de los esquemas expuestos. La suite requiere un módulo `pg` accesible por Node y acceso administrativo al socket privado de la base `spirits_test`.

Aplicar `001` y `002` sobre la base TEST nueva y ejecutar `node test/04_http.mjs AUTH_LOOPBACK REST_LOOPBACK SOCKET_PRIVADO DIRECTORIO_PG_TEST`. El script verifica la identidad de la base y los paths del laboratorio, crea usuarios sintéticos por Auth e inserta combinaciones de prueba mientras comprueba las RPC reales. Usar una instancia descartable en cada pasada. La suite valida los códigos HTTP en el API y bloquea temporalmente la fila de cuota para forzar carreras reales entre solicitudes.

La prueba HTTP pasó con PostgreSQL 17.6 y 17.12. Para probar la tarea, habilitar `pg_cron` en la instancia separada, aplicar `003` dos veces y comprobar que existe una sola tarea. En TEST, mover temporalmente su intervalo a cinco segundos y comprobar la ejecución y el borrado de un evento sintético de más de 180 días. La reversión debe quitar la tarea. En la ventana normal, la tarea mantiene su horario diario.

## Pruebas auxiliares

```bash
PGHOST=/ruta/socket-test PGPORT=55438 PGUSER=postgres PGDATABASE=postgres ./run-tests.sh
```

Ejecutar los comandos solo contra el laboratorio. Esta suite crea bases desechables y las elimina al finalizar. La paridad compara las reglas que comparten el simulador y SQL. La suite HTTP comprueba por separado la cuota y la vinculación del JWT.


## 007 y 008 — catálogo del proveedor (2026-12-05)
- `007_espiritus_catalogo_proveedor.sql` (+ `.rollback.sql`): tablas `catalog_versions` y `catalog_import_log`, funciones `spirit_catalog_import_begin_v1`, `spirit_catalog_import_fail_v1`, `spirit_catalog_store_v1` (solo `service_role`), `spirit_catalog_v1` (miembros, con el candado de 006) y `spirit_catalog_status_v1` (solo OWNER). **Aditiva: sin TRUNCATE, sin tocar progreso.** La lista de escritura solo crece; un catálogo que retiraría combinaciones se rechaza entero. La reversión no toca la lista de escritura ni el progreso.
- `008_espiritus_catalogo_clave_importacion.sql` (+ rollback): secreto aleatorio en Vault y `spirit_catalog_import_key_ok_v1` (solo `service_role`) para la tarea programada.
- Pruebas: `run-tests.sh` (007) y `test/08_catalogo.sql`; 008 se probó con Vault simulado.
- La tarea programada (pg_cron `espiritus-catalogo-fnapi`) se creó con `cron.schedule` en producción; no es parte de ningún archivo de migración.

## 009 — interruptor central de imágenes (2026-12-05)
- `009_espiritus_interruptor_imagenes.sql` (+ rollback): columnas `images_enabled` (por defecto `false`) e `images_updated_at` en `access_config`; `spirit_catalog_v1()` devuelve además `images: {enabled}`; `spirit_images_set_v1(boolean)` (solo OWNER). Aditiva: no toca progreso, lista de escritura ni catálogo.
- Apagar ya: `update spirit_collection_private.access_config set images_enabled = false, images_updated_at = now();`
- Pruebas: `test/09_imagenes.sql` (19) dentro de `run-tests.sh`, con reversión comprobada.

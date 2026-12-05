# Espíritus · candidata de migración Supabase

Validada en un Supabase TEST local independiente. Para producción se requiere autorización. [Diseño y secuencia de aplicación](../../docs/ESPIRITUS-PROGRESO.md).

| Archivo | Función |
|---|---|
| `001_espiritus_progreso.sql` | Tablas, RLS, RPC y función de purga |
| `002_espiritus_catalogo.sql` | Lista de escritura generada desde el catálogo de la página |
| `003_espiritus_retencion.sql` | Tarea de `pg_cron` diaria a las 04:25 según `cron.timezone`, UTC por defecto |
| `004_espiritus_deseos.sql` | **Lista de deseos** (aditiva sobre 001): columna `wished`, regla «conseguido ⇒ no deseado», historial `old/new_wished`; reemplaza `spirit_collection_get` y `apply_changes` con las mismas firmas. Un cliente que no envía `wished` conserva el valor guardado |
| `004_espiritus_deseos.rollback.sql` | Restaura las funciones de 001 y elimina las columnas de deseos (se pierden las marcas de deseo: exportarlas antes) |
| `006_espiritus_candado_owner.sql` | **Candado OWNER**: toda RPC exige `public.ga_is_my_owner_v1()` (existe en producción); núcleos `*_core` y `assert_owner` sin permisos para clientes. Aplicar tras 001–005 |
| `006_espiritus_candado_owner.rollback.sql` | Deshace el candado (aplicar antes que la reversión de 005) |
| `test/07_candado.sql` | 31 pruebas: usuario normal bloqueado en las 12 rutas, núcleos inaccesibles, anon/service_role, OWNER intacto |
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

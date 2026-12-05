# Espíritus — guardado permanente de la colección por usuario

**Estado de la candidata.** Probada en un Supabase TEST local e independiente con PostgreSQL 17.6 y 17.12, Supabase Auth y PostgREST. Se usaron cuentas sintéticas. El despliegue de producción queda pendiente de autorización.

## Qué hace
Cada miembro marca a mano qué espíritus **tiene** («Conseguido») y cuáles **domina** («Dominado») y pulsa **«Guardar progreso»**. La colección queda en su cuenta de GEO ARMY (la misma identidad de Twitch/Supabase Auth del resto del sitio), se ve igual en cualquier dispositivo y se conserva al cerrar sesión. El catálogo lo administra GEO ARMY (`mundo-03/data/espiritus.json`); los miembros solo marcan.

| Requisito | Cómo se cumple |
|---|---|
| Adaptador de progreso asociado a la cuenta | `js/espiritus-progress.js` (adaptador Supabase, **desactivado por defecto**) usa el cliente de `GeoArmyAccount`; la interfaz solo habla con el contrato del adaptador |
| Persistencia independiente por usuario, temporada, espíritu y variante | Una fila por `(user_id, season_id, spirit_id, variant_id)` |
| Tablas y RLS | `sql/espiritus-progreso/001_espiritus_progreso.sql` (+ `.rollback.sql`) |
| Guardado manual con el botón existente | «Guardar progreso» envía solo lo cambiado; nunca guarda solo |
| Indicadores | Chips: *Sin sesión · Comprobando sesión… · Cargando tu colección… · Cambios sin guardar · Guardando… · Guardado · fecha · Error al guardar · Sesión terminada · Error al cargar*; aviso bajo el botón; banners con causa y qué hacer |
| Validación del catálogo | La RPC acepta la combinación publicada de temporada, espíritu y variante. Retirar una combinación conserva sus marcas anteriores |
| Sincronización entre dispositivos | Se recarga al volver a la pestaña o al recuperar conexión. Realtime permanece desactivado |
| Aislamiento entre usuarios | RLS de lectura propia, RPC de escritura vinculada a la identidad y sesión del JWT |
| Conservación al cerrar sesión | Los datos viven en el servidor; al cerrar sesión la pantalla se vacía y al volver a entrar reaparece todo. No hay copia local de la colección |

## Regla de oro del catálogo
El progreso se identifica por los **ids** estables del catálogo. **Nunca cambiar el `id` de una temporada, espíritu o variante ya publicada.** Se puede cambiar `name`, `label`, `image`, orden, añadir elementos y añadir variantes sin perder nada. Si un elemento se retira, las marcas de los usuarios **se conservan** en el servidor (filas «huérfanas», la página lo indica) y reaparecen si el elemento vuelve. Generar y revisar el SQL del catálogo en cada publicación.

```
python3 tools/verify-espiritus-catalog.py
node tools/generate-espiritus-catalog-sql.cjs
node tools/generate-espiritus-catalog-sql.cjs --check
```
El SQL generado usa el mismo normalizador que la página. Solo incluye las combinaciones de temporadas disponibles. El catálogo del commit revisado todavía está vacío. Tras un retiro intencional, desplegar el SQL actualizado y el JSON en la misma ventana. La opción `--allow-retire` del verificador permite un retiro revisado.

## Modelo de datos y permisos

- `public.spirit_collection_items` conserva las marcas y su revisión por cuenta y combinación. Desmarcar conserva la fila. Solo la cuenta propietaria puede leerla mediante RLS. La eliminación de la cuenta elimina sus filas y su historial mediante la relación con `auth.users`.
- `public.spirit_collection_log` registra los valores anterior y nuevo. La tarea diaria de Supabase Cron purga los eventos que superen 180 días. Los clientes carecen de permisos sobre el historial.
- `spirit_collection_private.catalog` contiene las combinaciones de escritura publicadas. La retirada de un registro de la lista deja legibles las marcas anteriores. Si se restituye el mismo identificador, esas marcas se vuelven a poder editar.
- `spirit_collection_private.save_limits` mantiene la ventana móvil de guardado por cuenta. Los roles cliente carecen de permisos sobre las tablas privadas. El esquema se mantiene fuera de la Data API.
- Las dos RPC públicas se ejecutan como invocador y tienen permiso de ejecución exclusivo para `authenticated`. El guardado interno eleva permisos en el esquema privado y comprueba `auth.uid()`, el `session_id` del JWT y que esa sesión siga asociada a la cuenta en Supabase Auth.

### Lotes, concurrencia y cuota

El cliente envía lotes de 200 cambios a `spirit_collection_save(p_changes, p_expected_user, p_expected_session, p_device)`. Los dos identificadores esperados actúan como precondiciones del guardado. La cuenta de destino se deriva del JWT. El adaptador comprueba la identidad antes de cada lote. Ante un cambio de sesión, detiene la operación. Los lotes ya confirmados permanecen en la cuenta original.

La fila de cuota serializa toda escritura por cuenta desde antes de contar el límite hasta confirmar el lote. La revisión de cada marca decide si aplicar, devolver conflicto o reconocer un reintento idempotente. Si dos dispositivos intentan crear por primera vez la misma combinación con valores distintos, una escritura se aplica y la otra recibe la revisión que ganó. Dos cambios equivalentes pueden confirmarse con una sola fila y una sola entrada de historial.

El servidor acepta hasta 500 cambios por petición y 5.000 filas por cuenta, incluidas las marcas retiradas. Una fila existente se puede editar al llegar al límite. Se admiten hasta 30 intentos de la RPC por 60 segundos por cuenta, incluidos los lotes inválidos que lleguen a la función con una sesión válida. La respuesta `429` incluye `Retry-After`. Los lotes rechazados por formato, catálogo o cupo revierten sus cambios y contabilizan el intento. El límite protege el guardado de una cuenta y es independiente de los límites de tráfico de la plataforma.

## Comportamiento de la interfaz
- **Sin sesión:** casillas desactivadas y aviso «Inicia sesión para marcar y guardar tu colección» (en producción, botón de Twitch). No se guarda ni se lee nada local.
- **Con sesión:** carga la colección de la cuenta; marcar → *Cambios sin guardar*; «Guardar progreso» → *Guardando…* (casillas bloqueadas) → *Guardado · fecha*.
- **Descartar cambios** vuelve a lo guardado. **Reiniciar progreso** (con confirmación) solo **quita las marcas del borrador**: no toca el servidor hasta pulsar «Guardar progreso», y se puede deshacer con «Descartar cambios».
- **Otro dispositivo cambió algo:** si no hay cambios pendientes, la colección se actualiza sola con un aviso; si los hay, se reaplican sobre lo nuevo («rebase»). Si ambos tocaron la misma tarjeta con valores distintos, se avisa, **no se sobrescribe nada** y se conserva la marca del usuario para que la revise y vuelva a guardar.
- **Errores:** sin conexión, servidor, tope de filas, frecuencia o datos inválidos → mensaje claro, las marcas pendientes se conservan, el botón pasa a «Reintentar guardado».
- **Sesión caducada/cerrada con cambios pendientes:** se conservan en la página (en memoria, no en disco) solo para **la misma cuenta**; si entra otra cuenta se descartan (nunca se mezcla el progreso de dos usuarios).
- **Elementos retirados del catálogo:** nota «Se conservan N marcas de elementos que ya no están en el catálogo».

## Archivos
| Archivo | Va a producción | Función |
|---|---|---|
| `sql/espiritus-progreso/001_espiritus_progreso.sql` | **Solo tras aprobación**, aplicada a mano por el propietario | Tablas, RLS, RPC |
| `sql/espiritus-progreso/001_espiritus_progreso.rollback.sql` | — | Reversión (borra datos de usuarios: avisa) |
| `sql/espiritus-progreso/002_espiritus_catalogo.sql` | Solo tras aprobación | Lista de escritura generada |
| `sql/espiritus-progreso/003_espiritus_retencion.sql` | Solo tras aprobación | Tarea diaria de retención con `pg_cron` |
| `sql/espiritus-progreso/test/*`, `run-tests.sh` | No | Pruebas unitarias SQL, concurrencia y pruebas HTTP con JWT de Supabase Auth |
| `mundo-03/js/espiritus-progress.js` | Sí | Adaptador Supabase (desactivado por defecto) |
| `mundo-03/js/espiritus-progress-mock.js` | **No** (`@gaf-test-only`) | Servidor simulado con usuarios sintéticos y fallos inyectables |
| `mundo-03/js/espiritus-sim.js` | **No** (`@gaf-test-only`) | Panel «Simulador TEST» (plegado al final de la página) |
| `mundo-03/js/fortnite-espiritus.js` | Sí | Lógica pura: filas, diff, rebase |
| `mundo-03/js/espiritus.js` | Sí | Controlador (usa el adaptador; el diseño no cambia) |
| `tools/verify-espiritus-catalog.py`, `tools/generate-espiritus-catalog-sql.cjs`, `tools/test-espiritus-progreso.js` | No | Guarda de ids y pruebas unitarias |

## Cómo probarlo (TEST)
Abrir `espiritus.html` (con un catálogo con espíritus) y usar «Simulador TEST · usuarios sintéticos» al final, o `?usuario=TEST_Ana`. Dos pestañas del mismo navegador = dos dispositivos del mismo usuario. «Fallo simulado» ofrece: sin conexión, error del servidor, servidor lento, sesión que caduca al guardar y límite de colección. Hoy el catálogo real solo tiene «Próximamente», así que las tarjetas aparecen cuando se publiquen los espíritus (la QA usa un catálogo ficticio inyectado).

## Verificación en Supabase TEST

Las pruebas HTTP usaron JWT reales emitidos por Supabase Auth a usuarios sintéticos. Cubrieron RLS, la creación concurrente, el último cupo de 5.000 filas, el catálogo retirado, la cuota móvil y el cambio de cuenta y de sesión antes y durante el envío de lotes. La prueba verificó que la tabla de Espíritus quedó fuera de `supabase_realtime` y que se purgaron solo eventos vencidos. La tarea real de `pg_cron` se verificó en PostgreSQL 17.12, incluida su reversión. También pasaron 68 pruebas SQL auxiliares, 150 operaciones de paridad sin diferencias y 13 pruebas de lógica. Los detalles de reproducción están en [la guía SQL](../sql/espiritus-progreso/README.md).

## Secuencia para autorización

1. Revisar la candidata en el proyecto Supabase de destino y confirmar que `spirit_collection_private` queda fuera de los esquemas de la Data API. Confirmar que `pg_cron` esté habilitado y revisar la configuración horaria de Cron.
2. Con autorización, aplicar `001`, `002` y `003` en ese orden mediante la conexión administrativa. Revisar las funciones y permisos, la lista generada y la tarea diaria antes de habilitar el cliente. Comprobar que la publicación Realtime no incluya las tablas de Espíritus.
3. Activar `window.GEOARMY_ESPIRITUS_PROGRESS = { enabled: true }` con la versión compatible del adaptador. Ejecutar una verificación controlada de lectura y guardado con la identidad integrada del sitio.
4. Para suspender el guardado, desactivar primero la configuración del adaptador y revocar la ejecución de la RPC si es necesario. La reversión SQL elimina las marcas y el historial de Espíritus. Exportarlos antes de una reversión con datos que deban conservarse.

## Integración con Espíritus V2
Esta versión unificada reúne la candidata de guardado permanente (`review/espiritus-progreso`, `fb80ffa`) con Espíritus V2 (`ESPIRITUS-V2.md`, `2a58b2b`):
- **Se conserva de V2:** catálogo schema 2, ficha individual, «Compartir colección» (PNG), Administrador de Espíritus, validador estricto y esquema JSON. La ficha y el PNG **leen** el progreso a través de `window.GeoArmyEspiritusUI`; no escriben en el servidor.
- **Se conserva de la candidata:** adaptador con precondición de cuenta y sesión antes de cada lote, error `rate` (30 intentos por 60 s, `429` con `Retry-After`), descarte de respuestas de operaciones anteriores al cambiar de cuenta, validación del catálogo en el servidor (`spirit_collection_private.catalog`), retención de 180 días (`pg_cron`) y Realtime desactivado.
- **Marcado desde la ficha:** pasa por el mismo borrador que las tarjetas (`applyToggle`), de modo que el guardado manual, el bloqueo durante el guardado y las protecciones de cuenta se aplican igual.
- **SQL del catálogo desde el JSON:** `node tools/generate-espiritus-catalog-sql.cjs` primero ejecuta el validador estricto de V2 (`validateCatalog`, solo `infinite-s1`) y **se detiene si hay errores**; después genera `002_espiritus_catalogo.sql` con las combinaciones de las temporadas `available`. Los campos nuevos de schema 2 (rareza, habilidad, disponibilidad…) **no** afectan a la lista de escritura: una variante «retirada» o «próximamente» sigue siendo guardable si pertenece a una temporada disponible. `--check` falla si el SQL está desactualizado. El paquete del Administrador pide ejecutarlo.
- **Contrato para la validación del servidor:** esquema JSON + `validateCatalog` + regla de ids `^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$` (idéntica a la del SQL). El administrador no genera ni aplica SQL.
- **Migraciones:** no se aplican en ningún entorno con esta integración; esperan la autorización del propietario.

## Pendiente de decisión del propietario
1. Aprobar la versión unificada y, después, autorizar la secuencia de arriba (`001` → `002` → `003`) en Supabase de producción.
2. Activar el adaptador (`window.GEOARMY_ESPIRITUS_PROGRESS = { enabled: true }`) solo con las migraciones ya aplicadas.
3. Experiencia de inicio de sesión desde la página (hoy: botón de Twitch si existe `GeoArmyAccount.signInWithTwitch`).
4. Permiso y fuente de las imágenes de Infinite, y datos reales del catálogo (ver `ESPIRITUS-CATALOGO.md`).

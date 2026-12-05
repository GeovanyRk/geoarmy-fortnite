# Espíritus — guardado permanente de la colección por usuario

**Estado: preparado para REVISIÓN. Nada de esto está aplicado en ningún Supabase ni en producción.** Todo se probó con usuarios sintéticos (TEST_Ana, TEST_Beto, TEST_Cira) y una base Postgres local desechable. No cambia el Tracker, la economía, XP, otros pines ni el diseño aprobado. No da recompensas.

## Qué hace
Cada miembro marca a mano qué espíritus **tiene** («Conseguido») y cuáles **domina** («Dominado») y pulsa **«Guardar progreso»**. La colección queda en su cuenta de GEO ARMY (la misma identidad de Twitch/Supabase Auth del resto del sitio), se ve igual en cualquier dispositivo y se conserva al cerrar sesión. El catálogo lo administra GEO ARMY (`mundo-03/data/espiritus.json`); los miembros solo marcan.

| Requisito | Cómo se cumple |
|---|---|
| Adaptador de progreso asociado a la cuenta | `js/espiritus-progress.js` (adaptador Supabase, **desactivado por defecto**) usa el cliente de `GeoArmyAccount`; la interfaz solo habla con el contrato del adaptador |
| Persistencia independiente por usuario, temporada, espíritu y variante | Una fila por `(user_id, season_id, spirit_id, variant_id)` |
| Tablas y RLS | `sql/espiritus-progreso/001_espiritus_progreso.sql` (+ `.rollback.sql`) |
| Guardado manual con el botón existente | «Guardar progreso» envía solo lo cambiado; nunca guarda solo |
| Indicadores | Chips: *Sin sesión · Comprobando sesión… · Cargando tu colección… · Cambios sin guardar · Guardando… · Guardado · fecha · Error al guardar · Sesión terminada · Error al cargar*; aviso bajo el botón; banners con causa y qué hacer |
| Protección al actualizar el catálogo | Las filas **no** tienen clave foránea al catálogo y no se borran nunca; ver «Regla de oro» |
| Sincronización entre dispositivos | Se recarga al volver a la pestaña, al recuperar conexión y (si se activa Realtime) cuando otro dispositivo guarda; control de concurrencia por fila |
| Aislamiento entre usuarios | RLS (`select` solo de filas propias) + escritura únicamente vía RPC que usa `auth.uid()`; el id de usuario nunca viaja desde el navegador |
| Conservación al cerrar sesión | Los datos viven en el servidor; al cerrar sesión la pantalla se vacía y al volver a entrar reaparece todo. No hay copia local de la colección |

## Regla de oro del catálogo
El progreso se identifica por **ids**, no por texto ni posición. **Nunca cambiar el `id` de una temporada, espíritu o variante ya publicada.** Se puede cambiar `name`, `label`, `image`, orden, añadir elementos y añadir variantes sin perder nada. Si un elemento se retira, las marcas de los usuarios **se conservan** en el servidor (filas «huérfanas», la página lo indica) y reaparecen si el elemento vuelve. Comprobación antes de publicar un cambio de catálogo:

```
python3 tools/verify-espiritus-catalog.py [referencia-git]      # falla si desaparece algún id ya publicado (--allow-retire para aceptarlo)
```
Los ids deben cumplir `^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$` (lo valida también la base de datos).

## Modelo de datos (Supabase — propuesta)
- `public.spirit_collection_items`: `user_id` (→ `auth.users`, `on delete cascade`), `season_id`, `spirit_id`, `variant_id`, `owned`, `mastered`, `rev` (revisión de la fila), `device_id`, `created_at`, `updated_at`. PK `(user_id, season_id, spirit_id, variant_id)`. `CHECK (owned or not mastered)`: dominado implica conseguido.
- `public.spirit_collection_log`: histórico **solo de inserción** (quién/qué/cuándo/dispositivo) para recuperar cualquier cambio. Sin acceso desde el cliente. Retención propuesta: 180 días (decisión pendiente; no hay tarea de purga aplicada).
- Quitar una marca = `owned=false, mastered=false` (la fila no se borra, para conservar la historia y la revisión). Solo se borran filas si se borra la cuenta (cascade).

### Políticas RLS y permisos
- RLS activada en ambas tablas; `revoke all` a `public/anon/authenticated`.
- `authenticated`: `select` en `spirit_collection_items` con política `user_id = (select auth.uid())`. **Sin** `insert/update/delete` directos.
- Escritura solo con `spirit_collection_save(p_changes jsonb, p_device text)` (`SECURITY DEFINER`, `search_path=''`, `execute` solo `authenticated`); lectura cómoda con `spirit_collection_get()`.
- Anónimo: sin acceso a nada (error `not_authenticated`).
- Límites: 500 cambios por llamada, 5 000 filas por usuario (`collection_limit`). Pendiente: limitación de frecuencia (rate limit) a nivel de API.

### Concurrencia y reintentos
Cada fila tiene `rev`. El cliente envía `base_rev` (la revisión que vio). Si coincide, se aplica y `rev+1`; si no, la fila vuelve en `conflicts` **sin sobrescribir**; si el valor pedido ya es el guardado, se acepta (reintento idempotente). Dos guardados simultáneos: uno se aplica y el otro recibe conflicto (probado con dos conexiones reales).

## Comportamiento de la interfaz
- **Sin sesión:** casillas desactivadas y aviso «Inicia sesión para marcar y guardar tu colección» (en producción, botón de Twitch). No se guarda ni se lee nada local.
- **Con sesión:** carga la colección de la cuenta; marcar → *Cambios sin guardar*; «Guardar progreso» → *Guardando…* (casillas bloqueadas) → *Guardado · fecha*.
- **Descartar cambios** vuelve a lo guardado. **Reiniciar progreso** (con confirmación) solo **quita las marcas del borrador**: no toca el servidor hasta pulsar «Guardar progreso», y se puede deshacer con «Descartar cambios».
- **Otro dispositivo cambió algo:** si no hay cambios pendientes, la colección se actualiza sola con un aviso; si los hay, se reaplican sobre lo nuevo («rebase»). Si ambos tocaron la misma tarjeta con valores distintos, se avisa, **no se sobrescribe nada** y se conserva la marca del usuario para que la revise y vuelva a guardar.
- **Errores:** sin conexión, servidor, límite o datos inválidos → mensaje claro, las marcas pendientes se conservan, el botón pasa a «Reintentar guardado».
- **Sesión caducada/cerrada con cambios pendientes:** se conservan en la página (en memoria, no en disco) solo para **la misma cuenta**; si entra otra cuenta se descartan (nunca se mezcla el progreso de dos usuarios).
- **Elementos retirados del catálogo:** nota «Se conservan N marcas de elementos que ya no están en el catálogo».

## Archivos
| Archivo | Va a producción | Función |
|---|---|---|
| `sql/espiritus-progreso/001_espiritus_progreso.sql` | **Solo tras aprobación**, aplicada a mano por el propietario | Tablas, RLS, RPC |
| `sql/espiritus-progreso/001_espiritus_progreso.rollback.sql` | — | Reversión (borra datos de usuarios: avisa) |
| `sql/espiritus-progreso/test/*`, `run-tests.sh` | No | 68 pruebas SQL, concurrencia, reversión, paridad con el simulador |
| `mundo-03/js/espiritus-progress.js` | Sí | Adaptador Supabase (desactivado por defecto) |
| `mundo-03/js/espiritus-progress-mock.js` | **No** (`@gaf-test-only`) | Servidor simulado con usuarios sintéticos y fallos inyectables |
| `mundo-03/js/espiritus-sim.js` | **No** (`@gaf-test-only`) | Panel «Simulador TEST» (plegado al final de la página) |
| `mundo-03/js/fortnite-espiritus.js` | Sí | Lógica pura: filas, diff, rebase |
| `mundo-03/js/espiritus.js` | Sí | Controlador (usa el adaptador; el diseño no cambia) |
| `tools/verify-espiritus-catalog.py`, `tools/test-espiritus-progreso.js` | No | Guarda de ids y pruebas unitarias |

## Cómo probarlo (TEST)
Abrir `espiritus.html` (con un catálogo con espíritus) y usar «Simulador TEST · usuarios sintéticos» al final, o `?usuario=TEST_Ana`. Dos pestañas del mismo navegador = dos dispositivos del mismo usuario. «Fallo simulado» ofrece: sin conexión, error del servidor, servidor lento, sesión que caduca al guardar y límite de colección. Hoy el catálogo real solo tiene «Próximamente», así que las tarjetas aparecen cuando se publiquen los espíritus (la QA usa un catálogo ficticio inyectado).

## Verificación realizada
- SQL en Postgres 16 desechable: 68 pruebas (RLS, privilegios, aislamiento entre usuarios, conflictos, idempotencia, huérfanas, validación, límites, cascade, `search_path`), concurrencia con dos conexiones y reversión limpia.
- Paridad: el simulador del navegador y el SQL real dan el mismo resultado en 750 operaciones aleatorias con semilla (guardados válidos, conflictos y rechazos); `node sql/espiritus-progreso/test/03_parity.js [semilla] [operaciones]`.
- Lógica pura: 13 pruebas nuevas (`node tools/test-espiritus-progreso.js`) + 25 previas.
- Navegador (Playwright, usuarios sintéticos): 49 comprobaciones de persistencia (aislamiento A/B, cerrar y volver a iniciar sesión, dos dispositivos, rebase y conflicto, sesión caducada, otra cuenta, sin conexión/servidor/límite/lento, descartar y reiniciar como borrador, cambio de catálogo con elementos retirados, móvil) + 122 de interfaz.

## Pendiente de decisión del propietario (antes de producción)
1. **Revisar el SQL** y aplicarlo en un proyecto/rama de Supabase de pruebas antes que en producción (no se aplicó en ninguno).
2. Activar el adaptador: `window.GEOARMY_ESPIRITUS_PROGRESS = { enabled: true }` en `js/geoarmy-config.js` y añadir `espiritus-progress.js` (ya incluido en la página). Sin eso la página muestra «El guardado no está disponible».
3. Experiencia de inicio de sesión desde la página (hoy: botón de Twitch si existe `GeoArmyAccount.signInWithTwitch`).
4. Retención del histórico (propuesta: 180 días) y limitación de frecuencia.
5. Realtime opcional (sección comentada al final de la migración).
6. Permiso/fuente de las imágenes de Infinite (ver `ESPIRITUS-CATALOGO.md`).

## Relación con Espíritus V2
La ficha individual y «Compartir colección» (`ESPIRITUS-V2.md`) **leen** el progreso guardado a través de `window.GeoArmyEspiritusUI`; **no modifican** el adaptador, las RPC ni la migración SQL. El contrato de ids del catálogo (`^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$`) es el mismo que valida el SQL; `mundo-03/data/espiritus.schema.json` + `validateCatalog` son la base común para la validación del servidor.

# Cómo llevar el Mundo 03 — Fortnite a producción SIN pisar el evento de fin de año

Principio: **este repo nunca se sube entero a producción.** Producción sigue avanzando (Navidad, Año Nuevo) mientras aquí se
desarrolla Fortnite, así que se integra **solo lo nuevo + parches mínimos**, nunca copias completas de archivos compartidos.
Flujo de siempre: subida manual por la web de GitHub (sin comandos Git).

## 0. Mientras se desarrolla (reglas que hacen fácil la integración)
- Todo lo nuevo vive en archivos **propios**: `mundo-03/**`, `assets/mundo-03/**`, y como mucho **un** CSS nuevo (p. ej. `css/mundo-03-portal.css`).
- No editar aquí archivos del fin de año (`index.html`, `css/christmas-home.css`, `css/navidad-*.css`, `js/navidad-*.js`,
  `js/geoarmy-season.js`, `navidad-*.html`) salvo el parche mínimo de la portada, y ese parche se anota en `docs/PARCHES-COMPARTIDOS.md`
  (archivo, qué línea, qué se añadió/cambió) **en el momento de hacerlo**.
- Nada de rutas escritas a mano con `/geoarmy-fortnite/` ni llaves/URLs reales.

## 1. Clasificar los archivos
| Clase | Qué es | Qué se hace |
|---|---|---|
| **A — Nuevos** | `mundo-03/**`, `assets/mundo-03/**`, `css/mundo-03-portal.css` | Se suben como archivos nuevos (tras el paso 4) |
| **B — Compartidos** | `index.html` (hueco de la portada), cualquier otro que ya exista en producción | **No se sube la copia de pruebas.** Se abre el archivo **actual de producción** en el editor web de GitHub y se aplica el parche anotado |
| **C — Nunca** | `js/fortnite-test/**`, `js/geoarmy-config.js`, `tienda.html`/`pinatas.html`/`mod-control.html` (stubs), `data/**`, `tools/**`, `docs/**`, `README.md`, `.nojekyll` | No se suben |

## 2. Detectar qué cambió en producción desde la copia
Abrir en el navegador (la base de esta copia es `b3c88d0`):
`https://github.com/GeovanyRk/GeovanyRk.github.io/compare/b3c88d0...main`
- Los archivos que aparezcan ahí y también estén en la clase B → **conflicto potencial**: el parche se rehace sobre la versión actual de producción.
- Los de clase A no pueden chocar (no existen en producción).

## 3. Respaldo antes de tocar producción
En producción: desplegable de ramas → escribir `backup/pre-mundo-fortnite-AAAA-MM-DD` → *Create branch*
(mismo patrón que `backup/pre-navidad-2026-11-26`). No se continúa sin la rama creada.

## 4. Preparar los archivos de clase A (copias limpias, el repo no se modifica)
```
python3 tools/prepare-for-production.py salida/ mundo-03 css/mundo-03-portal.css assets/mundo-03
```
Quita los bloques `GAF-TEST` (env.js + noindex) y **avisa** de cualquier resto de entorno de pruebas
(`/geoarmy-fortnite/`, `gaf-test`, `.invalid`…). Cada aviso se corrige a mano antes de subir.
Comprobar además: `GEOARMY_SITE_BASE` en producción es `'/'` (las páginas deben usar `../` o la base, nunca ruta fija).

## 5. Subir (orden)
1. Subir carpeta `mundo-03/` y assets nuevos (clase A) en un commit: *«Add Mundo 03 Fortnite (sin enlazar)»*. Aún nadie llega a ellos porque la portada no los enlaza.
2. Probar en `https://geoarmy.tv/mundo-03/` (ruta directa, sin portal).
3. **Último paso:** aplicar el parche de la portada (clase B) editando `index.html` **de producción** en otro commit pequeño. Si falla algo, se revierte solo ese commit.

## 6. Verificación posterior (obligatoria)
- Compare web `backup/pre-mundo-fortnite-…...main`: solo deben aparecer archivos clase A + el/los de clase B anotados. Cualquier otro archivo (sobre todo `navidad-*`, `christmas-home.css`, `geoarmy-season.js`) = algo se pisó → revertir.
- Portada, Navidad (`navidad-*.html`), login, Mi Geo Army y Ranking cargan igual que antes; consola sin errores nuevos.
- `Mundo 03` abre y vuelve a la portada.

## 7. Reversión
Revertir el commit de la portada (botón *Revert* del commit en GitHub) → vuelve al estado anterior. Si hiciera falta más:
restaurar archivos desde la rama `backup/pre-mundo-fortnite-…`.

## 8. Backend (cuando exista)
Nada de Supabase/VPS se toca desde este repo. Si el Mundo 03 necesita tablas/RPC/Edge Functions, será un paquete SQL separado,
con respaldo previo y **ejecutado por ti en el SQL Editor**; la economía (V-Bucks, G-Coins, premios) no se activa hasta pasar la batería integral.

## 9. Pendiente de decidir antes de integrar
El «Mundo 03» actual de la portada es el **Casino bloqueado** (`world-03.jpg`). Hay que decidir si Fortnite lo reemplaza o si el Casino se reubica.


## Mi carrera (Mundo 03)
`tools/prepare-for-production.py` omite los archivos marcados `@gaf-test-only` (`fortnite-adapter-mock.js`, `mi-carrera-sim.js`). En producción hace falta un adaptador real (gateway) activado por `window.GEOARMY_FORTNITE_GATEWAY`; sin él la página muestra «No hay ningún origen de datos configurado». Ver `docs/MI-CARRERA-DATOS.md`.


## Ranking de Mundo 03 (Fase 2)
Añadir a la lista de archivos de producción: `mundo-03/ranking.html`, `css/ranking.css`, `js/ranking.js`, `js/fortnite-ranking.js`, `js/m3f-ui.js`. Los `@gaf-test-only` (`fortnite-adapter-mock.js`, `ranking-sim.js`, `mi-carrera-sim.js`) NO se copian. Pendiente: gateway real (`/leaderboard`), verificación real de cuentas y regla real de «desactualizado». Ver `docs/RANKING-DATOS.md`.


## Historial de Mundo 03 (Fase 3)
Añadir a la lista de archivos de producción: `mundo-03/historial.html`, `css/historial.css`, `js/historial.js`, `js/fortnite-history.js`. Los `@gaf-test-only` (`fortnite-adapter-mock.js`, `historial-sim.js`) NO se copian. Pendiente: gateway real (`GET /history`, opcional `POST /history/refresh`), dónde y cómo se guardan las temporadas cerradas (propiedad de GEO ARMY), política de cierre y retención. Ver `docs/HISTORIAL-DATOS.md`.

## Espíritus de Mundo 03
Añadir a la lista de archivos de producción: `mundo-03/espiritus.html`, `css/espiritus.css`, `css/pin-espiritus.css`, `js/espiritus.js`, `js/fortnite-espiritus.js`, `data/espiritus.json`, `assets/espiritus/` (y `js/m3f-ui.js`, `css/mi-carrera.css` si no están). El 7.º pin requiere parchear `mundo-03/index.html` (enlace a `pin-espiritus.css` + el pin). Hoy no hay imágenes ni espíritus (solo «Próximamente»); cuando se añadan los de Infinite, verificar antes el permiso/fuente de las imágenes (propiedad de Epic Games; ver `docs/ESPIRITUS-CATALOGO.md`). El progreso usa `localStorage` local (clave `m3f:espiritus:progress`); si en producción debe ser por cuenta, requiere backend (no definido).

### Espíritus V2: ficha y compartir colección (pendiente de aprobación)
Archivos de producción adicionales: `mundo-03/js/espiritus-ficha.js`, `js/espiritus-share.js`, `data/espiritus.schema.json` (opcional, contrato) y los cambios de `espiritus.html`, `js/espiritus.js`, `js/fortnite-espiritus.js` y `css/espiritus.css`. El PNG usa `logo.png` de la raíz del sitio (en TEST `../logo.png`). **No** se sube el Administrador (`admin-espiritus.html`, `css/admin-espiritus.css`, `js/admin-espiritus.js`, `js/admin-zip.js`: `@gaf-test-only`, los omite `prepare-for-production.py`); `tools/validate-espiritus-catalog.js` es de repositorio, no del sitio. Detalle en `ESPIRITUS-V2.md`.

### Guardado de la colección de Espíritus (pendiente de aprobación)
**Versión unificada (V2 + guardado permanente).** Orden propuesto, siempre con autorización del propietario: (1) revisar y aprobar esta rama; (2) en Supabase: `001`, `002` (regenerado con `node tools/generate-espiritus-catalog-sql.cjs`) y `003`, en ese orden; (3) subir los archivos del sitio; (4) activar `GEOARMY_ESPIRITUS_PROGRESO`/`GEOARMY_ESPIRITUS_PROGRESS = { enabled: true }` solo con las migraciones ya aplicadas. **Con esta integración no se aplicó ninguna migración en ningún entorno.** Cada cambio de catálogo publicado debe desplegar a la vez el JSON y el `002` regenerado.
Archivos de producción adicionales: `mundo-03/js/espiritus-progress.js` (y los cambios de `espiritus.html`, `espiritus.js`, `fortnite-espiritus.js`, `css/espiritus.css`). **No** se copian `js/espiritus-progress-mock.js` ni `js/espiritus-sim.js` (`@gaf-test-only`; `prepare-for-production.py` los omite y quita los bloques `GAF-TEST`). La carpeta `sql/` **nunca** se sube al sitio: la candidata `sql/espiritus-progreso/` incluye el esquema, el catálogo generado y la purga diaria de 180 días. La versión está probada en Supabase TEST local y espera autorización de producción. Hasta entonces el adaptador está desactivado y la página muestra que el guardado no está disponible. Activación: `window.GEOARMY_ESPIRITUS_PROGRESS = { enabled: true }`. Validar cambios de catálogo con `python3 tools/verify-espiritus-catalog.py` y regenerar y revisar el SQL con `node tools/generate-espiritus-catalog-sql.cjs`. Detalle y decisiones pendientes: `docs/ESPIRITUS-PROGRESO.md`.

### Espíritus Infinite · generaciones, calendario, disponibilidad y lista de deseos (pendiente de aprobación)
Rama `espiritus-infinite-v3` (apilada sobre la unificada; PR aparte). Archivos de producción adicionales/cambiados: `js/fortnite-espiritus.js`, `js/espiritus.js`, `js/espiritus-ficha.js`, `js/espiritus-share.js`, `js/espiritus-progress.js`, `css/espiritus.css`, `espiritus.html`, `data/espiritus.schema.json`, `data/espiritus.json` (schema 3, sin datos nuevos). `admin-espiritus*` y el mock siguen siendo `@gaf-test-only`.
**Orden con autorización del propietario:** `001` → `002` (regenerado) → `003` → **`004`** (solo si se quiere lista de deseos); después el sitio; después `GEOARMY_ESPIRITUS_PROGRESS = { enabled: true, wishlist: true }`. Sin `004` y sin `wishlist: true` la interfaz oculta por completo la lista de deseos (casillas, filtro, KPI y modo de compartir) y no envía `wished`. Reversión: `004_espiritus_deseos.rollback.sql` (pierde solo las marcas de deseo).
**Datos oficiales:** no hay ninguno cargado. Epic confirmó la función (SpriteDeck con todas las generaciones, calendario de lo que llega/sale de «la bóveda», lista de deseos) pero no ha publicado los espíritus de Infinite, fechas ni ubicaciones. El catálogo permanece vacío y «Próximamente» hasta que el propietario aporte datos con su fuente oficial (se cargan desde el Administrador, sin tocar código).

### Espíritus Infinite S1 en producción: OWNER y PUBLIC (modo controlado por el propietario)

**Lanzamiento PUBLIC.** La 006 admite dos modos (`owner` inicial, `public`), guardados en una tabla sin permisos para clientes. Solo el OWNER los cambia (`select public.spirit_access_set_v1('public')`, sesión OWNER) y puede cerrar de inmediato con `'owner'`. En `public` cualquier miembro autenticado con perfil usa SU colección, progreso y lista de deseos; RLS, aislamiento entre cuentas, límites (30 guardados/min, 60 lecturas/min) y consentimiento voluntario (desactivado por defecto) no cambian. La función de borde (`edge/geoarmy-fortnite-owner-preview/index.ts`) admite a miembros solo en `access` (portal) y `espiritus`; Mi carrera, Ranking e Historial siguen solo OWNER. El progreso solo se activa para combinaciones espíritu–variante verificadas (hoy ninguna): `SPIRITS_FEATURES` en `false` y lista permitida (002) vacía.


**Datos y procedencia.** Los 10 nombres, sus habilidades y el efecto de las dos variantes coinciden con las notas del parche v44.00 recopiladas en <https://nerfradar.com/patch/fn-v44-00> (fuente secundaria, 2026-12-05; el propietario las verificó). Constan en `mundo-03/data/espiritus.json` (`sources`) y se muestran en la página. **No hay combinaciones espíritu–variante confirmadas**, ni rareza, fechas, imágenes ni ubicaciones: por eso no hay tarjetas, no se puede marcar ni guardar y la lista de combinaciones permitidas del servidor (002) queda vacía. Cuando el propietario confirme las combinaciones: añadirlas en `variants` de cada espíritu, ejecutar `node tools/generate-espiritus-catalog-sql.cjs` y aplicar el 002 regenerado (solo reemplaza la lista; conserva marcas e historial), después activar `SPIRITS_FEATURES`.

**Migraciones (en este orden; nada aplicado):** 001 → 002 → 003 → 004 → 005 → 006. La 006 es el **candado OWNER**: toda RPC de Espíritus exige `public.ga_is_my_owner_v1()` (la autoridad que ya usa la función de borde) y devuelve `forbidden` a cualquier otro usuario aunque conozca el nombre de la función; los núcleos no son invocables por clientes; anon y service_role no tienen acceso. Probado en una base desechable (62 pruebas, incluida la reversión). Para abrir Mundo 03 a la comunidad hará falta una migración posterior que redefina `spirit_collection_private.assert_owner()`. Reversión: 006 antes que 005.

**Sitio (repositorio de producción):** copiar `js/fortnite-owner-preview.js` (puente de Espíritus; el código del Tracker no cambia) y `js/fortnite-owner-ui-v1/espiritus.js` (generado con `tools/build-owner-espiritus.py` desde un árbol limpio), y subir la versión de caché de las cinco páginas de `mundo-03/`. **Publicar el sitio ANTES que la función de borde.**

**Función de borde:** otro trabajo actualiza también las vistas Mi carrera, Ranking e Historial, así que NO se despliega una copia guardada del archivo. En el momento del despliegue se descarga el `previews.ts` vigente, se ejecuta `python3 tools/merge-espiritus-edge.py <vigente> <salida>/espiritus.preview.html <nuevo previews.ts>` (solo reemplaza la vista `espiritus`, comprueba que las demás quedan idénticas) y se despliega con el `index.ts` vigente sin cambios.

**Activación del guardado:** `SPIRITS_FEATURES` en el padre queda en `false` (solo lectura, sin llamadas RPC) hasta que las migraciones estén aplicadas y las combinaciones confirmadas.

### Resultado del lanzamiento PUBLIC (2026-12-05, producción `zhegmjppvpgvrnhlevsc`)

**Hecho y verificado**
- **Migraciones 001–006 aplicadas** (una sola transacción, `espiritus_001_006_acceso_owner_public`). Catálogo de combinaciones vacío (nueva tabla), RLS, límites (30 guardados/min, 60 lecturas/min), retención de 180 días y lista de deseos con compartir voluntario (por defecto desactivado) comprobados.
- **Sitio** publicado en `main` (9b03c6d) sobre el gateway de miembros del Tracker (309459c): el portal lleva a miembros y propietario a `/mundo-03/index.html` («ABIERTO» para miembros, «ACCESO OWNER» para el propietario). Caché `?v=20261205-public2`.
- **Función de borde `geoarmy-fortnite-owner-preview` v2** (`verify_jwt` activo). Vistas de miembro: `access`, `index`, `mi-carrera`, `ranking`, `historial`, `espiritus`; el propietario entra siempre. Un miembro solo entra mientras `spirit_access_v1()` diga `allowed`. Archivos desplegados idénticos byte a byte a los locales; las vistas `index`, `mi-carrera`, `ranking` e `historial` son idénticas a la v1; solo cambió `espiritus`. `RELEASE` sin cambios.
- **`previews.ts` comprimido** (gzip+base64 con líneas numeradas, 53 992 caracteres en lugar de 181 117) para poder desplegarlo. Para el siguiente despliegue usar `python3 tools/pack-previews-gz.py <previews.ts desplegado> <salida> <espiritus.preview.html>`; lee los dos formatos, no toca las demás vistas y comprueba que la salida se descomprime igual.
- **Modo PUBLIC activado** (`access_config.mode = 'public'`; se hizo con SQL de administración porque `spirit_access_set_v1` exige una sesión OWNER). Para volver a cerrar: el propietario ejecuta `spirit_access_set_v1('owner')`.

**Comprobación de permisos reales (sesiones simuladas, con reversión):** miembro con perfil → `access_v1 = {allowed:true, role:member}`, lectura de su colección vacía, ajustes de compartir (`enabled:false`) y lista de miembros vacía; miembro intentando cambiar el modo → `forbidden`; usuario sin perfil → `forbidden`; `anon` → permiso denegado; sin token → 401; origen ajeno → 403; 0 filas guardadas. Pruebas de la autorización de la función: 43/43. Avisos de seguridad de Supabase: solo INFO (RLS sin políticas en tablas privadas, intencional: sin acceso de clientes); ninguno nuevo de nivel WARN/ERROR sobre Espíritus.

**No verificado desde aquí:** sesiones reales de OWNER y de miembro contra la función desplegada (no hay credenciales); armonización visual de Espíritus con el diseño Graphite (se evitó deliberadamente tocar el trabajo del otro chat).

**Sigue cerrado a propósito:** `SPIRITS_FEATURES` = `{enabled:false, wishlist:false, members:false}`. Los miembros ven los 10 espíritus con habilidades, pero no pueden marcar ni guardar hasta que el propietario confirme combinaciones espíritu–variante (más rareza, imágenes, ubicaciones y fechas). Entonces: añadirlas, `node tools/generate-espiritus-catalog-sql.cjs`, aplicar el 002 regenerado y activar `SPIRITS_FEATURES`. PR #7 de geoarmy-knowledge sin fusionar; la página admin de Espíritus no está desplegada.

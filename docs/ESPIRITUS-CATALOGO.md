# Espíritus (Mundo 03) — catálogo y guía de mantenimiento

Sección **Espíritus** de Mundo 03 — hoy muestra «Próximamente — Nueva colección de Infinite»: `mundo-03/espiritus.html` (pin turquesa `#17e0c4` en la escena). Solo entorno TEST (`geoarmy-fortnite`). No toca Tracker, Supabase, producción ni otros mundos; no da recompensas, XP, G-Coins ni V-Bucks.

## Archivos
| Archivo | Función |
|---|---|
| `mundo-03/espiritus.html` | Página (cabecera original, «← Volver al Mundo 03», pastilla TEST) |
| `mundo-03/css/espiritus.css` | Estilo premium (reutiliza `mi-carrera.css` / `m3f-ui.js`) |
| `mundo-03/css/pin-espiritus.css` | 7.º pin y reparto vertical 2-2-2-1 (`pines.css` no se modifica) |
| `mundo-03/js/espiritus.js` | Controlador (render, filtros, guardado manual con indicadores) |
| `mundo-03/js/espiritus-progress.js` | Adaptador de progreso en la cuenta (Supabase, desactivado por defecto) |
| `mundo-03/js/espiritus-progress-mock.js`, `espiritus-sim.js` | Solo TEST (`@gaf-test-only`): cuenta sintética y simulador |
| `mundo-03/js/espiritus-ficha.js`, `espiritus-share.js` | Ficha individual y «Compartir colección» (PNG) — ver `ESPIRITUS-V2.md` |
| `mundo-03/admin-espiritus.html` (+ css/js) | Administrador local del catálogo (`@gaf-test-only`, sin enlaces; no se publica) — ver `ESPIRITUS-V2.md` |
| `mundo-03/data/espiritus.schema.json`, `tools/validate-espiritus-catalog.js` | Contrato JSON Schema + CLI de validación |
| `mundo-03/js/fortnite-espiritus.js` | Lógica pura (normaliza catálogo, progreso, %, filas/diff/rebase), con pruebas |
| `mundo-03/data/espiritus.json` | **Catálogo independiente** (el único archivo que se edita para añadir contenido) |
| `mundo-03/assets/espiritus/` | Imágenes de las tarjetas (hoy vacía: solo `.gitkeep`) |

> **Schema 3** (generaciones, calendario, disponibilidad y deseos): ver [ESPIRITUS-INFINITE.md](ESPIRITUS-INFINITE.md).

## Añadir contenido sin tocar HTML/CSS/JS
Todo se hace en `data/espiritus.json` (`schema: 1` o `2`; el schema 2 añade campos opcionales —rareza, habilidad, obtención, ubicación, fecha, disponibilidad— descritos en `ESPIRITUS-V2.md`). Se puede editar a mano o con el **Administrador de Espíritus** (`admin-espiritus.html`, local):
- **Variantes** → declararlas en `variants` (`{ "id": "…", "label": "…", "prefix": "…", "color": "#rrggbb" }`). **No hay lista por defecto**: un espíritu solo puede usar variantes declaradas ahí (si no, se descarta). Aparecen solas en filtros y resumen.
- **Espíritu nuevo** → en `seasons[].spirits`: `{ "id": "slug", "name": "Nombre", "variants": [ { "variant": "base", "image": "assets/espiritus/slug-base.webp" }, … ] }`. Solo se muestran las variantes que declare cada espíritu.
- **Temporada nueva** → añadir a `seasons` con `status: "available"` y `spirits`. Con `status: "coming_soon"` o sin espíritus se muestra «Próxima actualización».
- **Estado actual (2026-12-04):** el catálogo solo contiene **Infinite S1** en `coming_soon`, con `spirits: []` y `variants: []`, y el mensaje «Próximamente — Nueva colección de Infinite» (campo `message`). **No se inventan personajes, cantidades ni variantes.** La colección de One Piece se eliminó por completo (espíritus, imágenes, variantes y crédito de imágenes).
- **Cuando salgan los espíritus de Infinite:** declarar sus variantes reales en `variants`, añadir los espíritus en `seasons[0].spirits`, subir las imágenes a `assets/espiritus/` y cambiar `status` a `available`. Con eso aparecen automáticamente tarjetas, buscador, filtros y resumen.
- **Selector de temporadas:** no se muestra mientras haya una sola temporada; aparece solo si el catálogo tiene 2 o más. Una temporada nueva = nuevo objeto en `seasons`.
- `id`: minúsculas, números y guiones. Imagen: ruta relativa dentro del repo (sin `..` ni esquemas); si falta, la tarjeta muestra «Imagen pendiente».
- Datos inválidos se ignoran de forma defensiva (no rompen la página). El progreso ya guardado se conserva aunque cambie el catálogo (los ids desconocidos se ignoran).

## Progreso
- Se guarda **a mano** con «Guardar progreso» (nunca automáticamente) **en la cuenta del usuario** mediante un adaptador; también «Descartar cambios» y «Reiniciar» (con confirmación; solo cambia el borrador hasta guardar), aviso de cambios sin guardar y avisos de error. En TEST se usa una cuenta sintética y un servidor simulado en el navegador. Diseño completo, tablas, RLS y pruebas: **`docs/ESPIRITUS-PROGRESO.md`**.
- Cada tarjeta = espíritu × variante, con «Conseguido» y «Dominado» independientes; el progreso se guarda por `(temporada, espíritu, variante)`.
- **Regla de oro:** no cambiar nunca el `id` de una temporada, espíritu o variante ya publicada (se puede cambiar el texto, el orden y las imágenes). Comprobar con `python3 tools/verify-espiritus-catalog.py`. Regenerar la lista de escritura del servidor con `node tools/generate-espiritus-catalog-sql.cjs`. Desplegar el SQL y el JSON del mismo commit.
- **Supuestos (confirmar):** «Dominado» implica «Conseguido» (marcar dominado marca conseguido; desmarcar conseguido desmarca dominado). **Porcentaje de colección = conseguidos ÷ total de la temporada** (por temporada; nunca 100 % si falta alguno ni 0 % si hay alguno).

## Imágenes — procedencia y permisos
- Los espíritus son *sprites* de Fortnite, propiedad de **Epic Games, Inc.** No hay licencia propia de uso. La Política de Contenido de Fans de Epic permite uso no comercial con aviso legal obligatorio (visible en la página y editable en `legal.disclaimer`), sin sugerir respaldo oficial, y es revocable.
- Las imágenes provisionales anteriores (recortes de una captura de baja resolución, permiso no verificado) **se eliminaron junto con One Piece**. Las imágenes de Infinite deben venir de una fuente con permiso verificado; al añadirlas, documentar su procedencia en `imageCredit` de la temporada (`owner`, `source`, `permission`, `checked`): la página lo muestra al pie.
- Si una imagen falta, la tarjeta muestra «Imagen pendiente».

## Contenido
**Desde 2026-12-05 el catálogo es el importado de FN Api** (ver «Catálogo importado de FN Api»). Historial anterior: Historial: la versión anterior con la colección One Piece (12 tarjetas de prueba) está en el commit `594860a`.

## Pin y escena
7.º pin turquesa en `mundo-03/index.html` (39 % / 55 % en horizontal). En vertical el reparto pasa a 2-2-2-1 (mínimo 480 px de alto; la página puede desplazarse en móviles muy bajos). Los seis pines existentes conservan color, tamaño, enlace y posición horizontal; solo cambian sus coordenadas verticales para dejar sitio al séptimo.

## Pruebas
Pruebas: en el repo `tools/test-espiritus-progreso.js` (13) y `sql/espiritus-progreso/` (SQL, concurrencia y paridad); locales fuera del repo: lógica pura (25) y QA de navegador (122 de interfaz + 49 de persistencia con usuarios sintéticos: catálogo real «Próximamente» + un catálogo de prueba con espíritus ficticios para verificar tarjetas, filtros, progreso y ampliación por JSON) 


## Catálogo importado de FN Api (2026-12-05)
- **Origen:** FN Api (https://fn-api.cc; servicio independiente, no oficial y no afiliado a Epic Games). Compilación 44.00 (CL 61084164). El proveedor marca el conjunto `complete:false`: **es un catálogo inicial validado, no definitivo**. Cifras: 79 familias / 359 variantes; temporada actual del proveedor 30 familias / 122 variantes; habilitadas 13 / 38 (incluye Nox (Out of Time)).
- **Estructura en nuestro schema 3:** temporadas `infinite-s1` (10 espíritus, 21 combinaciones), `ch7ms`, `ch7s4`, `ch7s3`. Un espíritu que **regresa no se duplica**: vive en la temporada donde se publicó por primera vez y su disponibilidad actual (`available` / `upcoming` / `retired`, «Según FN Api») es un dato aparte. La variante `I` del proveedor es **Infinito** (variante, no rareza). Los 10 espíritus ya publicados conservan sus ids (`fin`, `nox`…) y los textos en español verificados.
- **Mapeo:** `catalog_versions.mapping` guarda por variante el identificador estable del proveedor (`providerFamily`, `providerVariant`, `mappingId`), nuestro `(temporada, espíritu, variante)`, las banderas del proveedor (`enabled`, `registered`, `inVault`, `unvaulted`, `currentSeason`), `firstSeen/lastSeen` y `missing`. Las URL de imagen se guardan solo como referencia.
- **Calendario:** 31 entradas del proveedor, 28 asignadas a tarjetas (llegadas, regresos, retiradas; fechas UTC «Según FN Api»); 3 sin tarjeta no se catalogan, y los 13 marcadores provisionales `upcoming` tampoco. Los regresos se muestran en la pestaña de su temporada original.
- **Importador automático:** Edge `geoarmy-fortnite-catalog-import` (+ `transform.ts`, módulo puro; mismo código que `tools/import-fnapi-espiritus.mjs --from-dir`). 4 peticiones por ejecución, máximo una cada 15 min (cerrojo en la base), `Retry-After` respetado, `User-Agent` propio. Ejecuta pg_cron `espiritus-catalogo-fnapi` cada 6 h (minuto 23) con una clave aleatoria guardada en **Vault** (migración 008); también puede lanzarlo la cuenta OWNER. Los visitantes nunca consultan al proveedor.
- **Qué hace ante un fallo:** si el proveedor falla, responde 429, devuelve `count` inconsistente, lista < 90 % de lo conocido o cambia el contrato (`status`, campos obligatorios, booleanos), **no se guarda nada**: queda la última versión válida y una línea en `catalog_import_log` (`rejected`/`error`). Lo que desaparece de una respuesta se conserva (fusión con la versión previa; la base rechaza `catalog_would_drop_items`). `complete:false` por sí solo **no** bloquea la importación.
- **Servidor:** la lista de escritura `spirit_collection_private.catalog` **solo crece** (007: `INSERT … ON CONFLICT DO NOTHING` derivado del propio catálogo en la misma transacción; sin TRUNCATE). Un espíritu retirado conserva su combinación y el progreso de quien lo consiguió. Lectura para miembros: `spirit_catalog_v1()` (candado de 006); el portal la pide con la sesión del miembro y la coloca en la vista; si falla, la vista usa el catálogo mínimo incrustado (`mundo-03/data/espiritus.fallback.json`, 10 espíritus sin tarjetas).
- **Imágenes (desde 2026-12-05, noche):** alojadas en el sitio, **no** enlazadas al CDN del proveedor. `tools/sync-espiritus-images.mjs` descarga el arte `largeIcon` (o `icon`) de cada combinación desde `cdn.fn-api.cc`, lo convierte a WebP (256 px, calidad 82; ≈3,5 MB las 359) y escribe `mundo-03/assets/espiritus/<id>.webp` + `mundo-03/data/espiritus-images.json` (manifiesto con origen, huellas y fecha). Respeta el límite del proveedor (≈100 peticiones/min, User-Agent propio, `Retry-After`), es reanudable y nunca borra. El portal asigna cada imagen por `<espíritu>-<variante>` solo desde rutas `assets/espiritus/*.webp`, con `loading="lazy"`.
- **Interruptor central (migración 009):** `spirit_collection_private.access_config.images_enabled` (nace APAGADO). Se lee dentro de `spirit_catalog_v1()` → `images.enabled`; si es falso el portal no pide ni el manifiesto ni ninguna imagen y las tarjetas muestran «Imagen pendiente». **Apagar de inmediato** (SQL del propietario): `update spirit_collection_private.access_config set images_enabled = false, images_updated_at = now();` o `select public.spirit_images_set_v1(false);` desde una sesión OWNER. Surte efecto en la siguiente apertura de la página (no hay caché propia). Segundo nivel: `SPIRIT_IMAGES.enabled` en `js/fortnite-owner-preview.js` (requiere publicar). Tercer nivel: vaciar `mundo-03/assets/espiritus/` y el manifiesto en el sitio (los archivos siguen siendo accesibles por URL mientras existan).
- **Permisos y condiciones (comprobados 2026-12-05):** la Fan Content Policy de Epic permite sitios web de fans de acceso libre y sin objetivo comercial (cláusula 1.4), con el aviso oficial en inglés (1.10), sin sugerir respaldo de Epic (1.6) ni parecer un sitio oficial (1.8); Epic puede revocar el permiso en cualquier momento (1.5). Los términos de FN Api (§5, §6, §9) permiten usar sus respuestas, permiten el acceso automatizado dentro de los límites, no otorgan derechos sobre los activos (son de Epic) y no tratan el alojamiento de imágenes; piden (no exigen) atribución. El propietario confirmó (2026-12-05) que la colección es gratuita, igual para todos los miembros, sin beneficios Plus/VIP, sin promoción de suscripciones ni de códigos de creador, y sin vender espíritus ni imágenes. Si eso cambia, apagar el interruptor.
- **Avisos:** el aviso oficial de Epic en inglés (palabra por palabra, `E.EPIC_NOTICE_EN`) se muestra en la página (`#m3fEsLegalEn`; el script lo añade si la vista entregada no lo trae) y en el pie de la imagen para compartir, junto al aviso en español y la atribución a FN Api (también en la línea «Imágenes: FN Api (fn-api.cc). Propiedad de Epic Games, Inc.»).
- **Pruebas de imágenes:** `tools/test-espiritus-imagenes.js` (15 con `--site`/`--portal`), SQL `test/09_imagenes.sql` (19 + reversión) y QA de navegador (18).
- **Derechos y avisos:** aviso de no oficial de Epic + atribución a FN Api en `legal.disclaimer` y en la fuente `fn-api`. La Política de Contenido de Fans de Epic es de uso **no comercial**; si la web monetiza, la decisión es del propietario. El progreso lo registra el miembro a mano: **no está verificado por Fortnite**.
- **Pruebas:** `tools/test-importer-edge.mjs` (28, proveedor y base simulados), `tools/test-espiritus-catalogo-v3.js` (24), `tools/test-espiritus-progreso.js` (13), SQL `sql/espiritus-progreso/run-tests.sh` (007: 35 + reversión). QA de navegador del flujo miembro con catálogo real (simulado el servidor): 9/9.
- **No integrado:** `infinite.json` (mecánicas: niveles, categorías, modificadores) queda aparte; no se mezcla con el pase de batalla.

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
Sin espíritus publicados. Primera colección prevista: Infinite S1 (pendiente de publicación). Historial: la versión anterior con la colección One Piece (12 tarjetas de prueba) está en el commit `594860a`.

## Pin y escena
7.º pin turquesa en `mundo-03/index.html` (39 % / 55 % en horizontal). En vertical el reparto pasa a 2-2-2-1 (mínimo 480 px de alto; la página puede desplazarse en móviles muy bajos). Los seis pines existentes conservan color, tamaño, enlace y posición horizontal; solo cambian sus coordenadas verticales para dejar sitio al séptimo.

## Pruebas
Pruebas: en el repo `tools/test-espiritus-progreso.js` (13) y `sql/espiritus-progreso/` (SQL, concurrencia y paridad); locales fuera del repo: lógica pura (25) y QA de navegador (122 de interfaz + 49 de persistencia con usuarios sintéticos: catálogo real «Próximamente» + un catálogo de prueba con espíritus ficticios para verificar tarjetas, filtros, progreso y ampliación por JSON) 

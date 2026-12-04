# Espíritus (Mundo 03) — catálogo y guía de mantenimiento

Sección **Espíritus** de Mundo 03: `mundo-03/espiritus.html` (pin turquesa `#17e0c4` en la escena). Solo entorno TEST (`geoarmy-fortnite`). No toca Tracker, Supabase, producción ni otros mundos; no da recompensas, XP, G-Coins ni V-Bucks.

## Archivos
| Archivo | Función |
|---|---|
| `mundo-03/espiritus.html` | Página (cabecera original, «← Volver al Mundo 03», pastilla TEST) |
| `mundo-03/css/espiritus.css` | Estilo premium (reutiliza `mi-carrera.css` / `m3f-ui.js`) |
| `mundo-03/css/pin-espiritus.css` | 7.º pin y reparto vertical 2-2-2-1 (`pines.css` no se modifica) |
| `mundo-03/js/espiritus.js` | Controlador (render, filtros, guardado manual) |
| `mundo-03/js/fortnite-espiritus.js` | Lógica pura (normaliza catálogo, progreso, %), con pruebas |
| `mundo-03/data/espiritus.json` | **Catálogo independiente** (el único archivo que se edita para añadir contenido) |
| `mundo-03/assets/espiritus/*.webp` | Imágenes de las tarjetas |

## Añadir contenido sin tocar HTML/CSS/JS
Todo se hace en `data/espiritus.json` (esquema `schema: 1`):
- **Variante nueva** → añadir a `variants`: `{ "id": "mythic", "label": "Mythic", "prefix": "Mythic ", "color": "#ff00ff" }`. Aparece sola en filtros y resumen.
- **Espíritu nuevo** → en `seasons[].spirits`: `{ "id": "slug", "name": "Nombre", "variants": [ { "variant": "base", "image": "assets/espiritus/slug-base.webp" }, … ] }`. Solo se muestran las variantes que declare cada espíritu.
- **Temporada nueva** → añadir a `seasons` con `status: "available"` y `spirits`. Con `status: "coming_soon"` o sin espíritus se muestra «Próxima actualización».
- **Infinite S1** está en `coming_soon` y con `spirits: []`: **no se han inventado espíritus ni variantes**. Cuando se conozcan, basta con rellenarla y poner `status: "available"`.
- `id`: minúsculas, números y guiones. Imagen: ruta relativa dentro del repo (sin `..` ni esquemas); si falta, la tarjeta muestra «Imagen pendiente».
- Datos inválidos se ignoran de forma defensiva (no rompen la página). El progreso ya guardado se conserva aunque cambie el catálogo (los ids desconocidos se ignoran).

## Progreso (solo TEST)
- Se guarda **a mano** con «Guardar progreso» (nunca automáticamente) en `localStorage`, clave `m3f:espiritus:progress`; `env.js` la aísla con el prefijo `gaf-test:`. También hay «Descartar cambios» y «Reiniciar» (con confirmación), aviso de cambios sin guardar y avisos si el almacenamiento falla o el dato está dañado.
- Cada tarjeta = espíritu × variante, con «Conseguido» y «Dominado» independientes.
- **Supuestos (confirmar):** «Dominado» implica «Conseguido» (marcar dominado marca conseguido; desmarcar conseguido desmarca dominado). **Porcentaje de colección = conseguidos ÷ total de la temporada** (por temporada; nunca 100 % si falta alguno ni 0 % si hay alguno).

## Imágenes — procedencia y permisos (verificado 2026-12-04)
- Los espíritus son *sprites* de Fortnite (Capítulo 7, T5 «Treasure Hunters»): propiedad de **Epic Games, Inc.** No hay licencia propia de uso.
- La Política de Contenido de Fans de Epic permite uso no comercial con aviso legal obligatorio, sin sugerir respaldo oficial, y es revocable. Aviso mostrado en la página (también desde el JSON, `legal.disclaimer`).
- Las 12 imágenes actuales son **recortes (183×164) de la captura de referencia aportada por el propietario**. **Permiso/fuente original NO verificados** → uso exclusivo en TEST. Antes de pasar a producción hay que sustituirlas por arte autorizado/de mayor calidad (mismos nombres de archivo, sin tocar nada más) o confirmar el permiso.
- La procedencia queda visible en la página (`imageCredit` del catálogo).

## Contenido inicial
Temporada **One Piece** (nombre indicado por el propietario): Halfpeel'd, Re-Pete y Barry O'Fish × Base/Fortune/Cursed/Gold (12 tarjetas). La captura de referencia estaba cortada en la 3.ª fila: el resto de espíritus se añadirá por JSON.

## Pin y escena
7.º pin turquesa en `mundo-03/index.html` (39 % / 55 % en horizontal). En vertical el reparto pasa a 2-2-2-1 (mínimo 480 px de alto; la página puede desplazarse en móviles muy bajos). Los seis pines existentes conservan color, tamaño, enlace y posición horizontal; solo cambian sus coordenadas verticales para dejar sitio al séptimo.

## Pruebas
Pruebas locales fuera del repo: lógica pura (23 pruebas) y QA de navegador (111 comprobaciones: tarjetas, imágenes, filtros, guardado manual, temporadas, catálogo ampliado, errores, 8 tamaños de pantalla).

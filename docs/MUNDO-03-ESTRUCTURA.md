# Mundo 03 — Fortnite: estructura modular

```
mundo-03/
  index.html                 página raíz del mundo (hoy: marcador «En construcción»)
  css/mundo-03.css           estilos con prefijo propio  m3f-
  js/mundo-03.js             módulo  window.GeoArmyMundo03  (lee solo datos simulados locales)
  data/mundo-03.mock.json    datos simulados (estado del interior y datos del escenario)
  assets/                    aquí irá  portal-infinito.webp
```
Páginas internas futuras: `mundo-03/<pagina>.html` (misma plantilla de `<head>` y rutas relativas `../`).

## Portal dimensional en forma de infinito (∞) — entrada exterior (hecha)
Portada (`index.html` → `.v3-world-slide-03`): enlace `a.m3f-entry` → `mundo-03/index.html`. Estilos en `css/mundo-03-portal.css` (prefijo `m3f-`).
- Imagen: `assets/mundo-03/portal-infinito-1200.webp` y `-640.webp` (alfa real, recortada a su caja transparente; sin fondo, borde ni máscara circular).
- Animación: flotación (`m3fFloat`) + pulso de energía (`m3fPulse`, copia difuminada de la propia imagen); hover/foco/pulsación = más brillo;
  `prefers-reduced-motion` las desactiva.
- Texto HTML real bajo el portal: «MUNDO 03» y «FORTNITE». Escritorio: ancho 340px (480px si ≥1701px) con el mismo hueco que el planeta anterior;
  móvil: `min(360px,86vw)` (≤560px: `min(280px,70vw)`; ≤380px: `min(250px,64vw)`), dentro del carrusel.
## Interior (`mundo-03/index.html`)
- Solo escenario: imagen a pantalla completa `mundo-03/assets/escenario-interior.png` (1672×941, original sin modificar) con `object-fit: cover` (se recorta, nunca se deforma; encuadre `object-position` 62%/64% 50% para mantener el castillo central a la vista en vertical).
- Barra superior = la original de GEO ARMY (`css/v3-theme.css`, mismo marcado que la portada con enlaces `../`) + botón «← Volver al universo» → `../index.html#inicio`. Sin pantalla con scroll.
- `js/mundo-03.js` antepone `../` a los enlaces relativos que `geoarmy-account.js` pinta en el widget de cuenta (p. ej. `mi-geoarmy.html`), sin tocar el archivo compartido.
- Sin títulos grandes, efectos ni decoración. No se conectan estadísticas.
- Al integrar en producción: todo `mundo-03/` es clase A (archivos nuevos); la imagen pesa ~2,9 MB (valorar una versión optimizada aparte).

## Reglas
- Clases con prefijo `m3f-`; **nunca** editar `.v3-world-locked` / `.v3-world-planet-img` (las comparte Mundo 02/03 de producción).
- Rutas relativas o `GEOARMY_SITE_BASE`; nada de `/…` ni `geoarmy-fortnite` escrito a mano en JS.
- Sin llamadas a Supabase/VPS reales; si hace falta un backend, será un proyecto de PRUEBAS aparte (decisión posterior).
- **Casino:** el planeta bloqueado (`world-03.jpg`) ya no se muestra en la portada de PRUEBAS, pero se conserva y su bloque original está en
  `docs/PARCHES-COMPARTIDOS.md`. Antes de integrar a producción hay que decidir dónde vivirá el Casino (proyecto futuro).

## Pines (interior) — V1 estructura, V2 aspecto
Siete pines HTML/CSS/SVG (seis originales + Espíritus) independientes (sin imágenes ni librerías) dentro de `<nav class="m3f-pins">` en `mundo-03/index.html`; estilos en `mundo-03/css/pines.css`.
| Pin | Estado | Color (V2) | X / Y (sobre la imagen) |
|---|---|---|---|
| Mi carrera | `mi-carrera.html` (estadísticas TEST) | cian eléctrico `#1fe3ff` | 25% / 37% |
| Ranking | `ranking.html` (clasificación TEST) | dorado `#ffc83d` | 64% / 33% |
| Historial | `historial.html` (historial TEST) | violeta `#a875ff` | 86% / 40% |
| Misiones | Próximamente | verde esmeralda `#2ee59d` | 18% / 69% |
| Competencias | Próximamente | rojo coral `#ff6b5e` | 49% / 76% |
| Colecciones | Próximamente | rosa magenta `#ff4fd8` | 82% / 69% |
| Espíritus | `espiritus.html` (Infinite: próximamente; ficha y compartir V2, ver `ESPIRITUS-V2.md`) | turquesa `#17e0c4` | 39% / 55% (7.º pin, `css/pin-espiritus.css`) |
- **Horizontal (aspecto ≥ 7:5):** la capa de pines replica exactamente la caja del fondo (`object-fit: cover` + `--m3f-px`), así X/Y son % de la esquina superior izquierda de la imagen aunque se recorte. Cambiar una posición = editar `--x/--y` de ese pin en `pines.css`.
- **Vertical (móvil/tablet):** el fondo se recorta demasiado para fiarse de la imagen; cada pin tiene posición propia (`--mx/--my`, % del área libre bajo cabecera y botón): con siete pines: cuadrícula 2-2-2-1 (`pin-espiritus.css`), o cuadrícula 2×3 (+1) si la pantalla es muy baja (≤600 px). Verificado sin solapes ni recortes de 320×568 a 1920×1080.
- «Próximamente» = `<button aria-disabled="true">` sin enlace. Mi carrera, Ranking, Historial y Espíritus son páginas implementadas (cabecera original y «← Volver al Mundo 03»); `css/seccion.css` solo queda como base de las secciones aún no desarrolladas.
- Solo en pruebas: un `<style>` dentro del bloque `GAF-TEST` de `mundo-03/index.html` mueve la pastilla TEST a la esquina en pantallas horizontales bajas (se elimina al preparar producción).
- **V2 (aspecto, solo `css/pines.css`):** discos ≈ +60 % (`--d`: horizontal `clamp(56px, min(5.6vw, 9.6vh), 108px)`; móvil 64–84 px según ancho; tableta vertical 92 px), fondo oscuro opaco con toque del color, borde de 2,5 px luminoso + resplandor exterior controlado, iconos más grandes (56 %) y gruesos (trazo 2,4), nombres Orbitron 900 con sombra, pulso muy suave (anillo + halo de 4 s, desfasado por pin; sin tocar `transform`) y elevación al hover (−7 px, los «Próximamente» −3 px). Cada pin define `--c` / `--c-rgb`; los «Próximamente» conservan su color.
- **Móvil:** cuadrícula 2×3 cuando el alto ≤ 740 px (zigzag 2-1-2-1 en pantallas más altas); en apaisado bajo (≤ 480 / ≤ 400 px de alto) pines y botón de volver más compactos. Comprobado sin solapes de 320×568 a 1920×1080.
- Para probar en local con la tipografía real (Orbitron/Inter) hay que inyectarla: la fuente de reserva es más estrecha y oculta solapes que en producción sí aparecen.


## Fase 1 — Mi carrera (activa en TEST)
`mi-carrera.html` ya no es un placeholder: estadísticas personales sintéticas con adaptador de datos independiente. Detalle en `docs/MI-CARRERA-DATOS.md`. `ranking.html` es ahora una clasificación competitiva con datos sintéticos (`docs/RANKING-DATOS.md`). `espiritus.html` guarda la colección por usuario mediante un adaptador de progreso (`docs/ESPIRITUS-PROGRESO.md`; SQL en `sql/espiritus-progreso/`, sin aplicar). `historial.html` (Fase 3) muestra el historial de temporadas con datos sintéticos (`docs/HISTORIAL-DATOS.md`). Misiones, Competencias y Colecciones siguen «Próximamente». `espiritus.html` es la colección de espíritus (hoy «Próximamente — Nueva colección de Infinite») con catálogo JSON independiente (`docs/ESPIRITUS-CATALOGO.md`).

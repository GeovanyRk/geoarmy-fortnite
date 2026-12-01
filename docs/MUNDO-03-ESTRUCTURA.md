# Mundo 03 — Fortnite: estructura modular (solo esqueleto)

```
mundo-03/
  index.html                 página raíz del mundo (hoy: marcador «En construcción»)
  css/mundo-03.css           estilos con prefijo propio  m3f-
  js/mundo-03.js             módulo  window.GeoArmyMundo03  (lee solo datos simulados locales)
  data/mundo-03.mock.json    datos simulados (portal.imagen_lista=false hasta tener imagen)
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
- El **interior** (`mundo-03/index.html`) sigue siendo el marcador «En construcción»; aún no hay diseño ni estadísticas.

## Reglas
- Clases con prefijo `m3f-`; **nunca** editar `.v3-world-locked` / `.v3-world-planet-img` (las comparte Mundo 02/03 de producción).
- Rutas relativas o `GEOARMY_SITE_BASE`; nada de `/…` ni `geoarmy-fortnite` escrito a mano en JS.
- Sin llamadas a Supabase/VPS reales; si hace falta un backend, será un proyecto de PRUEBAS aparte (decisión posterior).
- **Casino:** el planeta bloqueado (`world-03.jpg`) ya no se muestra en la portada de PRUEBAS, pero se conserva y su bloque original está en
  `docs/PARCHES-COMPARTIDOS.md`. Antes de integrar a producción hay que decidir dónde vivirá el Casino (proyecto futuro).

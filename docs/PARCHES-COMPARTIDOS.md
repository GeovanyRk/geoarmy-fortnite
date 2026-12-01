# Parches a archivos compartidos con producción

Anotar aquí **cada vez** que se edite un archivo que también existe en producción (clase B de `INTEGRACION-A-PRODUCCION.md`).
Formato: `archivo · zona · qué se añadió o cambió · motivo`.

## 1. `index.html` — entrada exterior del Mundo 03 — Fortnite (2026-12-01)
Dos cambios, nada más:
1. **`<head>`**: una línea nueva justo después de `css/v3-theme.css`:
   `<link rel="stylesheet" href="css/mundo-03-portal.css"/>`
2. **Hueco del Mundo 03** (`.v3-world-slide-03`, dentro de `#v3WorldRow`): el planeta del Casino bloqueado se sustituye por el portal ∞
   (enlace `<a class="m3f-entry" href="mundo-03/index.html">` + imágenes `assets/mundo-03/portal-infinito-{640,1200}.webp` + texto «MUNDO 03» / «FORTNITE»).

Archivos nuevos (clase A, se suben tal cual): `css/mundo-03-portal.css`, `assets/mundo-03/portal-infinito-640.webp`, `assets/mundo-03/portal-infinito-1200.webp`.
No se toca ninguna regla de `css/v3-theme.css` ni de `.v3-world-locked` / `.v3-world-planet-img`.

Comprobado: los rectángulos de Mundo 01, Mundo 02, cabecera y pie quedan idénticos (1920 / 1366 / 1301 / 820 / 390 px); en escritorio el portal
ocupa en la fila el mismo hueco que el planeta anterior (300px / 460px; el portal sobresale con margen negativo).

### Bloque ORIGINAL retirado (Casino bloqueado) — para restaurarlo o reubicarlo
`world-03.jpg` (1254×1254, PNG con extensión .jpg) **se conserva en el repo sin tocar**. El Casino queda como **proyecto futuro**.
```html
        <!-- Mundo 03: bloqueado, próximo evento (decorativo por ahora) -->
        <div class="v3-world-slide v3-world-slide-03">
        <div class="v3-world-locked" data-reveal>
          <img src="world-03.jpg" alt="Mundo 03 — Próximamente" class="v3-world-planet-img" loading="lazy"/>
        </div>
        </div>
```

# Entorno TEST — FORTNITE: cómo está aislado

`geoarmy.tv/`, `geoarmy.tv/geoarmy-v2/` y `geoarmy.tv/geoarmy-fortnite/` son **el mismo origen** del navegador: comparten
`localStorage`, `sessionStorage` y cookies. Por eso el aislamiento se hace en código (`js/fortnite-test/env.js`, primer
script de cada `<head>`).

| Riesgo | Medida | Verificado |
|---|---|---|
| Sesiones / storage compartidos entre rutas | `localStorage` y `sessionStorage` con prefijo `gaf-test:` (incluye las claves de Supabase Auth). `clear()` solo borra claves `gaf-test:` | Sí: una clave de «producción» sembrada a mano sobrevive a `clear()`; las claves reales del navegador llevan el prefijo |
| Cookies | El sitio no usa cookies (auditoría) | `grep document.cookie` = 0 |
| Supabase de producción | `supabase.createClient()` devuelve un cliente **simulado** (sin red, sin sesión). La URL/llave reales no existen en este repo; la URL es `supabase-disabled.invalid` | Sí |
| VPS / tienda-server (G-Coins, canjes, piñatas) | Host reescrito a `vps-disabled.invalid` + `fetch` bloqueado (503 simulado) | Sí |
| Twitch API/OAuth, Giphy, pagos Square | `fetch` bloqueado; clics en enlaces `square.link`/OAuth anulados; tienda y piñatas son **stubs** | Sí |
| Google Analytics de producción | Scripts `gtag` eliminados; `gtag()` vacío | Sí (0 referencias a `G-VT78…`) |
| Indexación duplicada en geoarmy.tv | `<meta name="robots" content="noindex,nofollow">` en todas las páginas | Sí |
| Confusión visual | Pastilla **TEST — FORTNITE** (abajo, centrada) y `[TEST]` en el título | Sí |
| Rutas | Sin rutas absolutas de raíz; `GEOARMY_SITE_BASE='/geoarmy-fortnite/'` | Sí (404 fuera del prefijo en servidor de prueba) |

## Datos simulados
`window.GEOARMY_TEST_MOCKS` (al final de `env.js`): `rpc`, `tables`, `functions`. Lo no definido responde error `TEST_ENV`
(rpc/functions) o lista vacía (tablas). Se rellena **solo** cuando una pantalla del Mundo 03 lo necesite.

## Páginas nuevas
Plantilla mínima del `<head>` (ruta relativa según la profundidad):
```html
<head>
<!-- GAF-TEST:BEGIN -->
<script src="../js/fortnite-test/env.js"></script>
<meta name="robots" content="noindex,nofollow">
<!-- GAF-TEST:END -->
```
Los marcadores permiten quitar el bloque automáticamente al integrar (ver `INTEGRACION-A-PRODUCCION.md`).

## Límites conocidos
- Acceso a storage con sintaxis de propiedad (`localStorage.clave = x`) no se intercepta; el sitio solo usa `getItem/setItem` (auditado).
- Los hosts de fuentes (Google Fonts) y la librería supabase-js por CDN siguen cargando: no son servicios activos de Geo Army.
- Este entorno comparte dominio con producción, pero **no comparte datos**; aun así, no iniciar sesión real aquí (el login está desactivado).
- Pre-existente en producción (no es de este repo): en `comunidad.html`, `js/main.js` falla con «Cannot set properties of null» porque
  espera elementos (`status-dot`, `status-text`, `stream-game`, `stream-viewers`) que esa página no tiene. Se dejó igual para mantener fidelidad.

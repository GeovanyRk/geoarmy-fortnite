# Auditoría de producción (solo lectura) y base de la copia

- Repo auditado: `GeovanyRk/GeovanyRk.github.io`, rama `main`, commit **`b3c88d0`** (2026-12-01,
  «Show confirmed Christmas tree rewards persistently…»). Clon superficial temporal; **no se escribió nada** en producción.
- 301 archivos / 45 MB. Resultado: **252 conservados**, **49 excluidos**, + archivos nuevos de este repo.

## Excluidos (no se copian)
`CNAME` · `admin/**` · `auth/**` (callbacks OAuth) · `tests/**` · `docs/**` de producción · OBS/moderación
(`mod-control.html`, `mod-overlay.html`, `control-room-credits.html`, `ruleta-subs-*.html`, `js/mod-*.js`, `js/ruleta-subs-*.js` salvo
`ruleta-subs-historial.js`, solo lectura) · `plus-autorizacion.html` y `js/geoarmy-plus-authorize.js` · `js/command-center-*.js`,
`js/svv-admin.js`, CSS de esos paneles · `tienda.html` y `pinatas.html` (+ `js/pinata-*`) → **stubs** · `ganadores.json` y
`puntos.json` (datos reales) → `data/*.sample.json` simulados · copias sueltas `js/tienda.html`, `js/ranking.html`.

## Modificados en la copia
- `js/geoarmy-config.js`: reescrito (sin URL/llave de Supabase, base `/geoarmy-fortnite/`, todo apagado).
- `index.html`: eliminado el script de telemetría **Better Stack** (token y `environment: 'production'` de producción).
- Todas las páginas: bloque `GAF-TEST` (env.js + noindex); eliminado Google Analytics; 3 rutas absolutas → relativas;
  hosts `geoarmy.duckdns.org` → `vps-disabled.invalid`; Twitch `client_id` de `js/main.js` neutralizado.

## Hallazgos de la auditoría
- Supabase prod: `zhegmjppvpgvrnhlevsc.supabase.co` (URL+llave publishable en `js/geoarmy-config.js`, pública por diseño).
- VPS: `geoarmy.duckdns.org` (`/api/saldo`, `/api/canjear`, `/api/stream-status`). Pagos: 5 enlaces `square.link` (solo `tienda.html`).
- Claves de storage de producción: `geoarmy_return_to_v1`, `geoarmy_gcoins_cache_v1`, `geoarmy-store-tab`,
  `geoarmy-fortnite-epic-display-name`, `ga_sticker_presets_v1`, `sb-<ref>-auth-token` (supabase-js).
- Producción ya contiene portada navideña y páginas `navidad-*`: la copia las incluye tal cual (solo lectura/visual).
- `world-03.jpg` es en realidad un PNG con extensión `.jpg` (ya conocido); se copió sin tocar.
- Directorio `js/` de producción contiene copias sueltas de `tienda.html` y `ranking.html` (no se copiaron).
- Telemetría de producción: snippet Better Stack en `index.html` (hallado en la verificación previa a la subida; eliminado).
- Rama de producción sin CI/CD ni service worker.

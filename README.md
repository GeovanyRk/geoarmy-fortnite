# geoarmy-fortnite — entorno de pruebas «TEST — FORTNITE» de GEO ARMY

Repositorio **independiente** para desarrollar el **Mundo 03 — Fortnite** y verlo en vivo con GitHub Pages sin tocar
producción (`GeovanyRk.github.io`) ni la beta de fin de año (`geoarmy-v2`).

- **URL de pruebas:** https://geoarmy.tv/geoarmy-fortnite/
- **Base de la copia:** producción `b3c88d0` (2026-12-01) — ver `docs/AUDITORIA-Y-BASE.md`
- **Aislado de:** Supabase de producción, VPS (tienda-server), Twitch API, Google Analytics, billeteras, premios y pagos.
  Todo corre con **datos simulados**.

## Cómo se publica (GitHub Pages)
1. Repo **público** `GeovanyRk/geoarmy-fortnite` con estos archivos en la raíz de la rama `main`.
2. *Settings → Pages → Build and deployment → Deploy from a branch → `main` / `(root)` → Save.*
3. **No añadir archivo `CNAME`** ni poner dominio personalizado en este repo: al ser un repo de proyecto del usuario
   `GeovanyRk`, GitHub lo sirve solo bajo el dominio ya configurado en `GeovanyRk.github.io` → `geoarmy.tv/geoarmy-fortnite/`
   (así funciona también `geoarmy-v2`).

## Estructura
```
index.html, guia.html, comunidad.html, ganadores.html, ranking.html, misiones.html, mi-geoarmy.html,
puntos.html, plus.html, awards-2026.html, onepiece*.html, navidad-*.html, streamer-vs-viewer/   ← copia visual de producción
tienda.html, pinatas.html, mod-control.html          ← STUBS «no disponible en TEST» (módulo económico NO desplegado)
css/  js/  lib/  assets/  Rangos/  rank-badges/  icons/  *.webp|png|jpg   ← recursos de producción sin cambios
js/geoarmy-config.js            ← REEMPLAZADO: sin llaves reales, SITE_BASE='/geoarmy-fortnite/', todo apagado
js/fortnite-test/env.js         ← aislamiento (storage, red, Supabase simulado, analítica, indicador TEST)
data/                           ← datos simulados (ganadores / puntos)
mundo-03/                       ← Mundo 03 modular: portal, escenario con 6 pines; Mi carrera, Ranking e Historial implementados con datos TEST
docs/                           ← ENTORNO-TEST · MUNDO-03-ESTRUCTURA · MI-CARRERA-DATOS · RANKING-DATOS · HISTORIAL-DATOS · ESPIRITUS-CATALOGO · ESPIRITUS-V2 · ESPIRITUS-PROGRESO · INTEGRACION-A-PRODUCCION · AUDITORIA-Y-BASE · PARCHES-COMPARTIDOS
tools/                          ← verify-isolation.py · prepare-for-production.py · verify-espiritus-catalog.py · validate-espiritus-catalog.js · generate-espiritus-catalog-sql.cjs · test-espiritus-progreso.js
sql/espiritus-progreso/         ← PROPUESTA de migración Supabase (tablas + RLS) para guardar la colección de Espíritus: validada en Supabase TEST local, pendiente de autorización para producción
```

## Antes de cada subida
```
python3 tools/verify-isolation.py        # debe terminar en «OK — aislado»
```
Reglas: nunca `CNAME`; nunca la URL/llave de Supabase real; páginas nuevas con rutas **relativas** y el bloque `GAF-TEST`
(ver `docs/ENTORNO-TEST.md`).

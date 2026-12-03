# Mundo 03 · Ranking — datos, reglas y estados (Fase 2)

`mundo-03/ranking.html` es una clasificación competitiva **independiente** del ranking general de GEO ARMY. Todo funciona con datos **sintéticos (TEST)**; no hay datos reales, recompensas, XP, G-Coins ni V-Bucks, ni carrera al nivel 100.

## Una sola fuente de estadísticas
Reutiliza el contrato y la arquitectura de adaptadores de Mi carrera (`docs/MI-CARRERA-DATOS.md`). El ranking solo lee `Stats.overall` (`wins`, `kills`, `matches`, `kd`, `minutesPlayed`): campos que sí proporciona Fortnite-API.com. No se inventa ninguna estadística.
- Fortnite-API.com **no ofrece clasificación global**. El futuro gateway la compondría con las estadísticas de las cuentas **verificadas** de GEO ARMY (la verificación es de GEO ARMY, aquí simulada).
- Las temporadas del selector son las que da la fuente (`season` = temporada actual, `lifetime` = histórico). No se inventan otras.
- «Yo» (`TEST_Geo`) sale del **mismo perfil** que Mi carrera: si juegas partidas simuladas, cambian en ambas páginas.

## Contrato `Leaderboard` (schema 1)
`{schema, source, synthetic, seasons:[{id,label}], rules?:{kdMinMatches}, selfId, sync:{status,lastUpdated,lastAttempt?,error?}, players:[{id,name,verified,scopes:{[seasonId]: Scope|null}}]}`.
Normalización en `js/fortnite-ranking.js` (producción) y `normalizeProfile` comparte `normStats/normScope/normSync` en `js/fortnite-model.js`.

## Reglas
- Solo participan cuentas **verificadas**; las demás se excluyen y se cuentan aparte («10 cuentas sin verificar excluidas»).
- **Ausente ≠ cero**: `null` se muestra «—» y deja al jugador sin clasificar en esa categoría; un `0` puntúa y ordena.
- **K/D**: mínimo de **25 partidas** (provisional). Configurable, por orden de prioridad: `leaderboard.rules.kdMinMatches` → `window.GEOARMY_FORTNITE_RANKING = { kdMinMatches: n }` → 25. Quien no lo alcanza aparece en «Sin clasificar» con su valor y las partidas que le faltan.
- **Orden determinista** (total, independiente del orden de entrada): métrica principal ↓ → criterios por categoría → nombre normalizado (sin acentos/mayúsculas) → nombre → id.
  - Victorias: % de victorias, K/D, eliminaciones · Eliminaciones: K/D, menos partidas · Partidas: victorias, eliminaciones · K/D: más partidas, victorias · Tiempo: partidas, victorias.
  - Comparación con la precisión mostrada (K/D 2 decimales, % 1). Posiciones únicas y consecutivas; la etiqueta «empate» solo avisa de que el puesto se resolvió por criterios.
- Buscador por nombre (sin acentos ni mayúsculas) que conserva la posición real.
- Cambios de posición ▲/▼/nuevo entre dos instantáneas consecutivas.

## Estados
Cargando (esqueleto) · Ranking vacío · Error de API (sin datos) · Error con datos previos · Datos desactualizados · Disponible. Dos ejes (acceso vs. última sincronización correcta), un único botón «Actualizar» y avisos solo informativos.

## Simulador (solo TEST)
`js/ranking-sim.js` + adaptador mock: estado del ranking, estado de Mi cuenta (sin vincular / sin verificar / verificada / privada), «Los demás juegan», «Juego 12 partidas», «Reiniciar». Parámetros `?ranking=ok|loading|empty|error|error_cached|stale` y `?estado=` (reinicia el simulador). 60 jugadores `TEST_*` (+ casos especiales de empates, ceros y ausentes).

## Gateway (⚠ no existe aún; rutas propuestas)
`GET /leaderboard` · `POST /leaderboard/refresh` (opcional). Se ajusta **solo** `mapLeaderboardResponse` en `js/fortnite-adapter-gateway.js`.

## Archivos
Producción: `ranking.html`, `css/ranking.css`, `js/ranking.js`, `js/fortnite-ranking.js`, `js/m3f-ui.js` (+ modelo y adaptador gateway). Solo TEST (`@gaf-test-only`, no se copian a producción): `js/fortnite-adapter-mock.js`, `js/ranking-sim.js`, `js/mi-carrera-sim.js` y los bloques `GAF-TEST`.
`css/ranking.css` se apoya en `css/mi-carrera.css` (acento dorado `#ffc83d`). `m3f-ui.js` repite helpers DOM para no tocar el `mi-carrera.js` aprobado.

Commit funcional: `184296a`.

## Pruebas (Fase 2)
106 comprobaciones de navegador (orden de 5 categorías × 2 temporadas contra `buildRanking`, podio = top 3, empates, ausente/cero, K/D mínimo, búsqueda, teclado, igualdad con Mi carrera, cambios de posición, 6 estados del ranking × 4 de la cuenta, sin scroll horizontal ni solapes de la pastilla TEST en 1920, 1366, 1024, 820, 390, 360, 320 y 844×390) + 12 pruebas del módulo y 9 del adaptador. `tools/verify-isolation.py`: aislado.

# Mundo 03 · Historial de temporadas — datos, reglas y estados (Fase 3)

`mundo-03/historial.html` muestra la temporada actual y las ya cerradas. Todo funciona con datos **sintéticos (TEST)**: temporadas «Temporada TEST n» y usuarios `TEST_*`. No hay datos reales, ni recompensas, XP, G-Coins ni V-Bucks. Acento violeta `#a875ff` (el de su pin); cabecera original de GEO ARMY y botón «← Volver al Mundo 03».

## Una sola fuente de estadísticas
- La **temporada en curso** sale del mismo `Profile.scopes.season` que Mi carrera (mismas cifras en ambas páginas; si juegas partidas simuladas cambian en las dos).
- **Fortnite-API.com solo entrega `season` (la actual) y `lifetime`** en el contrato comprobado. Las **temporadas cerradas proceden del historial que GEO ARMY guarda por su cuenta**: al cerrarse una temporada se conserva su última instantánea.
- **No se presentan acumulados como temporadas**: un registro `basis: 'lifetime'` se rechaza. **No se inventan registros retrospectivos**: si no hay registro, no hay temporada.
- El historial reutiliza `fortnite-model.js` (`Stats`/`Scope`, estado de sincronización y eje de acceso; ahora centralizado en `NS.deriveAccess`, con `deriveView` devolviendo exactamente lo mismo que antes).

## Contrato `History` (schema 1)
`{schema, source, synthetic, link, privacy, sync, seasons:[{id,label,status:'current'|'closed',startedAt?,endedAt?,completeness:'complete'|'partial'|'provisional',recordedFrom?,recordedTo?,basis?:'season',scope:Scope|null,series?:[{at,stats}]}]}`.
Lógica sin DOM ni datos de prueba en `js/fortnite-history.js` (apta para producción): `normalizeHistory`, `deriveHistoryView`, `describeCoverage`, `seasonRecords`, `recordLeaders`, `compareSeasons`, `seasonSeries`, `formatHistoryValue`.

Reglas de normalización: como máximo **una** temporada actual (la actual es siempre provisional y sin cierre); fechas ausentes = `null` («no disponible»); **ausente (`null`) ≠ cero**; series descartadas si caen fuera de la ventana de la temporada, se repiten o tienen contadores decrecientes (una temporada «completa» pasa entonces a «parcial»).

## Indicadores de registro
| Indicador | Significado |
|---|---|
| Completo | Temporada cerrada con registro propio de inicio a cierre |
| Parcial | Cerrada, pero con huecos (cuenta vinculada tras el inicio, instantáneas perdidas o descartadas). Los totales valen «hasta el último registro» |
| Provisional | Temporada en curso: las cifras todavía cambian |
Se muestran en tarjetas (chip + texto, no solo color), en el detalle y en las gráficas (barra sólida / rayada / discontinua).

## Funcionalidades de la página
Resumen (temporadas, completas, actual, última actualización) · tarjetas (actual destacada y cerradas) con victorias, eliminaciones, partidas, muertes, K/D, % de victorias, tiempo, fechas de inicio/cierre («no disponible» cuando faltan) · detalle por temporada con **récords personales** · gráficas SVG (A: una barra por temporada y métrica; B: evolución dentro de la temporada, acumulada o por periodo, línea discontinua en los huecos; tablas ocultas para lector de pantalla; pestañas con teclado ←/→/Inicio/Fin) · **comparación entre dos temporadas** con diferencias (tono bueno/malo/neutro; en muertes bajar es bueno) y avisos (provisional, parcial, duración distinta >1,25×, dato ausente).

### Récords
Solo con las instantáneas propias: diferencia entre dos consecutivas con ≤ 8 días de separación. K/D y % de victorias exigen ≥ 10 partidas en el intervalo. Si la primera instantánea está a ≤ 8 días del inicio, el primer tramo parte de cero. «★ Mejor de tus temporadas» marca el líder (empate → la temporada más reciente). La API **no** entrega partidas individuales, rachas, coronas ni cofres: no hay récords por partida.

## Estados
Cargando (esqueleto) · Usuario nuevo / sin temporadas · Solo temporada actual (sin cerradas) · Datos parciales o ausentes («—») · Error de API (sin datos) · Error con datos previos (atenuado + aviso) · Datos desactualizados · Cuenta sin vincular · Estadísticas privadas · Sin verificar (el historial sigue funcionando). Un único botón «Actualizar/Reintentar».

## Simulador (solo TEST) y cierre de temporada
`js/historial-sim.js` (`@gaf-test-only`) + adaptador mock. Parámetro `?historial=ok|loading|new|current_only|sparse|error|error_cached`. Botones: «Juego 12 partidas», **«Cerrar temporada (simulado)»** y «Reiniciar historial».
Cerrar la temporada: la actual se congela en el historial (completa, con su instantánea final), empieza otra **desde cero** (`db.epoch++`, nueva línea base) y **no se genera ninguna recompensa**. En el mock, el perfil `season` de Mi carrera pasa a `null` hasta que haya partidas nuevas (el acumulado `lifetime` se mantiene); Mi carrera y Ranking siguen funcionando.

## Gateway (futuro, desactivado)
`adapters.gateway.getHistory()` → `GET {baseUrl}/history` → `History`; `refreshHistory()` → `POST {baseUrl}/history/refresh` (opcional, `cfg.supportsHistoryRefresh`). Único punto de traducción: `mapHistoryResponse`. Hasta que exista el gateway, el almacenamiento de temporadas cerradas, su política de cierre y retención están **pendientes de decidir** (ver pendientes de verificación en `geoarmy-knowledge`).

## Archivos
- Producción: `mundo-03/historial.html`, `css/historial.css`, `js/historial.js`, `js/fortnite-history.js` (+ `js/m3f-ui.js`, `js/fortnite-model.js`, adaptador gateway).
- Solo TEST (`@gaf-test-only`, no se copian a producción): `js/fortnite-adapter-mock.js`, `js/historial-sim.js`.

## Pruebas
Unitarias (Node): historial (16), mock del historial (12), ranking (12), mock del ranking (9). QA en navegador: escenarios del historial × estados de cuenta, cierre de temporada, regresión de Mi carrera y Ranking, 8 viewports de 320 a 1920 y 844×390.

# Mi carrera — datos, estados y adaptador (Mundo 03 · Fase 1)

Página: `mundo-03/mi-carrera.html`. Todo el contenido actual es **sintético (TEST)**. No hay conexión con el Fortnite Tracker, Supabase ni el VPS.

## Arquitectura (capas independientes)

| Capa | Archivo | Responsabilidad |
|---|---|---|
| Modelo | `js/fortnite-model.js` | Contrato `Profile`, normalización defensiva, estado derivado (`deriveView`), formato de números/fechas |
| Adaptador gateway | `js/fortnite-adapter-gateway.js` | Esqueleto **desactivado** del gateway real. Único punto de traducción: `mapGatewayResponse` |
| Adaptador mock | `js/fortnite-adapter-mock.js` | **Solo TEST** (`@gaf-test-only`). Datos sintéticos + escenarios |
| Controlador/UI | `js/mi-carrera.js` | Pinta y gestiona acciones; solo habla con el adaptador elegido |
| Simulador | `js/mi-carrera-sim.js` | **Solo TEST**. Selector de estados |
| Estilos | `css/mi-carrera.css` | Prefijo `m3f-` |

La UI nunca conoce el formato del gateway: solo el contrato normalizado.

## Contrato normalizado (schema 1)

```
Profile {
  schema, source: 'mock'|'gateway', synthetic: boolean,
  link:    { state: 'none'|'unverified'|'verified', epicName },
  privacy: { stats: 'public'|'private' } | null,
  sync:    { status: 'idle'|'syncing'|'ok'|'stale'|'error', lastUpdated: ISO, error: {code,message} },
  battlePass: { level, progress(0-100) } | null,
  scopes:  { season: Scope|null, lifetime: Scope|null }
}
Scope { label, overall: Stats, modes: { solo, duo, trio, squad, ltm } }
Stats { wins, kills, matches, deaths, kd, winRate, minutesPlayed }
```

Un modo ausente se muestra como «Sin datos en este periodo», nunca como ceros inventados. K/D y % de victorias solo se derivan si faltan y existen sus ingredientes.

**Fuera del contrato a propósito** (la API no los proporciona): coronas, cofres abiertos, historial por partida, monedas/recompensas. No añadirlos sin confirmar que el gateway los entrega.

## Estados visuales

| Estado | Cómo se produce | Qué se ve |
|---|---|---|
| Sin vincular | `link.state = none` | Banner informativo, formulario de vinculación, KPIs «—» |
| Vinculada sin verificar | `unverified` | Chip ámbar, botón «Verificar cuenta» (solo si el adaptador implementa `verify`) |
| Verificada | `verified` | Chip verde |
| Privada | `privacy.stats = private` | Banner violeta, sin estadísticas |
| Desactualizada | `sync.status = stale` **o** `lastUpdated` > 48 h (`STALE_AFTER_MS`, regla provisional) | Banner ámbar, datos atenuados |
| Error de sincronización | `sync.status = error` | Banner coral + «Reintentar»; si hay datos previos se muestran atenuados |
| Sincronizando | `sync.status = syncing` | Chip y esqueleto de carga |

Simulador (solo TEST): selector «Simulador TEST» o `?estado=verified|unverified|none|syncing_first|private|stale|error|error_initial`.

## Interfaz del adaptador

`getProfile()`, `link(epicName)`, `unlink()`, `refresh()`, `verify()` (opcional). Todos devuelven una promesa con un `Profile` (o rechazan con `{code, message}`).

## Rutas propuestas del gateway (⚠ no existen aún; a confirmar)

`GET /profile` · `POST /link` · `DELETE /link` · `POST /refresh` · `POST /verify`. Se activa con
`window.GEOARMY_FORTNITE_GATEWAY = { enabled: true, baseUrl: '…', supportsVerify: true }`.

## Pasos para conectar el gateway real

1. Fijar el formato real de respuesta y ajustar **solo** `mapGatewayResponse`.
2. Definir autenticación/identidad de usuario (no está decidida).
3. Definir la regla real de «desactualizado».
4. Definir cómo se verifica la propiedad de la cuenta Epic.
5. Cargar el script de configuración del gateway antes de `mi-carrera.js`.
6. Preparar producción con `tools/prepare-for-production.py`: omite los archivos `@gaf-test-only` y quita los bloques `GAF-TEST`.

## Archivos solo-TEST (no van a producción)
`mundo-03/js/fortnite-adapter-mock.js`, `mundo-03/js/mi-carrera-sim.js` (+ los bloques `GAF-TEST` del HTML).

## Fuera de alcance de la Fase 1
Carrera competitiva a nivel 100 y recompensas económicas: **no habilitadas**.

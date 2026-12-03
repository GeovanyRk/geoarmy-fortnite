# Mi carrera — datos, estados y adaptador (Mundo 03 · Fase 1)

Página: `mundo-03/mi-carrera.html`. Última auditoría funcional y visual: commit `d686604` (2026-12-02). Todo el contenido actual es **sintético (TEST)**. No hay conexión con el Fortnite Tracker, Supabase ni el VPS.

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
  sync:    { status: 'idle'|'syncing'|'ok'|'stale'|'error',
             lastUpdated: ISO,      // última sincronización CORRECTA (con estadísticas obtenidas)
             lastAttempt?: ISO,     // último intento, correcto o no
             error: {code,message} },
  battlePass: { level, progress(0-100) } | null,
  scopes:  { season: Scope|null, lifetime: Scope|null }
}
Scope { label, overall: Stats, modes: { solo, duo, trio, squad, ltm } }
Stats { wins, kills, matches, deaths, kd, winRate, minutesPlayed }
```

Un modo ausente se muestra como «Sin datos en este periodo», nunca como ceros inventados. K/D y % de victorias solo se derivan si faltan y existen sus ingredientes.

**Fuera del contrato a propósito** (la API no los proporciona): coronas, cofres abiertos, historial por partida, monedas/recompensas. No añadirlos sin confirmar que el gateway los entrega.

## Dos ejes: acceso actual ≠ última sincronización correcta

`deriveView()` devuelve `access`, que decide qué se muestra como estado actual (chip del encabezado y «Estado de acceso»). **«Sincronizado» ya no existe como estado verde**: un proceso que «terminó» no significa que haya estadísticas.

| `access` | Cuándo | Chip |
|---|---|---|
| `none` | sin cuenta vinculada | Sin datos |
| `syncing` | `sync.status = syncing` (o una acción en curso) | Sincronizando… |
| `error` | `sync.status = error` (prevalece sobre privado: no se sabe) | Error de API |
| `private` | `privacy.stats = private` | Estadísticas privadas |
| `stale` | `status = stale` **o** `lastUpdated` > 48 h (`STALE_AFTER_MS`, regla provisional) | Datos desactualizados |
| `available` | vinculada y con datos | Estadísticas disponibles |
| `unavailable` | vinculada, sin datos y sin error | Sin datos todavía |

La tarjeta **Sincronización** muestra por separado: *Estado de acceso* (chip), *Última sincronización correcta* («Ninguna todavía» si nunca hubo datos) y *Último intento* (solo si difiere de la anterior, con su resultado: falló / sin acceso: estadísticas privadas). Ejemplos: privadas → última correcta «Ninguna todavía», intento «sin acceso»; error con datos → última correcta hace 26 h, último intento «falló».

## Estados visuales

Vínculo (`link.state`): Sin vincular · Sin verificar · Verificada. Con datos sintéticos la verificación se rotula **«Verificada (simulada)»**.

| Simulador (selector) | `?estado=` |
|---|---|
| Cuenta › Sin cuenta vinculada | `none` |
| Cuenta › Cuenta sin verificar (estadísticas disponibles) | `unverified` |
| Cuenta › Cuenta verificada (estadísticas disponibles) | `verified` |
| Acceso › Estadísticas privadas | `private` |
| Acceso › Datos desactualizados | `stale` |
| Acceso › Error de API (con datos previos / sin datos) | `error` / `error_initial` |
| Acceso › Sincronización en curso (con datos previos / primera vez) | `syncing` / `syncing_first` |

## Reglas de interfaz (auditoría 2026-12-02)
- **Un solo botón de actualizar**: vive en la tarjeta Sincronización y cambia de rótulo (*Actualizar ahora* / *Reintentar* si hay error / *Volver a comprobar* si es privado). Los banners solo informan, no tienen botones.
- **Simulación visible**: con `synthetic = true`, la tarjeta de cuenta lleva el sello «Simulación» y una nota; los botones dicen «Vincular (simulado)», «Verificar (simulado)», «Desvincular (simulado)». Con un gateway real (`synthetic = false`) desaparecen.
- **Pastilla TEST**: en esta página se coloca en el flujo, al final del documento (`<style>` dentro del bloque `GAF-TEST` de `mi-carrera.html`); no es fija y nunca tapa contenido.
- La verificación simulada no altera el acceso (privadas o error siguen igual); `?estado=` reinicia el estado del simulador.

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


## Relación con el Historial (Fase 3)
La temporada en curso del Historial sale de `Profile.scopes.season`. `deriveAccess` (en `fortnite-model.js`) concentra el cálculo de acceso/sincronización; `deriveView` devuelve lo mismo que antes. Ver `docs/HISTORIAL-DATOS.md`.

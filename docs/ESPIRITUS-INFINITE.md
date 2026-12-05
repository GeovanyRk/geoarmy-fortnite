# Espíritus Infinite · generaciones, calendario, disponibilidad y lista de deseos

Estado: **candidata para aprobación** (rama `espiritus-infinite-v3`, apilada sobre `integracion/espiritus-v2-progreso`). Nada aplicado en producción ni en Supabase.

## Qué confirmó Epic y qué no
Confirmado en la noticia oficial «Fortnite Infinite: Victory Is Only the Beginning» (fortnite.com): el SpriteDeck registra los espíritus nuevos y «todas las generaciones anteriores», tiene un **calendario de lanzamientos** (lo que llega o sale de la bóveda) y una **lista de deseos** compartible. **No publica** la lista de espíritus de Infinite, fechas concretas, ubicaciones ni habilidades. Por eso el catálogo real sigue sin espíritus, generaciones ni calendario; la herramienta está lista y los datos se cargan solo cuando haya fuente oficial.

## Catálogo schema 3 (aditivo; los schema 1 y 2 siguen válidos)
- `generations[]` (raíz): `{ id, label, note?, current? }`. El orden de la lista es el de la interfaz. Sin lista por defecto.
- `generation` (id) en espíritu o variante (la variante prevalece). Una generación no declarada es error en el validador y se omite en la página.
- `availability`: **Disponible** (`available`), **Próximamente** (`upcoming`), **Retirado temporalmente** (`retired`); `limited` y `unavailable` se conservan por compatibilidad.
- `seasons[].calendar[]`: `{ id, type: release|return|leave, date (YYYY-MM-DD, obligatoria), spirit, variant?, note?, source? (https) }`. Sin fecha válida o sin espíritu = error; sin fuente = aviso. Una entrada con variante afecta solo a esa tarjeta.
- Los ids de temporada/espíritu/variante siguen siendo la clave de persistencia; generaciones y calendario no la tocan.

## Interfaz (Espíritus)
Filtros por **generación**, **disponibilidad**, estado (conseguido, sin conseguir, dominado, sin dominar, **en mi lista de deseos**), variante, espíritu y búsqueda; los filtros sin datos no se muestran. Insignia de disponibilidad y generación en la tarjeta; **calendario** (próximas fechas y plegado de pasadas, con enlace a la fuente); ficha con generación, ubicación, habilidad, método de obtención, disponibilidad y fechas del espíritu. Todo se omite si el catálogo no lo trae.

## Lista de deseos
Casilla «Deseado» en tarjeta y ficha, solo para lo que **no** se tiene (conseguir o dominar lo quita de la lista, en cliente y en servidor). Se guarda con «Guardar progreso» junto al resto. **Compartir lista de deseos** genera un PNG de 1200 px con el mismo módulo que «Compartir colección» (solo lo guardado, sin identificadores). Solo existe si el servidor tiene la migración 004 y la configuración `wishlist: true`; si no, nada de esto aparece.

## Persistencia (coordinar con el backend)
`sql/espiritus-progreso/004_espiritus_deseos.sql` (aditiva; `001` no se toca): `wished boolean not null default false`, constraint `not (wished and owned)`, `old_wished/new_wished` en el historial; reemplaza `spirit_collection_get` y `apply_changes` (mismas firmas). Sin cambios: catálogo permitido (los deseos de elementos fuera de él se rechazan con `invalid_catalog_item`), 30 guardados/minuto, sesión esperada, retención de 180 días, Realtime desactivado, RLS y permisos. Compatibilidad: sin `wished` en la petición se conserva el valor del servidor. El adaptador envía `wished` solo con `wishlist: true`. Pendiente: la revisión del backend y repetir `test/04_http.mjs` (Auth/PostgREST reales, PG17).

## Administrador (`@gaf-test-only`, local)
Nuevo panel «Generaciones y calendario»: alta/orden/«vigente» de generaciones (ids publicados bloqueados), selector de generación y disponibilidad por espíritu/variante, entradas de calendario con tipo, fecha, espíritu, variante, nota y fuente https. El paquete exportado (schema 3) y `REVISION.md` resumen generaciones y fechas y avisan de fechas sin fuente. Mantener catálogo = editar y subir un paquete; sin tocar HTML/CSS/JS.

## Pruebas (todas con datos sintéticos, fuera de producción)
`node tools/test-espiritus-catalogo-v3.js` (19) · `node tools/test-espiritus-progreso.js` (13) · `sql/espiritus-progreso/run-tests.sh` (68 + concurrencia + paridad ×2 + 19 de 004 + reversiones) · navegador: 38 (+18 sin soporte de deseos) en la página y 26 en el administrador, más la regresión previa (V2, guardado, integración, Historial, Ranking, Mi carrera).

# Espíritus V2 — ficha, compartir colección y Administrador de catálogo

Ampliación de la sección **Espíritus** (solo **Infinite S1**) de Mundo 03, en `geoarmy-fortnite` (entorno TEST). Mantiene el diseño e identidad propios de GEO ARMY; no copia código ni imágenes de terceros (la referencia, fnsprites.info, solo inspira la *funcionalidad*). **No toca** producción, Supabase, Tracker, economía, XP, los siete pines ni el escenario. V2 por sí sola no modificó las RPC/SQL ni el adaptador de persistencia; la versión unificada con el guardado permanente se describe en `ESPIRITUS-PROGRESO.md` (sección «Integración con Espíritus V2»).

El **JSON sigue siendo la fuente oficial** del catálogo (`mundo-03/data/espiritus.json`).

## 1. Catálogo schema 2 (compatible con schema 1)
Schema 2 solo **añade campos opcionales**; un catálogo schema 1 sigue funcionando sin cambios. Todo campo desconocido se **omite** (nunca se inventa, ni se muestra «—»/«N/D»).

| Campo | Dónde | Notas |
|---|---|---|
| `rarities[]` | catálogo | `{id,label,color?}` opcional; `rarity` puede ser un id de esta lista o texto libre |
| `rarity` | espíritu o variante | |
| `ability` | espíritu o variante | texto, o `{name,text}` |
| `obtain` | espíritu o variante | método de obtención |
| `location` | espíritu o variante | solo si corresponde |
| `added` | espíritu o variante | fecha `YYYY-MM-DD` (fecha de incorporación) |
| `availability` | espíritu o variante | `available · limited · upcoming · retired · unavailable` |
| `availabilityNote` | espíritu o variante | texto breve |

El dato de la **variante sustituye** al del espíritu campo a campo (p. ej. una variante «Gold» con otra rareza).

### Contrato y validación (punto de coordinación con la validación del servidor)
Para que la validación del servidor (lista `spirit_collection_private.catalog` de la candidata de guardado) y el catálogo no diverjan, el contrato es **uno solo**:
- **Estructura:** `mundo-03/data/espiritus.schema.json` (JSON Schema 2020-12; `unevaluatedProperties:false` en espíritu e ítem).
- **Reglas que JSON Schema no expresa** (unicidad, referencias, fechas reales, límites, imágenes): `GeoArmyEspiritus.validateCatalog(raw, {onlySeasons, imageExists})` en `js/fortnite-espiritus.js` — el *mismo* validador que usan el administrador y la CLI.
- **CLI:** `node tools/validate-espiritus-catalog.js [archivo] [--root dir] [--allow-other-seasons] [--strict]` (por defecto solo `infinite-s1`; sale 0 válido · 1 errores/avisos con `--strict` · 2 no se pudo leer).
- **Ids estables** (idéntica regla que el SQL): `^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$`. El progreso se guarda por `(temporada, espíritu, variante)`; **nunca cambiar un id publicado** (`python3 tools/verify-espiritus-catalog.py` lo comprueba; retirar un id requiere `--allow-retire` y aprobación).
- **Límite:** 5000 tarjetas por temporada (igual que el servidor).
- La forma de exportación estable es `canonicalCatalog` (orden de campos fijo, sin vacíos ni campos internos), pensada para diffs limpios en git.

## 2. Ficha individual
Al pulsar el **nombre** o la **imagen** de una tarjeta se abre una ficha modal accesible (`role="dialog"`, `aria-modal`, trampa de foco, Escape, clic fuera, el foco vuelve a la tarjeta, anterior/siguiente dentro de lo filtrado). Muestra imagen ampliada, nombre, variante, rareza, habilidad, obtención, ubicación, fecha de incorporación, disponibilidad y los interruptores **Conseguido / Dominado** (editan el mismo borrador que las tarjetas; con la misma regla Dominado ⇒ Conseguido). Todos los datos salen del catálogo JSON; los textos se insertan como texto (nunca HTML). En móvil se muestra como hoja inferior.
Archivos: `js/espiritus-ficha.js`, estilos `.m3f-fx-*` en `css/espiritus.css`.

## 3. Compartir colección
Botón **«Compartir colección»** (activo con sesión y progreso cargado). Tres opciones:
1. **Mi colección completa** — todos los espíritus de la temporada.
2. **Espíritus que me faltan** — los **no conseguidos**.
3. **Espíritus que me falta dominar** — los **conseguidos pero no dominados**.

Genera un **PNG de 1200 px** en el navegador (canvas) con el logo de GEO ARMY, la temporada, las imágenes, los nombres y el porcentaje de progreso (conseguidos y dominados). Se puede **descargar**, **compartir** (Web Share API con archivo cuando el navegador lo admite), **copiar la imagen**, y enlaces de texto a X/WhatsApp. Máx. 300 espíritus por imagen.
**Privacidad:** usa únicamente el **progreso guardado** (no el borrador sin guardar) y **no incluye identificadores privados** ni nombre de usuario (comprobado en pruebas: el PNG no contiene ids ni nombres de cuenta).
Archivos: `js/espiritus-share.js`, estilos `.m3f-sh-*`. *(Supuesto a confirmar: las definiciones de «me faltan» y «me falta dominar» de arriba.)*

## 4. Administrador de Espíritus (herramienta local)
`mundo-03/admin-espiritus.html` (+ `css/admin-espiritus.css`, `js/admin-espiritus.js`, `js/admin-zip.js`). Es una herramienta **local y privada**:
- **No publica nada**, no usa Supabase, no guarda credenciales ni tokens; no hace peticiones externas.
- Está marcada `@gaf-test-only` (la copia de producción de `prepare-for-production.py` la **omite**), con `noindex` y **sin enlaces** desde ninguna página. *Aviso:* el repositorio es público, así que la URL de pruebas es accesible si se conoce, pero la herramienta no contiene datos privados ni puede escribir en ningún sitio.
- Solo **Infinite S1**.

Funciones: añadir/editar espíritus y variantes (las variantes y rarezas se declaran explícitamente: no hay lista por defecto); cargar y previsualizar imágenes (por defecto se convierten a **WebP ≤ 512 px** y se nombran `assets/espiritus/<espíritu>-<variante>.webp`; también carga múltiple por nombre); editar habilidad, método de obtención, ubicación, fecha, disponibilidad y nota (con sustitución por variante); gestionar estado/mensaje de la temporada y el crédito/permiso de imágenes; **detectar imágenes faltantes** y comprobar si las rutas existen en el sitio; **previsualizar tarjetas** (mismo diseño, estados sin conseguir/conseguido/dominado) y abrir la **ficha**; **importar** (≤ 2 MB, validado) y **exportar** el JSON; **validación en vivo** con el validador común.
**Ids estables:** los ids ya publicados quedan **bloqueados** (solo se edita el texto); los nuevos se proponen desde el nombre; se detectan duplicados e ids no válidos; retirar un elemento publicado exige confirmación explícita y queda registrado.
**Borrador local:** solo el JSON, en el navegador (aislado por `env.js`); las imágenes nuevas hay que volver a cargarlas.

### Paquete para revisión (ZIP)
«Exportar paquete para revisión» genera `espiritus-paquete-AAAA-MM-DD.zip` (escritor ZIP propio, sin librerías) con rutas relativas a la raíz del repo:
`mundo-03/data/espiritus.json` · `mundo-03/assets/espiritus/*` (imágenes nuevas) · `REVISION.md` (resumen, ids añadidos/retirados, imágenes, crédito/permiso, lista de revisión) · `validacion.json` (informe máquina-legible).
Se **bloquea** mientras haya errores de validación (el JSON sale como `espiritus.draft.json`) o retiradas sin confirmar. El propietario revisa y lo sube por el proceso normal (PR); **nada se publica automáticamente**.

### Flujo recomendado
1. Abrir el administrador → «Cargar catálogo publicado» (fija los ids protegidos).
2. Declarar variantes/rarezas reales; añadir espíritus con sus datos e imágenes (con permiso verificado y `imageCredit` completo).
3. Cuando el estado sea correcto: exportar paquete → descomprimir en la raíz del repo → `node tools/validate-espiritus-catalog.js --strict`, `python3 tools/verify-espiritus-catalog.py` y `node tools/generate-espiritus-catalog-sql.cjs` (regenera la lista de escritura del servidor) → PR.

## 5. Pruebas (locales, datos ficticios fuera del repo)
Ficha + compartir 41 · Administrador 45 (ids bloqueados/duplicados/inválidos, WebP, ZIP íntegro y su contenido, bloqueos, sin red externa, móvil) · librería/validador 32 · esquema JSON (ajv) 7 · regresiones: persistencia 49, Espíritus 122, Historial 99, Ranking 106 · en el repo: `tools/test-espiritus-progreso.js` (13) · `tools/verify-isolation.py` OK · `prepare-for-production.py` omite el administrador. Ningún dato ficticio está en el repo.

## 6. Pendiente de decisión del propietario
1. Permiso/fuente de las imágenes de Infinite (el administrador exige documentarlo en `imageCredit`).
2. Datos reales del catálogo de Infinite S1 (no se inventó ninguno: sigue «Próximamente»).
3. Confirmar las definiciones de «me faltan» / «me falta dominar» y el texto/branding del PNG compartido (y si debe incluir una URL).
4. La validación del servidor ya existe en la candidata de guardado (`spirit_collection_private.catalog`, generada con `tools/generate-espiritus-catalog-sql.cjs`, que usa `validateCatalog`); su aplicación en Supabase espera la autorización del propietario.
5. Si se quiere publicar la ficha y «Compartir» en producción: añadir `js/espiritus-ficha.js`, `js/espiritus-share.js`, `data/espiritus.schema.json` y `tools/validate-espiritus-catalog.js` a la lista (ver `INTEGRACION-A-PRODUCCION.md`).

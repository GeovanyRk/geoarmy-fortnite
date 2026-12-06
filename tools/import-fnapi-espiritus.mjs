#!/usr/bin/env node
// Importador de línea de comandos del catálogo de Espíritus (FN Api). Reutiliza el mismo transform.ts que la función Edge programada.
// Uso: node --experimental-strip-types tools/import-fnapi-espiritus.mjs --from-dir <carpeta con sprites.json, sprites-calendar.json, sprites-badges.json, version.json> [--out mundo-03/data/espiritus.json] [--mapping <ruta>] [--prev <catalog.json anterior>]
// No consulta la red (los visitantes tampoco lo hacen: la importación en producción la hace el servidor). Nunca elimina variantes anteriores si se le pasa --prev.
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
const E = createRequire(import.meta.url)('../mundo-03/js/fortnite-espiritus.js');
import { buildCatalog } from '../edge/geoarmy-fortnite-catalog-import/transform.ts';
const a = process.argv.slice(2); const arg = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const dir = arg('--from-dir'); if (!dir) { console.error('Falta --from-dir'); process.exit(2); }
const out = arg('--out', 'mundo-03/data/espiritus.json'); const j = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
const prevPath = arg('--prev'); const prev = prevPath ? { catalog: JSON.parse(fs.readFileSync(prevPath, 'utf8')), mapping: JSON.parse(fs.readFileSync(arg('--prev-mapping'), 'utf8')) } : null;
const r = buildCatalog({ sprites: j('sprites.json'), calendar: j('sprites-calendar.json'), badges: j('sprites-badges.json'), version: j('version.json') }, prev, { now: arg('--now', new Date().toISOString()) });
fs.writeFileSync(out, JSON.stringify(E.canonicalCatalog(r.catalog), null, 1) + '\n');   // forma canónica del sitio (mismo contenido que guarda el servidor)
if (arg('--mapping')) fs.writeFileSync(arg('--mapping'), JSON.stringify(r.mapping, null, 1) + '\n');
console.log('OK', out, JSON.stringify(r.meta.counts), 'combinaciones:', r.report.itemCount, 'calendario:', r.report.calendarEntries, '(sin asignar', r.report.calendarUnmapped + ')');

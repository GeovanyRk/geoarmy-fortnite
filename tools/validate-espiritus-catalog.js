#!/usr/bin/env node
/* Validación ESTRICTA del catálogo de Espíritus (la misma que usa el administrador: mundo-03/js/fortnite-espiritus.js → validateCatalog).
   Uso:  node tools/validate-espiritus-catalog.js [ruta-catalogo.json] [--root <carpeta mundo-03>] [--allow-other-seasons] [--strict]
   - Sin ruta: valida mundo-03/data/espiritus.json.
   - Comprueba que las imágenes referenciadas existan en <root> (por defecto, la carpeta que contiene el catálogo, un nivel arriba de data/).
   - Por defecto solo admite la temporada infinite-s1 (restricción vigente); --allow-other-seasons la levanta.
   - --strict: los avisos también hacen fallar (útil antes de publicar).
   Salida: 0 = válido · 1 = errores (o avisos con --strict) · 2 = no se pudo leer. */
'use strict';
const fs = require('fs'), path = require('path');
const E = require(path.join(__dirname, '../mundo-03/js/fortnite-espiritus.js'));
const args = process.argv.slice(2), flag = n => args.includes(n);
const rootIdx = args.indexOf('--root'), rootArg = rootIdx >= 0 ? args[rootIdx + 1] : null;
const file = args.filter((a, i) => !a.startsWith('--') && i !== rootIdx + 1)[0] || path.join(__dirname, '../mundo-03/data/espiritus.json');
let raw;
try { raw = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { console.error('No se pudo leer/parsear ' + file + ': ' + e.message); process.exit(2); }
const root = rootArg ? path.resolve(rootArg) : path.resolve(path.dirname(file), '..');
const res = E.validateCatalog(raw, { onlySeasons: flag('--allow-other-seasons') ? null : ['infinite-s1'], imageExists: p => fs.existsSync(path.join(root, p)) });
res.errors.forEach(e => console.log('✖ ' + e.path + ': ' + e.msg)); res.warnings.forEach(w => console.log('! ' + w.path + ': ' + w.msg));
console.log(`${res.stats.seasons} temporada(s) · ${res.stats.spirits} espíritu(s) · ${res.stats.items} tarjeta(s) · imágenes encontradas ${res.stats.imagesFound} · faltantes ${res.stats.imagesMissing}`);
console.log(res.errors.length ? `✖ ${res.errors.length} error(es)` : res.warnings.length ? `✔ válido con ${res.warnings.length} aviso(s)` : '✔ catálogo válido');
process.exit(res.errors.length || (flag('--strict') && res.warnings.length) ? 1 : 0);

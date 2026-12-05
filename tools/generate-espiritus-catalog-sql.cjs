'use strict';
/* Genera sql/espiritus-progreso/002_espiritus_catalogo.sql (lista de escritura del servidor) a partir de mundo-03/data/espiritus.json.
   Uso: node tools/generate-espiritus-catalog-sql.cjs [--check] [--catalog archivo.json] [--out archivo.sql]
   Antes de generar ejecuta el validador estricto (validateCatalog, solo infinite-s1): con errores NO genera nada.
   Los campos nuevos de schema 2 (rareza, habilidad, disponibilidad…) no intervienen: la lista son combinaciones (temporada, espíritu, variante)
   de las temporadas con estado «available». No aplica nada en ninguna base de datos. */
const fs = require('node:fs');
const path = require('node:path');
const { normalizeCatalog, validateCatalog } = require('../mundo-03/js/fortnite-espiritus.js');

const root = path.join(__dirname, '..');
const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] ? path.resolve(args[i + 1]) : def; };
const source = opt('--catalog', path.join(root, 'mundo-03/data/espiritus.json'));
const target = opt('--out', path.join(root, 'sql/espiritus-progreso/002_espiritus_catalogo.sql'));
const raw = JSON.parse(fs.readFileSync(source, 'utf8'));

// Las imágenes no condicionan la lista de escritura: solo se exigen los errores estructurales (ids, duplicados, referencias, fechas…).
const check = validateCatalog(raw, { onlySeasons: ['infinite-s1'], imageExists: () => true });
if (check.errors.length) {
  console.error('El catálogo no es válido; no se genera el SQL:');
  check.errors.slice(0, 20).forEach(e => console.error(' - ' + e.path + ': ' + e.msg));
  process.exit(1);
}

const catalog = normalizeCatalog(raw);
const sqlId = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const tuple = (...ids) => {
  if (ids.some(id => typeof id !== 'string' || !sqlId.test(id))) throw new Error('Identificador inválido en el catálogo');
  return '(' + ids.map(id => "'" + id + "'").join(', ') + ')';
};
const rows = catalog.seasons.filter(season => season.status === 'available')
  .flatMap(season => season.items.map(item => tuple(season.id, item.spiritId, item.variant))).sort();
if (new Set(rows).size !== rows.length) throw new Error('Combinaciones duplicadas en el catálogo');
if (rows.length > 5000) throw new Error("El catálogo supera 5000 combinaciones (límite de filas por cuenta)");

const sql = [
  '-- Generado por tools/generate-espiritus-catalog-sql.cjs a partir de mundo-03/data/espiritus.json.',
  '-- Reemplaza solo la lista de escritura del catálogo. Conserva las marcas y el historial.',
  'begin;',
  'truncate table spirit_collection_private.catalog;',
  rows.length ? 'insert into spirit_collection_private.catalog (season_id, spirit_id, variant_id) values\n  ' + rows.join(',\n  ') + ';' : '-- El catálogo vigente no contiene combinaciones publicadas.',
  'commit;',
  '',
].join('\n');

if (args.includes('--check')) {
  if (!fs.existsSync(target) || fs.readFileSync(target, 'utf8') !== sql) { console.error('El SQL de catálogo está desactualizado'); process.exit(1); }
  console.log('SQL de catálogo al día (' + rows.length + ' combinaciones).');
} else {
  fs.writeFileSync(target, sql);
  console.log('Generado ' + path.relative(root, target) + ' (' + rows.length + ' combinaciones).');
}

'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { normalizeCatalog } = require('../mundo-03/js/fortnite-espiritus.js');

const root = path.join(__dirname, '..');
const target = path.join(root, 'sql/espiritus-progreso/002_espiritus_catalogo.sql');
const catalog = normalizeCatalog(JSON.parse(fs.readFileSync(path.join(root, 'mundo-03/data/espiritus.json'), 'utf8')));
const sqlId = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const tuple = (...ids) => {
  if (ids.some(id => typeof id !== 'string' || !sqlId.test(id))) throw new Error('Identificador inválido en el catálogo');
  return '(' + ids.map(id => "'" + id + "'").join(', ') + ')';
};
const rows = catalog.seasons.filter(season => season.status === 'available')
  .flatMap(season => season.items.map(item => tuple(season.id, item.spiritId, item.variant))).sort();

const sql = [
  '-- Generado por tools/generate-espiritus-catalog-sql.cjs a partir de mundo-03/data/espiritus.json.',
  '-- Reemplaza solo la lista de escritura del catálogo. Conserva las marcas y el historial.',
  'begin;',
  'truncate table spirit_collection_private.catalog;',
  rows.length ? 'insert into spirit_collection_private.catalog (season_id, spirit_id, variant_id) values\n  ' + rows.join(',\n  ') + ';' : '-- El catálogo vigente no contiene combinaciones publicadas.',
  'commit;',
  '',
].join('\n');

if (process.argv[2] === '--check') {
  if (fs.readFileSync(target, 'utf8') !== sql) throw new Error('El SQL de catálogo está desactualizado');
} else {
  fs.writeFileSync(target, sql);
}

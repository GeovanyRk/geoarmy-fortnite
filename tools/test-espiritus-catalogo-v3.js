'use strict';
/* Pruebas de la librería del catálogo (schema 3): generaciones, disponibilidad, calendario, lista de deseos, filtros y compatibilidad.
   Datos 100 % sintéticos de prueba (no son espíritus reales). Uso: node tools/test-espiritus-catalogo-v3.js */
const assert = require('assert'), path = require('path');
const E = require(path.join(__dirname, '../mundo-03/js/fortnite-espiritus.js'));
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('OK  ' + name); };
const base = () => ({ schema: 3, variants: [{ id: 'base', label: 'Base' }, { id: 'gold', label: 'Gold', prefix: 'Gold ' }],
  generations: [{ id: 'g1', label: 'Gen 1', current: true }, { id: 'g0', label: 'Gen 0' }],
  seasons: [{ id: 'infinite-s1', label: 'Infinite S1', status: 'available', imageCredit: { owner: 'x', permission: 'y' },
    calendar: [{ id: 'c2', type: 'return', date: '2099-02-01', spirit: 'b', source: 'https://example.com/a' }, { id: 'c1', type: 'release', date: '2099-01-01', spirit: 'a', variant: 'gold' }],
    spirits: [{ id: 'a', name: 'A', generation: 'g1', availability: 'available', variants: [{ variant: 'base', image: 'assets/espiritus/a-base.webp' }, { variant: 'gold', image: 'assets/espiritus/a-gold.webp', availability: 'upcoming' }] },
      { id: 'b', name: 'B', generation: 'g0', availability: 'retired', variants: [{ variant: 'base', image: 'assets/espiritus/b-base.webp' }] }] }] });
const v = (c, o) => E.validateCatalog(c, Object.assign({ onlySeasons: ['infinite-s1'], imageExists: () => true }, o));

ok('catálogo schema 3 válido', () => assert.deepStrictEqual(v(base()).errors, []));
ok('normaliza generaciones, disponibilidad y calendario ordenado', () => {
  const c = E.normalizeCatalog(base()), s = c.seasons[0];
  assert.strictEqual(c.schema, 3); assert.deepStrictEqual(c.generations.map(g => g.id), ['g1', 'g0']);
  assert.strictEqual(s.items[1].availability, 'upcoming');                     // la variante prevalece sobre el espíritu
  assert.strictEqual(s.items[0].generation, 'g1'); assert.strictEqual(s.items[0].info.generationLabel, 'Gen 1');
  assert.deepStrictEqual(s.calendar.map(x => x.id), ['c1', 'c2']);
  assert.deepStrictEqual(s.calendar[0].itemIds, ['a-gold']);                   // con variante: solo esa tarjeta
  assert.deepStrictEqual(E.itemCalendar(s, s.items[2]).map(x => x.id), ['c2']);
});
ok('etiquetas oficiales de disponibilidad', () => assert.deepStrictEqual(E.AVAILABILITY_MAIN.map(E.availabilityLabel), ['Disponible', 'Próximamente', 'Retirado temporalmente']));
ok('generación no declarada: error en el validador y se omite al normalizar', () => {
  const c = base(); c.seasons[0].spirits[0].generation = 'nope'; assert.ok(v(c).errors.some(e => /generación/.test(e.msg)));
  assert.strictEqual(E.normalizeCatalog(c).seasons[0].items[0].generation, null);
});
ok('calendario: fecha, espíritu, tipo y fuente obligatorios/válidos', () => {
  const c = base(); c.seasons[0].calendar.push({ id: 'x', type: 'raro', date: '2099-13-01', spirit: 'zz', source: 'http://mal' });
  const m = v(c).errors.map(e => e.msg).join('|'); assert.ok(/tipo/.test(m) && /fecha/.test(m) && /espíritu no existe/.test(m) && /https/.test(m));
  const n2 = E.normalizeCatalog(c); assert.strictEqual(n2.seasons[0].calendar.length, 2);            // las entradas inválidas no se muestran
});
ok('calendario sin fuente: aviso (no error); variante inexistente: error', () => {
  const c = base(); assert.ok(v(c).warnings.some(w => /fuente/.test(w.msg)));
  c.seasons[0].calendar[0].variant = 'gold'; assert.ok(v(c).errors.some(e => /variante/.test(e.msg)));
});
ok('calendarView separa próximas y pasadas', () => {
  const s = E.normalizeCatalog(base()).seasons[0], w = E.calendarView(s, '2099-01-15');
  assert.deepStrictEqual([w.upcoming.map(x => x.id), w.past.map(x => x.id)], [['c2'], ['c1']]);
});
ok('schema 1 y 2 siguen funcionando', () => {
  const c = { schema: 1, variants: [{ id: 'base', label: 'Base' }], seasons: [{ id: 'infinite-s1', status: 'available', spirits: [{ id: 'a', name: 'A', variants: [{ variant: 'base' }] }] }] };
  assert.strictEqual(E.normalizeCatalog(c).schema, 1); assert.deepStrictEqual(v(c, { imageExists: undefined }).errors, []);
  c.schema = 2; assert.strictEqual(E.normalizeCatalog(c).schema, 2);
});
ok('forma canónica: schema 3, idempotente y conserva generaciones/calendario', () => {
  const k = JSON.stringify(E.canonicalCatalog(base())), o = JSON.parse(k);
  assert.strictEqual(o.schema, 3); assert.strictEqual(o.generations.length, 2); assert.strictEqual(o.seasons[0].calendar.length, 2);
  assert.strictEqual(JSON.stringify(E.canonicalCatalog(o)), k);
});
ok('ids estables: el calendario y las generaciones no cambian las claves de persistencia', () => {
  const a = E.catalogKeys(base()), c = base(); c.seasons[0].calendar = []; c.generations = [];
  assert.deepStrictEqual(Object.keys(E.catalogKeys(c)), Object.keys(a));
});

/* lista de deseos */
const cat = E.normalizeCatalog(base()), s = cat.seasons[0], id = (k) => s.items[k].id;
ok('deseo: solo lo que aún no se tiene', () => {
  const p = E.emptyProgress(); assert.strictEqual(E.setWished(p, s.id, id(0), true), true); assert.ok(E.isWished(p, s.id, id(0)));
  E.setOwned(p, s.id, id(1), true); assert.strictEqual(E.setWished(p, s.id, id(1), true), false); assert.ok(!E.isWished(p, s.id, id(1)));
});
ok('conseguir o dominar quita el deseo; quitar «conseguido» no lo devuelve', () => {
  const p = E.emptyProgress(); E.setWished(p, s.id, id(0), true); E.setOwned(p, s.id, id(0), true); assert.ok(!E.isWished(p, s.id, id(0)));
  E.setOwned(p, s.id, id(0), false); assert.ok(!E.isWished(p, s.id, id(0)));
  E.setWished(p, s.id, id(2), true); E.setMastered(p, s.id, id(2), true); assert.ok(!E.isWished(p, s.id, id(2)) && E.isOwned(p, s.id, id(2)));
});
ok('diffRows incluye wished y base_rev; rowsToProgress lo lee; fila con owned+wished ⇒ gana owned', () => {
  const saved = E.emptyProgress(), d = E.cloneProgress(saved); E.setWished(d, s.id, id(0), true);
  const ch = E.diffRows(saved, d, cat, {}); assert.deepStrictEqual(ch, [{ season: s.id, spirit: 'a', variant: 'base', owned: false, mastered: false, wished: true, base_rev: 0 }]);
  const r = E.rowsToProgress([{ season: s.id, spirit: 'a', variant: 'base', owned: true, mastered: false, wished: true, rev: 1 }, { season: s.id, spirit: 'b', variant: 'base', owned: false, mastered: false, wished: true, rev: 1 }], cat).progress;
  assert.ok(E.isOwned(r, s.id, id(0)) && !E.isWished(r, s.id, id(0)) && E.isWished(r, s.id, id(2)));
});
ok('rebase conserva deseos pendientes y detecta conflicto de deseo', () => {
  const old = E.emptyProgress(), draft = E.cloneProgress(old), server = E.cloneProgress(old);
  E.setWished(draft, s.id, id(0), true); E.setOwned(server, s.id, id(0), true);
  const r = E.rebase(old, draft, server, cat); assert.strictEqual(r.conflicts, 1); assert.ok(E.isWished(r.draft, s.id, id(0)));
});
ok('serializeProgress/parseProgress guardan los deseos y descartan ids desconocidos', () => {
  const p = E.emptyProgress(); E.setWished(p, s.id, id(0), true);
  const t = E.serializeProgress(p, cat, 'x'), back = E.parseProgress(t, cat).progress; assert.ok(E.isWished(back, s.id, id(0)));
  assert.ok(!E.isWished(E.parseProgress(JSON.stringify({ schema: 1, seasons: { [s.id]: { wished: ['nope'] } } }), cat).progress, s.id, 'nope'));
});
ok('filtros: generación, disponibilidad, deseado y combinados', () => {
  const p = E.emptyProgress(); E.setWished(p, s.id, id(2), true);
  const f = o => E.filterItems(s, p, o).map(i => i.id);
  assert.deepStrictEqual(f({ generation: 'g1' }), ['a-base', 'a-gold']); assert.deepStrictEqual(f({ generation: 'none' }), []);
  assert.deepStrictEqual(f({ availability: 'upcoming' }), ['a-gold']); assert.deepStrictEqual(f({ availability: 'retired' }), ['b-base']);
  assert.deepStrictEqual(f({ status: 'wished' }), ['b-base']); assert.deepStrictEqual(f({ status: 'wished', generation: 'g1' }), []);
  assert.deepStrictEqual(E.generationsIn(cat, s).map(g => g.id), ['g1', 'g0']); assert.deepStrictEqual(E.availabilityIn(s).map(a => a.id), ['available', 'upcoming', 'retired']);
});
ok('compartir lista de deseos: solo deseados guardados; resumen con conteo', () => {
  const p = E.emptyProgress(); E.setWished(p, s.id, id(0), true); E.setWished(p, s.id, id(2), true);
  assert.deepStrictEqual(E.shareList(s, p, 'wished').map(i => i.id), ['a-base', 'b-base']); assert.strictEqual(E.shareSummary(s, p).wished, 2);
  assert.ok(E.SHARE_MODES.some(m => m.id === 'wished'));
});
ok('ficha: generación, ubicación, habilidad y obtención solo si existen', () => {
  const c = base(); Object.assign(c.seasons[0].spirits[0], { location: 'Lugar de prueba', ability: { name: 'H', text: 'T' }, obtain: 'O' });
  const f = E.itemFacts(E.normalizeCatalog(c).seasons[0].items[0]).map(x => x.key); assert.deepStrictEqual(f, ['variant', 'generation', 'ability', 'obtain', 'location', 'availability']);
  assert.deepStrictEqual(E.itemFacts(E.normalizeCatalog(base()).seasons[0].items[2]).map(x => x.key), ['variant', 'generation', 'availability']);
});
ok('catálogo mínimo de reserva (espiritus.fallback.json): 10 espíritus con habilidad y fuente, SIN combinaciones ni datos inventados', () => {
  const real = JSON.parse(require('fs').readFileSync(path.join(__dirname, '../mundo-03/data/espiritus.fallback.json'), 'utf8')), c = E.normalizeCatalog(real), s = c.seasons[0];
  assert.deepStrictEqual(s.pending.map(x => x.name), ['Fin', 'Nox', 'Stitchup', 'Fixem', 'Dirk', 'Maddival', 'Specks', 'Burdie', 'Durrry', 'Cammo']);
  assert.deepStrictEqual(c.variants.map(x => x.label), ['Infinito', 'De vuelta']);
  assert.ok(c.variants.every(v => v.effect && v.source === 'nerfradar-fn-v44-00'));
  // sin combinación confirmada: ninguna tarjeta, ninguna clave de persistencia, temporada «próximamente»
  assert.strictEqual(s.items.length, 0); assert.strictEqual(s.spirits.length, 0); assert.strictEqual(s.calendar.length, 0); assert.strictEqual(s.status, 'coming_soon');
  s.pending.forEach(p => { assert.ok(p.info.ability.text && p.info.sourceLabel && p.info.sourceUrl.startsWith('https://nerfradar.com/'));
    ['rarity', 'obtain', 'location', 'added', 'availability', 'availabilityNote'].forEach(k => assert.ok(!(k in p.info), k + ' no se inventa')); });
  assert.deepStrictEqual(E.validateCatalog(real, { onlySeasons: ['infinite-s1'] }).errors, []);
  assert.strictEqual(c.sources.length, 1); assert.ok(/Unvaulted/.test(c.sources[0].note));
  assert.strictEqual(JSON.stringify(E.canonicalCatalog(real)), JSON.stringify(real));      // el JSON publicado es canónico
});
ok('catálogo importado de FN Api: 79 familias / 359 combinaciones, sin errores, canónico, con aviso legal y sin imágenes publicadas', () => {
  const real = JSON.parse(require('fs').readFileSync(path.join(__dirname, '../mundo-03/data/espiritus.json'), 'utf8')), c = E.normalizeCatalog(real);
  assert.deepStrictEqual(E.validateCatalog(real, {}).errors, []);
  assert.strictEqual(c.seasons.length, 4); assert.strictEqual(c.seasons.reduce((n, x) => n + x.spirits.length, 0), 79); assert.strictEqual(c.seasons.reduce((n, x) => n + x.items.length, 0), 359);
  const ids = new Set(); c.seasons.forEach(se => se.spirits.forEach(sp => { assert.ok(!ids.has(se.id + '/' + sp.id), 'espíritu duplicado'); ids.add(se.id + '/' + sp.id); }));
  const all = real.seasons.flatMap(se => se.spirits.flatMap(x => x.variants.map(v => v))), av = k => all.filter(v => v.availability === k).length;
  assert.strictEqual(av('available'), 38); assert.strictEqual(av('available') + av('upcoming'), 122);      // las 122 de la temporada actual; 38 habilitadas
  assert.strictEqual(all.filter(v => v.variant === 'infinito').length, 10, 'variante I = Infinito (no es rareza)');
  assert.ok(all.some(v => /Out of Time/.test(v.name) && v.availability === 'available'), 'Nox (Out of Time) habilitada');
  assert.ok(all.every(v => v.source === 'fn-api' && v.rarity), 'cada tarjeta con fuente y rareza del proveedor');
  assert.ok(real.legal && /no oficial|not affiliated|FN Api/i.test(JSON.stringify(real.legal)), 'aviso y atribución');
  assert.ok(!/https?:\/\/[^"]*\.(png|jpe?g|webp)/i.test(JSON.stringify(real)), 'no se publican URL de imágenes del proveedor');
  assert.strictEqual(JSON.stringify(E.canonicalCatalog(real)), JSON.stringify(real));
});
ok('fuentes: una referencia a una fuente no declarada es error y se descarta; la ficha muestra la fuente', () => {
  const c = base(); c.sources = [{ id: 'src1', label: 'Fuente uno', url: 'https://example.com/x', date: '2026-12-05' }];
  c.seasons[0].spirits[0].source = 'src1'; c.seasons[0].spirits[1].source = 'nope';
  const e = E.validateCatalog(c).errors; assert.ok(e.some(x => /fuente no declarada/.test(x.msg) && /spirits\[1\]/.test(x.path))); assert.ok(!e.some(x => /spirits\[0\]/.test(x.path)));
  const it = E.normalizeCatalog(c).seasons[0].items; assert.strictEqual(it[0].info.sourceLabel, 'Fuente uno');
  assert.ok(E.itemFacts(it[0]).some(x => x.key === 'source' && x.href === 'https://example.com/x'));
  assert.ok(!E.normalizeCatalog(c).seasons[0].items.find(i => i.spiritId === c.seasons[0].spirits[1].id).info.source);
  c.sources[0].url = 'http://inseguro.test/'; assert.ok(E.validateCatalog(c).errors.some(x => /URL https/.test(x.path + x.msg)));
});
ok('filtros: dominados, NO dominados (solo conseguidos sin dominar), deseados', () => {
  const s = E.normalizeCatalog(base()).seasons[0], p = E.emptyProgress(), id = k => s.items[k].id;
  E.setMastered(p, s.id, id(0), true); E.setOwned(p, s.id, id(1), true); E.setWished(p, s.id, id(2), true);
  const f = st => E.filterItems(s, p, { status: st }).map(i => i.id);
  assert.deepStrictEqual(f('mastered'), ['a-base']);
  assert.deepStrictEqual(f('notmastered'), ['a-gold']);                  // «No dominados» = solo lo conseguido que aún no se domina (lo que no tienes NO cuenta)
  assert.deepStrictEqual(f('unmastered'), f('notmastered'));            // alias heredado: mismo resultado
  assert.deepStrictEqual(f('wished'), ['b-base']); assert.deepStrictEqual(f('owned'), ['a-base', 'a-gold']);
  E.setOwned(p, s.id, id(2), true); assert.deepStrictEqual(E.filterItems(s, p, { status: 'notmastered', generation: 'g0', availability: 'retired' }).map(i => i.id), ['b-base']);   // se combinan
  assert.ok(E.STATUSES.some(x => x.id === 'notmastered' && x.label === 'No dominados'));
});
ok('calendario semanal: lunes–domingo, semana en curso, pasadas y orden por fecha y tipo', () => {
  const cal = [['a', 'leave', '2026-12-09'], ['b', 'release', '2026-12-07'], ['c', 'return', '2026-12-13'], ['d', 'release', '2026-12-14'], ['e', 'release', '2026-11-30'], ['f', 'release', '2026-12-09']]
    .map(([sp, t, d], k) => ({ id: 'x' + k, type: t, date: d, spirit: sp }));
  const w = E.calendarWeeks({ calendar: cal }, '2026-12-10');
  assert.deepStrictEqual(w.weeks.map(x => [x.start, x.end, x.current, x.entries.length]), [['2026-12-07', '2026-12-13', true, 4], ['2026-12-14', '2026-12-20', false, 1]]);
  assert.deepStrictEqual(w.weeks[0].entries.map(c => c.spirit), ['b', 'f', 'a', 'c']);             // por fecha; el mismo día: llegada antes que retirada
  assert.deepStrictEqual(w.past.map(x => x.start), ['2026-11-30']);
  assert.strictEqual(E.weekStart('2026-12-13'), '2026-12-07'); assert.strictEqual(E.weekStart('2026-12-14'), '2026-12-14');   // domingo / lunes
  assert.strictEqual(E.weekStart('2027-01-01'), '2026-12-28');                                      // cruce de año
});
ok('regreso sin duplicar: mismo nombre = error; el progreso de un espíritu retirado y devuelto se conserva', () => {
  const dup = base(); dup.seasons[0].spirits.push({ id: 'a2', name: ' á ', variants: [{ variant: 'base' }] });
  assert.ok(v(dup).errors.some(e => /mismo nombre/.test(e.msg)));
  const c0 = E.normalizeCatalog(base()), s0 = c0.seasons[0], p = E.emptyProgress(); E.setMastered(p, s0.id, 'b-base', true);
  const retired = base(); retired.seasons[0].spirits = retired.seasons[0].spirits.filter(x => x.id !== 'b');                // sale del catálogo
  const c1 = E.normalizeCatalog(retired); assert.ok(!c1.seasons[0].items.some(i => i.id === 'b-base'));
  const back = E.normalizeCatalog(base()), sb = back.seasons[0];                                                              // regresa con el MISMO id
  assert.strictEqual(sb.items.filter(i => i.spiritId === 'b').length, 1);
  assert.ok(E.isOwned(p, sb.id, 'b-base') && E.isMastered(p, sb.id, 'b-base'));                                                // progreso intacto
  assert.strictEqual(E.seasonStats(sb, p, back).owned, 1);                                                                       // y contado una sola vez
});
console.log('\nTOTAL ' + n);

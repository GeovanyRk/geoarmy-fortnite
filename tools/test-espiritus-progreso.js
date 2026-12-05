#!/usr/bin/env node
/* Pruebas unitarias de las funciones de persistencia por filas de mundo-03/js/fortnite-espiritus.js (sin navegador, sin red).
   Uso: node tools/test-espiritus-progreso.js */
'use strict';
const assert = require('assert'), path = require('path');
const E = require(path.join(__dirname, '../mundo-03/js/fortnite-espiritus.js'));
let n = 0; const ok = m => { n++; console.log('OK  ' + m); };
const raw = { schema: 1, variants: [{ id: 'base', label: 'Base' }, { id: 'gold', label: 'Gold', prefix: 'Gold ' }],
  seasons: [{ id: 's1', label: 'S1', status: 'available', spirits: [
    { id: 'a', name: 'A', variants: [{ variant: 'base' }, { variant: 'gold' }] }, { id: 'b', name: 'B', variants: [{ variant: 'base' }] }] }] };
const C = E.normalizeCatalog(raw), S = 's1', id = (sp, v) => C.seasons[0].items.filter(i => i.spiritId === sp && i.variant === v)[0].id;

// filas → progreso
const rows = [{ season: 's1', spirit: 'a', variant: 'base', owned: true, mastered: false, rev: 2, updated_at: '2026-12-01T10:00:00Z' },
  { season: 's1', spirit: 'a', variant: 'gold', owned: true, mastered: true, rev: 1, updated_at: '2026-12-03T10:00:00Z' },
  { season: 's1', spirit: 'zz', variant: 'base', owned: true, mastered: true, rev: 4, updated_at: '2026-12-02T10:00:00Z' },   // huérfana: no está en el catálogo
  { season: 'viejo', spirit: 'a', variant: 'base', owned: true, mastered: false, rev: 1 }, null, { season: 1 }];
const r = E.rowsToProgress(rows, C);
assert(E.isOwned(r.progress, S, id('a', 'base')) && !E.isMastered(r.progress, S, id('a', 'base'))); assert(E.isMastered(r.progress, S, id('a', 'gold')));
assert(!E.isOwned(r.progress, S, id('b', 'base'))); ok('rowsToProgress: lee las filas por (temporada, espíritu, variante)');
assert.equal(r.orphans, 2); assert.equal(r.progress.savedAt, '2026-12-03T10:00:00Z'); assert.equal(r.revs['s1|a|base'], 2); ok('filas huérfanas contadas (no se pierden), última fecha y revisiones');
assert.deepEqual(E.rowsToProgress(null, C).progress.seasons, {}); assert.equal(E.rowsToProgress(undefined, C).orphans, 0); ok('entrada vacía o inválida no rompe');

// diff
const saved = r.progress, draft = E.cloneProgress(saved);
assert.deepEqual(E.diffRows(saved, draft, C, r.revs), []); ok('diffRows: sin cambios ⇒ nada que guardar');
E.setOwned(draft, S, id('b', 'base'), true); E.setMastered(draft, S, id('a', 'base'), true); E.setOwned(draft, S, id('a', 'gold'), false);
const d = E.diffRows(saved, draft, C, r.revs).sort((x, y) => (x.spirit + x.variant).localeCompare(y.spirit + y.variant));
assert.deepEqual(d, [{ season: 's1', spirit: 'a', variant: 'base', owned: true, mastered: true, wished: false, base_rev: 2 },
  { season: 's1', spirit: 'a', variant: 'gold', owned: false, mastered: false, wished: false, base_rev: 1 }, { season: 's1', spirit: 'b', variant: 'base', owned: true, mastered: false, wished: false, base_rev: 0 }]); ok('diffRows: solo lo cambiado, con base_rev (0 si la fila es nueva)');
assert(d.every(c => !(c.spirit === 'zz'))); ok('diffRows: nunca incluye filas huérfanas (un guardado no las toca)');

// applyRows
const p2 = E.cloneProgress(saved), rv = Object.assign({}, r.revs);
E.applyRows(p2, rv, [{ season: 's1', spirit: 'b', variant: 'base', owned: true, mastered: false, rev: 1 }, { season: 's1', spirit: 'zz', variant: 'base', owned: false, mastered: false, rev: 9 }], C);
assert(E.isOwned(p2, S, id('b', 'base'))); assert.equal(rv['s1|b|base'], 1); assert.equal(rv['s1|zz|base'], undefined); ok('applyRows: aplica filas del servidor e ignora las que el catálogo no conoce');

// rebase
const old = E.cloneProgress(saved), mine = E.cloneProgress(saved); E.setOwned(mine, S, id('b', 'base'), true);   // pendiente mío: B base
const srv = E.cloneProgress(saved); E.setMastered(srv, S, id('a', 'base'), true);                                    // otro dispositivo: A base dominado
let rb = E.rebase(old, mine, srv, C);
assert(E.isOwned(rb.draft, S, id('b', 'base')) && E.isMastered(rb.draft, S, id('a', 'base'))); assert.equal(rb.conflicts, 0); assert.equal(rb.remoteChanges, 1); ok('rebase: lo remoto entra y lo pendiente se conserva (sin conflicto)');
const srv2 = E.cloneProgress(saved); E.setOwned(srv2, S, id('b', 'base'), true); E.setMastered(srv2, S, id('b', 'base'), true);
const mine2 = E.cloneProgress(saved); E.setOwned(mine2, S, id('b', 'base'), true);
rb = E.rebase(old, mine2, srv2, C); assert.equal(rb.conflicts, 1); assert(E.isOwned(rb.draft, S, id('b', 'base')) && !E.isMastered(rb.draft, S, id('b', 'base'))); ok('rebase: mismo elemento con valores distintos ⇒ conflicto y se conserva la marca del usuario');
const mine3 = E.cloneProgress(saved); E.setOwned(mine3, S, id('b', 'base'), true); const srv3 = E.cloneProgress(saved); E.setOwned(srv3, S, id('b', 'base'), true);
assert.equal(E.rebase(old, mine3, srv3, C).conflicts, 0); ok('rebase: ambos hicieron el mismo cambio ⇒ no es conflicto');

// estabilidad de claves frente a cambios de catálogo
const raw2 = JSON.parse(JSON.stringify(raw)); raw2.seasons[0].spirits.reverse(); raw2.seasons[0].spirits[0].name = 'RENOMBRADO'; raw2.variants[1].label = 'Dorado';
const C2 = E.normalizeCatalog(raw2), r2 = E.rowsToProgress(rows, C2);
assert(E.isMastered(r2.progress, S, C2.seasons[0].items.filter(i => i.spiritId === 'a' && i.variant === 'gold')[0].id)); assert.equal(r2.orphans, 2); ok('reordenar o renombrar en el catálogo no cambia a qué fila pertenece el progreso');
const raw3 = JSON.parse(JSON.stringify(raw)); raw3.seasons[0].spirits = raw3.seasons[0].spirits.filter(s => s.id !== 'b');
const r3 = E.rowsToProgress(rows.concat([{ season: 's1', spirit: 'b', variant: 'base', owned: true, mastered: false, rev: 3 }]), E.normalizeCatalog(raw3));
assert.equal(r3.orphans, 3); ok('retirar un espíritu del catálogo lo convierte en huérfano (se conserva en el servidor), no lo borra');
const raw4 = JSON.parse(JSON.stringify(raw)); raw4.seasons[0].spirits[0].variants.push({ variant: 'base' }); assert.equal(E.normalizeCatalog(raw4).seasons[0].items.length, 3); ok('(espíritu, variante) duplicado en el catálogo se descarta: la clave de persistencia es única');
console.log('TOTAL ' + n);

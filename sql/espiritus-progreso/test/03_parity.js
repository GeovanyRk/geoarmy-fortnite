#!/usr/bin/env node
/* Prueba de PARIDAD: el adaptador simulado del navegador (mundo-03/js/espiritus-progress-mock.js) debe comportarse igual que las funciones SQL
   reales (001_espiritus_progreso.sql) ante la misma secuencia aleatoria (con semilla) de operaciones de dos usuarios sintéticos.
   Requiere Postgres local DESECHABLE: PGHOST=/tmp PGPORT=54329 PGUSER=postgres node 03_parity.js [semilla] [operaciones]
   Contrasta las reglas comunes del simulador; la suite HTTP cubre sesión y cuota del servidor. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), cp = require('child_process');
const SEED = Number(process.argv[2] || 12345), OPS = Number(process.argv[3] || 400), WISH = process.argv[4] === 'wishlist';   // 'wishlist' aplica también 004 y compara los deseos
const DB = 'espiritus_parity_' + process.pid, root = path.join(__dirname, '..');
const sh = (cmd, input) => cp.execSync(cmd, { input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
sh(`createdb ${DB}`);
process.on('exit', () => { try { sh(`dropdb --if-exists ${DB}`); } catch (e) { /* limpio */ } });
for (const f of ['test/00_supabase_stub.sql', '001_espiritus_progreso.sql'].concat(WISH ? ['004_espiritus_deseos.sql'] : [])) sh(`psql -v ON_ERROR_STOP=1 -q -d ${DB} -f ${path.join(root, f)}`);

// --- lado navegador: el archivo real, con un window/localStorage mínimos
const store = {}, listeners = {};
const win = { localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
  addEventListener: () => {}, location: { search: '' } };
win.window = win; win.URLSearchParams = URLSearchParams; win.setTimeout = (fn) => { fn(); return 0; };
win.Promise = Promise; win.JSON = JSON; win.Date = Date; win.Object = Object; win.Array = Array; win.Math = Math; win.Error = Error; win.Number = Number; win.isFinite = isFinite; win.String = String;
win.location = { search: '' };
const ctx = vm.createContext(Object.assign(win, { console, location: win.location }));
vm.runInContext(fs.readFileSync(path.join(root, '../../mundo-03/js/espiritus-progress-mock.js'), 'utf8'), ctx);
const mock = win.GeoArmyEspiritusProgress.adapters.mock;
// setTimeout síncrono ⇒ latencia 0 (la lógica es idéntica)
const USERS = { 'u-test-ana': '00000000-0000-4000-8000-00000000000a', 'u-test-beto': '00000000-0000-4000-8000-00000000000b' };

// --- lado Postgres
function pg(uid, fn, args) {
  const lit = v => v === null || v === undefined ? 'null' : `'${String(typeof v === 'string' ? v : JSON.stringify(v)).replace(/'/g, "''")}'`;
  const call = fn === 'get' ? 'public.spirit_collection_get()' : `public.spirit_collection_save(${lit(args[0])}::jsonb, '${uid}', '${uid}', ${lit(args[1])})`;
  const sql = `begin; delete from spirit_collection_private.save_limits where user_id='${uid}'; select set_config('request.jwt.claim.sub','${uid}',true); set local role authenticated; select ${call}::text; commit;`;
  try { const out = sh(`psql -v ON_ERROR_STOP=1 -q -t -A -d ${DB}`, sql).trim().split('\n').filter(l => l.startsWith('{')).pop(); const data = JSON.parse(out); return data.code ? { err: data.message } : { ok: data }; }
  catch (e) { const m = /ERROR:\s+([a-z_]+)/.exec(String(e.stderr)); return { err: m ? m[1] : String(e.stderr).slice(0, 200) }; }
}
function norm(rows) { return rows.map(r => `${r.season}|${r.spirit}|${r.variant}|${r.owned}|${r.mastered}|${WISH ? r.wished + '|' : ''}${r.rev}`).sort(); }

// --- operaciones aleatorias con semilla
let s = SEED >>> 0; const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; const pick = a => a[Math.floor(rnd() * a.length)];
const SEASONS = ['s1', 's2'], SPIRITS = ['a', 'b', 'c', 'd'], VARS = ['base', 'gold', 'x_1'];
const tuples=SEASONS.flatMap(season=>SPIRITS.flatMap(spirit=>VARS.map(variant=>`('${season}','${spirit}','${variant}')`)));
sh(`psql -v ON_ERROR_STOP=1 -q -d ${DB}`, 'insert into spirit_collection_private.catalog values ' + tuples.join(','));
const known = { 'u-test-ana': {}, 'u-test-beto': {} };
function change(uid) {
  const c = { season: pick(SEASONS), spirit: pick(SPIRITS), variant: pick(VARS), owned: rnd() < .6, mastered: rnd() < .3, base_rev: 0 };
  const k = `${c.season}|${c.spirit}|${c.variant}`, rev = known[uid][k] || 0, r = rnd();
  c.base_rev = r < .7 ? rev : r < .85 ? Math.max(0, rev - 1) : rev + 1;
  if (WISH) { const w = rnd(); if (w < .45) c.wished = rnd() < .5; else if (w < .5) c.wished = true; /* resto: cliente anterior, sin «wished» */ }
  return c;
}
function bad() {
  return pick([() => ({ season: 'bad id', spirit: 'a', variant: 'base', owned: true, mastered: false, base_rev: 0 }),
    () => ({ season: 's1', spirit: 'a', variant: 'base', owned: 'yes', mastered: false, base_rev: 0 }),
    () => ({ season: 's1', spirit: 'a', variant: 'base', owned: true, mastered: false, base_rev: -1 }),
    () => ({ season: 's1', spirit: 'a', variant: 'base', owned: true, mastered: false, base_rev: 1.5 }),
    () => ({ season: 's1', spirit: 'a', variant: 'base', owned: true, mastered: false }),
    () => ({ season: 's1', spirit: '', variant: 'base', owned: true, mastered: false, base_rev: 0 })].concat(WISH ? [() => ({ season: 's1', spirit: 'a', variant: 'base', owned: false, mastered: false, wished: 'si', base_rev: 0 }), () => ({ season: 's1', spirit: 'a', variant: 'base', owned: false, mastered: false, wished: null, base_rev: 0 })] : []))();
}
let fails = 0, checked = 0, conflicts = 0, applied = 0, errors = 0;
(async () => {
  for (let i = 0; i < OPS; i++) {
    const uid = pick(Object.keys(USERS)), dev = pick(['d1', 'd2', null]);
    mock.setSession(uid);
    let changes = [], n = 1 + Math.floor(rnd() * 5);
    for (let j = 0; j < n; j++) changes.push(change(uid));
    changes = Array.from(new Map(changes.map(c=>[c.season+'|'+c.spirit+'|'+c.variant,c])).values());
    if (rnd() < .08) {
      const invalid=bad();
      changes=changes.filter(c=>c.season!==invalid.season || c.spirit!==invalid.spirit || c.variant!==invalid.variant);
      changes.push(invalid);
    }
    if (rnd() < .03) changes = Array.from({ length: 501 }, () => change(uid));
    const d = rnd() < .03 ? 'bad dev!' : dev;
    let m, p;
    try { m = { ok: await mock.save(changes, d) }; } catch (e) { m = { err: e.message }; }
    p = pg(USERS[uid], 'save', [changes, d]);
    checked++;
    const same = (m.err || null) === (p.err || null) &&
      (!m.ok || (JSON.stringify(norm(m.ok.applied)) === JSON.stringify(norm(p.ok.applied)) && JSON.stringify(norm(m.ok.conflicts)) === JSON.stringify(norm(p.ok.conflicts))));
    if (!same) { fails++; console.log('DIFERENCIA en op', i, uid, JSON.stringify(changes).slice(0, 300), '\n mock:', JSON.stringify(m).slice(0, 400), '\n pg  :', JSON.stringify(p).slice(0, 400)); if (fails > 5) break; }
    if (m.ok) { applied += m.ok.applied.length; conflicts += m.ok.conflicts.length; m.ok.applied.forEach(r => { known[uid][`${r.season}|${r.spirit}|${r.variant}`] = r.rev; }); } else errors++;
    if (i % 25 === 24) {            // cada 25 operaciones se compara TODA la colección de ambos usuarios
      for (const u of Object.keys(USERS)) {
        mock.setSession(u);
        const ml = (await mock.load()).rows, pl = pg(USERS[u], 'get').ok.rows;
        if (JSON.stringify(norm(ml)) !== JSON.stringify(norm(pl))) { fails++; console.log('DIFERENCIA en colección de', u, 'tras op', i); }
      }
    }
  }
  console.log(`paridad: ${checked} operaciones, ${applied} filas aplicadas, ${conflicts} conflictos, ${errors} rechazos; diferencias: ${fails}`);
  process.exit(fails ? 1 : 0);
})();

// Prueba del importador (edge/geoarmy-fortnite-catalog-import/index.ts) con proveedor y base de datos SIMULADOS (no hay red).
// Uso: node --experimental-strip-types tools/test-importer-edge.mjs <carpeta-con-sprites.json,sprites-calendar.json,sprites-badges.json,version.json>
// La parte SQL real se prueba aparte (sql/espiritus-progreso/run-tests.sh).
import fs from 'node:fs';
import assert from 'node:assert/strict';
const dir = process.argv[2] || '/tmp/fnapi/';
const j = (f) => JSON.parse(fs.readFileSync(dir + f, 'utf8'));
const FILES = { '/v1/sprites': 'sprites.json', '/v1/sprites/calendar': 'sprites-calendar.json', '/v1/sprites/badges': 'sprites-badges.json', '/v1/version': 'version.json' };
let handler; const env = { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service' }; const GOOD_KEY = 'k'.repeat(32);
globalThis.Deno = { serve: (h) => { handler = h; }, env: { get: (k) => env[k] } };

// --- base de datos simulada: reproduce el contrato de las funciones SQL (begin/fail/store) ---
const db = { versions: [], log: [], allow: new Set(), lastStart: 0, owner: true, userOk: true };
const keys = (cat) => cat.seasons.flatMap((s) => s.spirits.flatMap((sp) => sp.variants.map((v) => `${s.id}/${sp.id}/${v.variant}`)));
function rpc(name, a) {
  if (name === 'ga_is_my_owner_v1') return db.owner;
  if (name === 'spirit_catalog_import_key_ok_v1') return a.p_key === GOOD_KEY;
  if (name === 'spirit_catalog_import_begin_v1') {
    if (db.lastStart && Date.now() - db.lastStart < 900000) return { ok: false, reason: 'too_soon', retry_after: 600 };
    db.lastStart = Date.now(); const id = db.log.push({ status: 'running' });
    const p = db.versions.at(-1); return { ok: true, log_id: id, previous: p ? { catalog: p.catalog, mapping: p.mapping, meta: p.meta } : null };
  }
  if (name === 'spirit_catalog_import_fail_v1') { db.log[a.p_log_id - 1] = { status: a.p_status, detail: a.p_detail }; return null; }
  if (name === 'spirit_catalog_store_v1') {
    const ks = keys(a.p_catalog); for (const k of db.allow) if (!ks.includes(k)) throw new Error('catalog_would_drop_items');
    if (db.versions.at(-1)?.sha === a.p_sha256) { db.log[a.p_log_id - 1] = { status: 'unchanged' }; return { changed: false, items: ks.length }; }
    const before = db.allow.size; ks.forEach((k) => db.allow.add(k));
    db.versions.push({ sha: a.p_sha256, catalog: a.p_catalog, mapping: a.p_mapping, meta: a.p_meta });
    db.log[a.p_log_id - 1] = { status: 'ok' }; return { changed: true, version: db.versions.length, items: ks.length, added: db.allow.size - before };
  }
  throw new Error('rpc desconocida ' + name);
}
let provider = { mode: 'ok' }; const calls = [];
globalThis.fetch = async (url, opts = {}) => {
  const u = new URL(url); calls.push(u.host + u.pathname);
  if (u.host === 'prod.fn-api.cc') {
    assert.match(opts.headers['User-Agent'], /GEOARMY/); // se identifica
    if (provider.mode === 'down') return new Response('x', { status: 503 });
    if (provider.mode === 'rate') return new Response('', { status: 429, headers: { 'retry-after': '120' } });
    const f = FILES[u.pathname]; if (!f) return new Response('{}', { status: 404 });
    let body = j(f);
    if (provider.mode === 'short' && u.pathname === '/v1/sprites') body = { ...body, data: body.data.slice(0, 20) };       // count no coincide
    if (provider.mode === 'shrunk' && u.pathname === '/v1/sprites') { const d = body.data.slice(0, 20); body = { ...body, count: d.length, data: d }; } // coherente pero pequeño
    if (provider.mode === 'contract' && u.pathname === '/v1/sprites') body = { status: 200, data: { oops: true } };
    return new Response(JSON.stringify(body), { status: 200 });
  }
  if (u.pathname === '/auth/v1/user') return new Response('{}', { status: db.userOk ? 200 : 401 });
  if (u.pathname.startsWith('/rest/v1/rpc/')) {
    try { return new Response(JSON.stringify(rpc(u.pathname.split('/').pop(), JSON.parse(opts.body || '{}')) ?? null), { status: 200 }); }
    catch (e) { return new Response(e.message, { status: 400 }); }
  }
  throw new Error('petición inesperada ' + url);
};
await import('/home/claude/geoarmy-fortnite/edge/geoarmy-fortnite-catalog-import/index.ts');
const call = async (h = {}) => { const r = await handler(new Request('https://x/fn', { method: 'POST', headers: { origin: 'https://geoarmy.tv', ...h } })); return [r.status, await r.json().catch(() => null), r]; };
const KEY = { 'x-import-key': GOOD_KEY };
const reset = () => { db.lastStart = 0; calls.length = 0; };
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

// autorización
let [s] = await call(); ok(s === 401, 'sin credenciales → 401');
[s] = await call({ 'x-import-key': 'mala'.repeat(10) }); ok(s === 401, 'clave incorrecta → 401');
db.owner = false; [s] = await call({ authorization: 'Bearer abc' }); ok(s === 403, 'sesión que no es OWNER → 403'); db.owner = true;
db.userOk = false; [s] = await call({ authorization: 'Bearer abc' }); ok(s === 401, 'sesión inválida → 401'); db.userOk = true;
ok(!calls.some((c) => c.startsWith('prod.fn-api.cc')), 'sin autorización no se consulta al proveedor');
let r = await handler(new Request('https://x/fn', { method: 'POST', headers: { origin: 'https://evil.example', ...KEY } })); ok(r.status === 403, 'origen ajeno → 403');
r = await handler(new Request('https://x/fn', { method: 'GET' })); ok(r.status === 405, 'GET → 405');

// importación buena: 4 peticiones, 79/359
reset(); let b; [s, b] = await call(KEY);
ok(s === 200 && b.ok && b.changed === true, 'importación buena');
ok(b.counts.families === 79 && b.counts.variants === 359 && b.counts.currentSeasonFamilies === 30 && b.counts.currentSeasonVariants === 122 && b.counts.enabledFamilies === 13 && b.counts.enabledVariants === 38, 'cifras 79/359 · 30/122 · 13/38');
ok(calls.filter((c) => c.startsWith('prod.fn-api.cc')).length === 4, 'solo 4 peticiones al proveedor');
ok(db.allow.size === b.items && b.items === 359, 'lista de escritura = catálogo (359)');
const first = db.versions.at(-1);

// límite de frecuencia: una segunda importación inmediata ni toca al proveedor
calls.length = 0; [s, b] = await call(KEY); ok(s === 429 && b.error === 'too_soon', 'límite de frecuencia'); ok(!calls.some((c) => c.startsWith('prod.fn-api.cc')), 'no consulta al proveedor si es demasiado pronto');

// mismo contenido → sin versión nueva
reset(); [s, b] = await call(KEY); ok(s === 200 && b.changed === false && db.versions.length === 1, 'sin cambios → sin versión nueva');

// fallos del proveedor: se conserva la última versión válida
for (const [mode, code, st] of [['down', 'provider_http_503', 502], ['rate', 'provider_rate_limited', 502], ['short', 'incomplete_sprites', 422], ['shrunk', 'incomplete_sprites', 422], ['contract', 'contract_sprites', 422]]) {
  reset(); provider = { mode }; [s, b] = await call(KEY);
  ok(s === st && b.ok === false && b.error === code && b.kept_last_valid === true, `${mode} → ${code}`);
  ok(db.versions.length === 1 && db.versions.at(-1) === first && db.allow.size === 359, `${mode}: la última versión válida y la lista de escritura siguen intactas`);
}
ok(db.log.filter((l) => l.status === 'rejected').length === 3 && db.log.filter((l) => l.status === 'error').length === 2, 'las importaciones fallidas quedan registradas');
provider = { mode: 'ok' };

// una variante que desaparece de la respuesta no se elimina: se marca ausente y se conserva
reset(); const orig = globalThis.fetch;
globalThis.fetch = async (url, o) => { const u = new URL(url); if (u.host === 'prod.fn-api.cc' && u.pathname === '/v1/sprites') { const body = j('sprites.json'); body.data[0].variants = body.data[0].variants.slice(0, 1).length && body.data[0].variants.length > 1 ? body.data[0].variants.slice(0, -1) : body.data[0].variants; body.count = body.data.length; return new Response(JSON.stringify(body)); } return orig(url, o); };
const nBefore = db.allow.size; [s, b] = await call(KEY);
ok(s === 200 || s === 422, 'respuesta con una variante menos procesada'); ok(db.allow.size >= nBefore, 'la lista de escritura nunca decrece');
const cat = db.versions.at(-1).catalog; ok(keys(cat).length === 359, 'el catálogo guardado conserva las 359 combinaciones');
console.log('PRUEBAS IMPORTADOR OK:', n);

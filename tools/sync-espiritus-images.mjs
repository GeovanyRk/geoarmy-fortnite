#!/usr/bin/env node
// Sincroniza las imágenes de Espíritus: descarga el arte de cada variante desde el CDN de FN Api, lo convierte a WebP optimizado y escribe
//   <sitio>/mundo-03/assets/espiritus/<id>.webp        (una imagen por combinación espíritu–variante)
//   <sitio>/mundo-03/data/espiritus-images.json        (manifiesto: archivo, tamaño, origen, huella y fecha de cada imagen)
// Uso:
//   NODE_USE_ENV_PROXY=1 node --experimental-strip-types tools/sync-espiritus-images.mjs --from-dir <carpeta con sprites.json, sprites-calendar.json, sprites-badges.json, version.json>
//        [--site <raíz del sitio publicado (por defecto, el directorio actual)>] [--delay-ms 600] [--limit N] [--only id,id] [--refresh] [--dry-run]
// Requiere `sharp` (npm i sharp). Reglas de uso (ver docs/ESPIRITUS-CATALOGO.md, «Imágenes»):
//  · Es uso NO comercial de contenido de Epic bajo su Fan Content Policy; el aviso oficial (cláusula 1.10) va en la página y en la imagen para compartir.
//  · FN Api permite el acceso automatizado dentro de sus límites (≈240 peticiones/min; aquí ≈100/min) y pide atribución: se envía User-Agent propio,
//    se respeta Retry-After y no se vuelve a descargar lo que ya está (salvo --refresh, que usa If-None-Match).
//  · Nunca borra archivos ni entradas del manifiesto: una variante que desaparece del proveedor conserva su imagen.
//  · Los visitantes NO consultan el CDN del proveedor: solo ven los archivos alojados en el sitio. El interruptor central (spirit_images_set_v1) decide si se muestran.
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { createRequire } from 'node:module';
import { buildCatalog } from '../edge/geoarmy-fortnite-catalog-import/transform.ts';

const a = process.argv.slice(2); const flag = (k) => a.includes(k); const arg = (k, d) => { const i = a.indexOf(k); return i >= 0 && a[i + 1] !== undefined ? a[i + 1] : d; };
const dir = arg('--from-dir'); if (!dir) { console.error('Falta --from-dir'); process.exit(2); }
const site = path.resolve(arg('--site', process.cwd()));
const DELAY = Math.max(300, Number(arg('--delay-ms', 600)) || 600);        // ≥300 ms entre peticiones (≤200/min, bajo el límite del proveedor)
const LIMIT = Number(arg('--limit', 0)) || 0; const ONLY = arg('--only') ? new Set(arg('--only').split(',')) : null;
const REFRESH = flag('--refresh'), DRY = flag('--dry-run');
const SIZE = 256, QUALITY = 82, MAX_BYTES = 2 * 1024 * 1024;
const UA = 'GeoArmy-Espiritus-Images/1.0 (+https://geoarmy.tv; fan site no comercial)';
const OUT_DIR = path.join(site, 'mundo-03', 'assets', 'espiritus'), MANIFEST = path.join(site, 'mundo-03', 'data', 'espiritus-images.json');
const HOST_OK = /^https:\/\/cdn\.fn-api\.cc\/[A-Za-z0-9_\-./]+\.(png|webp)$/;       // solo el CDN del proveedor
const ID_OK = /^[a-z0-9][a-z0-9_-]*$/;

const j = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
const built = buildCatalog({ sprites: j('sprites.json'), calendar: j('sprites-calendar.json'), badges: j('sprites-badges.json'), version: j('version.json') }, null, { now: arg('--now', new Date().toISOString()) });
let items = built.mapping.filter((m) => m && typeof m.item === 'string');
if (ONLY) items = items.filter((m) => ONLY.has(m.item)); if (LIMIT) items = items.slice(0, LIMIT);

let manifest = { schema: 1, items: {} };
if (fs.existsSync(MANIFEST)) { try { manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8')); } catch { console.error('Manifiesto ilegible: no se sobrescribe. Revísalo a mano.'); process.exit(2); } }
if (!manifest || manifest.schema !== 1 || typeof manifest.items !== 'object') { console.error('Manifiesto con formato desconocido'); process.exit(2); }

const plan = items.map((m) => {
  const src = [m.images && m.images.largeIcon, m.images && m.images.icon].filter((u) => typeof u === 'string' && HOST_OK.test(u));
  const prev = manifest.items[m.item]; const have = prev && fs.existsSync(path.join(OUT_DIR, m.item + '.webp'));
  return { item: m.item, src, prev, todo: !ID_OK.test(m.item) ? 'skip-id' : !src.length ? 'skip-url' : have && !REFRESH ? 'have' : 'get' };
});
const count = (t) => plan.filter((p) => p.todo === t).length;
console.log('Plan:', plan.length, 'combinaciones · por descargar', count('get'), '· ya hospedadas', count('have'), '· sin URL válida', count('skip-url'), '· id no válido', count('skip-id'));
if (DRY) process.exit(0);

let sharp; try { sharp = createRequire(import.meta.url)('sharp'); } catch { console.error('Falta «sharp» (npm i sharp).'); process.exit(2); }
fs.mkdirSync(OUT_DIR, { recursive: true }); fs.mkdirSync(path.dirname(MANIFEST), { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let last = 0; const failures = []; let got = 0, unchanged = 0, bytesOut = 0;

async function fetchImage(url, etag) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const wait = last + DELAY - Date.now(); if (wait > 0) await sleep(wait); last = Date.now();
    const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'image/png,image/webp,*/*;q=0.5', ...(etag ? { 'If-None-Match': etag } : {}) }, redirect: 'error', signal: AbortSignal.timeout(30000) });
    if (res.status === 304) return { notModified: true };
    if (res.status === 429 || res.status === 503) { const ra = Math.min(60, Number(res.headers.get('retry-after')) || 5 * (attempt + 1)); await sleep(ra * 1000); continue; }
    if (res.status !== 200) return { error: 'http_' + res.status };
    const type = String(res.headers.get('content-type') || '').split(';')[0].trim();
    if (!/^image\/(png|webp)$/.test(type)) return { error: 'tipo_' + type };
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 100 || buf.length > MAX_BYTES) return { error: 'tamano_' + buf.length };
    return { buf, etag: res.headers.get('etag') || null, lastModified: res.headers.get('last-modified') || null };
  }
  return { error: 'limite_de_peticiones' };
}

for (const p of plan) {
  if (p.todo !== 'get') continue;
  let ok = false, lastErr = 'sin_url';
  for (const url of p.src) {
    let r; try { r = await fetchImage(url, REFRESH && p.prev && p.prev.srcUrl === url ? p.prev.srcEtag : null); } catch (e) { r = { error: 'red_' + (e && e.name || 'error') }; }
    if (r.notModified) { unchanged++; ok = true; break; }
    if (r.error) { lastErr = r.error + ' ' + url.split('/').slice(-2).join('/'); continue; }
    try {
      const meta = await sharp(r.buf).metadata();
      if (!meta.width || !meta.height || meta.width < 48 || meta.height < 48 || meta.width > 4096 || meta.height > 4096) { lastErr = 'dimensiones_' + meta.width + 'x' + meta.height; continue; }
      const out = await sharp(r.buf).resize(SIZE, SIZE, { fit: 'inside', withoutEnlargement: true }).webp({ quality: QUALITY, alphaQuality: 90, effort: 6 }).toBuffer({ resolveWithObject: true });
      const file = path.join(OUT_DIR, p.item + '.webp'); fs.writeFileSync(file + '.tmp', out.data); fs.renameSync(file + '.tmp', file);
      manifest.items[p.item] = { file: 'assets/espiritus/' + p.item + '.webp', w: out.info.width, h: out.info.height, bytes: out.data.length, sha256: crypto.createHash('sha256').update(out.data).digest('hex').slice(0, 16),
        srcUrl: url, srcKind: url.endsWith('/largeicon.png') ? 'largeIcon' : 'icon', srcEtag: r.etag, srcLastModified: r.lastModified, srcSha256: crypto.createHash('sha256').update(r.buf).digest('hex').slice(0, 16), fetchedAt: new Date().toISOString() };
      got++; bytesOut += out.data.length; ok = true; break;
    } catch (e) { lastErr = 'imagen_ilegible'; }
  }
  if (!ok) failures.push({ item: p.item, motivo: lastErr });
  if ((got + failures.length) % 40 === 0) console.log('…', got + unchanged + failures.length, 'de', count('get'));
}

const sortedItems = Object.fromEntries(Object.keys(manifest.items).sort().map((k) => [k, manifest.items[k]]));
const doc = { schema: 1, generated: new Date().toISOString(), provider: { name: 'FN Api', url: 'https://fn-api.cc/', terms: 'https://fn-api.cc/tos' },
  notice: 'Imágenes propiedad de Epic Games, Inc., obtenidas del CDN de FN Api. Uso no comercial bajo la Fan Content Policy de Epic (https://legal.epicgames.com/epicgames/fan-art-policy). Material no oficial.',
  processing: { format: 'webp', maxSize: SIZE, quality: QUALITY }, items: sortedItems };
fs.writeFileSync(MANIFEST + '.tmp', JSON.stringify(doc, null, 1) + '\n'); fs.renameSync(MANIFEST + '.tmp', MANIFEST);
console.log('OK · nuevas', got, '· sin cambios', unchanged, '· fallidas', failures.length, '· en manifiesto', Object.keys(sortedItems).length, '· WebP escrito', (bytesOut / 1024).toFixed(0), 'KB');
if (failures.length) { console.log('Fallidas (quedan con «Imagen pendiente»):'); failures.slice(0, 60).forEach((f) => console.log(' -', f.item, f.motivo)); process.exit(3); }

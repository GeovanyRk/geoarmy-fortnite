#!/usr/bin/env node
// Pruebas de las imágenes de Espíritus: aviso oficial de Epic, pie de la imagen para compartir, coherencia manifiesto ↔ catálogo ↔ archivos,
// y que ningún código del sitio consulte el CDN del proveedor (los visitantes solo ven archivos alojados).
// Uso: node tools/test-espiritus-imagenes.js [--site <raíz del sitio publicado con mundo-03/assets/espiritus y mundo-03/data/espiritus-images.json>] [--portal <js/fortnite-owner-preview.js>]
'use strict';
const fs = require('fs'), path = require('path');
const a = process.argv.slice(2), arg = (k) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : null; };
const root = path.join(__dirname, '..'), m3 = path.join(root, 'mundo-03');
let n = 0; const ok = (c, name) => { if (!c) { console.error('FALLO:', name); process.exit(1); } n++; };
// Texto oficial de la cláusula 1.10 (https://legal.epicgames.com/epicgames/fan-art-policy, comprobado el 2026-12-05)
const OFFICIAL = 'Portions of the materials used are trademarks and/or copyrighted works of Epic Games, Inc. All rights reserved by Epic. This material is not official and is not endorsed by Epic.';
global.window = {}; require(path.join(m3, 'js/fortnite-espiritus.js')); const E = global.window.GeoArmyEspiritus || require(path.join(m3, 'js/fortnite-espiritus.js'));
ok(E.EPIC_NOTICE_EN === OFFICIAL, 'la constante E.EPIC_NOTICE_EN es el texto oficial de Epic (1.10), palabra por palabra');
const html = fs.readFileSync(path.join(m3, 'espiritus.html'), 'utf8');
const mm = html.match(/<p class="m3f-fineprint" id="m3fEsLegalEn" lang="en">([^<]*)<\/p>/);
ok(mm && mm[1] === OFFICIAL, 'espiritus.html muestra el aviso oficial en inglés, sin alterar');
ok(/id="m3fEsLegal" lang="es">[^<]*Epic Games, Inc[^<]*no oficial|id="m3fEsLegal" lang="es">[^<]*no es oficial/.test(html), 'espiritus.html conserva el aviso en español');
ok(!/hidden/.test(mm[0]) && html.indexOf('m3fEsLegalEn') > html.indexOf('m3fEsLegal"'), 'el aviso en inglés va justo después del español y no está oculto');
const share = fs.readFileSync(path.join(m3, 'js/espiritus-share.js'), 'utf8');
ok(/E\.EPIC_NOTICE_EN/.test(share) && /footH = 134/.test(share), 'la imagen para compartir lleva el aviso oficial en inglés');
const page = fs.readFileSync(path.join(m3, 'js/espiritus.js'), 'utf8');
ok(/function ensureEpicNotice\(\)/.test(page) && /E\.EPIC_NOTICE_EN/.test(page) && /ensureEpicNotice\(\);\n/.test(page), 'el script de la página asegura el aviso oficial en inglés aunque la vista entregada sea anterior');
const cat = JSON.parse(fs.readFileSync(path.join(m3, 'data/espiritus.json'), 'utf8'));
const ids = []; cat.seasons.forEach((s) => s.spirits.forEach((sp) => sp.variants.forEach((v) => ids.push(sp.id + '-' + v.variant))));
ok(ids.length === 359 && new Set(ids).size === 359, '359 combinaciones únicas en el catálogo');
// ningún código del sitio consulta el CDN del proveedor
const code = [fs.readFileSync(path.join(m3, 'js/espiritus.js'), 'utf8'), fs.readFileSync(path.join(m3, 'js/espiritus-ficha.js'), 'utf8'), share, html];
const portal = arg('--portal') && fs.existsSync(arg('--portal')) ? fs.readFileSync(arg('--portal'), 'utf8') : null; if (portal) code.push(portal);
ok(code.every((c) => !/cdn\.fn-api\.cc/.test(c)), 'ningún código de la página ni del portal usa el CDN del proveedor (solo archivos del sitio)');
if (portal) {
  ok(/SPIRIT_IMAGES=Object\.freeze\(\{enabled:true,manifest:'https:\/\/geoarmy\.tv\/mundo-03\/data\/espiritus-images\.json'\}\)/.test(portal), 'portal: interruptor estático y manifiesto del propio sitio');
  ok(/res\.data\.images&&res\.data\.images\.enabled===true\)await attachImages/.test(portal), 'portal: solo adjunta imágenes si el servidor lo permite');
  ok(/OK=\/\^assets\\\/espiritus\\\/\[a-z0-9\]\[a-z0-9_-\]\*\\\.webp\$\//.test(portal), 'portal: solo acepta rutas assets/espiritus/*.webp');
}
const site = arg('--site');
if (site) {
  const man = JSON.parse(fs.readFileSync(path.join(site, 'mundo-03/data/espiritus-images.json'), 'utf8'));
  ok(man.schema === 1 && man.provider && man.provider.name === 'FN Api' && /Epic Games, Inc\./.test(man.notice) && /no comercial/i.test(man.notice), 'manifiesto: esquema, proveedor y aviso');
  const keys = Object.keys(man.items); let bytes = 0, missing = [], bad = [];
  ids.forEach((id) => {
    const e = man.items[id]; if (!e) { missing.push(id); return; }
    const f = path.join(site, 'mundo-03', e.file);
    if (e.file !== 'assets/espiritus/' + id + '.webp' || !fs.existsSync(f)) { bad.push(id + ' (archivo)'); return; }
    const b = fs.readFileSync(f);
    if (b.length !== e.bytes || b.slice(0, 4).toString() !== 'RIFF' || b.slice(8, 12).toString() !== 'WEBP' || e.w > 256 || e.h > 256 || b.length > 40000 || !/^https:\/\/cdn\.fn-api\.cc\//.test(e.srcUrl)) bad.push(id);
    bytes += b.length;
  });
  console.log('imágenes:', keys.length, 'en manifiesto ·', ids.length - missing.length, 'cubren el catálogo ·', (bytes / 1048576).toFixed(2), 'MB en WebP · sin imagen:', missing.length, missing.slice(0, 10).join(','));
  ok(bad.length === 0, 'cada entrada: archivo WebP válido, tamaño ≤ 256 px y ≤ 40 KB, origen en el CDN del proveedor: ' + bad.slice(0, 5).join(','));
  ok(keys.every((k) => /^[a-z0-9][a-z0-9_-]*$/.test(k)), 'ids del manifiesto con forma segura');
  ok(bytes < 6 * 1048576, 'peso total razonable (< 6 MB)');
  const files = fs.readdirSync(path.join(site, 'mundo-03/assets/espiritus')); ok(files.every((f) => /\.webp$/.test(f)) && files.length >= ids.length - missing.length, 'la carpeta solo contiene .webp');
}
console.log('PRUEBAS DE IMÁGENES OK:', n);

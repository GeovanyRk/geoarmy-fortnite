/* @gaf-test-only — Administrador de Espíritus (herramienta LOCAL; no va a producción).
   Edita el catálogo JSON (schema 2) de Infinite S1 y prepara un PAQUETE para revisión. No publica nada, no usa Supabase y no guarda
   credenciales. El JSON sigue siendo la fuente oficial: aquí solo se edita, se valida con el MISMO validador que la CLI y la validación del
   servidor (E.validateCatalog) y se exporta. Todo texto se inserta con textContent (DOM seguro). Sin librerías ni código de terceros. */
(function () {
  'use strict';
  var UI = window.GeoArmyUI, E = window.GeoArmyEspiritus, Z = window.GeoArmyZip;
  if (!UI || !E || !Z) return;
  var el = UI.el, fill = UI.fill, icon = UI.icon, announce = UI.announce;
  var $ = function (id) { return document.getElementById(id); };
  var SEASON_ID = 'infinite-s1', PUB_URL = 'data/espiritus.json', DRAFT_KEY = 'm3f:espiritus:admin-draft', IMG_DIR = 'assets/espiritus/';
  var MAX_IMG_BYTES = 4 * 1024 * 1024, MAX_SIDE = 512;
  var DEFAULT_DISCLAIMER = 'Fortnite, los espíritus y sus imágenes son marcas y/o obras con copyright de Epic Games, Inc. Todos los derechos reservados por Epic. Este material no es oficial y no está respaldado por Epic.';
  var S = { raw: null, baseline: null, images: {}, pub: {}, sel: null, view: 'spirit', pmode: 'none', ack: false, dirty: false, q: '', convert: true, draftOffer: null, baseErr: false };
  var timers = {};

  /* ---------- modelo ---------- */
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function today() { return new Date().toISOString().slice(0, 10); }
  function blankSeason() { return { id: SEASON_ID, label: 'Infinite S1', status: 'coming_soon', message: 'Próximamente — Nueva colección de Infinite', spirits: [] }; }
  function blankCatalog() { return { schema: 3, updated: today(), legal: { disclaimer: DEFAULT_DISCLAIMER }, variants: [], seasons: [blankSeason()] }; }
  function season() {
    var s = (S.raw.seasons || []).filter(function (x) { return x && x.id === SEASON_ID; })[0];
    if (!s) { s = blankSeason(); S.raw.seasons = (S.raw.seasons || []).concat([s]); }
    if (!Array.isArray(s.spirits)) s.spirits = [];
    return s;
  }
  function spiritById(id) { return season().spirits.filter(function (x) { return x.id === id; })[0]; }
  function locks() {
    var L = { items: E.catalogKeys(S.baseline || {}), sp: {}, v: {}, r: {}, g: {} };
    Object.keys(L.items).forEach(function (k) { L.sp[k.split('|')[1]] = true; });
    ((S.baseline && S.baseline.variants) || []).forEach(function (v) { L.v[v.id] = true; });
    ((S.baseline && S.baseline.rarities) || []).forEach(function (r) { L.r[r.id] = true; });
    ((S.baseline && S.baseline.generations) || []).forEach(function (g) { L.g[g.id] = true; });
    return L;
  }
  function canon() { return E.canonicalCatalog(S.raw); }
  function validate() {
    return E.validateCatalog(canon(), { onlySeasons: [SEASON_ID], imageExists: function (p) {
      if (S.images[p]) return true; if (S.pub[p] === true) return true; if (S.pub[p] === false) return false; return undefined; } });
  }
  function usedIds(kind, exceptId) {
    var out = {}; season().spirits.forEach(function (sp) { if (kind === 'sp' && sp.id !== exceptId) out[sp.id] = true; }); return out;
  }
  function uniqueId(base, taken) { var id = base || 'espiritu', n = 2; while (taken[id]) { id = (base || 'espiritu').slice(0, 60) + '-' + n++; } return id; }

  /* ---------- aviso, borrador local, cambios ---------- */
  function touch(structural) {
    S.dirty = true; S.ack = S.ack && false;
    clearTimeout(timers.v); timers.v = setTimeout(function () { renderList(); renderValidation(); renderPreview(); renderBanners(); }, 120);
    clearTimeout(timers.d); timers.d = setTimeout(saveDraft, 700);
    if (structural) { renderList(); }
  }
  function saveDraft() { try { window.localStorage.setItem(DRAFT_KEY, JSON.stringify({ raw: S.raw, baseline: S.baseline, ts: new Date().toISOString() })); } catch (e) { /* sin almacenamiento: no pasa nada */ } }
  function readDraft() { try { var d = JSON.parse(window.localStorage.getItem(DRAFT_KEY)); return d && d.raw ? d : null; } catch (e) { return null; } }
  function clearDraft() { try { window.localStorage.removeItem(DRAFT_KEY); } catch (e) { /* nada */ } }
  function banner(tone, title, text, actions) {
    return el('div', { class: 'm3f-banner m3f-tone-' + tone, role: tone === 'err' ? 'alert' : 'status' }, icon(tone === 'ok' ? 'check' : tone === 'err' ? 'alert' : 'info'),
      el('div', { class: 'm3f-banner-body' }, el('strong', { text: title }), text ? el('span', { text: text }) : null, actions ? el('div', { class: 'm3f-actions' }, actions) : null));
  }
  function renderBanners() {
    var b = [], d = S.draftOffer;
    if (d) b.push(banner('warn', 'Hay un borrador local guardado en este navegador', 'Solo contiene el catálogo (no las imágenes: vuelve a cargarlas si eran nuevas). Guardado: ' + String(d.ts || '').slice(0, 16).replace('T', ' ') + '.', [
      el('button', { type: 'button', class: 'm3f-btn m3f-btn-primary', onclick: function () { S.raw = d.raw; S.baseline = d.baseline || S.baseline; S.draftOffer = null; S.sel = null; S.dirty = true; boot2(); announce('Borrador restaurado.'); }, text: 'Restaurar borrador' }),
      el('button', { type: 'button', class: 'm3f-btn m3f-btn-ghost', onclick: function () { clearDraft(); S.draftOffer = null; renderBanners(); }, text: 'Descartar' })]));
    if (S.baseErr) b.push(banner('warn', 'Sin referencia del catálogo publicado', 'No se pudo leer data/espiritus.json: los identificadores ya publicados NO están protegidos. Usa «Cargar catálogo publicado» o abre esta herramienta desde el sitio.'));
    var df = diff();
    if (df.removed.length) b.push(banner('err', 'Hay ' + df.removed.length + ' elemento(s) ya publicados que desaparecen', 'Si los retiras, los usuarios dejan de verlos (su progreso se conserva en el servidor). No cambies un id: cambia solo el texto. Detalle en «Validación».'));
    fill($('admBanners'), b);
  }
  function diff() { return S.baseline ? E.diffCatalogIds(S.baseline, canon()) : { added: [], removed: [] }; }

  /* ---------- campos ---------- */
  function field(label, control, hint, extra) {
    var id = control.id || ('f' + Math.random().toString(36).slice(2, 8)); control.id = id;
    return el('div', { class: 'adm-field' + (extra ? ' ' + extra : '') }, el('label', { for: id, text: label }), control, hint ? el('span', { class: 'adm-hint m3f-dim', text: hint }) : null);
  }
  function textIn(obj, key, o) {
    o = o || {};
    var inp = el(o.multi ? 'textarea' : 'input', { class: 'm3f-input adm-in', type: o.multi ? null : (o.type || 'text'), rows: o.multi ? '3' : null, maxlength: o.max ? String(o.max) : null, readonly: o.readonly ? true : null, placeholder: o.ph || null });
    inp.value = obj[key] == null ? '' : (o.get ? o.get(obj) : obj[key]);
    inp.addEventListener('input', function () {
      var v = inp.value; if (o.set) o.set(obj, v); else { if (v === '') delete obj[key]; else obj[key] = v; }
      if (o.onchange) o.onchange(v); touch();
    });
    return inp;
  }
  function selectIn(obj, key, options, o) {
    o = o || {};
    var sel = el('select', { class: 'm3f-input m3f-select adm-in', disabled: o.disabled ? true : null });
    options.forEach(function (x) { sel.appendChild(el('option', { value: x.id, text: x.label })); });
    sel.value = obj[key] == null ? '' : obj[key]; if (sel.value !== (obj[key] == null ? '' : obj[key])) sel.value = '';
    sel.addEventListener('change', function () { if (sel.value === '') delete obj[key]; else obj[key] = sel.value; if (o.onchange) o.onchange(sel.value); touch(); });
    return sel;
  }
  function infoFields(obj, scope) {
    var rar = (S.raw.rarities || []).map(function (r) { return { id: r.id, label: r.label || r.id }; });
    var ab = obj.ability && typeof obj.ability === 'object' ? obj.ability : { name: '', text: typeof obj.ability === 'string' ? obj.ability : '' };
    var setAb = function (k) { return function (o, v) { var cur = typeof obj.ability === 'object' && obj.ability ? obj.ability : { name: '', text: typeof obj.ability === 'string' ? obj.ability : '' }; cur[k] = v; obj.ability = cur; if (!cur.name && !cur.text) delete obj.ability; }; };
    var rarityCtl;
    if (rar.length) rarityCtl = selectIn(obj, 'rarity', [{ id: '', label: scope === 'item' ? '(la del espíritu / sin dato)' : '(sin dato)' }].concat(rar));
    else rarityCtl = textIn(obj, 'rarity', { max: 40, ph: 'Sin dato' });
    var gens = (S.raw.generations || []).filter(function (g) { return g && g.id; }).map(function (g) { return { id: g.id, label: g.label || g.id }; }), genCtl;
    if (gens.length) genCtl = selectIn(obj, 'generation', [{ id: '', label: scope === 'item' ? '(la del espíritu / sin dato)' : '(sin dato)' }].concat(gens));
    var avail = E.AVAILABILITY.filter(function (a) { return !a.legacy || obj.availability === a.id; });
    return [
      gens.length ? field('Generación', genCtl) : field('Generación', el('span', { class: 'm3f-dim', text: 'Aún no hay generaciones.' }), 'Decláralas en «Generaciones y calendario» (solo las que Epic publique).'),
      field('Rareza', rarityCtl, rar.length ? null : 'Declara rarezas en «Variantes, rarezas y temporada» para elegirlas de una lista.'),
      field('Habilidad (nombre)', textIn(ab, 'name', { max: 60, set: setAb('name'), get: function () { return ab.name || ''; } })),
      field('Habilidad (descripción)', textIn(ab, 'text', { max: 500, multi: true, set: setAb('text'), get: function () { return ab.text || ''; } })),
      field('Método de obtención', textIn(obj, 'obtain', { max: 500, multi: true })),
      field('Ubicación (si corresponde)', textIn(obj, 'location', { max: 200 })),
      field('Fecha de incorporación', textIn(obj, 'added', { type: 'date' })),
      field('Disponibilidad', selectIn(obj, 'availability', [{ id: '', label: '(sin dato)' }].concat(avail))),
      field('Nota de disponibilidad', textIn(obj, 'availabilityNote', { max: 200 }))
    ];
  }

  /* ---------- lista de espíritus ---------- */
  function problemsBySpirit() {
    var res = validate(), by = {}; var add = function (k, sev) { var m = /spirits\[(\d+)\]/.exec(k.path); if (!m) return; by[m[1]] = by[m[1]] || { e: 0, w: 0, img: 0 }; by[m[1]][sev]++; if (sev === 'w' && /imagen faltante|no existe/.test(k.msg)) by[m[1]].img++; };
    res.errors.forEach(function (x) { add(x, 'e'); }); res.warnings.forEach(function (x) { add(x, 'w'); }); return { by: by, res: res };
  }
  function renderList() {
    var s = season(), pb = problemsBySpirit(), q = E.normText(S.q), rows = [];
    s.spirits.forEach(function (sp, n) {
      if (q && E.normText(sp.name + ' ' + sp.id).indexOf(q) < 0) return;
      var p = pb.by[n] || { e: 0, w: 0, img: 0 }, nv = (sp.variants || []).length;
      rows.push(el('li', {}, el('button', { type: 'button', class: 'adm-li' + (S.view === 'spirit' && S.sel === sp.id ? ' is-on' : ''), 'aria-current': S.view === 'spirit' && S.sel === sp.id ? 'true' : null, onclick: function () { S.sel = sp.id; S.view = 'spirit'; renderList(); renderEditor(); } },
        el('span', { class: 'adm-li-name', text: sp.name || '(sin nombre)' }),
        el('span', { class: 'adm-li-meta m3f-dim', text: nv + (nv === 1 ? ' variante' : ' variantes') }),
        p.e ? el('span', { class: 'adm-pill adm-pill--err', text: p.e + ' error' + (p.e > 1 ? 'es' : '') }) : null,
        p.img ? el('span', { class: 'adm-pill adm-pill--warn', text: p.img + ' sin imagen' }) : null)));
    });
    fill($('admList'), rows.length ? rows : [el('li', { class: 'm3f-dim adm-empty', text: s.spirits.length ? 'Ningún espíritu coincide.' : 'Aún no hay espíritus. No se inventan: añade solo los reales.' })]);
    $('admCount').textContent = s.spirits.length + (s.spirits.length === 1 ? ' espíritu' : ' espíritus');
  }

  /* ---------- editor de espíritu ---------- */
  function imgSrc(path) { if (!path) return null; return S.images[path] ? S.images[path].url : path; }
  function imageStatus(v) {
    if (!v.image) return { t: 'Falta imagen', c: 'warn' };
    if (S.images[v.image]) { var i = S.images[v.image]; return { t: 'Nueva · ' + i.w + '×' + i.h + ' · ' + Math.round(i.bytes / 1024) + ' KB', c: 'ok' }; }
    if (S.pub[v.image] === false) return { t: 'Archivo no encontrado en el sitio', c: 'err' };
    return { t: S.pub[v.image] === true ? 'Publicada' : 'Ruta del catálogo (sin comprobar)', c: S.pub[v.image] === true ? 'ok' : 'idle' };
  }
  function renderEditor() {
    if (S.view === 'catalog') return renderCatalogPanel();
    if (S.view === 'schedule') return renderSchedulePanel();
    var host = $('admEditor'), sp = S.sel && spiritById(S.sel), L = locks();
    if (!sp) { fill(host, el('div', { class: 'adm-placeholder' }, icon('ghost'), el('strong', { text: 'Selecciona un espíritu o añade uno nuevo' }),
      el('span', { class: 'm3f-dim', text: 'Solo Infinite S1. No se inventan espíritus, cantidades ni variantes: añade únicamente los datos reales.' }))); return; }
    var locked = !!L.sp[sp.id], idInp, nameInp;
    var syncSlug = function () { if (locked || sp._idTouched) return; var id = uniqueId(E.slugId(sp.name), usedIds('sp', sp.id)); renameSpirit(sp, id); idInp.value = sp.id; };
    nameInp = textIn(sp, 'name', { max: 60, onchange: syncSlug });
    idInp = el('input', { class: 'm3f-input adm-in', type: 'text', maxlength: '64', readonly: locked ? true : null, 'aria-describedby': 'admIdHint' }); idInp.value = sp.id;
    idInp.addEventListener('input', function () { sp._idTouched = true; var v = idInp.value.trim(); var taken = usedIds('sp', sp.id); var bad = !E.isValidId(v) ? 'Solo letras, números, _ y -; hasta 64; debe empezar por letra o número.' : taken[v] ? 'Ya existe otro espíritu con ese id.' : '';
      idInp.setAttribute('aria-invalid', bad ? 'true' : 'false'); msg.textContent = bad; if (!bad) { renameSpirit(sp, v); touch(true); } });
    var msg = el('span', { class: 'adm-err', role: 'alert' });
    var vars = (sp.variants || []).map(function (v, k) { return variantCard(sp, v, k, L); });
    var declared = S.raw.variants || [], free = declared.filter(function (d) { return !(sp.variants || []).some(function (v) { return v.variant === d.id; }); });
    var addSel = el('select', { class: 'm3f-input m3f-select adm-in', id: 'admAddVarSel', 'aria-label': 'Variante a añadir' }); free.forEach(function (d) { addSel.appendChild(el('option', { value: d.id, text: d.label || d.id })); });
    fill(host,
      el('div', { class: 'adm-ed-head' }, el('h2', { text: sp.name || 'Nuevo espíritu' }),
        el('button', { type: 'button', class: 'm3f-btn m3f-btn-ghost adm-danger', onclick: function () { deleteSpirit(sp, locked); }, text: locked ? 'Retirar del catálogo…' : 'Eliminar' })),
      el('div', { class: 'adm-two' },
        field('Nombre', nameInp, null),
        field('Identificador (id)', idInp, locked ? 'Publicado: el id está BLOQUEADO (el progreso de los usuarios cuelga de él). Cambia solo el nombre.' : 'Se propone a partir del nombre. Se fija al publicar: no se podrá cambiar después.', null)),
      msg,
      el('p', { id: 'admIdHint', class: 'sr-only m3f-sr', text: 'Los identificadores publicados no se pueden cambiar.' }),
      el('h3', { class: 'm3f-hs-sub', text: 'Datos del espíritu (valen para todas sus variantes)' }),
      el('div', { class: 'adm-two' }, infoFields(sp, 'spirit')),
      el('h3', { class: 'm3f-hs-sub', text: 'Variantes' }),
      el('div', { class: 'adm-vars' }, vars.length ? vars : [el('p', { class: 'm3f-dim', text: 'Sin variantes: este espíritu no aparecerá en la página.' })]),
      el('div', { class: 'adm-addvar' }, free.length ? [addSel, el('button', { type: 'button', class: 'm3f-btn m3f-btn-ghost', onclick: function () { if (!addSel.value) return; sp.variants = sp.variants || []; sp.variants.push({ variant: addSel.value }); touch(true); renderEditor(); } }, el('span', { text: '+ Añadir variante' }))]
        : el('span', { class: 'm3f-dim', text: declared.length ? 'Ya tiene todas las variantes declaradas.' : 'Primero declara las variantes reales en «Variantes, rarezas y temporada».' })));
  }
  function renameSpirit(sp, id) {
    var old = sp.id; if (old === id) return;
    Object.keys(S.images).forEach(function (p) { /* las imágenes nuevas siguen el id mientras el espíritu no está publicado */
      (sp.variants || []).forEach(function (v) { if (v.image === p && S.images[p] && p.indexOf(IMG_DIR + old + '-') === 0) { var np = IMG_DIR + id + '-' + v.variant + '.' + p.split('.').pop(); S.images[np] = S.images[p]; delete S.images[p]; v.image = np; } }); });
    (season().calendar || []).forEach(function (c) { if (c.spirit === old) c.spirit = id; });
    sp.id = id; S.sel = id;
  }
  function deleteSpirit(sp, locked) {
    var msg = locked ? '«' + sp.name + '» ya está PUBLICADO. Si lo retiras, los usuarios dejan de verlo (su progreso se conserva en el servidor). ¿Retirarlo del catálogo?' : '¿Eliminar «' + (sp.name || 'este espíritu') + '»?';
    if (!window.confirm(msg)) return;
    var s = season(); s.spirits = s.spirits.filter(function (x) { return x !== sp; }); s.calendar = (s.calendar || []).filter(function (c) { return c.spirit !== sp.id; }); S.sel = null; touch(true); renderEditor(); renderList();
  }
  function variantCard(sp, v, k, L) {
    var locked = !!L.items[SEASON_ID + '|' + sp.id + '|' + v.variant], st = imageStatus(v), decl = S.raw.variants || [];
    var dv = decl.filter(function (d) { return d.id === v.variant; })[0];
    var file = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', class: 'm3f-sr', 'aria-label': 'Cargar imagen de ' + (dv ? dv.label : v.variant) });
    file.addEventListener('change', function () { if (file.files[0]) setImage(sp, v, file.files[0]); });
    var pre = v.image ? el('img', { src: imgSrc(v.image), alt: 'Vista previa: ' + (sp.name || sp.id) + ' ' + (dv ? dv.label : v.variant), width: '183', height: '164' }) : el('span', { class: 'm3f-es-noimg', role: 'img', 'aria-label': 'Imagen pendiente' }, icon('ghost'), el('span', { text: 'Imagen pendiente' }));
    if (v.image) pre.addEventListener('error', function () { if (pre.parentNode) pre.parentNode.replaceChild(el('span', { class: 'm3f-es-noimg', role: 'img', 'aria-label': 'No se pudo cargar' }, icon('alert'), el('span', { text: 'No se encuentra el archivo' })), pre); });
    var ov = { rarity: v.rarity, ability: v.ability }, sel = selectIn(v, 'variant', decl.map(function (d) { return { id: d.id, label: d.label || d.id }; }), { disabled: locked, onchange: function () { renderEditor(); } });
    return el('div', { class: 'adm-var' },
      el('div', { class: 'adm-var-art' }, pre),
      el('div', { class: 'adm-var-body' },
        el('div', { class: 'adm-var-head' }, field('Variante', sel, locked ? 'Publicada: bloqueada.' : null, 'adm-grow'),
          el('button', { type: 'button', class: 'm3f-btn m3f-btn-ghost adm-danger', onclick: function () {
            if (!window.confirm(locked ? 'Esta variante ya está PUBLICADA: al retirarla los usuarios dejan de verla (su progreso se conserva). ¿Retirarla?' : '¿Quitar esta variante?')) return;
            var gone = v.variant; sp.variants.splice(k, 1); (season().calendar || []).forEach(function (c) { if (c.spirit === sp.id && c.variant === gone) delete c.variant; }); touch(true); renderEditor(); }, text: locked ? 'Retirar…' : 'Quitar' })),
        el('div', { class: 'adm-imgrow' },
          el('span', { class: 'adm-pill adm-pill--' + st.c, text: st.t }),
          el('label', { class: 'm3f-btn m3f-btn-ghost adm-file', for: (file.id = 'img' + sp.id + k + Math.random().toString(36).slice(2, 6)), text: v.image ? 'Reemplazar imagen' : 'Cargar imagen' }), file,
          v.image ? el('button', { type: 'button', class: 'm3f-btn m3f-btn-ghost', onclick: function () { removeImage(v); renderEditor(); }, text: 'Quitar imagen' }) : null),
        v.image ? el('p', { class: 'm3f-dim adm-path', text: v.image }) : null,
        el('details', { class: 'adm-over' }, el('summary', { text: 'Datos propios de esta variante (sustituyen a los del espíritu)' }),
          el('div', { class: 'adm-two' }, [field('Nombre de la tarjeta', textIn(v, 'name', { max: 80, ph: 'Por defecto: prefijo + nombre' }))].concat(infoFields(v, 'item'))))));
  }

  /* ---------- imágenes ---------- */
  function imagePath(sp, v, ext) { return IMG_DIR + sp.id + '-' + v.variant + '.' + ext; }
  function readImage(file) {
    return new Promise(function (resolve, reject) {
      if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return reject(new Error('Formato no admitido (usa PNG, JPG o WebP).'));
      if (file.size > MAX_IMG_BYTES) return reject(new Error('La imagen pesa más de 4 MB.'));
      var url = URL.createObjectURL(file), im = new Image();
      im.onload = function () { URL.revokeObjectURL(url); resolve(im); }; im.onerror = function () { URL.revokeObjectURL(url); reject(new Error('No se pudo leer la imagen.')); }; im.src = url;
    });
  }
  function setImage(sp, v, file) {
    readImage(file).then(function (im) {
      var w = im.naturalWidth, h = im.naturalHeight, ext = file.type === 'image/png' ? 'png' : file.type === 'image/jpeg' ? 'jpg' : 'webp';
      var done = function (blob, w2, h2, ext2) {
        var path = v.image && S.pub[v.image] !== false && /\.(webp|png|jpg)$/i.test(v.image) && v.image.split('.').pop().toLowerCase() === ext2 ? v.image : imagePath(sp, v, ext2);
        if (v.image && S.images[v.image] && v.image !== path) { URL.revokeObjectURL(S.images[v.image].url); delete S.images[v.image]; }
        if (S.images[path]) URL.revokeObjectURL(S.images[path].url);
        S.images[path] = { blob: blob, url: URL.createObjectURL(blob), w: w2, h: h2, bytes: blob.size, name: path.split('/').pop(), orig: file.name };
        v.image = path; S.pub[path] = undefined; touch(true); renderEditor(); announce('Imagen cargada.');
      };
      if (!S.convert) return done(file, w, h, ext);
      var sc = Math.min(1, MAX_SIDE / Math.max(w, h)), cv = document.createElement('canvas'); cv.width = Math.round(w * sc); cv.height = Math.round(h * sc);
      cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
      cv.toBlob(function (b) { if (b && b.type === 'image/webp') done(b, cv.width, cv.height, 'webp'); else cv.toBlob(function (p) { done(p, cv.width, cv.height, 'png'); }, 'image/png'); }, 'image/webp', 0.9);
    }, function (e) { window.alert(e.message); });
  }
  function removeImage(v) { if (v.image && S.images[v.image]) { URL.revokeObjectURL(S.images[v.image].url); delete S.images[v.image]; } delete v.image; touch(true); }
  function bulkImages(files) {
    var sp = season().spirits, matched = 0, miss = [], jobs = [];
    Array.prototype.forEach.call(files, function (f) {
      var m = /^(.+)-([^.-]+)\.(webp|png|jpe?g)$/i.exec(f.name), tgt = null;
      if (m) sp.forEach(function (s) { (s.variants || []).forEach(function (v) { if (f.name.toLowerCase().indexOf((s.id + '-' + v.variant + '.').toLowerCase()) === 0) tgt = { s: s, v: v }; }); });
      if (tgt) { matched++; jobs.push([tgt.s, tgt.v, f]); } else miss.push(f.name);
    });
    jobs.forEach(function (j) { setImage(j[0], j[1], j[2]); });
    window.alert(matched + ' imagen(es) asignada(s) por nombre (<espíritu>-<variante>.ext).' + (miss.length ? '\nSin coincidencia: ' + miss.join(', ') : ''));
  }
  function checkPublished() {
    var s = season(), paths = []; s.spirits.forEach(function (sp) { (sp.variants || []).forEach(function (v) { if (v.image && !S.images[v.image] && paths.indexOf(v.image) < 0) paths.push(v.image); }); });
    return Promise.all(paths.map(function (p) { return fetch(p, { method: 'GET', cache: 'no-store' }).then(function (r) { S.pub[p] = r.ok; }, function () { S.pub[p] = false; }); })).then(function () { touch(true); renderEditor(); announce('Comprobadas ' + paths.length + ' imágenes del catálogo.'); return paths.length; });
  }

  /* ---------- panel de catálogo: variantes, rarezas, temporada ---------- */
  function listEditor(title, key, L, withExtra) {
    var arr = S.raw[key] = S.raw[key] || [], lockMap = key === 'variants' ? L.v : L.r;
    var rows = arr.map(function (x, i) {
      var locked = !!lockMap[x.id], used = key === 'variants' && season().spirits.some(function (sp) { return (sp.variants || []).some(function (v) { return v.variant === x.id; }); });
      var idIn = el('input', { class: 'm3f-input adm-in', type: 'text', maxlength: '64', readonly: locked ? true : null, 'aria-label': 'id' }); idIn.value = x.id || '';
      var err = el('span', { class: 'adm-err', role: 'alert' });
      idIn.addEventListener('input', function () { var v = idIn.value.trim(), dup = arr.some(function (o, j) { return j !== i && o.id === v; });
        err.textContent = !E.isValidId(v) ? 'id no válido' : dup ? 'id duplicado' : ''; if (!err.textContent) { if (key === 'variants') season().spirits.forEach(function (sp) { (sp.variants || []).forEach(function (vv) { if (vv.variant === x.id) vv.variant = v; }); }); x.id = v; touch(true); } });
      var col = el('input', { type: 'color', class: 'adm-color', 'aria-label': 'color' }); col.value = /^#[0-9a-f]{6}$/i.test(x.color || '') ? x.color : '#9fb3d1';
      col.addEventListener('input', function () { x.color = col.value; touch(); });
      return el('div', { class: 'adm-listrow' },
        el('div', { class: 'adm-two adm-grow' }, field('id', idIn, locked ? 'Publicado: bloqueado' : 'Se fija al publicar'), field('Etiqueta', textIn(x, 'label', { max: 30 }))),
        withExtra ? field('Prefijo del nombre', textIn(x, 'prefix', { max: 20, ph: 'p. ej. «Gold »' })) : null,
        el('div', { class: 'adm-field' }, el('label', { text: 'Color' }), col),
        err,
        el('button', { type: 'button', class: 'm3f-btn m3f-btn-ghost adm-danger', disabled: used || locked ? true : null, title: used ? 'En uso por algún espíritu' : locked ? 'Publicada: no se puede quitar' : '', onclick: function () { arr.splice(i, 1); touch(true); renderEditor(); }, text: 'Quitar' }));
    });
    return el('section', { class: 'adm-sec' }, el('h3', { class: 'm3f-hs-sub', text: title }), rows,
      el('button', { type: 'button', class: 'm3f-btn m3f-btn-ghost', onclick: function () { arr.push({ id: '', label: '' }); touch(true); renderEditor(); }, text: '+ Añadir ' + (key === 'variants' ? 'variante' : 'rareza') }));
  }
  /* ---------- generaciones y calendario ---------- */
  var CAL_FIELDS_HELP = 'Solo fechas CONFIRMADAS por Epic, con el enlace oficial. Sin fecha o sin espíritu la entrada no se publica.';
  function generationsEditor(L) {
    var arr = S.raw.generations = S.raw.generations || [];
    var inUse = function (id) { return season().spirits.some(function (sp) { return sp.generation === id || (sp.variants || []).some(function (v) { return v.generation === id; }); }); };
    var rows = arr.map(function (g, i) {
      var locked = !!L.g[g.id], used = inUse(g.id);
      var idIn = el('input', { class: 'm3f-input adm-in', type: 'text', maxlength: '64', readonly: locked ? true : null, 'aria-label': 'id de la generación' }); idIn.value = g.id || '';
      var err = el('span', { class: 'adm-err', role: 'alert' });
      idIn.addEventListener('input', function () {
        var v = idIn.value.trim(), dup = arr.some(function (o, j) { return j !== i && o.id === v; });
        err.textContent = !E.isValidId(v) ? 'id no válido' : dup ? 'id duplicado' : '';
        if (err.textContent) return;
        season().spirits.forEach(function (sp) { if (sp.generation === g.id) sp.generation = v; (sp.variants || []).forEach(function (vv) { if (vv.generation === g.id) vv.generation = v; }); });
        g.id = v; touch(true);
      });
      var cur = el('input', { type: 'checkbox', checked: g.current ? true : null, 'aria-label': 'Generación vigente' });
      cur.addEventListener('change', function () { if (cur.checked) g.current = true; else delete g.current; touch(); });
      return el('div', { class: 'adm-listrow' },
        el('div', { class: 'adm-two adm-grow' }, field('id', idIn, locked ? 'Publicada: bloqueada' : 'Se fija al publicar'), field('Nombre', textIn(g, 'label', { max: 40 }))),
        field('Nota (opcional)', textIn(g, 'note', { max: 200 })),
        el('label', { class: 'adm-check' }, cur, el('span', { text: 'Vigente' })), err,
        el('div', { class: 'adm-actions' },
          el('button', { type: 'button', class: 'm3f-btn m3f-btn-ghost', disabled: i === 0 ? true : null, 'aria-label': 'Subir', onclick: function () { arr.splice(i - 1, 0, arr.splice(i, 1)[0]); touch(true); renderEditor(); }, text: '↑' }),
          el('button', { type: 'button', class: 'm3f-btn m3f-btn-ghost', disabled: i === arr.length - 1 ? true : null, 'aria-label': 'Bajar', onclick: function () { arr.splice(i + 1, 0, arr.splice(i, 1)[0]); touch(true); renderEditor(); }, text: '↓' }),
          el('button', { type: 'button', class: 'm3f-btn m3f-btn-ghost adm-danger', disabled: used || locked ? true : null, title: used ? 'En uso por algún espíritu' : locked ? 'Publicada: no se puede quitar' : '', onclick: function () { arr.splice(i, 1); touch(true); renderEditor(); }, text: 'Quitar' })));
    });
    return el('section', { class: 'adm-sec', id: 'admGenerations' }, el('h3', { class: 'm3f-hs-sub', text: 'Generaciones' }),
      el('p', { class: 'm3f-dim', text: 'El orden de esta lista es el de la interfaz. No hay generaciones por defecto: declara solo las que Epic publique y asígnalas a cada espíritu o variante.' }), rows,
      el('button', { type: 'button', class: 'm3f-btn m3f-btn-ghost', id: 'admAddGen', onclick: function () { arr.push({ id: '', label: '' }); touch(true); renderEditor(); }, text: '+ Añadir generación' }));
  }
  /* Vista previa del calendario semanal (lunes–domingo) tal como la verá el público: solo entradas con fecha válida. */
  function weekPreview(arr) {
    var ok = arr.filter(function (c) { return /^\d{4}-\d{2}-\d{2}$/.test(c.date || '') && !isNaN(Date.parse(c.date)); });
    if (!ok.length) return el('p', { class: 'm3f-dim', id: 'admWeeks' }, 'Sin fechas confirmadas: la página pública no muestra calendario.');
    var v = E.calendarWeeks({ calendar: ok }, null), label = {}; E.CALENDAR_TYPES.forEach(function (t) { label[t.id] = t.label; });
    return el('div', { id: 'admWeeks', class: 'adm-weeks' }, el('h4', { text: 'Vista previa semanal (' + v.weeks.length + (v.weeks.length === 1 ? ' semana)' : ' semanas)') }),
      v.weeks.map(function (w) {
        return el('p', { class: 'adm-week', 'data-week': w.start }, el('strong', { text: 'Semana del ' + E.formatDate(w.start) + ' al ' + E.formatDate(w.end) + ': ' }),
          document.createTextNode(w.entries.map(function (c) { var sp = spiritById(c.spirit); return (label[c.type] || c.type) + ' · ' + (sp ? sp.name || sp.id : '¿?') + ' (' + E.formatDate(c.date) + ')'; }).join(' — ')));
      }));
  }
  function calendarEditor() {
    var s = season(), arr = s.calendar = s.calendar || [];
    var rows = arr.map(function (c, i) {
      var sp = spiritById(c.spirit), vars = sp ? (sp.variants || []).map(function (v) { var d = (S.raw.variants || []).filter(function (x) { return x.id === v.variant; })[0]; return { id: v.variant, label: d ? d.label || d.id : v.variant }; }) : [];
      var spSel = selectIn(c, 'spirit', [{ id: '', label: '(elige un espíritu)' }].concat(s.spirits.map(function (x) { return { id: x.id, label: x.name || x.id }; })), { onchange: function () { delete c.variant; renderEditor(); } });
      var idIn = el('input', { class: 'm3f-input adm-in', type: 'text', maxlength: '64', 'aria-label': 'id de la entrada' }); idIn.value = c.id || '';
      var err = el('span', { class: 'adm-err', role: 'alert' });
      idIn.addEventListener('input', function () { var v = idIn.value.trim(), dup = arr.some(function (o, j) { return j !== i && o.id === v; }); err.textContent = !E.isValidId(v) ? 'id no válido' : dup ? 'id duplicado' : ''; if (!err.textContent) { c.id = v; touch(); } });
      return el('div', { class: 'adm-listrow adm-calrow' },
        el('div', { class: 'adm-two adm-grow' },
          field('Tipo', selectIn(c, 'type', E.CALENDAR_TYPES.map(function (t) { return { id: t.id, label: t.label }; }))),
          field('Fecha confirmada', textIn(c, 'date', { type: 'date' })),
          field('Espíritu', spSel),
          field('Variante (opcional: todas si se deja vacía)', selectIn(c, 'variant', [{ id: '', label: '(todas las variantes)' }].concat(vars))),
          field('Nota (opcional)', textIn(c, 'note', { max: 200 })),
          field('Fuente oficial (https)', textIn(c, 'source', { max: 300, ph: 'https://…' })),
          field('id', idIn, 'Se genera solo si lo dejas en blanco')), err,
        el('button', { type: 'button', class: 'm3f-btn m3f-btn-ghost adm-danger', onclick: function () { arr.splice(i, 1); touch(true); renderEditor(); }, text: 'Quitar' }));
    });
    return el('section', { class: 'adm-sec', id: 'admCalendar' }, el('h3', { class: 'm3f-hs-sub', text: 'Calendario de lanzamientos y regresos' }),
      el('p', { class: 'm3f-dim', text: CAL_FIELDS_HELP }), rows, weekPreview(arr),
      el('button', { type: 'button', class: 'm3f-btn m3f-btn-ghost', id: 'admAddCal', disabled: s.spirits.length ? null : true, title: s.spirits.length ? '' : 'Añade primero algún espíritu', onclick: function () {
        var taken = {}; arr.forEach(function (c) { taken[c.id] = true; });
        arr.push({ id: uniqueId('entrada', taken), type: 'release', date: '', spirit: '' }); touch(true); renderEditor(); }, text: '+ Añadir fecha' }));
  }
  function renderSchedulePanel() {
    fill($('admEditor'),
      el('div', { class: 'adm-ed-head' }, el('h2', { text: 'Generaciones y calendario' })),
      el('p', { class: 'm3f-dim', text: 'Estos datos salen en la página de Espíritus (filtro por generación, calendario y fichas). Nada se inventa: lo que no declares no aparece.' }),
      generationsEditor(locks()), calendarEditor());
  }
  function renderCatalogPanel() {
    var L = locks(), s = season(); s.imageCredit = s.imageCredit || {}; S.raw.legal = S.raw.legal || { disclaimer: DEFAULT_DISCLAIMER };
    fill($('admEditor'),
      el('div', { class: 'adm-ed-head' }, el('h2', { text: 'Variantes, rarezas y temporada' })),
      el('p', { class: 'm3f-dim', text: 'No hay variantes ni rarezas por defecto: declara solo las reales. Una vez publicadas, sus ids no se pueden cambiar.' }),
      listEditor('Variantes del catálogo', 'variants', L, true), listEditor('Rarezas (opcional)', 'rarities', L, false),
      el('section', { class: 'adm-sec' }, el('h3', { class: 'm3f-hs-sub', text: 'Temporada · Infinite S1' }),
        el('div', { class: 'adm-two' },
          field('Estado', selectIn(s, 'status', [{ id: 'coming_soon', label: 'Próximamente (no se muestran tarjetas)' }, { id: 'available', label: 'Disponible (se muestran los espíritus)' }])),
          field('Mensaje «Próximamente»', textIn(s, 'message', { max: 300 })))),
      el('section', { class: 'adm-sec' }, el('h3', { class: 'm3f-hs-sub', text: 'Crédito y permiso de las imágenes (obligatorio antes de publicar)' }),
        el('p', { class: 'm3f-dim', text: 'No se copian imágenes de terceros sin permiso. Documenta de quién son, de dónde vienen y qué permiso hay; la página lo muestra al pie.' }),
        el('div', { class: 'adm-two' }, field('Propietario', textIn(s.imageCredit, 'owner', { max: 80 })), field('Fuente', textIn(s.imageCredit, 'source', { max: 300 })),
          field('Permiso', textIn(s.imageCredit, 'permission', { max: 400, multi: true })), field('Verificado el (fecha)', textIn(s.imageCredit, 'checked', { max: 20, type: 'date' })))),
      el('section', { class: 'adm-sec' }, el('h3', { class: 'm3f-hs-sub', text: 'Aviso legal' }), field('Texto', textIn(S.raw.legal, 'disclaimer', { max: 500, multi: true }))),
      el('section', { class: 'adm-sec' }, el('h3', { class: 'm3f-hs-sub', text: 'Imágenes' }),
        el('label', { class: 'adm-check' }, (function () { var c = el('input', { type: 'checkbox', checked: S.convert ? true : null }); c.addEventListener('change', function () { S.convert = c.checked; }); return c; })(), el('span', { text: 'Convertir a WebP (máx. 512 px de lado) al cargar' })),
        el('div', { class: 'adm-actions' },
          el('label', { class: 'm3f-btn m3f-btn-ghost adm-file', for: 'admBulk', text: 'Cargar varias imágenes (por nombre)' }), (function () { var f = el('input', { type: 'file', id: 'admBulk', multiple: true, accept: 'image/png,image/jpeg,image/webp', class: 'm3f-sr' }); f.addEventListener('change', function () { bulkImages(f.files); f.value = ''; }); return f; })(),
          el('button', { type: 'button', class: 'm3f-btn m3f-btn-ghost', onclick: function () { checkPublished(); }, text: 'Comprobar imágenes del catálogo en el sitio' }))));
  }

  /* ---------- validación ---------- */
  function jump(path) { var m = /spirits\[(\d+)\]/.exec(path); if (m) { var sp = season().spirits[Number(m[1])]; if (sp) { S.sel = sp.id; S.view = 'spirit'; renderList(); renderEditor(); $('admEditor').scrollIntoView({ block: 'start' }); } } else { S.view = /calendar|generations/.test(path) ? 'schedule' : 'catalog'; renderEditor(); } }
  function renderValidation() {
    var res = validate(), df = diff(), items = [];
    res.errors.forEach(function (x) { items.push(['err', x]); }); res.warnings.forEach(function (x) { items.push(['warn', x]); });
    var missing = res.warnings.filter(function (w) { return /imagen faltante|no existe/.test(w.msg); });
    fill($('admValidation'),
      el('div', { class: 'adm-ed-head' }, el('h2', { text: 'Validación' }), el('span', { class: 'adm-pill adm-pill--' + (res.errors.length ? 'err' : res.warnings.length ? 'warn' : 'ok'), text: res.errors.length ? res.errors.length + ' error(es)' : res.warnings.length ? 'Válido · ' + res.warnings.length + ' aviso(s)' : 'Válido' })),
      el('p', { class: 'm3f-dim', text: res.stats.spirits + ' espíritu(s) · ' + res.stats.items + ' tarjeta(s) · ' + missing.length + ' imagen(es) faltante(s). Mismo validador que usa la CLI (tools/validate-espiritus-catalog.js) y la validación del servidor.' }),
      items.length ? el('ul', { class: 'adm-issues' }, items.map(function (x) { return el('li', { class: 'adm-issue adm-issue--' + x[0] }, el('button', { type: 'button', onclick: function () { jump(x[1].path); } }, el('code', { text: x[1].path }), el('span', { text: ' ' + x[1].msg }))); })) : el('p', { class: 'adm-ok', text: 'Sin errores ni avisos.' }),
      S.baseline ? el('div', { class: 'adm-diff' }, el('h3', { class: 'm3f-hs-sub', text: 'Cambios de ids frente al catálogo publicado' }),
        el('p', { text: '+' + df.added.length + ' nuevos · −' + df.removed.length + ' retirados' }),
        df.removed.length ? el('ul', { class: 'adm-issues' }, df.removed.map(function (k) { return el('li', { class: 'adm-issue adm-issue--err', text: 'RETIRADO: ' + k.split('|').slice(1).join(' / ') }); })) : null,
        df.removed.length ? el('label', { class: 'adm-check' }, (function () { var c = el('input', { type: 'checkbox', checked: S.ack ? true : null }); c.addEventListener('change', function () { S.ack = c.checked; }); return c; })(), el('span', { text: 'Entiendo que retirar elementos publicados los oculta a los usuarios y lo confirmo' })) : null) : null);
    return res;
  }

  /* ---------- vista previa de tarjetas y ficha ---------- */
  function previewCatalog() {
    try {
      var cat = E.normalizeCatalog(canon());
      cat.seasons.forEach(function (se) { se.items.forEach(function (it) { if (it.image && S.images[it.image]) it.image = S.images[it.image].url; }); }); /* imágenes nuevas: blob local, solo en la vista previa */
      return cat;
    } catch (e) { return null; }
  }
  function renderPreview() {
    var cat = previewCatalog(), s = cat && cat.seasons.filter(function (x) { return x.id === SEASON_ID; })[0], host = $('admPreview');
    var seg = ['none:Sin conseguir', 'owned:Conseguido', 'mastered:Dominado'].map(function (t) { var p = t.split(':'); return el('button', { type: 'button', class: 'm3f-tab' + (S.pmode === p[0] ? ' is-on' : ''), 'aria-pressed': S.pmode === p[0] ? 'true' : 'false', onclick: function () { S.pmode = p[0]; renderPreview(); }, text: p[1] }); });
    var grid = el('div', { class: 'm3f-es-grid adm-pgrid' });
    if (s && s.items.length) s.items.forEach(function (it) {
      var o = S.pmode !== 'none', m = S.pmode === 'mastered', vc = (cat.variants.filter(function (v) { return v.id === it.variant; })[0] || {}).color;
      var art = it.image ? el('img', { src: imgSrc(it.image), alt: '', width: '183', height: '164' }) : el('span', { class: 'm3f-es-noimg', role: 'img', 'aria-label': 'Imagen pendiente' }, icon('ghost'), el('span', { text: 'Imagen pendiente' }));
      if (it.image) art.addEventListener('error', function () { if (art.parentNode) art.parentNode.replaceChild(el('span', { class: 'm3f-es-noimg' }, icon('alert'), el('span', { text: 'No se encuentra el archivo' })), art); });
      var c = el('article', { class: 'm3f-es-card' + (o ? ' is-owned' : '') + (m ? ' is-mastered' : ''), 'data-item': it.id },
        el('div', { class: 'm3f-es-art', 'data-open': it.id }, art, el('span', { class: 'm3f-es-vtag', text: it.variantLabel }), m ? el('span', { class: 'm3f-es-star' }, icon('star'), el('span', { text: 'Dominado' })) : null),
        el('div', { class: 'm3f-es-body' }, el('h3', { class: 'm3f-es-name' }, el('button', { type: 'button', class: 'm3f-es-open', 'data-open': it.id, 'aria-haspopup': 'dialog', 'aria-label': 'Ver ficha de ' + it.name, text: it.name })), el('p', { class: 'm3f-es-sub', text: it.spiritName }), it.generation ? el('p', { class: 'm3f-es-gen', text: it.info.generationLabel }) : null, it.availability && it.availability !== 'available' ? el('p', { class: 'm3f-es-gen', text: E.availabilityLabel(it.availability) }) : null));
      if (vc) c.style.setProperty('--vc', vc); grid.appendChild(c);
    });
    fill(host, el('div', { class: 'adm-ed-head' }, el('h2', { text: 'Vista previa de tarjetas' }), el('div', { class: 'm3f-tabs adm-seg', role: 'group', 'aria-label': 'Estado de la vista previa' }, seg)),
      el('p', { class: 'm3f-dim', text: 'Así se verá en la página (mismo diseño). Pulsa una tarjeta para ver su ficha. La temporada se muestra tal cual esté su estado al publicar.' }),
      s && s.items.length ? grid : el('p', { class: 'm3f-dim', text: 'Todavía no hay tarjetas que previsualizar.' }));
    grid.addEventListener('click', function (e) { var t = e.target.closest && e.target.closest('[data-open]'); if (!t || !window.GeoArmyEspiritusFicha) return; stubUI(cat, s); window.GeoArmyEspiritusFicha.open(t.getAttribute('data-open'), t.matches('button') ? t : t.closest('.m3f-es-card').querySelector('.m3f-es-open')); });
  }
  /* La ficha reutiliza el módulo de la página; aquí recibe una API de SOLO LECTURA (vista previa). */
  function stubUI(cat, s) {
    window.GeoArmyEspiritusUI = { state: { catalog: cat, seasonId: SEASON_ID }, canEdit: function () { return false; }, editHint: function () { return 'Vista previa del administrador: no se puede marcar.'; }, toggle: function () { return false; },
      visibleItems: function () { return s.items; }, isOwned: function () { return S.pmode !== 'none'; }, isMastered: function () { return S.pmode === 'mastered'; },
      wishlistEnabled: function () { return false; }, isWished: function () { return false; }, toggleWish: function () { return false; } };
  }

  /* ---------- exportar ---------- */
  function download(blob, name) { var u = URL.createObjectURL(blob), a = el('a', { href: u, download: name }); document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 4000); }
  function catalogText() { S.raw.schema = 3; (season().calendar || []).forEach(function (c) { if (!c.id) c.id = uniqueId(E.slugId(c.type + '-' + c.spirit + '-' + c.date) || 'entrada', {}); }); S.raw.updated = today(); return JSON.stringify(E.canonicalCatalog(S.raw), null, 2) + '\n'; }
  function exportJson() {
    var res = validate(); if (res.errors.length && !window.confirm('Hay ' + res.errors.length + ' error(es): se exportará como BORRADOR (espiritus.draft.json), no apto para publicar. ¿Continuar?')) return;
    download(new Blob([catalogText()], { type: 'application/json' }), res.errors.length ? 'espiritus.draft.json' : 'espiritus.json'); announce('Catálogo exportado.');
  }
  function reviewMd(res, df, used) {
    var s = season(), n = function (a) { return a.length; }, L = [];
    L.push('# Paquete de revisión · Catálogo de Espíritus (Infinite S1)', '', 'Generado: ' + new Date().toISOString() + ' por el Administrador de Espíritus (herramienta local).', '',
      '**Este paquete NO se publica solo.** No contiene credenciales ni datos de usuarios. Es el material para revisar y, si se aprueba, subir al repositorio por el proceso normal (PR).', '',
      '## Resumen', '- Espíritus: ' + res.stats.spirits + ' · Tarjetas: ' + res.stats.items + ' · Imágenes incluidas: ' + n(used) + ' · Imágenes faltantes: ' + res.warnings.filter(function (w) { return /imagen faltante|no existe/.test(w.msg); }).length,
      '- Generaciones: ' + ((S.raw.generations || []).length) + ' · Fechas del calendario: ' + ((s.calendar || []).length) + (((s.calendar || []).some(function (c) { return !c.source; })) ? ' (⚠ hay fechas sin fuente oficial)' : ''),
      '- Estado de la temporada: `' + (s.status || 'available') + '`', '- Validación: ' + (res.errors.length ? res.errors.length + ' ERROR(ES)' : 'sin errores') + ' · ' + res.warnings.length + ' aviso(s)', '',
      '## Cambios de identificadores frente al catálogo publicado', S.baseline ? ('- Nuevos: ' + (df.added.length ? df.added.map(function (k) { return '`' + k + '`'; }).join(', ') : 'ninguno') + '\n- Retirados: ' + (df.removed.length ? df.removed.map(function (k) { return '**`' + k + '`**'; }).join(', ') + ' (⚠ confirmado en el administrador)' : 'ninguno')) : '- Sin referencia publicada: NO se pudo comprobar la estabilidad de ids.', '',
      '## Imágenes y permisos');
    var c = s.imageCredit || {}; L.push('- Propietario: ' + (c.owner || '**FALTA**'), '- Fuente: ' + (c.source || '**FALTA**'), '- Permiso: ' + (c.permission || '**FALTA — no publicar sin permiso verificado**'), '- Verificado el: ' + (c.checked || '**FALTA**'), '');
    used.forEach(function (p) { var i = S.images[p]; L.push('- `' + p + '` · ' + i.w + '×' + i.h + ' · ' + Math.round(i.bytes / 1024) + ' KB' + (i.orig ? ' · origen: ' + i.orig : '')); });
    if (res.errors.length || res.warnings.length) { L.push('', '## Validación'); res.errors.forEach(function (x) { L.push('- ✖ `' + x.path + '`: ' + x.msg); }); res.warnings.forEach(function (x) { L.push('- ! `' + x.path + '`: ' + x.msg); }); }
    L.push('', '## Cómo revisarlo', '1. Descomprimir en la raíz de `geoarmy-fortnite` (las rutas del ZIP ya son `mundo-03/...`).', '2. `node tools/validate-espiritus-catalog.js --strict`  (validador estricto; el mismo que el administrador)',
      '3. `python3 tools/verify-espiritus-catalog.py`  (guarda de ids publicados; `--allow-retire` solo si hay retiradas aprobadas)', '4. `node tools/generate-espiritus-catalog-sql.cjs`  (regenera `sql/espiritus-progreso/002_espiritus_catalogo.sql`, la lista de escritura del servidor; se aplica en Supabase solo con autorización del propietario)', '5. Comprobar crédito/permiso de las imágenes y abrir `mundo-03/espiritus.html` para ver las tarjetas y fichas.',
      '6. Formato: `mundo-03/data/espiritus.schema.json` (estructura) + `validateCatalog` (unicidad, referencias, fechas). Los ids cumplen la regla del servidor: `^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$`.', '');
    return L.join('\n');
  }
  function exportZip() {
    var res = validate(), df = diff();
    if (res.errors.length) { window.alert('Hay ' + res.errors.length + ' error(es) de validación. Corrígelos antes de exportar el paquete (puedes exportar un borrador JSON).'); return; }
    if (df.removed.length && !S.ack) { window.alert('Hay elementos publicados que se retiran. Marca la confirmación en «Validación» para exportar.'); return; }
    var used = []; season().spirits.forEach(function (sp) { (sp.variants || []).forEach(function (v) { if (v.image && S.images[v.image] && used.indexOf(v.image) < 0) used.push(v.image); }); });
    var text = catalogText(), report = { generated: new Date().toISOString(), season: SEASON_ID, stats: res.stats, errors: res.errors, warnings: res.warnings, idsAdded: df.added, idsRemoved: df.removed, images: used };
    var files = [{ name: 'mundo-03/data/espiritus.json', data: text }, { name: 'REVISION.md', data: reviewMd(res, df, used) }, { name: 'validacion.json', data: JSON.stringify(report, null, 2) + '\n' }];
    used.forEach(function (p) { files.push({ name: 'mundo-03/' + p, data: S.images[p].blob }); });
    Z.zipFiles(files).then(function (b) { download(b, 'espiritus-paquete-' + today() + '.zip'); announce('Paquete exportado: ' + files.length + ' archivos.'); });
  }

  /* ---------- importar / cargar ---------- */
  function adopt(raw, asBaseline) {
    S.raw = raw; if (asBaseline) S.baseline = clone(raw); S.sel = null; S.view = 'spirit'; S.images = {}; S.pub = {}; S.dirty = false; S.ack = false; boot2();
  }
  function loadPublished() {
    return fetch(PUB_URL, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  }
  function importFile(f) {
    if (!f) return; if (f.size > 2 * 1024 * 1024) { window.alert('El JSON pesa más de 2 MB.'); return; }
    if (S.dirty && !window.confirm('Hay cambios sin exportar. ¿Reemplazarlos con el archivo importado?')) return;
    f.text().then(function (t) { var j; try { j = JSON.parse(t); } catch (e) { window.alert('No es un JSON válido: ' + e.message); return; }
      var res = E.validateCatalog(j, { onlySeasons: [SEASON_ID] });
      if (!Array.isArray(j.seasons)) { window.alert('El archivo no parece un catálogo (falta «seasons»).'); return; }
      adopt(j, false); S.dirty = true; touch(); announce('Catálogo importado: ' + res.errors.length + ' error(es), ' + res.warnings.length + ' aviso(s).'); });
  }

  function boot2() { season(); renderBanners(); renderList(); renderEditor(); renderValidation(); renderPreview(); }
  function init() {
    $('admLoadPub').addEventListener('click', function () { if (S.dirty && !window.confirm('Hay cambios sin exportar. ¿Reemplazarlos con el catálogo publicado?')) return; loadPublished().then(function (j) { adopt(j, true); S.baseErr = false; renderBanners(); announce('Catálogo publicado cargado.'); }, function () { window.alert('No se pudo leer el catálogo publicado.'); }); });
    $('admImport').addEventListener('change', function (e) { importFile(e.target.files[0]); e.target.value = ''; });
    $('admExportJson').addEventListener('click', exportJson); $('admExportZip').addEventListener('click', exportZip);
    $('admAddSpirit').addEventListener('click', function () {
      var s = season(), sp = { id: uniqueId('nuevo-espiritu', usedIds('sp')), name: '', variants: [] }; s.spirits.push(sp); S.sel = sp.id; S.view = 'spirit'; touch(true); renderEditor(); renderList(); var n = $('admEditor').querySelector('input'); if (n) n.focus();
    });
    $('admOpenCatalog').addEventListener('click', function () { S.view = 'catalog'; renderList(); renderEditor(); });
    $('admOpenSchedule').addEventListener('click', function () { S.view = 'schedule'; renderList(); renderEditor(); });
    $('admSearch').addEventListener('input', function (e) { S.q = e.target.value; renderList(); });
    window.addEventListener('beforeunload', function (e) { if (S.dirty) { e.preventDefault(); e.returnValue = ''; } });
    S.raw = blankCatalog(); boot2();
    loadPublished().then(function (j) { S.baseline = clone(j); var d = readDraft(); if (d) S.draftOffer = d; else { S.raw = clone(j); S.raw.schema = 2; } boot2(); },
      function () { S.baseErr = true; var d = readDraft(); if (d) S.draftOffer = d; renderBanners(); });
  }
  window.GeoArmyEspiritusAdmin = { state: S, validate: validate, canon: canon, exportText: catalogText, setImage: setImage, checkPublished: checkPublished };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();

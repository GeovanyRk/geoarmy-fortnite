/* Mundo 03 — Fortnite · Lógica de la colección de ESPÍRITUS (sin DOM, apta para producción).
   El catálogo vive en un JSON independiente (mundo-03/data/espiritus.json): añadir espíritus, variantes o temporadas = editar ese
   archivo y subir las imágenes; la página (HTML/CSS/JS) no cambia. Este módulo normaliza el catálogo de forma defensiva y calcula el
   progreso. NO consulta estadísticas de Fortnite ni ninguna API.

   CATÁLOGO (schema 1, 2 o 3; el 2 y el 3 solo AÑADEN campos opcionales) = {
     schema: 1|2|3, updated?: 'YYYY-MM-DD', legal?: { disclaimer },
     generations?: [{ id, label, note?, current? }],                   // (schema 3) generaciones de espíritus; el orden de la lista es el orden de la interfaz. NO hay lista por defecto

     variants?: [{ id, label, prefix?, color? }],                      // variantes que existen; NO hay lista por defecto: un espíritu solo puede usar variantes declaradas aquí
     rarities?: [{ id, label, color? }],                               // (schema 2) rarezas que existen; si no se declaran, «rarity» se muestra tal cual
     seasons: [{
       id, label, status?: 'available' | 'coming_soon', message?,      // sin espíritus ⇒ «próxima actualización» (nunca se inventan)
       imageCredit?: { owner, source, permission, checked },
       calendar?: [{ id, type: 'release'|'return'|'leave', date: 'YYYY-MM-DD', spirit, variant?, note?, source? }],   // (schema 3) calendario de lanzamientos y regresos: SOLO fechas confirmadas por Epic
       spirits: [{ id, name, <info>, variants: [{ variant, image?, name?, id?, <info> }] }]
     }]
   }
   <info> (schema 2, TODO opcional; lo que falta se OMITE en la ficha, nunca se inventa; lo de la variante prevalece sobre lo del espíritu):
     rarity, ability (texto o {name, text}), obtain (método de obtención), location (si corresponde), added ('YYYY-MM-DD'),
     availability ('available' Disponible | 'upcoming' Próximamente | 'retired' Retirado temporalmente | heredados: 'limited', 'unavailable'), availabilityNote,
     generation (id de «generations», schema 3).
   Cada combinación espíritu + variante es UNA tarjeta (item) con su propio «conseguido» y «dominado».

   PERSISTENCIA POR USUARIO: la colección se guarda en la cuenta de GEO ARMY como FILAS independientes por (temporada, espíritu, variante)
   {season, spirit, variant, owned, mastered, rev} — NO por id de tarjeta ni por posición en el catálogo. Un cambio de catálogo (añadir,
   reordenar, renombrar el texto, retirar) nunca borra progreso: las filas de elementos que el catálogo ya no tiene se CONSERVAN (huérfanas).
   REGLA DE ORO DEL CATÁLOGO: nunca cambiar el id de una temporada, espíritu o variante ya publicada (ver docs/ESPIRITUS-PROGRESO.md).

   PROGRESO EN MEMORIA (lo marca el usuario a mano): { schema:1, savedAt, seasons: { [seasonId]: { owned:[itemId…], mastered:[itemId…], wished:[itemId…] } } }
   Reglas: dominar implica tenerlo (dominado ⇒ conseguido); quitar «conseguido» quita también «dominado»; la LISTA DE DESEOS es de lo que aún no
   se tiene (conseguido ⇒ ya no está en deseos; se aplica igual en el servidor). Los ids que ya no existen
   en el catálogo se ignoran (no se pierde nada al añadir o reordenar). */
(function (root) {
  'use strict';
  var E = {};
  var ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/i;
  var COLOR_RE = /^#[0-9a-f]{6}$/i;
  var IMG_RE = /^[A-Za-z0-9_\-][A-Za-z0-9_\-./]*\.(webp|png|jpg|jpeg|avif)$/i;   // solo rutas relativas a mundo-03/, sin «..» ni esquemas

  function str(v, max) { return typeof v === 'string' ? v.trim().slice(0, max || 200) : ''; }
  /* Ruta pública de una imagen del catálogo. En el sitio normal las rutas son relativas; en la vista protegida OWNER (iframe aislado) se define window.GAF_ASSET_BASE con la URL absoluta. */
  /* Aviso oficial exigido por la Fan Content Policy de Epic (cláusula 1.10). Debe mostrarse tal cual, en inglés; el aviso en español va aparte. */
  E.EPIC_NOTICE_EN = 'Portions of the materials used are trademarks and/or copyrighted works of Epic Games, Inc. All rights reserved by Epic. This material is not official and is not endorsed by Epic.';
  E.assetUrl = function (path) { return path ? String((typeof window !== 'undefined' && window.GAF_ASSET_BASE) || '') + path : path; };
  E.normText = function (s) { return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim(); };

  var DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  function validDate(v) { if (typeof v !== 'string' || !DATE_RE.test(v)) return false; var d = new Date(v + 'T00:00:00Z'); return !isNaN(d) && d.toISOString().slice(0, 10) === v; }
  E.AVAILABILITY = [
    { id: 'available', label: 'Disponible' }, { id: 'upcoming', label: 'Próximamente' }, { id: 'retired', label: 'Retirado temporalmente' },
    { id: 'limited', label: 'Tiempo limitado', legacy: true }, { id: 'unavailable', label: 'No disponible', legacy: true }
  ];
  /** Los tres indicadores oficiales (el SpriteDeck de Epic habla de lo que llega a «la bóveda» y de lo que sale de ella). Los otros dos se conservan por compatibilidad. */
  E.AVAILABILITY_MAIN = ['available', 'upcoming', 'retired'];
  E.CALENDAR_TYPES = [
    { id: 'release', label: 'Llega' }, { id: 'return', label: 'Regresa' }, { id: 'leave', label: 'Se retira temporalmente' }
  ];
  var CAL = {}; E.CALENDAR_TYPES.forEach(function (c) { CAL[c.id] = c.label; });
  var HTTPS_RE = /^https:\/\/[^\s]{4,290}$/;
  var AVAIL = {}; E.AVAILABILITY.forEach(function (a) { AVAIL[a.id] = a.label; });
  var MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  E.formatDate = function (iso) { return validDate(iso) ? Number(iso.slice(8)) + ' ' + MONTHS[Number(iso.slice(5, 7)) - 1] + ' ' + iso.slice(0, 4) : ''; };
  /** Campos informativos de un espíritu o de una variante (todos opcionales): solo se devuelven los que vienen en el JSON y son válidos. */
  function readInfo(o) {
    var r = {}; if (!o || typeof o !== 'object') return r;
    var rar = str(o.rarity, 40); if (rar) r.rarity = rar;
    var ab = o.ability;
    if (typeof ab === 'string') { if (str(ab, 500)) r.ability = { name: '', text: str(ab, 500) }; }
    else if (ab && typeof ab === 'object') { var an = str(ab.name, 60), at = str(ab.text, 500); if (an || at) r.ability = { name: an, text: at }; }
    var ob = str(o.obtain, 500); if (ob) r.obtain = ob;
    var pe = str(o.personalities, 200); if (pe) r.personalities = pe;   // texto ya redactado por el importador (solo informativo)
    var stp = str(o.stamps, 200); if (stp) r.stamps = stp;
    var lo = str(o.location, 200); if (lo) r.location = lo;
    if (validDate(o.added)) r.added = o.added;
    if (typeof o.availability === 'string' && AVAIL[o.availability]) r.availability = o.availability;
    var an2 = str(o.availabilityNote, 200); if (an2) r.availabilityNote = an2;
    if (typeof o.generation === 'string' && ID_RE.test(o.generation)) r.generation = o.generation;
    if (typeof o.source === 'string' && ID_RE.test(o.source)) r.source = o.source;   // id de una fuente declarada en «sources»
    return r;
  }

  function safeImage(v) {
    var s = str(v, 200);
    return s && IMG_RE.test(s) && s.indexOf('..') < 0 ? s : null;
  }

  /** Normaliza el catálogo. Lanza Error si no tiene la forma mínima; descarta entradas inválidas sin romper el resto. */
  E.normalizeCatalog = function (raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.seasons)) throw new Error('catálogo inválido: falta «seasons»');
    var seenV = {}, variants = [];
    (Array.isArray(raw.variants) ? raw.variants : []).forEach(function (v) {
      if (!v || typeof v !== 'object' || !ID_RE.test(String(v.id || '')) || seenV[v.id]) return;
      seenV[v.id] = true;
      variants.push({ id: v.id, label: str(v.label, 30) || v.id, prefix: typeof v.prefix === 'string' ? v.prefix.slice(0, 20) : '', color: COLOR_RE.test(v.color || '') ? v.color : null, effect: str(v.effect, 300), source: typeof v.source === 'string' && ID_RE.test(v.source) ? v.source : '', order: variants.length });
    });
    // Procedencia de los datos: cada fuente se declara una vez y cada dato la referencia por id. Una referencia a una fuente no declarada se descarta.
    var sources = [], srcById = {};
    (Array.isArray(raw.sources) ? raw.sources : []).forEach(function (x) {
      if (!x || typeof x !== 'object' || !ID_RE.test(String(x.id || '')) || srcById[x.id]) return;
      srcById[x.id] = { id: x.id, label: str(x.label, 140) || x.id, url: typeof x.url === 'string' && HTTPS_RE.test(x.url.trim()) ? x.url.trim() : '', date: validDate(x.date) ? x.date : '', note: str(x.note, 600) }; sources.push(srcById[x.id]);
    });
    var vById = {}; variants.forEach(function (v) { vById[v.id] = v; if (v.source && !srcById[v.source]) v.source = ''; v.sourceLabel = v.source ? srcById[v.source].label : ''; });
    var rarities = [], rById = {};
    (Array.isArray(raw.rarities) ? raw.rarities : []).forEach(function (r) {
      if (!r || typeof r !== 'object' || !ID_RE.test(String(r.id || '')) || rById[r.id]) return;
      rById[r.id] = { id: r.id, label: str(r.label, 30) || r.id, color: COLOR_RE.test(r.color || '') ? r.color : null }; rarities.push(rById[r.id]);
    });

    var generations = [], gById = {};
    (Array.isArray(raw.generations) ? raw.generations : []).forEach(function (g) {
      if (!g || typeof g !== 'object' || !ID_RE.test(String(g.id || '')) || gById[g.id]) return;
      gById[g.id] = { id: g.id, label: str(g.label, 40) || g.id, note: str(g.note, 200), current: g.current === true, order: generations.length }; generations.push(gById[g.id]);
    });

    var resolveInfo = function (inf) {
      if (inf.rarity) { var rr = rById[inf.rarity]; inf.rarityLabel = rr ? rr.label : inf.rarity; inf.rarityColor = rr ? rr.color : null; }
      if (inf.generation) { var gg = gById[inf.generation]; if (gg) { inf.generationLabel = gg.label; inf.generationCurrent = gg.current; } else delete inf.generation; }   // una generación no declarada no se inventa
      if (inf.source) { var sc = srcById[inf.source]; if (sc) { inf.sourceLabel = sc.label; inf.sourceUrl = sc.url; } else delete inf.source; }
      return inf;
    };
    var seenS = {}, seasons = [];
    raw.seasons.forEach(function (s) {
      if (!s || typeof s !== 'object' || !ID_RE.test(String(s.id || '')) || seenS[s.id]) return;
      seenS[s.id] = true;
      var seenSp = {}, seenIt = {}, seenSV = {}, spirits = [], items = [], pending = [];
      (Array.isArray(s.spirits) ? s.spirits : []).forEach(function (sp) {
        if (!sp || typeof sp !== 'object' || !ID_RE.test(String(sp.id || '')) || seenSp[sp.id] || !str(sp.name, 60)) return;
        seenSp[sp.id] = true;
        var spirit = { id: sp.id, name: str(sp.name, 60), itemIds: [] }, spInfo = readInfo(sp);
        (Array.isArray(sp.variants) ? sp.variants : []).forEach(function (iv) {
          if (!iv || typeof iv !== 'object' || !vById[iv.variant]) return;          // una variante que el catálogo no declara no se inventa
          var v = vById[iv.variant], id = ID_RE.test(String(iv.id || '')) ? iv.id : sp.id + '-' + v.id;
          if (seenIt[id] || seenSV[sp.id + '|' + v.id]) return;       // la clave de persistencia (temporada, espíritu, variante) es única
          seenIt[id] = true; seenSV[sp.id + '|' + v.id] = true;
          var item = { id: id, spiritId: sp.id, spiritName: spirit.name, variant: v.id, variantLabel: v.label,
            name: str(iv.name, 80) || (v.prefix + spirit.name), image: safeImage(iv.image), order: items.length };
          var inf = Object.assign({}, spInfo, readInfo(iv));                // lo de la variante prevalece; lo ausente NO se inventa
          resolveInfo(inf);
          item.info = inf; item.generation = inf.generation || null; item.availability = inf.availability || null;
          items.push(item); spirit.itemIds.push(id);
        });
        if (spirit.itemIds.length) spirits.push(spirit);
        // Espíritu anunciado SIN combinación espíritu–variante confirmada: se muestra como pendiente, no tiene tarjeta y no se puede guardar su progreso.
        else pending.push({ id: sp.id, name: spirit.name, info: resolveInfo(Object.assign({}, spInfo)) });
      });
      // Calendario de lanzamientos y regresos: solo entradas con fecha válida que apuntan a un espíritu (y variante) del catálogo; el resto se descarta.
      var calendar = [], seenCal = {};
      (Array.isArray(s.calendar) ? s.calendar : []).forEach(function (c) {
        if (!c || typeof c !== 'object' || !ID_RE.test(String(c.id || '')) || seenCal[c.id] || !CAL[c.type] || !validDate(c.date) || !seenSp[c.spirit]) return;
        var ids = items.filter(function (it) { return it.spiritId === c.spirit && (!c.variant || it.variant === c.variant); }).map(function (it) { return it.id; });
        if (!ids.length) return;
        seenCal[c.id] = true;
        calendar.push({ id: c.id, type: c.type, typeLabel: CAL[c.type], date: c.date, spiritId: c.spirit, variant: c.variant || null, itemIds: ids,
          note: str(c.note, 200), source: typeof c.source === 'string' && HTTPS_RE.test(c.source.trim()) ? c.source.trim() : '', order: calendar.length });
      });
      calendar.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.order - b.order; });
      var credit = s.imageCredit && typeof s.imageCredit === 'object' ? {
        owner: str(s.imageCredit.owner, 80), source: str(s.imageCredit.source, 300), permission: str(s.imageCredit.permission, 400), checked: str(s.imageCredit.checked, 20)
      } : null;
      seasons.push({
        id: s.id, label: str(s.label, 40) || s.id,
        // sin espíritus ⇒ próxima actualización, aunque el JSON diga «available»: no se muestra una colección vacía como si fuera real
        status: s.status === 'coming_soon' || !items.length ? 'coming_soon' : 'available',
        message: str(s.message, 300), imageCredit: credit, spirits: spirits, items: items, calendar: calendar, pending: pending
      });
    });
    return {
      schema: raw.schema === 3 ? 3 : raw.schema === 2 ? 2 : 1, generations: generations, updated: str(raw.updated, 20), rarities: rarities, disclaimer: raw.legal && typeof raw.legal.disclaimer === 'string' ? raw.legal.disclaimer.trim().slice(0, 500) : '',
      variants: variants, sources: sources, seasons: seasons
    };
  };

  /* ---------- progreso ---------- */
  E.emptyProgress = function () { return { schema: 1, savedAt: null, seasons: {} }; };
  function bucket(p, sid) { var b = (p.seasons[sid] = p.seasons[sid] || { owned: {}, mastered: {}, wished: {} }); if (!b.wished) b.wished = {}; return b; }
  E.cloneProgress = function (p) {
    var c = { schema: 1, savedAt: p.savedAt || null, seasons: {} };
    Object.keys(p.seasons).forEach(function (sid) { c.seasons[sid] = { owned: Object.assign({}, p.seasons[sid].owned), mastered: Object.assign({}, p.seasons[sid].mastered), wished: Object.assign({}, p.seasons[sid].wished || {}) }; });
    return c;
  };
  E.isOwned = function (p, sid, id) { var b = p.seasons[sid]; return !!(b && b.owned[id]); };
  E.isMastered = function (p, sid, id) { var b = p.seasons[sid]; return !!(b && b.mastered[id]); };
  E.isWished = function (p, sid, id) { var b = p.seasons[sid]; return !!(b && b.wished && b.wished[id]); };
  E.setOwned = function (p, sid, id, on) {
    var b = bucket(p, sid);
    if (on) { b.owned[id] = true; delete b.wished[id]; }                                // lo que ya se tiene deja de estar en la lista de deseos
    else { delete b.owned[id]; delete b.mastered[id]; }                                 // sin «conseguido» no puede haber «dominado»
  };
  E.setMastered = function (p, sid, id, on) {
    var b = bucket(p, sid);
    if (on) { b.mastered[id] = true; b.owned[id] = true; delete b.wished[id]; } else delete b.mastered[id];  // dominar implica tenerlo
  };
  /** Lista de deseos: solo de lo que aún NO se tiene (devuelve false si ya está conseguido y no cambia nada). */
  E.setWished = function (p, sid, id, on) {
    var b = bucket(p, sid);
    if (on) { if (b.owned[id]) return false; b.wished[id] = true; } else delete b.wished[id];
    return true;
  };
  /** Todo marcado o desmarcado para una lista de items (acciones masivas). */
  E.setManyOwned = function (p, sid, ids, on) { ids.forEach(function (id) { E.setOwned(p, sid, id, on); }); };

  function knownIds(catalog) {
    var out = {};
    catalog.seasons.forEach(function (s) { out[s.id] = {}; s.items.forEach(function (i) { out[s.id][i.id] = true; }); });
    return out;
  }
  /** Convierte el progreso a texto JSON (solo ids conocidos, ordenados: salida estable para comparar y guardar). */
  E.serializeProgress = function (p, catalog, savedAt) {
    var known = knownIds(catalog), out = { schema: 1, savedAt: savedAt || p.savedAt || null, seasons: {} };
    catalog.seasons.forEach(function (s) {
      var b = p.seasons[s.id]; if (!b) return;
      var owned = s.items.filter(function (i) { return b.owned[i.id] || b.mastered[i.id]; }).map(function (i) { return i.id; });
      var mastered = s.items.filter(function (i) { return b.mastered[i.id]; }).map(function (i) { return i.id; });
      var wished = s.items.filter(function (i) { return b.wished && b.wished[i.id] && !b.owned[i.id] && !b.mastered[i.id]; }).map(function (i) { return i.id; });
      if (owned.length || mastered.length || wished.length) { out.seasons[s.id] = { owned: owned, mastered: mastered }; if (wished.length) out.seasons[s.id].wished = wished; }
    });
    void known;
    return JSON.stringify(out);
  };
  /** Lee el progreso guardado. Tolerante: texto vacío o corrupto ⇒ progreso vacío (y `corrupt:true`). */
  E.parseProgress = function (text, catalog) {
    var p = E.emptyProgress();
    if (text === null || text === undefined || text === '') return { progress: p, corrupt: false };
    var raw;
    try { raw = JSON.parse(text); } catch (e) { return { progress: p, corrupt: true }; }
    if (!raw || typeof raw !== 'object' || raw.schema !== 1 || !raw.seasons || typeof raw.seasons !== 'object') return { progress: p, corrupt: true };
    var known = knownIds(catalog);
    p.savedAt = typeof raw.savedAt === 'string' ? raw.savedAt.slice(0, 40) : null;
    Object.keys(raw.seasons).forEach(function (sid) {
      if (!known[sid] || !raw.seasons[sid]) return;
      var r = raw.seasons[sid];
      (Array.isArray(r.owned) ? r.owned : []).forEach(function (id) { if (known[sid][id]) E.setOwned(p, sid, id, true); });
      (Array.isArray(r.mastered) ? r.mastered : []).forEach(function (id) { if (known[sid][id]) E.setMastered(p, sid, id, true); });
      (Array.isArray(r.wished) ? r.wished : []).forEach(function (id) { if (known[sid][id]) E.setWished(p, sid, id, true); });
    });
    return { progress: p, corrupt: false };
  };
  E.sameProgress = function (a, b, catalog) { return E.serializeProgress(a, catalog, 'x') === E.serializeProgress(b, catalog, 'x'); };

  /* ---------- filas (persistencia por usuario / temporada / espíritu / variante) ---------- */
  E.rowKey = function (season, spirit, variant) { return season + '|' + spirit + '|' + variant; };
  function eachItem(catalog, fn) {
    catalog.seasons.forEach(function (s) { s.items.forEach(function (i) { fn(s, i, E.rowKey(s.id, i.spiritId, i.variant)); }); });
  }
  function setState(p, sid, id, owned, mastered, wished) {
    var b = bucket(p, sid); delete b.owned[id]; delete b.mastered[id]; delete b.wished[id];
    if (mastered) { b.mastered[id] = true; b.owned[id] = true; } else if (owned) b.owned[id] = true;
    else if (wished) b.wished[id] = true;                                                // conseguido ⇒ nunca en deseos
  }
  /** Filas del servidor → progreso en memoria + revisiones por fila + filas huérfanas (que el catálogo ya no tiene; se conservan). */
  E.rowsToProgress = function (rows, catalog) {
    var p = E.emptyProgress(), revs = {}, byKey = {}, known = {}, orphans = 0, latest = null;
    (Array.isArray(rows) ? rows : []).forEach(function (r) {
      if (!r || typeof r.season !== 'string' || typeof r.spirit !== 'string' || typeof r.variant !== 'string') return;
      byKey[E.rowKey(r.season, r.spirit, r.variant)] = r;
      if (typeof r.updated_at === 'string' && (!latest || r.updated_at > latest)) latest = r.updated_at;
    });
    eachItem(catalog, function (s, i, key) {
      known[key] = true; var r = byKey[key]; if (!r) return;
      revs[key] = Number(r.rev) || 0;
      setState(p, s.id, i.id, !!r.owned, !!r.mastered, !!r.wished);
    });
    Object.keys(byKey).forEach(function (k) { if (!known[k]) orphans++; });
    p.savedAt = latest;
    return { progress: p, revs: revs, orphans: orphans };
  };
  /** Cambios pendientes (guardado manual): solo las tarjetas que difieren de lo guardado. NUNCA incluye filas que el catálogo no conoce,
      así un guardado jamás toca ni borra el progreso de elementos retirados del catálogo. */
  E.diffRows = function (saved, draft, catalog, revs) {
    var out = [];
    eachItem(catalog, function (s, i, key) {
      var o0 = E.isOwned(saved, s.id, i.id), m0 = E.isMastered(saved, s.id, i.id), w0 = E.isWished(saved, s.id, i.id);
      var o1 = E.isOwned(draft, s.id, i.id), m1 = E.isMastered(draft, s.id, i.id), w1 = E.isWished(draft, s.id, i.id);
      if (o0 === o1 && m0 === m1 && w0 === w1) return;
      out.push({ season: s.id, spirit: i.spiritId, variant: i.variant, owned: o1, mastered: m1, wished: w1, base_rev: (revs && revs[key]) || 0 });
    });
    return out;
  };
  /** Aplica filas devueltas por el servidor (aplicadas o en conflicto) a un progreso en memoria y a sus revisiones. */
  E.applyRows = function (progress, revs, rows, catalog) {
    var idx = {};
    eachItem(catalog, function (s, i, key) { idx[key] = { sid: s.id, id: i.id }; });
    (rows || []).forEach(function (r) {
      var key = E.rowKey(r.season, r.spirit, r.variant), t = idx[key]; if (!t) return;
      setState(progress, t.sid, t.id, !!r.owned, !!r.mastered, !!r.wished); revs[key] = Number(r.rev) || 0;
    });
  };
  /** Rebase tras recargar del servidor con cambios locales pendientes: lo del servidor pasa a ser la base y se reaplican encima las
      marcas pendientes del usuario. Nada se pierde en silencio; si el servidor cambió una tarjeta que el usuario también tocó (con otro
      valor) se cuenta como conflicto y SE CONSERVA la marca del usuario para que la revise y vuelva a guardar. */
  E.rebase = function (oldSaved, draft, server, catalog) {
    var out = E.emptyProgress(), conflicts = 0, remote = 0;
    out.savedAt = server.savedAt || null;
    eachItem(catalog, function (s, i) {
      var o0 = E.isOwned(oldSaved, s.id, i.id), m0 = E.isMastered(oldSaved, s.id, i.id), w0 = E.isWished(oldSaved, s.id, i.id);
      var od = E.isOwned(draft, s.id, i.id), md = E.isMastered(draft, s.id, i.id), wd = E.isWished(draft, s.id, i.id);
      var os = E.isOwned(server, s.id, i.id), ms = E.isMastered(server, s.id, i.id), ws = E.isWished(server, s.id, i.id);
      var pending = od !== o0 || md !== m0 || wd !== w0, remoteChanged = os !== o0 || ms !== m0 || ws !== w0;
      if (remoteChanged) remote++;
      if (pending) { if (remoteChanged && (od !== os || md !== ms || wd !== ws)) conflicts++; setState(out, s.id, i.id, od, md, wd); }
      else setState(out, s.id, i.id, os, ms, ws);
    });
    return { draft: out, conflicts: conflicts, remoteChanges: remote };
  };

  /* ---------- estadísticas ---------- */
  /** Porcentaje legible: entero; nunca 100 % si falta alguno ni 0 % si hay alguno. */
  E.formatPct = function (n, total) {
    if (!total) return '—';
    var v = n / total * 100;
    if (n === total) return '100 %';
    if (n === 0) return '0 %';
    return Math.min(99, Math.max(1, Math.round(v))) + ' %';
  };
  E.seasonStats = function (season, p, catalog) {
    var st = { total: season.items.length, owned: 0, mastered: 0, wished: 0, byVariant: [], bySpirit: [] };
    var vs = {}, ss = {};
    catalog.variants.forEach(function (v) { vs[v.id] = { id: v.id, label: v.label, color: v.color, total: 0, owned: 0, mastered: 0 }; });
    season.spirits.forEach(function (sp) { ss[sp.id] = { id: sp.id, name: sp.name, total: 0, owned: 0, mastered: 0 }; });
    season.items.forEach(function (i) {
      var o = E.isOwned(p, season.id, i.id), m = E.isMastered(p, season.id, i.id);
      if (o) st.owned++; if (m) st.mastered++; if (E.isWished(p, season.id, i.id)) st.wished++;
      [vs[i.variant], ss[i.spiritId]].forEach(function (b) { if (!b) return; b.total++; if (o) b.owned++; if (m) b.mastered++; });
    });
    catalog.variants.forEach(function (v) { if (vs[v.id].total) st.byVariant.push(vs[v.id]); });
    season.spirits.forEach(function (sp) { st.bySpirit.push(ss[sp.id]); });
    return st;
  };

  /* ---------- búsqueda, filtros y orden ---------- */
  E.STATUSES = [
    { id: 'all', label: 'Todos' }, { id: 'owned', label: 'Conseguidos' }, { id: 'missing', label: 'Sin conseguir' },
    { id: 'mastered', label: 'Dominados' }, { id: 'notmastered', label: 'No dominados' }, { id: 'wished', label: 'En mi lista de deseos' }
  ];
  E.SORTS = [
    { id: 'catalog', label: 'Catálogo' }, { id: 'az', label: 'Nombre (A–Z)' }, { id: 'za', label: 'Nombre (Z–A)' },
    { id: 'owned', label: 'Conseguidos primero' }, { id: 'missing', label: 'Sin conseguir primero' }, { id: 'mastered', label: 'Dominados primero' }
  ];
  E.filterItems = function (season, p, f) {
    f = f || {};
    var q = E.normText(f.q), out = season.items.filter(function (i) {
      if (f.variant && f.variant !== 'all' && i.variant !== f.variant) return false;
      if (f.spirit && f.spirit !== 'all' && i.spiritId !== f.spirit) return false;
      if (f.generation && f.generation !== 'all' && (f.generation === 'none' ? i.generation : i.generation !== f.generation)) return false;
      if (f.availability && f.availability !== 'all' && (f.availability === 'unknown' ? i.availability : i.availability !== f.availability)) return false;
      var o = E.isOwned(p, season.id, i.id), m = E.isMastered(p, season.id, i.id);
      switch (f.status) {
        case 'owned': if (!o) return false; break;
        case 'missing': if (o) return false; break;
        case 'mastered': if (!m) return false; break;
        case 'notmastered':   // «No dominados» = conseguidos que todavía no se han dominado (lo que no se tiene NO cuenta)
        case 'unmastered': if (!o || m) return false; break;
        case 'wished': if (!E.isWished(p, season.id, i.id)) return false; break;
      }
      if (q && E.normText(i.name + ' ' + i.spiritName + ' ' + i.variantLabel).indexOf(q) < 0) return false;
      return true;
    });
    var rank = function (i, key) { return (key === 'mastered' ? (E.isMastered(p, season.id, i.id) ? 0 : 1) : key === 'owned' ? (E.isOwned(p, season.id, i.id) ? 0 : 1) : (E.isOwned(p, season.id, i.id) ? 1 : 0)); };
    var by = {
      az: function (a, b) { return E.normText(a.name).localeCompare(E.normText(b.name)) || a.order - b.order; },
      za: function (a, b) { return E.normText(b.name).localeCompare(E.normText(a.name)) || a.order - b.order; }
    };
    ['owned', 'missing', 'mastered'].forEach(function (k) { by[k] = function (a, b) { return rank(a, k) - rank(b, k) || a.order - b.order; }; });
    return out.sort(by[f.sort] || function (a, b) { return a.order - b.order; });
  };


  /** Generaciones y disponibilidades que realmente aparecen en una temporada (para no ofrecer filtros vacíos). */
  E.generationsIn = function (catalog, season) {
    var used = {}; season.items.forEach(function (i) { if (i.generation) used[i.generation] = true; });
    return catalog.generations.filter(function (g) { return used[g.id]; });
  };
  E.availabilityIn = function (season) {
    var used = {}, unknown = false; season.items.forEach(function (i) { if (i.availability) used[i.availability] = true; else unknown = true; });
    var out = E.AVAILABILITY.filter(function (a) { return used[a.id]; }).map(function (a) { return { id: a.id, label: a.label }; });
    if (unknown && out.length) out.push({ id: 'unknown', label: 'Sin indicar' });
    return out;
  };
  E.availabilityLabel = function (id) { return AVAIL[id] || ''; };
  /** Calendario ordenado por fecha. `today` ('YYYY-MM-DD') separa lo próximo de lo ya ocurrido; sin `today` todo se considera próximo. */
  /* Semana (lunes a domingo) de una fecha ISO. Aritmética en UTC: no depende de la zona horaria del navegador. */
  function weekStart(iso) {
    var t = Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))), dow = (new Date(t).getUTCDay() + 6) % 7;
    return new Date(t - dow * 86400000).toISOString().slice(0, 10);
  }
  function addDays(iso, n) { return new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))) + n * 86400000).toISOString().slice(0, 10); }
  E.weekStart = weekStart; E.addDays = addDays;
  /** Calendario semanal: agrupa las entradas fechadas por semana (lunes–domingo). Devuelve {weeks:[{start,end,current,entries}], past:[…]};
   *  «weeks» = semana en curso y futuras (cronológico); «past» = anteriores (la más reciente primero). Dentro de cada semana: por fecha y por tipo. */
  E.calendarWeeks = function (season, today) {
    var by = {}, order = { release: 0, return: 1, leave: 2 };
    (season.calendar || []).forEach(function (c) { var w = weekStart(c.date); (by[w] = by[w] || []).push(c); });
    var cur = today ? weekStart(today) : null;
    var weeks = Object.keys(by).sort().map(function (w) {
      var entries = by[w].slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : (order[a.type] - order[b.type]); });
      return { start: w, end: addDays(w, 6), current: w === cur, entries: entries };
    });
    return { weeks: weeks.filter(function (w) { return !cur || w.start >= cur; }), past: weeks.filter(function (w) { return cur && w.start < cur; }).reverse() };
  };
  E.calendarView = function (season, today) {
    var up = [], past = [];
    (season.calendar || []).forEach(function (c) { (today && c.date < today ? past : up).push(c); });
    past.reverse(); return { upcoming: up, past: past };
  };
  E.itemCalendar = function (season, item) { return (season.calendar || []).filter(function (c) { return c.itemIds.indexOf(item.id) >= 0; }); };
  E.isoToday = function (d) { d = d || new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); };

  /* ---------- ficha individual ---------- */
  /** Datos de la ficha de un elemento, en orden de lectura. SOLO los que el catálogo trae: lo desconocido no aparece (ni «—», ni «N/D»). */
  E.itemFacts = function (item) {
    var i = item.info || {}, out = [];
    if (item.variantLabel) out.push({ key: 'variant', label: 'Variante', value: item.variantLabel, color: null });
    if (i.generationLabel) out.push({ key: 'generation', label: 'Generación', value: i.generationLabel });
    if (i.rarityLabel) out.push({ key: 'rarity', label: 'Rareza', value: i.rarityLabel, color: i.rarityColor || null });
    if (i.ability) out.push({ key: 'ability', label: 'Habilidad', name: i.ability.name, value: i.ability.text });
    if (i.obtain) out.push({ key: 'obtain', label: 'Método de obtención', value: i.obtain });
    if (i.personalities) out.push({ key: 'personalities', label: 'Personalidades', value: i.personalities });
    if (i.stamps) out.push({ key: 'stamps', label: 'Sellos', value: i.stamps });
    if (i.location) out.push({ key: 'location', label: 'Ubicación', value: i.location });
    if (i.added) out.push({ key: 'added', label: 'Fecha de incorporación', value: E.formatDate(i.added) });
    if (i.availability) out.push({ key: 'availability', label: 'Disponibilidad', value: AVAIL[i.availability], tone: i.availability, note: i.availabilityNote || '' });
    if (i.sourceLabel) out.push({ key: 'source', label: 'Fuente del dato', value: i.sourceLabel, href: i.sourceUrl || '' });
    return out;
  };

  /* ---------- compartir colección (solo PROGRESO GUARDADO; la lista nunca lleva identificadores de usuario) ---------- */
  E.SHARE_MODES = [
    { id: 'all', label: 'Mi colección completa', hint: 'Todos los espíritus de la temporada, con lo que ya tienes marcado.' },
    { id: 'missing', label: 'Espíritus que me faltan', hint: 'Los que todavía no has conseguido.' },
    { id: 'unmastered', label: 'Espíritus que me falta dominar', hint: 'Los que ya tienes pero aún no dominas.' },
    { id: 'wished', label: 'Mi lista de deseos', hint: 'Los espíritus que quieres conseguir.' }
  ];
  E.shareList = function (season, saved, mode) {
    return season.items.filter(function (i) {
      var o = E.isOwned(saved, season.id, i.id), m = E.isMastered(saved, season.id, i.id);
      return mode === 'missing' ? !o : mode === 'unmastered' ? (o && !m) : mode === 'wished' ? E.isWished(saved, season.id, i.id) : true;
    });
  };
  E.shareSummary = function (season, saved) {
    var total = season.items.length, o = 0, m = 0, w = 0;
    season.items.forEach(function (i) { if (E.isOwned(saved, season.id, i.id)) o++; if (E.isMastered(saved, season.id, i.id)) m++; if (E.isWished(saved, season.id, i.id)) w++; });
    return { total: total, owned: o, mastered: m, wished: w, ownedPct: E.formatPct(o, total), masteredPct: E.formatPct(m, total) };
  };

  /* ---------- identificadores estables (administrador) ---------- */
  /** Propone un id a partir de un nombre: minúsculas, sin acentos, guiones; cumple la misma regla que el servidor. */
  E.slugId = function (text) {
    var t = E.normText(text).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64).replace(/-+$/g, '');
    return t || '';
  };
  E.isValidId = function (id) { return typeof id === 'string' && ID_RE.test(id); };
  /** Compara los ids (temporada|espíritu|variante) de dos catálogos crudos: qué se añade y qué desaparece. */
  E.catalogKeys = function (raw) {
    var out = {};
    ((raw && raw.seasons) || []).forEach(function (s) { ((s && s.spirits) || []).forEach(function (sp) { ((sp && sp.variants) || []).forEach(function (v) {
      if (s && sp && v) out[s.id + '|' + sp.id + '|' + v.variant] = true; }); }); });
    return out;
  };
  E.diffCatalogIds = function (before, after) {
    var a = E.catalogKeys(before), b = E.catalogKeys(after);
    return { added: Object.keys(b).filter(function (k) { return !a[k]; }).sort(), removed: Object.keys(a).filter(function (k) { return !b[k]; }).sort() };
  };

  /* ---------- validación ESTRICTA del catálogo (administrador, paquete de revisión y validación del servidor) ----------
     normalizeCatalog es tolerante (la página nunca debe romperse); validateCatalog es el CONTRATO: todo lo que descarta en silencio
     aquí es un error o un aviso. opts: { onlySeasons: ['infinite-s1'], imageExists: function (ruta) → true|false|undefined } */
  var KNOWN = {
    root: ['schema', 'updated', '_comentario', 'legal', 'variants', 'rarities', 'generations', 'sources', 'stamps', 'seasons'],
    source: ['id', 'label', 'url', 'date', 'note'],
    variant: ['id', 'label', 'prefix', 'color', 'order', 'effect', 'source'], rarity: ['id', 'label', 'color'],
    season: ['id', 'label', 'status', 'message', 'imageCredit', 'calendar', 'spirits'], generation: ['id', 'label', 'note', 'current'], calendar: ['id', 'type', 'date', 'spirit', 'variant', 'note', 'source'], credit: ['owner', 'source', 'permission', 'checked'],
    spirit: ['id', 'name', 'variants', 'rarity', 'ability', 'obtain', 'location', 'added', 'availability', 'availabilityNote', 'generation', 'source', 'personalities', 'stamps'],
    item: ['variant', 'id', 'name', 'image', 'rarity', 'ability', 'obtain', 'location', 'added', 'availability', 'availabilityNote', 'generation', 'source', 'personalities', 'stamps']
  };
  E.CATALOG_LIMITS = { itemsPerSeason: 5000 };
  E.validateCatalog = function (raw, opts) {
    opts = opts || {}; var errors = [], warnings = [];
    var err = function (path, msg) { errors.push({ path: path, msg: msg }); }, warn = function (path, msg) { warnings.push({ path: path, msg: msg }); };
    var unknown = function (o, keys, path) { Object.keys(o).forEach(function (k) { if (keys.indexOf(k) < 0) warn(path + '.' + k, 'campo desconocido (¿error de escritura?): se ignora'); }); };
    var isObj = function (o) { return o && typeof o === 'object' && !Array.isArray(o); };
    var stats = { seasons: 0, spirits: 0, items: 0, imagesMissing: 0, imagesFound: 0 };
    if (!isObj(raw)) { err('$', 'el catálogo debe ser un objeto JSON'); return { errors: errors, warnings: warnings, stats: stats }; }
    if (raw.schema !== 1 && raw.schema !== 2 && raw.schema !== 3) err('schema', 'schema debe ser 1, 2 o 3');
    unknown(raw, KNOWN.root, '$');
    if (raw.updated != null && !validDate(raw.updated)) err('updated', 'fecha no válida (YYYY-MM-DD)');
    var vIds = {}, rIds = {}, srcIds = {};
    var checkId = function (id, path, what) {
      if (typeof id !== 'string' || !ID_RE.test(id)) { err(path, 'id de ' + what + ' no válido (solo letras, números, _ y -; 1–64; empieza por letra o número)'); return false; } return true; };
    if (raw.sources != null && !Array.isArray(raw.sources)) err('sources', 'debe ser una lista');
    (Array.isArray(raw.sources) ? raw.sources : []).forEach(function (x, n) {
      var p = 'sources[' + n + ']'; if (!isObj(x)) { err(p, 'debe ser un objeto'); return; } unknown(x, KNOWN.source, p);
      if (checkId(x.id, p + '.id', 'fuente')) { if (srcIds[x.id]) err(p + '.id', 'fuente duplicada: ' + x.id); srcIds[x.id] = true; }
      if (!str(x.label, 140)) err(p + '.label', 'la fuente necesita una etiqueta');
      if (x.url != null && (typeof x.url !== 'string' || !HTTPS_RE.test(x.url.trim()))) err(p + '.url', 'URL https no válida');
      if (x.date != null && !validDate(x.date)) err(p + '.date', 'fecha no válida (YYYY-MM-DD)');
      if (x.note != null && (typeof x.note !== 'string' || x.note.length > 600)) err(p + '.note', 'texto (máx. 600)');
    });
    if (raw.variants != null && !Array.isArray(raw.variants)) err('variants', 'debe ser una lista');
    (Array.isArray(raw.variants) ? raw.variants : []).forEach(function (v, n) {
      var p = 'variants[' + n + ']'; if (!isObj(v)) { err(p, 'debe ser un objeto'); return; } unknown(v, KNOWN.variant, p);
      if (checkId(v.id, p + '.id', 'variante')) { if (vIds[v.id]) err(p + '.id', 'variante duplicada: ' + v.id); vIds[v.id] = true; }
      if (!str(v.label, 30)) warn(p + '.label', 'sin etiqueta: se mostrará el id'); if (v.color != null && !COLOR_RE.test(v.color)) err(p + '.color', 'color debe ser #rrggbb');
      if (v.effect != null && (typeof v.effect !== 'string' || v.effect.length > 300)) err(p + '.effect', 'texto (máx. 300)');
      if (v.source != null && (typeof v.source !== 'string' || !srcIds[v.source])) err(p + '.source', 'fuente no declarada en «sources»: ' + String(v.source));
    });
    if (raw.rarities != null && !Array.isArray(raw.rarities)) err('rarities', 'debe ser una lista');
    (Array.isArray(raw.rarities) ? raw.rarities : []).forEach(function (r, n) {
      var p = 'rarities[' + n + ']'; if (!isObj(r)) { err(p, 'debe ser un objeto'); return; } unknown(r, KNOWN.rarity, p);
      if (checkId(r.id, p + '.id', 'rareza')) { if (rIds[r.id]) err(p + '.id', 'rareza duplicada: ' + r.id); rIds[r.id] = true; }
      if (r.color != null && !COLOR_RE.test(r.color)) err(p + '.color', 'color debe ser #rrggbb');
    });
    var hasRarities = Object.keys(rIds).length > 0, gIds = {};
    if (raw.generations != null && !Array.isArray(raw.generations)) err('generations', 'debe ser una lista');
    (Array.isArray(raw.generations) ? raw.generations : []).forEach(function (g, n) {
      var p = 'generations[' + n + ']'; if (!isObj(g)) { err(p, 'debe ser un objeto'); return; } unknown(g, KNOWN.generation, p);
      if (checkId(g.id, p + '.id', 'generación')) { if (gIds[g.id]) err(p + '.id', 'generación duplicada: ' + g.id); gIds[g.id] = true; }
      if (!str(g.label, 40)) warn(p + '.label', 'sin etiqueta: se mostrará el id');
      if (g.note != null && (typeof g.note !== 'string' || g.note.length > 200)) err(p + '.note', 'texto (máx. 200)');
      if (g.current != null && typeof g.current !== 'boolean') err(p + '.current', 'true o false');
    });
    if (raw.schema !== 3 && ((raw.generations || []).length || JSON.stringify(raw.seasons || []).indexOf('"calendar"') >= 0 || JSON.stringify(raw.seasons || []).indexOf('"generation"') >= 0)) warn('schema', 'hay generaciones o calendario: usa schema 3');
    if (!Array.isArray(raw.seasons)) { err('seasons', 'falta la lista «seasons»'); return { errors: errors, warnings: warnings, stats: stats }; }
    var sIds = {};
    var checkInfo = function (o, p) {
      if (o.rarity != null) { if (typeof o.rarity !== 'string' || !str(o.rarity, 40)) err(p + '.rarity', 'texto no vacío (máx. 40)'); else if (hasRarities && !rIds[o.rarity]) warn(p + '.rarity', 'rareza no declarada en «rarities»: se muestra tal cual'); }
      if (o.ability != null) { if (typeof o.ability === 'string') { if (o.ability.length > 500) err(p + '.ability', 'máx. 500 caracteres'); } else if (isObj(o.ability)) { if (String(o.ability.name || '').length > 60) err(p + '.ability.name', 'máx. 60'); if (String(o.ability.text || '').length > 500) err(p + '.ability.text', 'máx. 500'); } else err(p + '.ability', 'texto u objeto {name, text}'); }
      if (o.obtain != null && (typeof o.obtain !== 'string' || o.obtain.length > 500)) err(p + '.obtain', 'texto (máx. 500)');
      if (o.location != null && (typeof o.location !== 'string' || o.location.length > 200)) err(p + '.location', 'texto (máx. 200)');
      if (o.added != null && !validDate(o.added)) err(p + '.added', 'fecha no válida (YYYY-MM-DD)');
      if (o.availability != null && !AVAIL[o.availability]) err(p + '.availability', 'valor no válido; permitidos: ' + E.AVAILABILITY.map(function (a) { return a.id; }).join(', '));
      if (o.availabilityNote != null && (typeof o.availabilityNote !== 'string' || o.availabilityNote.length > 200)) err(p + '.availabilityNote', 'texto (máx. 200)');
      if (o.source != null && (typeof o.source !== 'string' || !srcIds[o.source])) err(p + '.source', 'fuente no declarada en «sources»: ' + String(o.source));
      if (o.generation != null) { if (typeof o.generation !== 'string' || !ID_RE.test(o.generation)) err(p + '.generation', 'id de generación no válido'); else if (!gIds[o.generation]) err(p + '.generation', 'generación no declarada en «generations»: ' + o.generation); }
    };
    raw.seasons.forEach(function (s, sn) {
      var sp0 = 'seasons[' + sn + ']'; if (!isObj(s)) { err(sp0, 'debe ser un objeto'); return; } unknown(s, KNOWN.season, sp0);
      if (checkId(s.id, sp0 + '.id', 'temporada')) {
        if (sIds[s.id]) err(sp0 + '.id', 'temporada duplicada: ' + s.id); sIds[s.id] = true;
        if (opts.onlySeasons && opts.onlySeasons.indexOf(s.id) < 0) err(sp0 + '.id', 'solo se admite ' + opts.onlySeasons.join(', ') + ' (restricción actual)');
      }
      if (!str(s.label, 40)) warn(sp0 + '.label', 'sin etiqueta: se mostrará el id');
      if (s.status != null && s.status !== 'available' && s.status !== 'coming_soon') err(sp0 + '.status', 'available o coming_soon');
      stats.seasons++; var spIds = {}, itIds = {}, svKeys = {}, names = {}, nItems = 0, anyImage = false;
      if (s.spirits != null && !Array.isArray(s.spirits)) { err(sp0 + '.spirits', 'debe ser una lista'); return; }
      (s.spirits || []).forEach(function (sp, n) {
        var p = sp0 + '.spirits[' + n + ']'; if (!isObj(sp)) { err(p, 'debe ser un objeto'); return; } unknown(sp, KNOWN.spirit, p); stats.spirits++;
        if (checkId(sp.id, p + '.id', 'espíritu')) { if (spIds[sp.id]) err(p + '.id', 'espíritu duplicado en la temporada: ' + sp.id); spIds[sp.id] = true; }
        if (!str(sp.name, 60)) err(p + '.name', 'el espíritu necesita nombre'); else { var nk = E.normText(sp.name); if (names[nk]) err(p + '.name', 'mismo nombre que otro espíritu («' + sp.name + '»): un espíritu que regresa conserva su id original (así conserva su progreso); no se añade como uno nuevo'); names[nk] = true; }
        checkInfo(sp, p);
        if (!Array.isArray(sp.variants) || !sp.variants.length) { warn(p + '.variants', 'sin combinación espíritu–variante confirmada: se muestra como pendiente y su progreso no se puede guardar'); return; }
        sp.variants.forEach(function (v, k) {
          var q = p + '.variants[' + k + ']'; if (!isObj(v)) { err(q, 'debe ser un objeto'); return; } unknown(v, KNOWN.item, q); nItems++; stats.items++;
          if (typeof v.variant !== 'string' || !vIds[v.variant]) err(q + '.variant', 'variante no declarada en «variants»: ' + String(v.variant)); else {
            var key = sp.id + '|' + v.variant; if (svKeys[key]) err(q + '.variant', 'variante repetida en este espíritu: ' + v.variant); svKeys[key] = true; }
          var iid = v.id != null ? v.id : null; if (iid != null) { if (checkId(iid, q + '.id', 'tarjeta')) { if (itIds[iid]) err(q + '.id', 'id de tarjeta duplicado: ' + iid); itIds[iid] = true; } }
          if (v.image == null || v.image === '') { stats.imagesMissing++; warn(q + '.image', 'imagen faltante'); }
          else if (typeof v.image !== 'string' || !IMG_RE.test(v.image) || v.image.indexOf('..') >= 0) err(q + '.image', 'ruta no válida (relativa a mundo-03/, .webp/.png/.jpg/.avif, sin «..»)');
          else {
            anyImage = true;
            if (v.image.indexOf('assets/espiritus/') !== 0) warn(q + '.image', 'se recomienda guardarla en assets/espiritus/');
            if (typeof opts.imageExists === 'function') { var ex = opts.imageExists(v.image); if (ex === false) { stats.imagesMissing++; warn(q + '.image', 'el archivo no existe: ' + v.image); } else if (ex === true) stats.imagesFound++; }
          }
          if (v.name != null && (typeof v.name !== 'string' || v.name.length > 80)) err(q + '.name', 'texto (máx. 80)');
          checkInfo(v, q);
        });
      });
      if (s.calendar != null && !Array.isArray(s.calendar)) err(sp0 + '.calendar', 'debe ser una lista');
      var calIds = {};
      (Array.isArray(s.calendar) ? s.calendar : []).forEach(function (c, n) {
        var q = sp0 + '.calendar[' + n + ']'; if (!isObj(c)) { err(q, 'debe ser un objeto'); return; } unknown(c, KNOWN.calendar, q);
        if (checkId(c.id, q + '.id', 'entrada de calendario')) { if (calIds[c.id]) err(q + '.id', 'id de calendario duplicado: ' + c.id); calIds[c.id] = true; }
        if (!CAL[c.type]) err(q + '.type', 'tipo no válido; permitidos: ' + E.CALENDAR_TYPES.map(function (t) { return t.id; }).join(', '));
        if (!validDate(c.date)) err(q + '.date', 'fecha obligatoria y válida (YYYY-MM-DD): no se publican entradas sin fecha confirmada');
        if (typeof c.spirit !== 'string' || !spIds[c.spirit]) err(q + '.spirit', 'espíritu no existe en esta temporada: ' + String(c.spirit));
        else if (c.variant != null && !svKeys[c.spirit + '|' + c.variant]) err(q + '.variant', 'ese espíritu no tiene la variante ' + String(c.variant));
        if (c.note != null && (typeof c.note !== 'string' || c.note.length > 200)) err(q + '.note', 'texto (máx. 200)');
        if (c.source == null || c.source === '') warn(q + '.source', 'sin enlace de fuente oficial: no se podrá verificar la fecha');
        else if (typeof c.source !== 'string' || !HTTPS_RE.test(c.source.trim())) err(q + '.source', 'debe ser un enlace https');
      });
      if (nItems > E.CATALOG_LIMITS.itemsPerSeason) err(sp0, 'demasiadas tarjetas (' + nItems + '): el servidor admite ' + E.CATALOG_LIMITS.itemsPerSeason + ' filas por usuario');
      if (s.status === 'available' && !nItems) warn(sp0 + '.status', 'available sin espíritus: la página lo mostrará como «Próximamente»');
      if (s.status === 'coming_soon' && nItems) warn(sp0 + '.status', 'tiene espíritus pero sigue en coming_soon: no se mostrarán hasta pasarlo a available');
      if (s.imageCredit != null) { if (!isObj(s.imageCredit)) err(sp0 + '.imageCredit', 'debe ser un objeto'); else unknown(s.imageCredit, KNOWN.credit, sp0 + '.imageCredit'); }
      if (anyImage && !(isObj(s.imageCredit) && str(s.imageCredit.owner, 80) && str(s.imageCredit.permission, 400))) warn(sp0 + '.imageCredit', 'hay imágenes sin crédito/permiso verificado (owner y permission): NO publicar hasta documentarlo');
    });
    return { errors: errors, warnings: warnings, stats: stats };
  };

  /** Forma canónica para exportar: orden de campos fijo, sin vacíos, sin campos desconocidos (salida estable y revisable en git). */
  E.canonicalCatalog = function (raw) {
    var pick = function (o, keys) { var r = {}; keys.forEach(function (k) { var v = o[k]; if (v === undefined || v === null || v === '') return; if (Array.isArray(v) && !v.length && k !== 'spirits' && k !== 'variants') return; r[k] = v; }); return r; };
    var info = function (o) { var r = {}; ['rarity', 'ability', 'obtain', 'personalities', 'stamps', 'location', 'added', 'availability', 'availabilityNote', 'generation', 'source'].forEach(function (k) { var v = o[k]; if (v === undefined || v === null || v === '') return; if (k === 'ability' && typeof v === 'object' && !v.name && !v.text) return; r[k] = v; }); return r; };
    var out = { schema: 3 };
    if (raw.updated) out.updated = raw.updated;
    if (raw._comentario) out._comentario = raw._comentario;
    if (raw.legal && raw.legal.disclaimer) out.legal = { disclaimer: raw.legal.disclaimer };
    out.variants = (raw.variants || []).map(function (v) { return pick(v, KNOWN.variant); });
    if ((raw.rarities || []).length) out.rarities = raw.rarities.map(function (r) { return pick(r, KNOWN.rarity); });
    if ((raw.sources || []).length) out.sources = raw.sources.map(function (x) { return pick(x, KNOWN.source); });
    if ((raw.generations || []).length) out.generations = raw.generations.map(function (g) { return pick(g, KNOWN.generation); });
    if ((raw.stamps || []).length) out.stamps = raw.stamps.map(function (x) { return pick(x, ['id', 'label', 'description']); });
    out.seasons = (raw.seasons || []).map(function (s) {
      var r = pick(s, ['id', 'label', 'status', 'message']);
      if (s.imageCredit && typeof s.imageCredit === 'object') { var c = pick(s.imageCredit, KNOWN.credit); if (Object.keys(c).length) r.imageCredit = c; }
      if ((s.calendar || []).length) r.calendar = s.calendar.map(function (c) { return pick(c, KNOWN.calendar); });
      r.spirits = (s.spirits || []).map(function (sp) {
        var q = { id: sp.id, name: sp.name }; Object.assign(q, info(sp));
        q.variants = (sp.variants || []).map(function (v) { var w = pick(v, ['variant', 'id', 'name', 'image']); return Object.assign(w, info(v)); });
        return q;
      });
      return r;
    });
    return out;
  };

  root.GeoArmyEspiritus = E;
  if (typeof module !== 'undefined' && module.exports) module.exports = E;
})(typeof window !== 'undefined' ? window : this);

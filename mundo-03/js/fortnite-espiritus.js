/* Mundo 03 — Fortnite · Lógica de la colección de ESPÍRITUS (sin DOM, apta para producción).
   El catálogo vive en un JSON independiente (mundo-03/data/espiritus.json): añadir espíritus, variantes o temporadas = editar ese
   archivo y subir las imágenes; la página (HTML/CSS/JS) no cambia. Este módulo normaliza el catálogo de forma defensiva y calcula el
   progreso. NO consulta estadísticas de Fortnite ni ninguna API.

   CATÁLOGO (schema 1 o 2; el 2 solo AÑADE campos opcionales) = {
     schema: 1|2, updated?: 'YYYY-MM-DD', legal?: { disclaimer },
     variants?: [{ id, label, prefix?, color? }],                      // variantes que existen; NO hay lista por defecto: un espíritu solo puede usar variantes declaradas aquí
     rarities?: [{ id, label, color? }],                               // (schema 2) rarezas que existen; si no se declaran, «rarity» se muestra tal cual
     seasons: [{
       id, label, status?: 'available' | 'coming_soon', message?,      // sin espíritus ⇒ «próxima actualización» (nunca se inventan)
       imageCredit?: { owner, source, permission, checked },
       spirits: [{ id, name, <info>, variants: [{ variant, image?, name?, id?, <info> }] }]
     }]
   }
   <info> (schema 2, TODO opcional; lo que falta se OMITE en la ficha, nunca se inventa; lo de la variante prevalece sobre lo del espíritu):
     rarity, ability (texto o {name, text}), obtain (método de obtención), location (si corresponde), added ('YYYY-MM-DD'),
     availability ('available'|'limited'|'upcoming'|'retired'|'unavailable'), availabilityNote.
   Cada combinación espíritu + variante es UNA tarjeta (item) con su propio «conseguido» y «dominado».

   PERSISTENCIA POR USUARIO: la colección se guarda en la cuenta de GEO ARMY como FILAS independientes por (temporada, espíritu, variante)
   {season, spirit, variant, owned, mastered, rev} — NO por id de tarjeta ni por posición en el catálogo. Un cambio de catálogo (añadir,
   reordenar, renombrar el texto, retirar) nunca borra progreso: las filas de elementos que el catálogo ya no tiene se CONSERVAN (huérfanas).
   REGLA DE ORO DEL CATÁLOGO: nunca cambiar el id de una temporada, espíritu o variante ya publicada (ver docs/ESPIRITUS-PROGRESO.md).

   PROGRESO EN MEMORIA (lo marca el usuario a mano): { schema:1, savedAt, seasons: { [seasonId]: { owned:[itemId…], mastered:[itemId…] } } }
   Regla: dominar implica tenerlo (dominado ⇒ conseguido); quitar «conseguido» quita también «dominado». Los ids que ya no existen
   en el catálogo se ignoran (no se pierde nada al añadir o reordenar). */
(function (root) {
  'use strict';
  var E = {};
  var ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/i;
  var COLOR_RE = /^#[0-9a-f]{6}$/i;
  var IMG_RE = /^[A-Za-z0-9_\-][A-Za-z0-9_\-./]*\.(webp|png|jpg|jpeg|avif)$/i;   // solo rutas relativas a mundo-03/, sin «..» ni esquemas

  function str(v, max) { return typeof v === 'string' ? v.trim().slice(0, max || 200) : ''; }
  E.normText = function (s) { return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim(); };

  var DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  function validDate(v) { if (typeof v !== 'string' || !DATE_RE.test(v)) return false; var d = new Date(v + 'T00:00:00Z'); return !isNaN(d) && d.toISOString().slice(0, 10) === v; }
  E.AVAILABILITY = [
    { id: 'available', label: 'Disponible' }, { id: 'limited', label: 'Tiempo limitado' }, { id: 'upcoming', label: 'Próximamente' },
    { id: 'retired', label: 'Retirado' }, { id: 'unavailable', label: 'No disponible' }
  ];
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
    var lo = str(o.location, 200); if (lo) r.location = lo;
    if (validDate(o.added)) r.added = o.added;
    if (typeof o.availability === 'string' && AVAIL[o.availability]) r.availability = o.availability;
    var an2 = str(o.availabilityNote, 200); if (an2) r.availabilityNote = an2;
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
      variants.push({ id: v.id, label: str(v.label, 30) || v.id, prefix: typeof v.prefix === 'string' ? v.prefix.slice(0, 20) : '', color: COLOR_RE.test(v.color || '') ? v.color : null, order: variants.length });
    });
    var vById = {}; variants.forEach(function (v) { vById[v.id] = v; });
    var rarities = [], rById = {};
    (Array.isArray(raw.rarities) ? raw.rarities : []).forEach(function (r) {
      if (!r || typeof r !== 'object' || !ID_RE.test(String(r.id || '')) || rById[r.id]) return;
      rById[r.id] = { id: r.id, label: str(r.label, 30) || r.id, color: COLOR_RE.test(r.color || '') ? r.color : null }; rarities.push(rById[r.id]);
    });

    var seenS = {}, seasons = [];
    raw.seasons.forEach(function (s) {
      if (!s || typeof s !== 'object' || !ID_RE.test(String(s.id || '')) || seenS[s.id]) return;
      seenS[s.id] = true;
      var seenSp = {}, seenIt = {}, seenSV = {}, spirits = [], items = [];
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
          if (inf.rarity) { var rr = rById[inf.rarity]; inf.rarityLabel = rr ? rr.label : inf.rarity; inf.rarityColor = rr ? rr.color : null; }
          item.info = inf;
          items.push(item); spirit.itemIds.push(id);
        });
        if (spirit.itemIds.length) spirits.push(spirit);
      });
      var credit = s.imageCredit && typeof s.imageCredit === 'object' ? {
        owner: str(s.imageCredit.owner, 80), source: str(s.imageCredit.source, 300), permission: str(s.imageCredit.permission, 400), checked: str(s.imageCredit.checked, 20)
      } : null;
      seasons.push({
        id: s.id, label: str(s.label, 40) || s.id,
        // sin espíritus ⇒ próxima actualización, aunque el JSON diga «available»: no se muestra una colección vacía como si fuera real
        status: s.status === 'coming_soon' || !items.length ? 'coming_soon' : 'available',
        message: str(s.message, 300), imageCredit: credit, spirits: spirits, items: items
      });
    });
    return {
      schema: raw.schema === 2 ? 2 : 1, updated: str(raw.updated, 20), rarities: rarities, disclaimer: raw.legal && typeof raw.legal.disclaimer === 'string' ? raw.legal.disclaimer.trim().slice(0, 500) : '',
      variants: variants, seasons: seasons
    };
  };

  /* ---------- progreso ---------- */
  E.emptyProgress = function () { return { schema: 1, savedAt: null, seasons: {} }; };
  function bucket(p, sid) { return (p.seasons[sid] = p.seasons[sid] || { owned: {}, mastered: {} }); }
  E.cloneProgress = function (p) {
    var c = { schema: 1, savedAt: p.savedAt || null, seasons: {} };
    Object.keys(p.seasons).forEach(function (sid) { c.seasons[sid] = { owned: Object.assign({}, p.seasons[sid].owned), mastered: Object.assign({}, p.seasons[sid].mastered) }; });
    return c;
  };
  E.isOwned = function (p, sid, id) { var b = p.seasons[sid]; return !!(b && b.owned[id]); };
  E.isMastered = function (p, sid, id) { var b = p.seasons[sid]; return !!(b && b.mastered[id]); };
  E.setOwned = function (p, sid, id, on) {
    var b = bucket(p, sid);
    if (on) b.owned[id] = true; else { delete b.owned[id]; delete b.mastered[id]; }     // sin «conseguido» no puede haber «dominado»
  };
  E.setMastered = function (p, sid, id, on) {
    var b = bucket(p, sid);
    if (on) { b.mastered[id] = true; b.owned[id] = true; } else delete b.mastered[id];  // dominar implica tenerlo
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
      if (owned.length || mastered.length) out.seasons[s.id] = { owned: owned, mastered: mastered };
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
    });
    return { progress: p, corrupt: false };
  };
  E.sameProgress = function (a, b, catalog) { return E.serializeProgress(a, catalog, 'x') === E.serializeProgress(b, catalog, 'x'); };

  /* ---------- filas (persistencia por usuario / temporada / espíritu / variante) ---------- */
  E.rowKey = function (season, spirit, variant) { return season + '|' + spirit + '|' + variant; };
  function eachItem(catalog, fn) {
    catalog.seasons.forEach(function (s) { s.items.forEach(function (i) { fn(s, i, E.rowKey(s.id, i.spiritId, i.variant)); }); });
  }
  function setState(p, sid, id, owned, mastered) {
    var b = bucket(p, sid); delete b.owned[id]; delete b.mastered[id];
    if (mastered) { b.mastered[id] = true; b.owned[id] = true; } else if (owned) b.owned[id] = true;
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
      setState(p, s.id, i.id, !!r.owned, !!r.mastered);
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
      var o0 = E.isOwned(saved, s.id, i.id), m0 = E.isMastered(saved, s.id, i.id), o1 = E.isOwned(draft, s.id, i.id), m1 = E.isMastered(draft, s.id, i.id);
      if (o0 === o1 && m0 === m1) return;
      out.push({ season: s.id, spirit: i.spiritId, variant: i.variant, owned: o1, mastered: m1, base_rev: (revs && revs[key]) || 0 });
    });
    return out;
  };
  /** Aplica filas devueltas por el servidor (aplicadas o en conflicto) a un progreso en memoria y a sus revisiones. */
  E.applyRows = function (progress, revs, rows, catalog) {
    var idx = {};
    eachItem(catalog, function (s, i, key) { idx[key] = { sid: s.id, id: i.id }; });
    (rows || []).forEach(function (r) {
      var key = E.rowKey(r.season, r.spirit, r.variant), t = idx[key]; if (!t) return;
      setState(progress, t.sid, t.id, !!r.owned, !!r.mastered); revs[key] = Number(r.rev) || 0;
    });
  };
  /** Rebase tras recargar del servidor con cambios locales pendientes: lo del servidor pasa a ser la base y se reaplican encima las
      marcas pendientes del usuario. Nada se pierde en silencio; si el servidor cambió una tarjeta que el usuario también tocó (con otro
      valor) se cuenta como conflicto y SE CONSERVA la marca del usuario para que la revise y vuelva a guardar. */
  E.rebase = function (oldSaved, draft, server, catalog) {
    var out = E.emptyProgress(), conflicts = 0, remote = 0;
    out.savedAt = server.savedAt || null;
    eachItem(catalog, function (s, i) {
      var o0 = E.isOwned(oldSaved, s.id, i.id), m0 = E.isMastered(oldSaved, s.id, i.id);
      var od = E.isOwned(draft, s.id, i.id), md = E.isMastered(draft, s.id, i.id);
      var os = E.isOwned(server, s.id, i.id), ms = E.isMastered(server, s.id, i.id);
      var pending = od !== o0 || md !== m0, remoteChanged = os !== o0 || ms !== m0;
      if (remoteChanged) remote++;
      if (pending) { if (remoteChanged && (od !== os || md !== ms)) conflicts++; setState(out, s.id, i.id, od, md); }
      else setState(out, s.id, i.id, os, ms);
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
    var st = { total: season.items.length, owned: 0, mastered: 0, byVariant: [], bySpirit: [] };
    var vs = {}, ss = {};
    catalog.variants.forEach(function (v) { vs[v.id] = { id: v.id, label: v.label, color: v.color, total: 0, owned: 0, mastered: 0 }; });
    season.spirits.forEach(function (sp) { ss[sp.id] = { id: sp.id, name: sp.name, total: 0, owned: 0, mastered: 0 }; });
    season.items.forEach(function (i) {
      var o = E.isOwned(p, season.id, i.id), m = E.isMastered(p, season.id, i.id);
      if (o) st.owned++; if (m) st.mastered++;
      [vs[i.variant], ss[i.spiritId]].forEach(function (b) { if (!b) return; b.total++; if (o) b.owned++; if (m) b.mastered++; });
    });
    catalog.variants.forEach(function (v) { if (vs[v.id].total) st.byVariant.push(vs[v.id]); });
    season.spirits.forEach(function (sp) { st.bySpirit.push(ss[sp.id]); });
    return st;
  };

  /* ---------- búsqueda, filtros y orden ---------- */
  E.STATUSES = [
    { id: 'all', label: 'Todos' }, { id: 'owned', label: 'Conseguidos' }, { id: 'missing', label: 'Sin conseguir' },
    { id: 'mastered', label: 'Dominados' }, { id: 'unmastered', label: 'Sin dominar' }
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
      var o = E.isOwned(p, season.id, i.id), m = E.isMastered(p, season.id, i.id);
      switch (f.status) {
        case 'owned': if (!o) return false; break;
        case 'missing': if (o) return false; break;
        case 'mastered': if (!m) return false; break;
        case 'unmastered': if (!o || m) return false; break;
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


  /* ---------- ficha individual ---------- */
  /** Datos de la ficha de un elemento, en orden de lectura. SOLO los que el catálogo trae: lo desconocido no aparece (ni «—», ni «N/D»). */
  E.itemFacts = function (item) {
    var i = item.info || {}, out = [];
    if (item.variantLabel) out.push({ key: 'variant', label: 'Variante', value: item.variantLabel, color: null });
    if (i.rarityLabel) out.push({ key: 'rarity', label: 'Rareza', value: i.rarityLabel, color: i.rarityColor || null });
    if (i.ability) out.push({ key: 'ability', label: 'Habilidad', name: i.ability.name, value: i.ability.text });
    if (i.obtain) out.push({ key: 'obtain', label: 'Método de obtención', value: i.obtain });
    if (i.location) out.push({ key: 'location', label: 'Ubicación', value: i.location });
    if (i.added) out.push({ key: 'added', label: 'Fecha de incorporación', value: E.formatDate(i.added) });
    if (i.availability) out.push({ key: 'availability', label: 'Disponibilidad', value: AVAIL[i.availability], tone: i.availability, note: i.availabilityNote || '' });
    return out;
  };

  /* ---------- compartir colección (solo PROGRESO GUARDADO; la lista nunca lleva identificadores de usuario) ---------- */
  E.SHARE_MODES = [
    { id: 'all', label: 'Mi colección completa', hint: 'Todos los espíritus de la temporada, con lo que ya tienes marcado.' },
    { id: 'missing', label: 'Espíritus que me faltan', hint: 'Los que todavía no has conseguido.' },
    { id: 'unmastered', label: 'Espíritus que me falta dominar', hint: 'Los que ya tienes pero aún no dominas.' }
  ];
  E.shareList = function (season, saved, mode) {
    return season.items.filter(function (i) {
      var o = E.isOwned(saved, season.id, i.id), m = E.isMastered(saved, season.id, i.id);
      return mode === 'missing' ? !o : mode === 'unmastered' ? (o && !m) : true;
    });
  };
  E.shareSummary = function (season, saved) {
    var total = season.items.length, o = 0, m = 0;
    season.items.forEach(function (i) { if (E.isOwned(saved, season.id, i.id)) o++; if (E.isMastered(saved, season.id, i.id)) m++; });
    return { total: total, owned: o, mastered: m, ownedPct: E.formatPct(o, total), masteredPct: E.formatPct(m, total) };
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
    root: ['schema', 'updated', '_comentario', 'legal', 'variants', 'rarities', 'seasons'],
    variant: ['id', 'label', 'prefix', 'color', 'order'], rarity: ['id', 'label', 'color'],
    season: ['id', 'label', 'status', 'message', 'imageCredit', 'spirits'], credit: ['owner', 'source', 'permission', 'checked'],
    spirit: ['id', 'name', 'variants', 'rarity', 'ability', 'obtain', 'location', 'added', 'availability', 'availabilityNote'],
    item: ['variant', 'id', 'name', 'image', 'rarity', 'ability', 'obtain', 'location', 'added', 'availability', 'availabilityNote']
  };
  E.CATALOG_LIMITS = { itemsPerSeason: 5000 };
  E.validateCatalog = function (raw, opts) {
    opts = opts || {}; var errors = [], warnings = [];
    var err = function (path, msg) { errors.push({ path: path, msg: msg }); }, warn = function (path, msg) { warnings.push({ path: path, msg: msg }); };
    var unknown = function (o, keys, path) { Object.keys(o).forEach(function (k) { if (keys.indexOf(k) < 0) warn(path + '.' + k, 'campo desconocido (¿error de escritura?): se ignora'); }); };
    var isObj = function (o) { return o && typeof o === 'object' && !Array.isArray(o); };
    var stats = { seasons: 0, spirits: 0, items: 0, imagesMissing: 0, imagesFound: 0 };
    if (!isObj(raw)) { err('$', 'el catálogo debe ser un objeto JSON'); return { errors: errors, warnings: warnings, stats: stats }; }
    if (raw.schema !== 1 && raw.schema !== 2) err('schema', 'schema debe ser 1 o 2');
    unknown(raw, KNOWN.root, '$');
    if (raw.updated != null && !validDate(raw.updated)) err('updated', 'fecha no válida (YYYY-MM-DD)');
    var vIds = {}, rIds = {};
    var checkId = function (id, path, what) {
      if (typeof id !== 'string' || !ID_RE.test(id)) { err(path, 'id de ' + what + ' no válido (solo letras, números, _ y -; 1–64; empieza por letra o número)'); return false; } return true; };
    if (raw.variants != null && !Array.isArray(raw.variants)) err('variants', 'debe ser una lista');
    (Array.isArray(raw.variants) ? raw.variants : []).forEach(function (v, n) {
      var p = 'variants[' + n + ']'; if (!isObj(v)) { err(p, 'debe ser un objeto'); return; } unknown(v, KNOWN.variant, p);
      if (checkId(v.id, p + '.id', 'variante')) { if (vIds[v.id]) err(p + '.id', 'variante duplicada: ' + v.id); vIds[v.id] = true; }
      if (!str(v.label, 30)) warn(p + '.label', 'sin etiqueta: se mostrará el id'); if (v.color != null && !COLOR_RE.test(v.color)) err(p + '.color', 'color debe ser #rrggbb');
    });
    if (raw.rarities != null && !Array.isArray(raw.rarities)) err('rarities', 'debe ser una lista');
    (Array.isArray(raw.rarities) ? raw.rarities : []).forEach(function (r, n) {
      var p = 'rarities[' + n + ']'; if (!isObj(r)) { err(p, 'debe ser un objeto'); return; } unknown(r, KNOWN.rarity, p);
      if (checkId(r.id, p + '.id', 'rareza')) { if (rIds[r.id]) err(p + '.id', 'rareza duplicada: ' + r.id); rIds[r.id] = true; }
      if (r.color != null && !COLOR_RE.test(r.color)) err(p + '.color', 'color debe ser #rrggbb');
    });
    var hasRarities = Object.keys(rIds).length > 0;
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
        if (!str(sp.name, 60)) err(p + '.name', 'el espíritu necesita nombre'); else { var nk = E.normText(sp.name); if (names[nk]) warn(p + '.name', 'mismo nombre que otro espíritu («' + sp.name + '»)'); names[nk] = true; }
        checkInfo(sp, p);
        if (!Array.isArray(sp.variants) || !sp.variants.length) { warn(p + '.variants', 'sin variantes: este espíritu no aparecerá'); return; }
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
    var info = function (o) { var r = {}; ['rarity', 'ability', 'obtain', 'location', 'added', 'availability', 'availabilityNote'].forEach(function (k) { var v = o[k]; if (v === undefined || v === null || v === '') return; if (k === 'ability' && typeof v === 'object' && !v.name && !v.text) return; r[k] = v; }); return r; };
    var out = { schema: 2 };
    if (raw.updated) out.updated = raw.updated;
    if (raw._comentario) out._comentario = raw._comentario;
    if (raw.legal && raw.legal.disclaimer) out.legal = { disclaimer: raw.legal.disclaimer };
    out.variants = (raw.variants || []).map(function (v) { return pick(v, KNOWN.variant); });
    if ((raw.rarities || []).length) out.rarities = raw.rarities.map(function (r) { return pick(r, KNOWN.rarity); });
    out.seasons = (raw.seasons || []).map(function (s) {
      var r = pick(s, ['id', 'label', 'status', 'message']);
      if (s.imageCredit && typeof s.imageCredit === 'object') { var c = pick(s.imageCredit, KNOWN.credit); if (Object.keys(c).length) r.imageCredit = c; }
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

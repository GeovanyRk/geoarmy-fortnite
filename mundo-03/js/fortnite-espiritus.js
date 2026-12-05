/* Mundo 03 — Fortnite · Lógica de la colección de ESPÍRITUS (sin DOM, apta para producción).
   El catálogo vive en un JSON independiente (mundo-03/data/espiritus.json): añadir espíritus, variantes o temporadas = editar ese
   archivo y subir las imágenes; la página (HTML/CSS/JS) no cambia. Este módulo normaliza el catálogo de forma defensiva y calcula el
   progreso. NO consulta estadísticas de Fortnite ni ninguna API.

   CATÁLOGO (schema 1) = {
     schema: 1, updated?: 'YYYY-MM-DD', legal?: { disclaimer },
     variants?: [{ id, label, prefix?, color? }],                      // variantes que existen; NO hay lista por defecto: un espíritu solo puede usar variantes declaradas aquí
     seasons: [{
       id, label, status?: 'available' | 'coming_soon', message?,      // sin espíritus ⇒ «próxima actualización» (nunca se inventan)
       imageCredit?: { owner, source, permission, checked },
       spirits: [{ id, name, variants: [{ variant, image?, name?, id? }] }]
     }]
   }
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

    var seenS = {}, seasons = [];
    raw.seasons.forEach(function (s) {
      if (!s || typeof s !== 'object' || !ID_RE.test(String(s.id || '')) || seenS[s.id]) return;
      seenS[s.id] = true;
      var seenSp = {}, seenIt = {}, seenSV = {}, spirits = [], items = [];
      (Array.isArray(s.spirits) ? s.spirits : []).forEach(function (sp) {
        if (!sp || typeof sp !== 'object' || !ID_RE.test(String(sp.id || '')) || seenSp[sp.id] || !str(sp.name, 60)) return;
        seenSp[sp.id] = true;
        var spirit = { id: sp.id, name: str(sp.name, 60), itemIds: [] };
        (Array.isArray(sp.variants) ? sp.variants : []).forEach(function (iv) {
          if (!iv || typeof iv !== 'object' || !vById[iv.variant]) return;          // una variante que el catálogo no declara no se inventa
          var v = vById[iv.variant], id = ID_RE.test(String(iv.id || '')) ? iv.id : sp.id + '-' + v.id;
          if (seenIt[id] || seenSV[sp.id + '|' + v.id]) return;       // la clave de persistencia (temporada, espíritu, variante) es única
          seenIt[id] = true; seenSV[sp.id + '|' + v.id] = true;
          var item = { id: id, spiritId: sp.id, spiritName: spirit.name, variant: v.id, variantLabel: v.label,
            name: str(iv.name, 80) || (v.prefix + spirit.name), image: safeImage(iv.image), order: items.length };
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
      schema: 1, updated: str(raw.updated, 20), disclaimer: raw.legal && typeof raw.legal.disclaimer === 'string' ? raw.legal.disclaimer.trim().slice(0, 500) : '',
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

  root.GeoArmyEspiritus = E;
  if (typeof module !== 'undefined' && module.exports) module.exports = E;
})(typeof window !== 'undefined' ? window : this);

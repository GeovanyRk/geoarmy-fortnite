/* Mundo 03 — Fortnite · Lógica del RANKING competitivo (sin DOM, sin datos de prueba, apta para producción).
   Reutiliza el contrato de «Mi carrera» (fortnite-model.js): el ranking NO tiene otra fuente de estadísticas, solo
   ordena Stats/Scope normalizados. Un adaptador entrega un Leaderboard; la interfaz (js/ranking.js) solo pinta lo que sale de aquí.

   Leaderboard (schema 1) = {
     schema: 1, source: 'mock' | 'gateway' | string, synthetic: boolean,
     seasons: [{ id: 'season' | 'lifetime' | string, label: string }],   // periodos disponibles (los que el origen ofrezca; no se inventan)
     rules?:  { kdMinMatches?: number },                                // el origen puede fijar las reglas; si no, valen las de abajo
     selfId:  string | null,                                            // id del jugador que es «yo» (el de Mi carrera), si hay cuenta vinculada
     sync:    { status, lastUpdated, lastAttempt?, error? },            // MISMA forma que Profile.sync
     players: [{ id, name, verified: boolean,                           // verified = verificación competitiva (en TEST, simulada)
                 scopes: { [seasonId]: Scope | null } }]                // MISMA forma que Profile.scopes; null = sin datos
   }
   El ranking usa solo Stats.overall de cada Scope: wins, kills, matches, kd, minutesPlayed (todo lo que entrega Fortnite-API.com).
   NO se inventa nada más (ni coronas, ni cofres, ni historial por partida, ni puntos, XP o recompensas).

   REGLAS (documentadas también en docs/MI-CARRERA-DATOS.md → «Ranking»):
   · Solo participan cuentas VERIFICADAS; las demás se excluyen y solo se cuentan.
   · Dato AUSENTE (null) ≠ valor CERO (0): el cero es un resultado válido y puntúa/ordena; el ausente no clasifica.
   · K/D exige un mínimo de partidas (por defecto 25; configurable). Sin el mínimo: «sin clasificar», conservando su valor visible.
   · Empates: orden total determinista (ver TIEBREAK): métrica principal → criterios de la categoría → nombre → id. Las posiciones son
     únicas y consecutivas; `tied` solo avisa de que hubo empate en la métrica principal. */
(function () {
  'use strict';
  var NS = (window.GeoArmyFortnite = window.GeoArmyFortnite || {});

  NS.RANKING_DEFAULTS = { kdMinMatches: 25 };
  NS.DEFAULT_SEASONS = [{ id: 'season', label: 'Temporada actual' }, { id: 'lifetime', label: 'Histórico' }];

  function isCount(v) { return typeof v === 'number' && isFinite(v) && v >= 0 && Math.floor(v) === v; }

  /** Reglas vigentes. Prioridad: las del origen (leaderboard.rules) > window.GEOARMY_FORTNITE_RANKING > valores por defecto. */
  NS.rankingRules = function (lb) {
    var win = window.GEOARMY_FORTNITE_RANKING || {}, src = (lb && lb.rules) || {};
    var kd = [src.kdMinMatches, win.kdMinMatches].filter(isCount)[0];
    return { kdMinMatches: kd === undefined ? NS.RANKING_DEFAULTS.kdMinMatches : kd };
  };

  /* Precisión con la que se muestra cada valor: dos valores iguales en pantalla son un EMPATE (no se desempata por decimales ocultos). */
  var PREC = { kd: 100, winRate: 10 };
  function key(o, k) {
    if (!o) return null;
    var v = o[k];
    if (v === null || v === undefined) return null;
    return PREC[k] ? Math.round(v * PREC[k]) : v;
  }

  /* Categorías. `tie` = criterios tras la métrica principal: [estadística, 'desc'|'asc'].
     Se eligen por significado deportivo: a igualdad de victorias, mejor % de victorias (menos partidas); a igualdad de
     eliminaciones, mejor K/D; a igualdad de K/D, más partidas (muestra más fiable); etc. */
  NS.RANK_METRICS = [
    { id: 'wins', label: 'Victorias', stat: 'wins', tie: [['winRate', 'desc'], ['kd', 'desc'], ['kills', 'desc']], needsMin: false },
    { id: 'kills', label: 'Eliminaciones', stat: 'kills', tie: [['kd', 'desc'], ['matches', 'asc']], needsMin: false },
    { id: 'matches', label: 'Partidas jugadas', stat: 'matches', tie: [['wins', 'desc'], ['kills', 'desc']], needsMin: false },
    { id: 'kd', label: 'K/D', stat: 'kd', tie: [['matches', 'desc'], ['wins', 'desc']], needsMin: true },
    { id: 'time', label: 'Tiempo jugado', stat: 'minutesPlayed', tie: [['matches', 'desc'], ['wins', 'desc']], needsMin: false }
  ];
  NS.getMetric = function (id) {
    return NS.RANK_METRICS.filter(function (m) { return m.id === id; })[0] || NS.RANK_METRICS[0];
  };
  /** Valor formateado de una categoría. long: «127 h 52 min»; short (tablas estrechas): «127 h 52 m». */
  NS.formatMetric = function (metric, v, short) {
    var f = NS.fmt;
    if (v === null || v === undefined) return '—';
    if (metric.id === 'kd') return f.dec(v, 2);
    if (metric.id === 'time') return short ? f.timeShort(v) : f.time(v);
    return f.int(v);
  };

  function normName(s) { return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }
  function cmpNum(a, b, dir) {            // nulos siempre al final, en ambos sentidos
    if (a === null && b === null) return 0;
    if (a === null) return 1;
    if (b === null) return -1;
    return a === b ? 0 : (dir === 'asc' ? (a < b ? -1 : 1) : (a > b ? -1 : 1));
  }
  function cmpStr(a, b) { return a < b ? -1 : a > b ? 1 : 0; }

  /* Comparador total y determinista: no depende del orden de entrada ni de localeCompare/ICU. */
  function comparator(metric) {
    var chain = [[metric.stat, 'desc']].concat(metric.tie);
    return function (a, b) {
      for (var i = 0; i < chain.length; i++) {
        var c = cmpNum(key(a.stats, chain[i][0]), key(b.stats, chain[i][0]), chain[i][1]);
        if (c) return c;
      }
      return cmpStr(normName(a.name), normName(b.name)) || cmpStr(a.name, b.name) || cmpStr(a.id, b.id);
    };
  }

  /** Valida y completa un Leaderboard de cualquier adaptador. Nunca lanza: lo dudoso pasa a vacío/'error'. */
  NS.normalizeLeaderboard = function (raw) {
    raw = raw && typeof raw === 'object' ? raw : {};
    var seasons = (Array.isArray(raw.seasons) ? raw.seasons : []).filter(function (s) { return s && s.id; })
      .map(function (s) { return { id: String(s.id), label: String(s.label || s.id) }; });
    if (!seasons.length) seasons = NS.DEFAULT_SEASONS.slice();
    var seen = {}, players = [];
    (Array.isArray(raw.players) ? raw.players : []).forEach(function (p) {
      if (!p || p.id === undefined || p.id === null || !p.name) return;
      var id = String(p.id);
      if (seen[id]) return;                      // id repetido: gana el primero
      seen[id] = 1;
      var scopes = {};
      seasons.forEach(function (s) { scopes[s.id] = NS.normScope(p.scopes && p.scopes[s.id]); });
      players.push({ id: id, name: String(p.name).slice(0, 32), verified: p.verified === true, scopes: scopes });
    });
    var rules = {};
    if (raw.rules && isCount(raw.rules.kdMinMatches)) rules.kdMinMatches = raw.rules.kdMinMatches;
    return {
      schema: NS.SCHEMA, source: String(raw.source || 'desconocido'), synthetic: raw.synthetic === true,
      seasons: seasons, rules: rules,
      selfId: raw.selfId !== undefined && raw.selfId !== null && seen[String(raw.selfId)] ? String(raw.selfId) : null,
      sync: NS.normSync(raw.sync),
      players: players
    };
  };

  /** Estado del conjunto (mismos dos ejes que Mi carrera: proceso de sincronización vs. disponibilidad real). */
  NS.deriveBoardView = function (lb, now) {
    now = now || Date.now();
    var st = lb.sync.status;
    var age = lb.sync.lastUpdated ? now - Date.parse(lb.sync.lastUpdated) : null;
    var attemptAge = lb.sync.lastAttempt ? now - Date.parse(lb.sync.lastAttempt) : null;
    if (st === 'ok' && age !== null && age > NS.STALE_AFTER_MS) st = 'stale';
    var participants = lb.players.filter(function (p) { return p.verified; }).length;
    var access = st === 'syncing' ? 'syncing' : st === 'error' ? 'error' : participants === 0 ? 'empty' : st === 'stale' ? 'stale' : 'available';
    return { sync: st, access: access, ageMs: age, attemptAgeMs: attemptAge, participants: participants,
             hasPlayers: lb.players.length > 0, dim: access === 'stale' || access === 'error' };
  };

  /** Clasificación de una categoría y un periodo. Pura y determinista. */
  NS.buildRanking = function (lb, opts) {
    opts = opts || {};
    var metric = typeof opts.metric === 'string' ? NS.getMetric(opts.metric) : (opts.metric || NS.RANK_METRICS[0]);
    var scope = opts.scope || (lb.seasons[0] && lb.seasons[0].id);
    var rules = NS.rankingRules(lb);
    var minMatches = metric.needsMin ? rules.kdMinMatches : 0;
    var participants = lb.players.filter(function (p) { return p.verified; });
    var ranked = [], below = [], none = [];
    participants.forEach(function (p) {
      var sc = p.scopes[scope], o = sc && sc.overall ? sc.overall : null;
      var v = o ? o[metric.stat] : null;
      var row = { id: p.id, name: p.name, stats: o, value: v === undefined ? null : v };
      if (row.value === null) { row.reason = 'no_data'; none.push(row); }
      else if (minMatches > 0 && (o.matches === null || o.matches < minMatches)) {
        // Sin el mínimo de partidas (o sin poder comprobarlo si faltan las partidas): no clasifica, pero su valor se conserva.
        if (o.matches === null) { row.reason = 'no_data'; none.push(row); } else { row.reason = 'below_min'; below.push(row); }
      } else ranked.push(row);
    });
    var cmp = comparator(metric);
    ranked.sort(cmp);
    ranked.forEach(function (r, i) {
      r.pos = i + 1;
      var k = key(r.stats, metric.stat);
      var prev = ranked[i - 1], next = ranked[i + 1];
      r.tied = !!((prev && key(prev.stats, metric.stat) === k) || (next && key(next.stats, metric.stat) === k));
    });
    below.sort(function (a, b) { return cmpNum(a.stats.matches, b.stats.matches, 'desc') || cmp(a, b); });
    none.sort(function (a, b) { return cmpStr(normName(a.name), normName(b.name)) || cmpStr(a.name, b.name) || cmpStr(a.id, b.id); });
    return {
      metric: metric, scope: scope, rules: rules, minMatches: minMatches,
      ranked: ranked, unranked: below.concat(none),
      participants: participants.length, excludedUnverified: lb.players.length - participants.length, total: lb.players.length
    };
  };

  /** Búsqueda por nombre (sin distinguir mayúsculas ni acentos). Conserva la posición real de cada jugador. */
  NS.searchRows = function (rows, query) {
    var q = normName(String(query || '').trim());
    if (!q) return rows;
    return rows.filter(function (r) { return normName(r.name).indexOf(q) >= 0; });
  };

  /** «Mi posición» a partir de un ranking ya construido. */
  NS.findSelf = function (lb, res) {
    var me = lb.selfId ? lb.players.filter(function (p) { return p.id === lb.selfId; })[0] : null;
    if (!me) return { state: 'none' };
    if (!me.verified) return { state: 'unverified', name: me.name };
    var i, row;
    for (i = 0; i < res.ranked.length; i++) if (res.ranked[i].id === me.id) { row = res.ranked[i]; break; }
    if (row) {
      var above = res.ranked[i - 1] || null, below = res.ranked[i + 1] || null;
      return { state: 'ranked', name: me.name, row: row, of: res.ranked.length,
               above: above, below: below,
               gapAbove: above ? above.value - row.value : null,      // lo que le falta para alcanzar al de arriba (en la unidad de la categoría)
               leadBelow: below ? row.value - below.value : null };
    }
    var un = res.unranked.filter(function (r) { return r.id === me.id; })[0];
    if (un && un.reason === 'below_min') return { state: 'below_min', name: me.name, row: un, needed: res.minMatches - un.stats.matches, min: res.minMatches };
    return { state: 'no_data', name: me.name };
  };

  /** Cambios de posición entre dos clasificaciones de la misma categoría: id → posiciones ganadas (+) o perdidas (−);
      'new' si no estaba clasificado antes. Sirve para mostrar ▲/▼ tras una actualización (o una simulación). */
  NS.positionChanges = function (prevRes, curRes) {
    var before = {}, out = {};
    prevRes.ranked.forEach(function (r) { before[r.id] = r.pos; });
    curRes.ranked.forEach(function (r) { out[r.id] = before[r.id] === undefined ? 'new' : before[r.id] - r.pos; });
    return out;
  };
})();

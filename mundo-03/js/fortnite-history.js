/* Mundo 03 — Fortnite · Lógica del HISTORIAL de temporadas (sin DOM, sin datos de prueba, apta para producción).
   Reutiliza el contrato de «Mi carrera» (fortnite-model.js): el historial NO tiene otra fuente de estadísticas; usa las mismas
   Stats/Scope, el mismo estado de sincronización y el mismo eje de «acceso». Un adaptador entrega un History; la interfaz
   (js/historial.js) solo pinta lo que sale de aquí.

   History (schema 1) = {
     schema: 1, source: 'mock' | 'gateway' | string, synthetic: boolean,
     link:    { state, epicName },                  // MISMA forma que Profile.link
     privacy: { stats: 'public' | 'private' } | null,
     sync:    { status, lastUpdated, lastAttempt?, error? },   // MISMA forma que Profile.sync
     seasons: [{
       id: string, label: string,
       status: 'current' | 'closed',                // como máximo UNA temporada actual
       startedAt?: ISO | null, endedAt?: ISO | null,// pueden no estar disponibles (null); una temporada actual nunca tiene cierre
       completeness: 'complete' | 'partial' | 'provisional',
       recordedFrom?: ISO | null, recordedTo?: ISO | null,   // primer y último registro propio de ESA temporada
       basis?: 'season',                            // 'lifetime' (acumulado histórico) se RECHAZA: no es una temporada
       scope: Scope | null,                         // totales de la temporada (MISMA forma que Profile.scopes.*)
       series?: [{ at: ISO, stats: Stats }]         // instantáneas propias, ACUMULADAS dentro de la temporada
     }]
   }

   FUENTE: Fortnite-API.com solo entrega «season» (la temporada en curso) y «lifetime». Las temporadas CERRADAS salen del historial
   que GEO ARMY guarda por su cuenta: al cerrarse una temporada se conserva su última instantánea. No se reconstruyen temporadas
   anteriores a partir de datos acumulados ni se inventan registros retrospectivos: si no hay registro, no hay temporada.
   La temporada en curso se alimenta del MISMO Profile.scopes.season que Mi carrera (una sola fuente de estadísticas).

   COMPLETITUD (qué tan fiable es el registro, no si los números son altos o bajos):
     · complete    — temporada cerrada con registro propio desde el inicio hasta el cierre.
     · partial     — cerrada, pero con huecos (cuenta vinculada tras el inicio, instantáneas perdidas o descartadas). Los totales
                     valen «hasta el último registro» y los récords solo usan los intervalos consecutivos.
     · provisional — temporada en curso: las cifras todavía cambian.
   RÉCORDS: se calculan SOLO a partir de las instantáneas propias (diferencia entre dos instantáneas consecutivas, hasta 8 días de
   separación). La API no entrega partidas individuales, rachas, coronas ni cofres: no existen aquí.
   NO se generan recompensas, XP, monedas ni V-Bucks por cerrar una temporada. */
(function () {
  'use strict';
  var NS = (window.GeoArmyFortnite = window.GeoArmyFortnite || {});

  var DAY = 24 * 3600 * 1000;
  NS.HISTORY_DEFAULTS = { maxGapMs: 8 * DAY, recordMinMatches: 10, closeGraceMs: 36 * 3600 * 1000 };
  var COMPLETENESS = ['complete', 'partial', 'provisional'];
  var COUNTERS = ['wins', 'kills', 'matches', 'deaths', 'minutesPlayed'];

  /* Métricas del historial (las del contrato). `good` = sentido en que mejora (para colorear comparaciones). */
  NS.HISTORY_METRICS = [
    { id: 'wins', stat: 'wins', label: 'Victorias', short: 'Victorias', kind: 'total', good: 'up', fmt: 'int' },
    { id: 'kills', stat: 'kills', label: 'Eliminaciones', short: 'Elim.', kind: 'total', good: 'up', fmt: 'int' },
    { id: 'matches', stat: 'matches', label: 'Partidas', short: 'Partidas', kind: 'total', good: 'up', fmt: 'int' },
    { id: 'deaths', stat: 'deaths', label: 'Muertes', short: 'Muertes', kind: 'total', good: 'down', fmt: 'int' },
    { id: 'kd', stat: 'kd', label: 'K/D', short: 'K/D', kind: 'ratio', good: 'up', fmt: 'kd' },
    { id: 'winRate', stat: 'winRate', label: '% de victorias', short: '% vict.', kind: 'ratio', good: 'up', fmt: 'pct' },
    { id: 'time', stat: 'minutesPlayed', label: 'Tiempo jugado', short: 'Tiempo', kind: 'total', good: 'up', fmt: 'time' }
  ];
  NS.getHistoryMetric = function (id) {
    return NS.HISTORY_METRICS.filter(function (m) { return m.id === id; })[0] || NS.HISTORY_METRICS[0];
  };
  /** Formato de un valor de una métrica (null/undefined → «—»; un 0 se muestra como 0). */
  NS.formatHistoryValue = function (m, v, short) {
    if (typeof m === 'string') m = NS.getHistoryMetric(m);
    if (v === null || v === undefined) return '—';
    var f = NS.fmt;
    return m.fmt === 'kd' ? f.dec(v, 2) : m.fmt === 'pct' ? f.pct(v) : m.fmt === 'time' ? (short ? f.timeShort(v) : f.time(v)) : f.int(v);
  };

  function iso(v) { return v && !isNaN(Date.parse(v)) ? new Date(v).toISOString() : null; }
  function ms(v) { return v ? Date.parse(v) : null; }
  function hasAny(o) { return !!o && Object.keys(o).some(function (k) { return o[k] !== null && o[k] !== undefined; }); }

  /* ---------- Normalización ---------- */
  function normSeries(raw, startedAt, endedAt) {
    var out = [], dropped = 0, last = null, lo = ms(startedAt), hi = endedAt ? ms(endedAt) + NS.HISTORY_DEFAULTS.closeGraceMs : null;
    var pts = (Array.isArray(raw) ? raw : []).map(function (p) { return p && iso(p.at) ? { at: iso(p.at), t: Date.parse(p.at), stats: NS.normStats(p.stats) } : null; })
      .filter(function (p) { if (!p || !p.stats) { dropped++; return false; } return true; });
    pts.sort(function (a, b) { return a.t - b.t; });
    pts.forEach(function (p) {
      if ((lo !== null && p.t < lo) || (hi !== null && p.t > hi)) { dropped++; return; }          // fuera de la ventana de la temporada: no le pertenece
      if (last && p.t === last.t) { dropped++; return; }                                          // instantánea repetida
      if (last && COUNTERS.some(function (k) { return p.stats[k] !== null && last.stats[k] !== null && p.stats[k] < last.stats[k]; })) { dropped++; return; } // un contador de temporada no baja
      out.push(p); last = p;
    });
    return { points: out, dropped: dropped };
  }

  /** Valida y completa un History de cualquier adaptador. Nunca lanza: lo dudoso pasa a vacío/'error'/'partial'. */
  NS.normalizeHistory = function (raw) {
    raw = raw && typeof raw === 'object' ? raw : {};
    var link = raw.link || {};
    var out = {
      schema: NS.SCHEMA, source: String(raw.source || 'desconocido'), synthetic: raw.synthetic === true,
      link: { state: ['none', 'unverified', 'verified'].indexOf(link.state) >= 0 ? link.state : 'none', epicName: link.epicName ? String(link.epicName) : null },
      privacy: raw.privacy && raw.privacy.stats === 'private' ? { stats: 'private' } : (raw.privacy ? { stats: 'public' } : null),
      sync: NS.normSync(raw.sync), seasons: [], rejected: 0
    };
    var seen = {}, haveCurrent = false;
    (Array.isArray(raw.seasons) ? raw.seasons : []).forEach(function (s, idx) {
      if (!s || s.id === undefined || s.id === null || s.id === '') return;
      var id = String(s.id);
      if (seen[id]) return;                                          // id repetido: gana el primero
      seen[id] = 1;
      if (s.basis === 'lifetime' || id === 'lifetime') { out.rejected++; return; }   // acumulado histórico ≠ temporada
      var notes = [];
      var current = (s.status === 'current' || (raw.currentSeasonId !== undefined && String(raw.currentSeasonId) === id)) && !haveCurrent;
      if ((s.status === 'current' || String(raw.currentSeasonId) === id) && !current) notes.push('duplicate_current');
      if (current) haveCurrent = true;
      var startedAt = iso(s.startedAt), endedAt = current ? null : iso(s.endedAt);
      if (startedAt && endedAt && Date.parse(startedAt) > Date.parse(endedAt)) { startedAt = null; endedAt = null; notes.push('dates_invalid'); }
      var scope = NS.normScope(s.scope);
      var sr = normSeries(s.series, startedAt, endedAt);
      if (sr.dropped) notes.push('series_trimmed');
      var comp = COMPLETENESS.indexOf(s.completeness) >= 0 ? s.completeness : 'partial';   // lo dudoso es parcial
      if (current) comp = 'provisional';
      else if (comp === 'provisional') comp = 'partial';                                    // una temporada cerrada ya no es provisional
      if (!current && comp === 'complete' && (!scope || !hasAny(scope.overall) || sr.dropped)) comp = 'partial';
      out.seasons.push({
        id: id, label: String(s.label || id).slice(0, 60), status: current ? 'current' : 'closed',
        startedAt: startedAt, endedAt: endedAt, completeness: comp,
        recordedFrom: iso(s.recordedFrom) || (sr.points[0] ? sr.points[0].at : null),
        recordedTo: iso(s.recordedTo) || (sr.points.length ? sr.points[sr.points.length - 1].at : null),
        scope: scope, overall: scope ? scope.overall : null,
        hasData: !!(scope && hasAny(scope.overall)),
        series: sr.points, notes: notes, _i: idx
      });
    });
    out.seasons.sort(function (a, b) {
      if (a.status !== b.status) return a.status === 'current' ? -1 : 1;
      var ka = ms(a.endedAt) || ms(a.startedAt) || ms(a.recordedTo), kb = ms(b.endedAt) || ms(b.startedAt) || ms(b.recordedTo);
      if (ka !== null && kb !== null && ka !== kb) return kb - ka;      // más reciente primero
      return a._i - b._i;
    });
    return out;
  };

  /** Estado de la vista: mismo eje de «acceso» que Mi carrera + «empty» (cuenta vinculada sin ninguna temporada registrada). */
  NS.deriveHistoryView = function (h, now) {
    var d = NS.deriveAccess(h.link, h.privacy, h.sync, h.seasons.length > 0, now);
    var closed = h.seasons.filter(function (s) { return s.status === 'closed'; });
    d.access = d.access === 'unavailable' ? 'empty' : d.access;
    d.current = h.seasons.filter(function (s) { return s.status === 'current'; })[0] || null;
    d.closed = closed;
    d.counts = {
      total: h.seasons.length, closed: closed.length, complete: closed.filter(function (s) { return s.completeness === 'complete'; }).length,
      partial: closed.filter(function (s) { return s.completeness === 'partial'; }).length, provisional: h.seasons.length - closed.length
    };
    d.showData = d.showStats;                                          // hay temporadas que enseñar (no privadas, no sin vincular)
    return d;
  };

  /* ---------- Cobertura (texto verificable de la completitud) ---------- */
  NS.describeCoverage = function (s) {
    var f = NS.fmt, d = function (v) { return new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(v)); };
    var parts = [];
    if (s.status === 'current') return { code: 'provisional', label: 'Provisional', text: 'La temporada sigue en curso: las cifras cambian con cada sincronización.' };
    if (s.completeness === 'complete') return { code: 'complete', label: 'Completo', text: 'Registro propio desde el inicio hasta el cierre de la temporada.' };
    if (!s.hasData) parts.push('No hay estadísticas guardadas de esta temporada.');
    else {
      if (s.recordedFrom && (!s.startedAt || ms(s.recordedFrom) - ms(s.startedAt) > NS.HISTORY_DEFAULTS.maxGapMs)) parts.push('El registro empieza el ' + d(s.recordedFrom) + (s.startedAt ? ' (la temporada empezó el ' + d(s.startedAt) + ')' : '; no se conoce la fecha de inicio') + '.');
      if (s.recordedTo && s.endedAt && ms(s.endedAt) - ms(s.recordedTo) > NS.HISTORY_DEFAULTS.maxGapMs) parts.push('El último registro es del ' + d(s.recordedTo) + ' (la temporada cerró el ' + d(s.endedAt) + '): los totales son «hasta esa fecha».');
      if (hasGap(s)) parts.push('Faltan instantáneas intermedias: los récords solo usan intervalos consecutivos.');
      if (s.notes.indexOf('series_trimmed') >= 0) parts.push('Se descartaron registros que no pertenecían a esta temporada.');
    }
    if (!parts.length) parts.push('El registro de esta temporada está incompleto.');
    return { code: 'partial', label: 'Parcial', text: parts.join(' ') };
  };
  function hasGap(s) {
    for (var i = 1; i < s.series.length; i++) if (s.series[i].t - s.series[i - 1].t > NS.HISTORY_DEFAULTS.maxGapMs) return true;
    return false;
  }

  /* ---------- Periodos y récords (solo a partir de instantáneas propias) ---------- */
  var ZERO = { wins: 0, kills: 0, matches: 0, deaths: 0, minutesPlayed: 0 };
  /** Intervalos consecutivos de una temporada: [{from,to,days,wins,kills,matches,deaths,minutesPlayed,kd,winRate}]. */
  NS.seasonPeriods = function (s) {
    var pts = s.series.map(function (p) { return { t: p.t, at: p.at, st: p.stats }; }), out = [], D = NS.HISTORY_DEFAULTS;
    // Base cero en el inicio SOLO si la temporada empezó y el primer registro llega enseguida (no se inventa lo anterior).
    if (s.startedAt && pts.length && pts[0].t - Date.parse(s.startedAt) <= D.maxGapMs) pts.unshift({ t: Date.parse(s.startedAt), at: s.startedAt, st: ZERO });
    for (var i = 1; i < pts.length; i++) {
      var a = pts[i - 1], b = pts[i];
      if (b.t - a.t > D.maxGapMs) continue;                          // hueco: no se atribuye a un intervalo
      var p = { from: a.at, to: b.at, days: (b.t - a.t) / DAY };
      var ok = COUNTERS.every(function (k) { return a.st[k] !== null && a.st[k] !== undefined && b.st[k] !== null && b.st[k] !== undefined; });
      COUNTERS.forEach(function (k) { p[k] = ok ? Math.max(0, b.st[k] - a.st[k]) : null; });
      p.kd = ok && p.deaths > 0 && p.matches >= D.recordMinMatches ? p.kills / p.deaths : null;
      p.winRate = ok && p.matches >= D.recordMinMatches ? (p.wins / p.matches) * 100 : null;
      out.push(p);
    }
    return out;
  };
  var REC = [
    { id: 'bestWins', label: 'Más victorias en un periodo', stat: 'wins', fmt: 'int' },
    { id: 'bestKills', label: 'Más eliminaciones en un periodo', stat: 'kills', fmt: 'int' },
    { id: 'bestMatches', label: 'Más partidas en un periodo', stat: 'matches', fmt: 'int' },
    { id: 'bestTime', label: 'Más tiempo jugado en un periodo', stat: 'minutesPlayed', fmt: 'time' },
    { id: 'bestKd', label: 'Mejor K/D en un periodo', stat: 'kd', fmt: 'kd' },
    { id: 'bestWinRate', label: 'Mejor % de victorias en un periodo', stat: 'winRate', fmt: 'pct' }
  ];
  NS.HISTORY_RECORDS = REC;
  /** Récords de una temporada: [{id,label,stat,fmt,value,from,to}] (solo los que existen; vacío si no hay intervalos). */
  NS.seasonRecords = function (s) {
    var per = NS.seasonPeriods(s), out = [];
    REC.forEach(function (r) {
      var best = null;
      per.forEach(function (p) {
        var v = p[r.stat];
        if (v === null || v === undefined || v <= 0) return;         // un 0 no es un récord
        if (!best || v > best.value) best = { id: r.id, label: r.label, stat: r.stat, fmt: r.fmt, value: v, from: p.from, to: p.to }; // empate: el primero (más antiguo)
      });
      if (best) out.push(best);
    });
    return out;
  };
  NS.formatRecord = function (r) {
    return r.fmt === 'kd' ? NS.fmt.dec(r.value, 2) : r.fmt === 'pct' ? NS.fmt.pct(r.value) : r.fmt === 'time' ? NS.fmt.time(r.value) : NS.fmt.int(r.value);
  };
  /** Qué temporada ostenta el mejor valor de cada récord: { [recordId]: seasonId }. Empate: la más reciente (orden de la lista). */
  NS.recordLeaders = function (seasons) {
    var best = {}, leaders = {};
    seasons.forEach(function (s) {
      NS.seasonRecords(s).forEach(function (r) {
        if (best[r.id] === undefined || r.value > best[r.id]) { best[r.id] = r.value; leaders[r.id] = s.id; }
      });
    });
    return leaders;
  };

  /* ---------- Comparación entre temporadas ---------- */
  function seasonDays(s) {
    var a = ms(s.startedAt), b = s.status === 'current' ? Date.now() : ms(s.endedAt);
    return a !== null && b !== null && b >= a ? Math.max(1, Math.round((b - a) / DAY)) : null;
  }
  /** Compara B respecto a A. Una temporada provisional/parcial o de otra duración se avisa: los totales no son comparables sin más. */
  NS.compareSeasons = function (a, b) {
    var da = seasonDays(a), db = seasonDays(b), diffLen = da !== null && db !== null && Math.max(da, db) / Math.min(da, db) > 1.25;
    var warns = [];
    if (a.status === 'current') warns.push({ code: 'a_provisional', text: a.label + ' está en curso: sus cifras todavía cambian.' });
    if (b.status === 'current') warns.push({ code: 'b_provisional', text: b.label + ' está en curso: sus cifras todavía cambian.' });
    if (a.completeness === 'partial') warns.push({ code: 'a_partial', text: 'El registro de ' + a.label + ' es parcial.' });
    if (b.completeness === 'partial') warns.push({ code: 'b_partial', text: 'El registro de ' + b.label + ' es parcial.' });
    if (diffLen) warns.push({ code: 'different_length', text: 'Las temporadas duran distinto (' + da + ' y ' + db + ' días): los totales no son comparables; K/D y % de victorias sí.' });
    var rows = NS.HISTORY_METRICS.map(function (m) {
      var va = a.overall ? a.overall[m.stat] : null, vb = b.overall ? b.overall[m.stat] : null;
      va = va === undefined ? null : va; vb = vb === undefined ? null : vb;
      var row = { metric: m, a: va, b: vb, diff: null, pct: null, tone: 'na' };
      if (va !== null && vb !== null) {
        row.diff = vb - va;
        row.pct = va > 0 ? (row.diff / va) * 100 : null;
        var eps = m.fmt === 'kd' ? 0.005 : m.fmt === 'pct' ? 0.05 : 0.5;
        row.tone = Math.abs(row.diff) < eps ? 'flat' : (row.diff > 0) === (m.good === 'up') ? 'good' : 'bad';
        if (diffLen && m.kind === 'total') row.tone = row.tone === 'flat' ? 'flat' : 'neutral';   // otra duración: no se juzga como mejora o empeoramiento
      }
      return row;
    });
    return { a: a, b: b, daysA: da, daysB: db, rows: rows, warnings: warns, missing: rows.some(function (r) { return r.a === null || r.b === null; }) };
  };
  NS.seasonDays = seasonDays;

  /** Valores de una temporada para la gráfica de evolución DENTRO de ella.
      mode 'cumulative' → valor acumulado en cada instantánea; 'period' → valor de cada intervalo consecutivo. */
  NS.seasonSeries = function (s, metricId, mode) {
    var m = NS.getHistoryMetric(metricId), out = [];
    if (mode === 'period') {
      NS.seasonPeriods(s).forEach(function (p) { out.push({ at: p.to, t: Date.parse(p.to), v: p[m.stat] === undefined ? null : p[m.stat] }); });
    } else {
      s.series.forEach(function (p) { out.push({ at: p.at, t: p.t, v: p.stats[m.stat] === undefined ? null : p.stats[m.stat] }); });
    }
    return out;
  };
})();

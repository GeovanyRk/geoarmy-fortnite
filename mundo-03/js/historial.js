/* Mundo 03 — Fortnite · «Historial» · controlador de interfaz.
   Solo conoce el contrato (fortnite-model.js), la lógica del historial (fortnite-history.js) y un adaptador
   (gateway si está activo; si no, el de prueba en TEST). No calcula estadísticas propias: pinta lo que entrega el adaptador.
   Todo texto de datos se inserta con textContent (nunca innerHTML); los gráficos son SVG construidos con createElementNS. */
(function () {
  'use strict';
  var NS = window.GeoArmyFortnite, UI = window.GeoArmyUI;
  var el = UI.el, fill = UI.fill, icon = UI.icon, chip = UI.chip, announce = UI.announce, F = NS.fmt;
  var $ = function (id) { return document.getElementById(id); };
  var adapter = NS.adapters.gateway && NS.adapters.gateway.enabled ? NS.adapters.gateway : (NS.adapters.mock || null);

  var S = { h: null, error: '', busy: false, req: 0, metric: 'wins', mode: 'cumulative', sel: null, cmpA: null, cmpB: null };
  try { var mv = localStorage.getItem('m3f:historial:metric'); if (NS.HISTORY_METRICS.some(function (m) { return m.id === mv; })) S.metric = mv; } catch (e) { /* sin almacenamiento */ }

  var ACCESS = {
    loading: { tone: 'info', ico: 'sync', text: 'Cargando…' },
    syncing: { tone: 'info', ico: 'sync', text: 'Sincronizando…' },
    available: { tone: 'ok', ico: 'check', text: 'Historial disponible' },
    empty: { tone: 'idle', ico: 'info', text: 'Sin temporadas registradas' },
    none: { tone: 'idle', ico: 'link', text: 'Sin cuenta vinculada' },
    private: { tone: 'priv', ico: 'lock', text: 'Estadísticas privadas' },
    error: { tone: 'err', ico: 'alert', text: 'Error de API' },
    stale: { tone: 'warn', ico: 'clock', text: 'Datos desactualizados' }
  };
  var SVGNS = 'http://www.w3.org/2000/svg';

  /* ---------- derivados ---------- */
  function view() {
    if (!S.h) return { h: null, access: S.error && !S.busy ? 'error' : 'loading' };
    var v = NS.deriveHistoryView(S.h), access = v.access;
    if (S.busy) access = 'syncing'; else if (S.error) access = 'error';
    v.h = S.h; v.access = access; return v;
  }
  function isSynthetic(v) { return v.h ? v.h.synthetic : !!(adapter && adapter.id === 'mock'); }
  function seasonById(id) { return S.h ? S.h.seasons.filter(function (s) { return s.id === id; })[0] || null : null; }
  function short(s) { return String(s.label).replace(/^Temporada\s+/i, ''); }
  function dshort(iso) { try { return new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(iso)); } catch (e) { return iso; } }
  function dlong(iso) { try { return new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(iso)); } catch (e) { return iso; } }
  function ensureSelection() {
    var list = S.h ? S.h.seasons : [];
    if (!list.length) { S.sel = S.cmpA = S.cmpB = null; return; }
    if (!seasonById(S.sel)) S.sel = (list.filter(function (s) { return s.status === 'current'; })[0] || list[0]).id;
    if (!seasonById(S.cmpB)) S.cmpB = list[0].id;
    if (!seasonById(S.cmpA) || S.cmpA === S.cmpB) { var other = list.filter(function (s) { return s.id !== S.cmpB; })[0]; S.cmpA = other ? other.id : null; }
  }
  function datesText(s) {
    var days = NS.seasonDays(s), dur = days ? ' · ' + days + (days === 1 ? ' día' : ' días') + (s.status === 'current' ? ' hasta hoy' : '') : '';
    if (s.status === 'current') return (s.startedAt ? 'Desde ' + dlong(s.startedAt) : 'Inicio no disponible') + ' · en curso' + dur;
    return (s.startedAt ? dlong(s.startedAt) : 'Inicio no disponible') + ' → ' + (s.endedAt ? dlong(s.endedAt) : 'cierre no disponible') + dur;
  }
  function coverChip(s, small) {
    var c = NS.describeCoverage(s);
    return el('span', { class: 'm3f-hs-cover is-' + c.code + (small ? ' is-sm' : ''), title: c.text }, el('span', { class: 'm3f-hs-dot is-' + c.code, 'aria-hidden': 'true' }), el('span', { text: c.label }));
  }

  /* ---------- Hero, aviso y resumen ---------- */
  function renderHero(v) {
    var ac = ACCESS[v.access];
    fill($('m3fChips'),
      isSynthetic(v) ? el('span', { class: 'm3f-chip m3f-tone-test', title: 'Ningún dato de esta página es real' }, icon('flask'), el('span', { text: 'TEST · datos sintéticos' })) : null,
      chip(ac.tone, ac.ico, ac.text));
  }
  function lastText(h, v) { return h && h.sync.lastUpdated ? F.ago(v.ageMs) + ' (' + F.date(h.sync.lastUpdated) + ')' : null; }
  function renderBanner(v) {
    var slot = $('m3fBanner'), h = v.h, b = null, last = lastText(h, v), hint = ' Puedes volver a intentarlo con el botón de actualizar.';
    if (v.access === 'error') {
      var msg = (h && h.sync.error ? h.sync.error.message : S.error) || 'El servicio no respondió.';
      b = { tone: 'err', ico: 'alert', title: 'Error de API', text: msg + ' ' + (h && h.seasons.length ? 'Mostramos el último historial guardado' + (last ? '; la última sincronización correcta fue ' + last : '') + '.' : 'Todavía no hay ningún historial que mostrar.') + hint };
    } else if (v.access === 'stale') {
      b = { tone: 'warn', ico: 'clock', title: 'Datos desactualizados', text: 'La última sincronización correcta fue ' + last + '. La temporada en curso puede no reflejar las partidas más recientes.' + hint };
    } else if (v.access === 'private') {
      b = { tone: 'priv', ico: 'lock', title: 'Estadísticas privadas', text: 'Mientras tus estadísticas sean privadas no se pueden registrar temporadas. Hazlas públicas en Fortnite y actualiza.' };
    } else if (v.access === 'none') {
      b = { tone: 'idle', ico: 'link', title: 'Sin cuenta vinculada', text: 'Vincula tu cuenta de Epic en Mi carrera para que tus temporadas empiecen a registrarse.' };
    } else if (v.access === 'loading') {
      b = { tone: 'info', ico: 'sync', title: 'Cargando historial', text: 'Obteniendo tus temporadas registradas…' };
    } else if (v.access === 'syncing') {
      b = { tone: 'info', ico: 'sync', title: 'Sincronización en curso', text: h && h.seasons.length ? 'Actualizando el historial; mientras tanto se muestra el último guardado.' : 'Sincronizando tu historial…' };
    }
    if (!b) return fill(slot);
    fill(slot, el('div', { class: 'm3f-banner m3f-tone-' + b.tone, role: b.tone === 'err' ? 'alert' : null }, icon(b.ico),
      el('div', { class: 'm3f-banner-body' }, el('strong', { text: b.title }), el('span', { text: b.text }))));
  }
  function kpi(label, value, sub, cls) {
    return el('div', { class: 'm3f-kpi' + (cls ? ' ' + cls : '') + (value === '—' ? ' is-empty' : '') },
      el('span', { class: 'm3f-kpi-label', text: label }), el('strong', { class: 'm3f-kpi-value', text: value }), sub ? el('span', { class: 'm3f-kpi-sub', text: sub }) : null);
  }
  function renderMeta(v) {
    var h = v.h, c = v.counts, cur = v.current, shown = h && v.showData;
    var upd = '—', updSub = '';
    if (h && h.sync.lastUpdated) { upd = F.date(h.sync.lastUpdated); updSub = F.ago(v.ageMs); } else if (h) upd = 'Ninguna todavía';
    if (h && h.sync.lastAttempt && h.sync.lastAttempt !== h.sync.lastUpdated && v.access === 'error') updSub += (updSub ? ' · ' : '') + 'último intento: ' + F.ago(v.attemptAgeMs) + ' (falló)';
    fill($('m3fHsMeta'),
      kpi('Temporadas registradas', shown ? F.int(c.total) : (h ? '0' : '—'), shown ? F.int(c.closed) + (c.closed === 1 ? ' cerrada' : ' cerradas') + (cur ? ' · 1 en curso' : '') : ''),
      kpi('Registros completos', shown ? F.int(c.complete) : '—', shown ? (c.closed ? 'de ' + F.int(c.closed) + (c.closed === 1 ? ' cerrada' : ' cerradas') + (c.partial ? ' · ' + F.int(c.partial) + ' parcial' + (c.partial === 1 ? '' : 'es') : '') : 'Aún no hay temporadas cerradas') : ''),
      kpi('Temporada actual', shown && cur ? short(cur) : '—', shown && cur ? (cur.startedAt ? 'Desde ' + dlong(cur.startedAt) : 'Inicio no disponible') : '', 'm3f-kpi-date'),
      kpi('Última actualización', upd, updSub, 'm3f-kpi-date'));
  }
  function renderControls(v) {
    var b = $('m3fHsRefresh'), busy = S.busy, canRefresh = !(v.access === 'none' || v.access === 'private') || !v.h;
    b.disabled = busy;
    b.textContent = busy ? 'Actualizando…' : (v.access === 'error' ? 'Reintentar' : 'Actualizar');
    b.hidden = !canRefresh && !!v.h;
    $('m3fHsResults').setAttribute('aria-busy', busy || !S.h ? 'true' : 'false');
  }

  /* ---------- Lista de temporadas ---------- */
  var STAT_ROWS = [['wins', 'Victorias'], ['kills', 'Eliminaciones'], ['matches', 'Partidas'], ['deaths', 'Muertes'], ['kd', 'K/D'], ['winRate', '% victorias'], ['minutesPlayed', 'Tiempo']];
  function statValue(o, key) {
    var v = o ? o[key] : null; v = v === undefined ? null : v;
    return key === 'kd' ? F.dec(v, 2) : key === 'winRate' ? F.pct(v) : key === 'minutesPlayed' ? F.timeShort(v) : F.int(v);
  }
  function seasonCard(s, leaders) {
    var cur = s.status === 'current', sel = s.id === S.sel;
    var recs = Object.keys(leaders).filter(function (k) { return leaders[k] === s.id; }).length;
    var grid = el('dl', { class: 'm3f-hs-stats' });
    STAT_ROWS.forEach(function (r) {
      var v = s.overall ? s.overall[r[0]] : null, absent = v === null || v === undefined;
      grid.appendChild(el('div', { class: absent ? 'is-absent' : null }, el('dt', { text: r[1] }), el('dd', { text: statValue(s.overall, r[0]) })));
    });
    var id = 'hsc-' + s.id;
    return el('article', { class: 'm3f-hs-card ' + (cur ? 'is-current' : 'is-closed') + (sel ? ' is-selected' : ''), 'aria-labelledby': id },
      el('header', { class: 'm3f-hs-card-head' },
        el('h3', { id: id, class: 'm3f-hs-card-title', text: s.label }),
        el('span', { class: 'm3f-hs-status ' + (cur ? 'is-current' : 'is-closed') }, cur ? 'En curso' : 'Cerrada'),
        coverChip(s, true)),
      el('p', { class: 'm3f-hs-dates', text: datesText(s) }),
      s.hasData ? grid : el('p', { class: 'm3f-hs-nodata' }, icon('info'), el('span', { text: cur ? 'Aún no hay estadísticas en esta temporada.' : 'No hay estadísticas guardadas de esta temporada.' })),
      el('footer', { class: 'm3f-hs-card-foot' },
        recs ? el('span', { class: 'm3f-hs-star', title: 'Ostenta el mejor valor de todas tus temporadas en ' + recs + (recs === 1 ? ' récord' : ' récords') }, '★ ' + recs + (recs === 1 ? ' récord' : ' récords')) : el('span'),
        el('button', { type: 'button', class: 'm3f-btn m3f-btn-ghost m3f-hs-pick', 'aria-pressed': sel ? 'true' : 'false', 'aria-label': 'Ver detalle de ' + s.label,
          onclick: function () { S.sel = s.id; renderResults(view()); var d = $('m3fHsDetail'); if (d && d.scrollIntoView) d.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); announce('Detalle de ' + s.label); } }, sel ? 'Seleccionada' : 'Ver detalle')));
  }
  function renderList(v) {
    var leaders = NS.recordLeaders(v.h.seasons), cur = v.current;
    fill($('m3fHsCurrent'), cur ? seasonCard(cur, leaders) : el('p', { class: 'm3f-hs-none' }, icon('info'), el('span', { text: 'No hay una temporada en curso registrada.' })));
    var closed = v.closed;
    $('m3fHsClosedT').hidden = false;
    fill($('m3fHsClosed'), closed.length ? closed.map(function (s) { return seasonCard(s, leaders); })
      : el('p', { class: 'm3f-hs-none' }, icon('info'), el('span', { text: 'Todavía no hay temporadas cerradas. La temporada en curso se guardará aquí cuando termine; GEO ARMY no reconstruye temporadas anteriores.' })));
    $('m3fHsClosed').classList.toggle('is-empty', !closed.length);
  }

  /* ---------- Detalle de la temporada seleccionada ---------- */
  function renderDetail(v) {
    var s = seasonById(S.sel), box = $('m3fHsDetail');
    if (!s) return fill(box);
    var cov = NS.describeCoverage(s), recs = NS.seasonRecords(s), leaders = NS.recordLeaders(v.h.seasons);
    var dl = el('dl', { class: 'm3f-dl m3f-hs-dl' },
      el('div', {}, el('dt', { text: 'Inicio' }), el('dd', { text: s.startedAt ? dlong(s.startedAt) : 'No disponible' })),
      el('div', {}, el('dt', { text: s.status === 'current' ? 'Cierre' : 'Cierre' }), el('dd', { text: s.status === 'current' ? 'En curso' : (s.endedAt ? dlong(s.endedAt) : 'No disponible') })),
      el('div', {}, el('dt', { text: 'Primer registro' }), el('dd', { text: s.recordedFrom ? dlong(s.recordedFrom) : '—' })),
      el('div', {}, el('dt', { text: 'Último registro' }), el('dd', { text: s.recordedTo ? dlong(s.recordedTo) : '—' })),
      el('div', {}, el('dt', { text: 'Instantáneas' }), el('dd', { text: F.int(s.series.length) })));
    var recBox;
    if (recs.length) {
      recBox = el('ul', { class: 'm3f-hs-records' }, recs.map(function (r) {
        var top = leaders[r.id] === s.id && v.h.seasons.length > 1;
        return el('li', { class: 'm3f-hs-record' + (top ? ' is-top' : '') },
          el('span', { class: 'm3f-hs-record-label', text: r.label }), el('strong', { class: 'm3f-hs-record-value', text: NS.formatRecord(r) }),
          el('span', { class: 'm3f-hs-record-when', text: dshort(r.from) + ' → ' + dshort(r.to) }),
          top ? el('span', { class: 'm3f-hs-star', text: '★ Mejor de tus temporadas' }) : null);
      }));
    } else {
      recBox = el('p', { class: 'm3f-hs-none' }, icon('info'), el('span', { text: s.series.length < 2 && !s.startedAt || !s.series.length
        ? 'Esta temporada no tiene instantáneas guardadas: no se pueden calcular récords (no se inventan).'
        : 'No hay intervalos consecutivos suficientes para calcular récords de esta temporada.' }));
    }
    fill(box,
      el('div', { class: 'm3f-card-head' }, el('h2', { class: 'm3f-card-title', id: 'm3fHsDetailT', text: 'Detalle · ' + s.label }),
        el('span', { class: 'm3f-hs-status ' + (s.status === 'current' ? 'is-current' : 'is-closed'), text: s.status === 'current' ? 'En curso' : 'Cerrada' }), coverChip(s)),
      el('p', { class: 'm3f-hs-covernote is-' + cov.code }, icon(cov.code === 'complete' ? 'check' : cov.code === 'partial' ? 'alert' : 'clock'), el('span', { text: cov.text })),
      dl,
      el('h3', { class: 'm3f-hs-sub', text: 'Récords personales de la temporada' }), recBox,
      el('p', { class: 'm3f-help m3f-hs-recnote', text: 'Los récords se calculan con las instantáneas propias (intervalos de hasta 8 días). Fortnite-API.com no entrega partidas individuales ni rachas, así que no hay récords por partida.' }));
    box.setAttribute('aria-labelledby', 'm3fHsDetailT');
  }

  /* ---------- Gráficas (SVG) ---------- */
  function svg(tag, attrs, kids) {
    var n = document.createElementNS(SVGNS, tag);
    Object.keys(attrs || {}).forEach(function (k) { var v = attrs[k]; if (v !== null && v !== undefined && v !== false) n.setAttribute(k, String(v)); });
    (kids || []).forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }
  function stext(x, y, str, attrs) { var t = svg('text', Object.assign({ x: x, y: y }, attrs || {})); t.textContent = str; return t; }
  function niceMax(v, isInt) {
    if (isInt && v < 5) return 5;                     // pocas unidades: marcas enteras (0…5)
    if (!(v > 0)) return 1;
    var p = Math.pow(10, Math.floor(Math.log(v) / Math.LN10)), n = v / p;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
  }
  function frame(W, H, pad, max, m, defs) {
    var g = svg('g', {}), ticks = 5, plotH = H - pad.t - pad.b;
    for (var i = 0; i <= ticks; i++) {
      var val = max * i / ticks, y = pad.t + plotH - plotH * i / ticks;
      g.appendChild(svg('line', { x1: pad.l, x2: W - pad.r, y1: y, y2: y, class: i ? 'hs-grid' : 'hs-axis' }));
      g.appendChild(stext(pad.l - 8, y + 4, NS.formatHistoryValue(m, m.fmt === 'int' ? Math.round(val) : val, true), { class: 'hs-tick', 'text-anchor': 'end' }));
    }
    return g;
  }
  function chartRoot(host, W, H, label) {
    var root = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, role: 'img', 'aria-label': label, class: 'hs-svg' });
    host.textContent = ''; host.appendChild(root); return root;
  }
  function srTable(rows, head) {
    return el('table', { class: 'm3f-sr' }, el('caption', { text: head.caption }),
      el('thead', {}, el('tr', {}, head.cols.map(function (c) { return el('th', { scope: 'col', text: c }); }))),
      el('tbody', {}, rows.map(function (r) { return el('tr', {}, r.map(function (c, i) { return el(i ? 'td' : 'th', { scope: i ? null : 'row', text: c }); })); })));
  }

  /* Evolución ENTRE temporadas: una barra por temporada (cronológico). Completa = sólida, parcial = rayada, en curso = discontinua. */
  function chartA(v) {
    var host = $('m3fHsChartA'), m = NS.getHistoryMetric(S.metric), W = Math.max(280, host.clientWidth || 600), H = 250;
    var pad = { l: 44, r: 8, t: 24, b: 34 }, list = v.h.seasons.slice().reverse();
    var vals = list.map(function (s) { var x = s.overall ? s.overall[m.stat] : null; return x === undefined ? null : x; });
    var max = niceMax(Math.max.apply(null, vals.filter(function (x) { return x !== null; }).concat([0])), m.fmt === 'int');
    var plotW = W - pad.l - pad.r, plotH = H - pad.t - pad.b, slot = plotW / list.length, bw = Math.min(58, slot * 0.62);
    var label = m.label + ' por temporada: ' + list.map(function (s, i) { return short(s) + ' ' + NS.formatHistoryValue(m, vals[i]); }).join('; ') + '.';
    var root = chartRoot(host, W, H, label);
    root.appendChild(svg('defs', {}, [svg('pattern', { id: 'hsHatch', width: 7, height: 7, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' },
      [svg('rect', { width: 7, height: 7, fill: 'rgba(168,117,255,.22)' }), svg('rect', { width: 3, height: 7, fill: '#a875ff' })])]));
    root.appendChild(frame(W, H, pad, max, m));
    var skip = slot < 46 ? 2 : 1;
    list.forEach(function (s, i) {
      var cx = pad.l + slot * i + slot / 2, x = cx - bw / 2, v0 = vals[i], c = s.status === 'current' ? 'provisional' : s.completeness;
      if (v0 === null) {
        root.appendChild(stext(cx, pad.t + plotH - 8, '—', { class: 'hs-nodata', 'text-anchor': 'middle' }));
      } else {
        var h = Math.max(v0 > 0 ? 2 : 0, plotH * (v0 / max)), y = pad.t + plotH - h;
        root.appendChild(svg('rect', { x: x, y: y, width: bw, height: h, rx: 4, class: 'hs-bar is-' + c, fill: c === 'complete' ? 'url(#hsGrad)' : c === 'partial' ? 'url(#hsHatch)' : 'rgba(168,117,255,.16)' },
          [(function () { var t = svg('title'); t.textContent = s.label + ': ' + NS.formatHistoryValue(m, v0) + ' · ' + NS.describeCoverage(s).label; return t; })()]));
        root.appendChild(stext(cx, y - 6, NS.formatHistoryValue(m, v0, true), { class: 'hs-val', 'text-anchor': 'middle' }));
      }
      if (i % skip === 0) root.appendChild(stext(cx, H - 12, short(s), { class: 'hs-x' + (S.sel === s.id ? ' is-sel' : ''), 'text-anchor': 'middle' }));
    });
    var defs = root.querySelector('defs');
    defs.appendChild(svg('linearGradient', { id: 'hsGrad', x1: 0, y1: 0, x2: 0, y2: 1 }, [svg('stop', { offset: '0%', 'stop-color': '#c9a8ff' }), svg('stop', { offset: '100%', 'stop-color': '#7d4ff0' })]));
    host.appendChild(srTable(list.map(function (s, i) { return [s.label, NS.formatHistoryValue(m, vals[i]), NS.describeCoverage(s).label]; }), { caption: m.label + ' por temporada', cols: ['Temporada', m.label, 'Registro'] }));
    $('m3fHsChartAT').textContent = m.label + ' por temporada';
  }

  /* Evolución DENTRO de la temporada seleccionada: acumulado (línea) o por periodo (barras). Los huecos no se unen con línea sólida. */
  function chartB(v) {
    var host = $('m3fHsChartB'), s = seasonById(S.sel), m = NS.getHistoryMetric(S.metric);
    $('m3fHsModeCum').setAttribute('aria-pressed', S.mode === 'cumulative' ? 'true' : 'false');
    $('m3fHsModePer').setAttribute('aria-pressed', S.mode === 'period' ? 'true' : 'false');
    if (!s) return fill(host);
    $('m3fHsChartBT').textContent = m.label + ' en ' + s.label + (S.mode === 'period' ? ' · por periodo' : ' · acumulado');
    var pts = NS.seasonSeries(s, S.metric, S.mode).filter(function (p) { return p.v !== null; });
    if (!pts.length) {
      return fill(host, el('p', { class: 'm3f-hs-none' }, icon('info'), el('span', { text: S.mode === 'period' && s.series.length > 1
        ? 'No hay intervalos consecutivos para ' + m.label.toLowerCase() + ' en esta temporada.'
        : 'Esta temporada no tiene instantáneas guardadas: no hay evolución que mostrar (no se inventa).' })));
    }
    var W = Math.max(280, host.clientWidth || 600), H = 250, pad = { l: 44, r: 12, t: 24, b: 34 }, plotW = W - pad.l - pad.r, plotH = H - pad.t - pad.b;
    var t0 = s.startedAt ? Date.parse(s.startedAt) : pts[0].t, t1 = s.status === 'current' || !s.endedAt ? Math.max(pts[pts.length - 1].t, t0 + 1) : Math.max(Date.parse(s.endedAt), pts[pts.length - 1].t);
    if (t1 <= t0) t1 = t0 + 86400000;
    var max = niceMax(Math.max.apply(null, pts.map(function (p) { return p.v; }).concat([0])), m.fmt === 'int');
    var X = function (t) { return pad.l + plotW * ((t - t0) / (t1 - t0)); }, Y = function (val) { return pad.t + plotH - plotH * (val / max); };
    var root = chartRoot(host, W, H, m.label + ' en ' + s.label + (S.mode === 'period' ? ' por periodo' : ' acumulado') + ': ' + pts.map(function (p) { return dshort(p.at) + ' ' + NS.formatHistoryValue(m, p.v); }).join('; ') + '.');
    root.appendChild(frame(W, H, pad, max, m));
    [t0, (t0 + t1) / 2, t1].forEach(function (t, i) { root.appendChild(stext(X(t), H - 12, dshort(new Date(t).toISOString()), { class: 'hs-x', 'text-anchor': i === 0 ? 'start' : i === 2 ? 'end' : 'middle' })); });
    var GAP = NS.HISTORY_DEFAULTS.maxGapMs, prev = null;
    if (S.mode === 'period') {
      var per = NS.seasonPeriods(s).filter(function (p) { return p[m.stat] !== null && p[m.stat] !== undefined; });
      per.forEach(function (p) {
        var xa = X(Date.parse(p.from)), xb = X(Date.parse(p.to)), w = Math.max(3, (xb - xa) - 3), val = p[m.stat], h = Math.max(val > 0 ? 2 : 0, plotH * (val / max));
        root.appendChild(svg('rect', { x: xb - w, y: pad.t + plotH - h, width: w, height: h, rx: 3, class: 'hs-bar is-' + (s.status === 'current' ? 'provisional' : 'complete'), fill: s.status === 'current' ? 'rgba(168,117,255,.3)' : '#a875ff' },
          [(function () { var t = svg('title'); t.textContent = dshort(p.from) + ' → ' + dshort(p.to) + ': ' + NS.formatHistoryValue(m, val); return t; })()]));
      });
    } else {
      pts.forEach(function (p) {
        if (prev) root.appendChild(svg('line', { x1: X(prev.t), y1: Y(prev.v), x2: X(p.t), y2: Y(p.v), class: p.t - prev.t > GAP ? 'hs-line is-gap' : 'hs-line' }));
        prev = p;
      });
      pts.forEach(function (p, i) {
        root.appendChild(svg('circle', { cx: X(p.t), cy: Y(p.v), r: 3.6, class: 'hs-dot' }, [(function () { var t = svg('title'); t.textContent = dshort(p.at) + ': ' + NS.formatHistoryValue(m, p.v); return t; })()]));
        if (i === pts.length - 1) root.appendChild(stext(Math.min(X(p.t), W - pad.r), Y(p.v) - 10, NS.formatHistoryValue(m, p.v, true), { class: 'hs-val', 'text-anchor': 'end' }));
      });
    }
    var hasGap = S.mode === 'cumulative' && pts.some(function (p, i) { return i && p.t - pts[i - 1].t > GAP; });
    host.appendChild(srTable(pts.map(function (p) { return [dshort(p.at), NS.formatHistoryValue(m, p.v)]; }), { caption: m.label + ' en ' + s.label, cols: ['Fecha', m.label] }));
    if (hasGap) host.appendChild(el('p', { class: 'm3f-help hs-gapnote', text: 'La línea discontinua marca un hueco de registros: no se sabe qué ocurrió entre esas instantáneas.' }));
  }
  function renderEvolution(v) {
    var tabs = $('m3fHsMetrics'); fill(tabs);
    NS.HISTORY_METRICS.forEach(function (m, i) {
      var on = m.id === S.metric;
      tabs.appendChild(el('button', { type: 'button', role: 'tab', id: 'm3fHsTab-' + m.id, class: 'm3f-tab' + (on ? ' is-on' : ''), 'aria-selected': on ? 'true' : 'false', tabindex: on ? '0' : '-1',
        onclick: function () { setMetric(m.id); },
        onkeydown: function (e) {
          var k = e.key, n = NS.HISTORY_METRICS.length, j = k === 'ArrowRight' ? (i + 1) % n : k === 'ArrowLeft' ? (i + n - 1) % n : k === 'Home' ? 0 : k === 'End' ? n - 1 : -1;
          if (j < 0) return; e.preventDefault(); setMetric(NS.HISTORY_METRICS[j].id); var t = $('m3fHsTab-' + NS.HISTORY_METRICS[j].id); if (t) t.focus();
        } }, m.short));
    });
    chartA(v); chartB(v);
  }
  function setMetric(id) {
    S.metric = id; try { localStorage.setItem('m3f:historial:metric', id); } catch (e) { /* sin almacenamiento */ }
    var v = view(); if (v.h && v.showData) renderEvolution(v);
    announce('Gráficas de ' + NS.getHistoryMetric(id).label);
  }

  /* ---------- Comparación entre temporadas ---------- */
  function diffText(m, row) {
    if (row.diff === null) return '—';
    if (row.tone === 'flat') return 'Sin cambio';
    var sign = row.diff > 0 ? '+' : '−', a = Math.abs(row.diff);
    var base = m.fmt === 'kd' ? F.dec(a, 2) : m.fmt === 'pct' ? F.dec(a, 1) + ' pp' : m.fmt === 'time' ? F.time(a) : F.int(a);
    return sign + base + (row.pct !== null && m.kind === 'total' ? ' (' + (row.pct > 0 ? '+' : '−') + F.dec(Math.abs(row.pct), 0) + ' %)' : '');
  }
  function seasonSelect(id, cur, label) {
    var sel = el('select', { id: id, class: 'm3f-input m3f-select', onchange: function (e) {
      if (id === 'm3fHsCmpA') S.cmpA = e.target.value; else S.cmpB = e.target.value;
      renderCompare(view());
    } });
    S.h.seasons.forEach(function (s) { sel.appendChild(el('option', { value: s.id, text: s.label + (s.status === 'current' ? ' (en curso)' : ''), selected: s.id === cur ? true : null })); });
    return el('label', { class: 'm3f-rk-field', for: id }, el('span', { class: 'm3f-label', text: label }), sel);
  }
  function renderCompare(v) {
    var box = $('m3fHsCompare'), list = v.h.seasons;
    if (list.length < 2) {
      return fill(box, el('h2', { class: 'm3f-card-title', id: 'm3fHsCmpT', text: 'Comparar temporadas' }),
        el('p', { class: 'm3f-hs-none' }, icon('info'), el('span', { text: 'Necesitas al menos dos temporadas registradas para compararlas.' })));
    }
    var A = seasonById(S.cmpA), B = seasonById(S.cmpB);
    var c = NS.compareSeasons(A, B);
    var table = el('table', { class: 'm3f-hs-table' },
      el('caption', { class: 'm3f-sr', text: 'Comparación de ' + B.label + ' respecto a ' + A.label }),
      el('thead', {}, el('tr', {}, el('th', { scope: 'col', text: 'Métrica' }), el('th', { scope: 'col', class: 'is-num', text: short(A) }), el('th', { scope: 'col', class: 'is-num', text: short(B) }), el('th', { scope: 'col', class: 'is-num', text: 'Diferencia' }))),
      el('tbody', {}, c.rows.map(function (r) {
        var m = r.metric;
        return el('tr', {},
          el('th', { scope: 'row', text: m.label }),
          el('td', { class: 'is-num' + (r.a === null ? ' is-absent' : ''), text: NS.formatHistoryValue(m, r.a) }),
          el('td', { class: 'is-num' + (r.b === null ? ' is-absent' : ''), text: NS.formatHistoryValue(m, r.b) }),
          el('td', { class: 'is-num m3f-hs-diff is-' + r.tone }, r.tone === 'good' || r.tone === 'bad' || r.tone === 'neutral' ? icon(r.diff > 0 ? 'up' : 'down') : null, el('span', { text: diffText(m, r) })));
      })));
    fill(box,
      el('h2', { class: 'm3f-card-title', id: 'm3fHsCmpT', text: 'Comparar temporadas' }),
      el('div', { class: 'm3f-hs-cmp-pick' }, seasonSelect('m3fHsCmpA', S.cmpA, 'Temporada A'), el('span', { class: 'm3f-hs-vs', 'aria-hidden': 'true', text: '→' }), seasonSelect('m3fHsCmpB', S.cmpB, 'Temporada B')),
      A.id === B.id ? el('p', { class: 'm3f-hs-none' }, icon('info'), el('span', { text: 'Elige dos temporadas distintas.' })) : [
        el('p', { class: 'm3f-help', text: 'Cambios de ' + B.label + ' respecto a ' + A.label + '.' + (c.daysA && c.daysB ? ' Duración: ' + c.daysA + ' y ' + c.daysB + ' días.' : ' La duración de alguna temporada no está disponible.') }),
        c.warnings.length ? el('ul', { class: 'm3f-hs-warns' }, c.warnings.map(function (w) { return el('li', {}, icon('info'), el('span', { text: w.text })); })) : null,
        el('div', { class: 'm3f-hs-tablewrap' }, table),
        c.missing ? el('p', { class: 'm3f-help', text: '«—» indica un dato ausente en esa temporada: no se cuenta como cero ni se compara.' }) : null]);
  }

  /* ---------- Estados sin datos ---------- */
  function skeleton() {
    return [1, 2, 3].map(function () { return el('div', { class: 'm3f-hs-card is-skel', 'aria-hidden': 'true' }, el('span', { class: 'm3f-skel s-name' }), el('span', { class: 'm3f-skel s-line' }), el('span', { class: 'm3f-skel s-grid' })); });
  }
  function renderState(v) {
    var st = $('m3fHsState'); st.className = 'm3f-hs-state';
    if (v.access === 'loading') { st.className += ' is-loading'; return fill(st, el('div', { class: 'm3f-hs-grid' }, skeleton()), el('p', { class: 'm3f-sr', text: 'Cargando historial…' })); }
    var msg;
    if (v.access === 'none') msg = { ico: 'link', t: 'Aún no hay cuenta vinculada', d: 'Vincula tu cuenta de Epic en Mi carrera. Cuando tus estadísticas se sincronicen, tu temporada en curso empezará a registrarse aquí.' + (isSynthetic(v) ? ' (En TEST la vinculación es simulada.)' : ''), cta: true };
    else if (v.access === 'private') msg = { ico: 'lock', t: 'Estadísticas privadas', d: 'No se pueden registrar temporadas mientras tus estadísticas de Fortnite sean privadas. Hazlas públicas y actualiza.' };
    else if (v.access === 'empty') msg = { ico: 'spark', t: 'Tu historial empieza aquí', d: 'Todavía no hay temporadas registradas. La temporada en curso aparecerá con tu primera sincronización y se guardará cuando termine. GEO ARMY no reconstruye temporadas anteriores.' };
    else if (v.access === 'syncing') msg = { ico: 'sync', t: 'Sincronizando…', d: 'Estamos obteniendo tu primera sincronización.' };
    else msg = { ico: 'alert', t: 'No se pudo cargar el historial', d: (v.h && v.h.sync.error ? v.h.sync.error.message : S.error) || 'El servicio no respondió.' };
    fill(st, el('div', { class: 'm3f-empty' }, icon(msg.ico), el('strong', { text: msg.t }), el('span', { text: msg.d }),
      msg.cta ? el('a', { class: 'm3f-btn m3f-btn-primary', href: 'mi-carrera.html', text: 'Ir a Mi carrera' }) : null));
  }

  /* ---------- Render ---------- */
  function renderResults(v) {
    var data = !!v.h && v.showData;
    ['m3fHsList', 'm3fHsDetail', 'm3fHsEvo', 'm3fHsCompare'].forEach(function (id) { $(id).hidden = !data; });
    $('m3fHsState').hidden = data;
    $('m3fHsResults').classList.toggle('is-dim', data && (v.access === 'error' || v.access === 'stale'));
    if (data) { ensureSelection(); renderList(v); renderDetail(v); renderEvolution(v); renderCompare(v); fill($('m3fHsState')); }
    else renderState(v);
  }
  var STATIC_RULES = [
    'La temporada en curso sale del mismo origen que Mi carrera (Fortnite-API.com, estadísticas de temporada). Las temporadas cerradas las guarda GEO ARMY al terminar cada una: la API solo ofrece «temporada» e «histórico».',
    'Nunca se presenta un acumulado histórico como si fuera de una temporada, ni se reconstruyen temporadas anteriores: si no hay registro, no hay temporada.',
    'Completo: registro propio desde el inicio hasta el cierre. Parcial: faltan registros (cuenta vinculada tras el inicio, instantáneas perdidas o descartadas). Provisional: temporada en curso.',
    'Un dato ausente («—») no es un cero. Si falta algún dato, esa temporada no entra en la comparación de ese dato.',
    'Los récords son el mejor intervalo entre dos instantáneas consecutivas (hasta 8 días). Las fechas pueden no estar disponibles.',
    'Cerrar una temporada no genera recompensas, XP, G-Coins ni V-Bucks.'
  ];
  function render() {
    var v = view();
    renderHero(v); renderBanner(v); renderMeta(v); renderControls(v); renderResults(v);
    fill($('m3fHsRules'), STATIC_RULES.map(function (l) { return el('li', { text: l }); }));
    $('m3fHsFine').textContent = (v.h && v.h.synthetic || (!v.h && isSynthetic(v)) ? 'Todos los datos de esta página son sintéticos (TEST): las temporadas, fechas y cifras no existen ni corresponden a ninguna cuenta real. ' : '')
      + 'Solo se usan estadísticas que proporciona Fortnite-API.com (victorias, eliminaciones, partidas, muertes, K/D, % de victorias y tiempo jugado) y el registro propio de GEO ARMY. No hay recompensas, XP ni monedas asociadas.';
    document.dispatchEvent(new CustomEvent('m3f:history-updated'));
  }

  /* ---------- Carga ---------- */
  function load(refresh) {
    if (!adapter || typeof adapter.getHistory !== 'function') { S.error = 'No hay ningún origen de datos configurado.'; S.busy = false; return render(); }
    var id = ++S.req, call = refresh === true && typeof adapter.refreshHistory === 'function' ? adapter.refreshHistory : adapter.getHistory;
    S.busy = true; S.error = ''; render();
    var p; try { p = call.call(adapter); } catch (e) { p = Promise.reject(e); }
    p.then(function (raw) {
      if (id !== S.req) return;
      var first = !S.h;
      S.busy = false; S.error = ''; S.h = NS.normalizeHistory(raw); render();
      announce(first ? 'Historial cargado.' : 'Historial actualizado.');
    }).catch(function (e) {
      if (id !== S.req) return;
      S.busy = false; S.error = (e && e.message) || 'Error desconocido.'; render(); announce('Error al cargar el historial');
    });
  }

  $('m3fHsRefresh').addEventListener('click', function () { load(true); });
  $('m3fHsModeCum').addEventListener('click', function () { S.mode = 'cumulative'; var v = view(); if (v.h && v.showData) chartB(v); });
  $('m3fHsModePer').addEventListener('click', function () { S.mode = 'period'; var v = view(); if (v.h && v.showData) chartB(v); });
  var rt = null;
  window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { var v = view(); if (v.h && v.showData) { chartA(v); chartB(v); } }, 150); });

  window.GeoArmyHistorial = { reload: function () { load(false); }, render: render, announce: announce };
  load(false);
})();

/* Mundo 03 — Fortnite · «Ranking» · controlador de interfaz.
   Solo conoce el contrato (fortnite-model.js), la lógica de clasificación (fortnite-ranking.js) y un adaptador
   (gateway si está activo; si no, el de prueba en TEST). No calcula estadísticas: ordena las que entrega el adaptador. */
(function () {
  'use strict';
  var NS = window.GeoArmyFortnite, UI = window.GeoArmyUI;
  var el = UI.el, fill = UI.fill, icon = UI.icon, chip = UI.chip, announce = UI.announce;
  var $ = function (id) { return document.getElementById(id); };
  var adapter = NS.adapters.gateway && NS.adapters.gateway.enabled ? NS.adapters.gateway : (NS.adapters.mock || null);

  var S = { lb: null, error: '', busy: false, req: 0, metric: 'wins', season: null, query: '', changes: null };
  try {
    var mv = localStorage.getItem('m3f:ranking:metric'); if (NS.RANK_METRICS.some(function (m) { return m.id === mv; })) S.metric = mv;
    S.season = localStorage.getItem('m3f:ranking:season') || null;
  } catch (e) { /* sin almacenamiento */ }

  var ACCESS = {
    loading: { tone: 'info', ico: 'sync', text: 'Cargando…' },
    syncing: { tone: 'info', ico: 'sync', text: 'Sincronizando…' },
    available: { tone: 'ok', ico: 'check', text: 'Clasificación disponible' },
    empty: { tone: 'idle', ico: 'info', text: 'Ranking vacío' },
    error: { tone: 'err', ico: 'alert', text: 'Error de API' },
    stale: { tone: 'warn', ico: 'clock', text: 'Datos desactualizados' }
  };
  var COLS = [{ id: 'wins', stat: 'wins', label: 'Victorias' }, { id: 'kills', stat: 'kills', label: 'Elim.' }, { id: 'matches', stat: 'matches', label: 'Partidas' },
              { id: 'kd', stat: 'kd', label: 'K/D' }, { id: 'time', stat: 'minutesPlayed', label: 'Tiempo' }];
  var MEDAL = { 1: 'oro', 2: 'plata', 3: 'bronce' };
  var UNIT = { wins: ['victoria', 'victorias'], kills: ['eliminación', 'eliminaciones'], matches: ['partida', 'partidas'] };

  /* ---------- derivados ---------- */
  function seasons() { return S.lb ? S.lb.seasons : NS.DEFAULT_SEASONS; }
  function seasonId() {
    var list = seasons();
    return list.some(function (s) { return s.id === S.season; }) ? S.season : list[0].id;
  }
  function seasonLabel() { var id = seasonId(); return (seasons().filter(function (s) { return s.id === id; })[0] || {}).label || ''; }
  function metric() { return NS.getMetric(S.metric); }
  function view() {
    if (!S.lb) return { lb: null, access: S.error && !S.busy ? 'error' : 'loading' };
    var bv = NS.deriveBoardView(S.lb), access = bv.access;
    if (S.busy) access = 'syncing'; else if (S.error) access = 'error';
    return { lb: S.lb, bv: bv, access: access, res: NS.buildRanking(S.lb, { metric: metric(), scope: seasonId() }) };
  }
  function isSynthetic(v) { return v.lb ? v.lb.synthetic : !!(adapter && adapter.id === 'mock'); }
  function delta(id) {
    var d = S.changes && S.changes[seasonId() + '|' + S.metric]; d = d ? d[id] : undefined;
    if (d === undefined || d === 0) return null;
    var syn = S.lb && S.lb.synthetic ? ' (simulado)' : '';
    if (d === 'new') return el('span', { class: 'm3f-rk-delta is-new', title: 'Entra en la clasificación' + syn }, 'nuevo');
    return el('span', { class: 'm3f-rk-delta ' + (d > 0 ? 'is-up' : 'is-down'), title: (d > 0 ? 'Sube ' : 'Baja ') + Math.abs(d) + (Math.abs(d) === 1 ? ' posición' : ' posiciones') + syn },
      icon(d > 0 ? 'up' : 'down'), el('span', { text: String(Math.abs(d)) }), el('span', { class: 'm3f-sr', text: d > 0 ? ' posiciones ganadas' : ' posiciones perdidas' }));
  }
  function when(iso, ageMs) { return iso ? NS.fmt.date(iso) + ' · ' + NS.fmt.ago(ageMs) : null; }
  function statText(col, stats) {
    var m = NS.getMetric(col.id), v = stats ? stats[col.stat] : null;
    return NS.formatMetric(m, v === undefined ? null : v, true);
  }

  /* ---------- Hero y banner ---------- */
  function renderHero(v) {
    var ac = ACCESS[v.access];
    fill($('m3fChips'),
      isSynthetic(v) ? el('span', { class: 'm3f-chip m3f-tone-test', title: 'Ningún dato de esta página es real' }, icon('flask'), el('span', { text: 'TEST · datos sintéticos' })) : null,
      chip(ac.tone, ac.ico, ac.text));
  }
  function renderBanner(v) {
    var slot = $('m3fBanner'), b = null, lb = v.lb;
    var last = lb && lb.sync.lastUpdated ? NS.fmt.ago(v.bv.ageMs) + ' (' + NS.fmt.date(lb.sync.lastUpdated) + ')' : null;
    var hint = ' Puedes volver a intentarlo con el botón de actualizar.';
    if (v.access === 'error') {
      var msg = (lb && lb.sync.error ? lb.sync.error.message : S.error) || 'El servicio no respondió.';
      b = { tone: 'err', ico: 'alert', title: 'Error de API',
        text: msg + ' ' + (lb && lb.players.length ? 'Mostramos la última clasificación guardada' + (last ? '; la última sincronización correcta fue ' + last : '') + '.' : 'Todavía no hay ninguna clasificación que mostrar.') + hint };
    } else if (v.access === 'stale') {
      b = { tone: 'warn', ico: 'clock', title: 'Datos desactualizados', text: 'La última sincronización correcta fue ' + last + '. Las posiciones pueden no reflejar las partidas más recientes.' + hint };
    } else if (v.access === 'empty') {
      b = { tone: 'info', ico: 'users', title: 'Ranking vacío', text: 'Aún no hay cuentas verificadas en el ranking competitivo.' + (lb.synthetic ? ' En TEST la verificación es simulada.' : '') };
    } else if (v.access === 'loading') {
      b = { tone: 'info', ico: 'sync', title: 'Cargando clasificación', text: 'Obteniendo los jugadores y sus estadísticas…' };
    } else if (v.access === 'syncing') {
      b = { tone: 'info', ico: 'sync', title: 'Sincronización en curso', text: lb && lb.players.length ? 'Actualizando la clasificación; mientras tanto se muestra la última guardada.' : 'Sincronizando la clasificación…' };
    }
    if (!b) return fill(slot);
    fill(slot, el('div', { class: 'm3f-banner m3f-tone-' + b.tone, role: b.tone === 'err' ? 'alert' : null }, icon(b.ico),
      el('div', { class: 'm3f-banner-body' }, el('strong', { text: b.title }), el('span', { text: b.text }))));
  }

  /* ---------- Resumen (participantes, clasificados, actualización, periodo) ---------- */
  function kpi(label, value, sub, cls) {
    return el('div', { class: 'm3f-kpi' + (cls ? ' ' + cls : '') + (value === '—' ? ' is-empty' : '') },
      el('span', { class: 'm3f-kpi-label', text: label }), el('strong', { class: 'm3f-kpi-value', text: value }), sub ? el('span', { class: 'm3f-kpi-sub', text: sub }) : null);
  }
  function renderMeta(v) {
    var lb = v.lb, res = v.res, f = NS.fmt;
    var noRank = res ? res.unranked.length : 0;
    var upd = '—', updSub = '';
    if (lb && lb.sync.lastUpdated) { upd = f.date(lb.sync.lastUpdated); updSub = f.ago(v.bv.ageMs); }
    else if (lb) { upd = 'Ninguna todavía'; }
    if (lb && lb.sync.lastAttempt && lb.sync.lastAttempt !== lb.sync.lastUpdated && v.access === 'error') updSub += (updSub ? ' · ' : '') + 'último intento: ' + f.ago(v.bv.attemptAgeMs) + ' (falló)';
    fill($('m3fRkMeta'),
      kpi('Participantes', lb ? f.int(v.bv.participants) : '—', lb ? (res.excludedUnverified ? f.int(res.excludedUnverified) + (res.excludedUnverified === 1 ? ' cuenta sin verificar excluida' : ' cuentas sin verificar excluidas') : 'Solo cuentas verificadas') : ''),
      kpi('Clasificados', res ? f.int(res.ranked.length) : '—', res ? metric().label + (noRank ? ' · ' + f.int(noRank) + ' sin clasificar' : '') : ''),
      kpi('Última actualización', upd, updSub, 'm3f-kpi-date'),
      kpi('Periodo', lb || !S.busy ? seasonLabel() : '—', isSynthetic(v) ? 'Datos sintéticos (TEST)' : '', 'm3f-kpi-date'));
  }

  /* ---------- Controles ---------- */
  function renderControls(v) {
    var tabs = $('m3fRkMetrics'), busy = S.busy;
    fill(tabs);
    NS.RANK_METRICS.forEach(function (m, i) {
      var on = m.id === S.metric;
      tabs.appendChild(el('button', { type: 'button', role: 'tab', id: 'm3fRkTab-' + m.id, class: 'm3f-tab' + (on ? ' is-on' : ''), 'aria-selected': on ? 'true' : 'false',
        'aria-controls': 'm3fRkResults', tabindex: on ? '0' : '-1', onclick: function () { setMetric(m.id, false); },
        onkeydown: function (e) {
          var n = NS.RANK_METRICS.length, j = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
          if (j < 0) return; e.preventDefault(); setMetric(NS.RANK_METRICS[(j + n) % n].id, true);
        } }, m.label));
    });
    var sel = $('m3fRkSeason'), cur = seasonId();
    fill(sel);
    seasons().forEach(function (s) { var o = el('option', { value: s.id, text: s.label }); if (s.id === cur) o.selected = true; sel.appendChild(o); });
    sel.disabled = !S.lb;
    var btn = $('m3fRkRefresh'), label = v.access === 'error' ? 'Reintentar' : 'Actualizar';
    fill(btn, icon('sync'), el('span', { text: busy ? 'Actualizando…' : label }));
    btn.disabled = !!busy;
    var m = metric(), note = $('m3fRkNote');
    note.hidden = m.id !== 'kd';
    if (m.id === 'kd') note.textContent = 'K/D: solo clasifican los jugadores con al menos ' + NS.rankingRules(S.lb).kdMinMatches + ' partidas en el periodo (provisional en TEST; configurable).';
  }
  function setMetric(id, focus) {
    S.metric = id;
    try { localStorage.setItem('m3f:ranking:metric', id); } catch (e) { /* sin almacenamiento */ }
    render();
    if (focus) { var b = $('m3fRkTab-' + id); if (b) b.focus(); }
    announce('Clasificación por ' + metric().label);
  }
  function setSeason(id) {
    S.season = id;
    try { localStorage.setItem('m3f:ranking:season', id); } catch (e) { /* sin almacenamiento */ }
    render();
    announce('Periodo: ' + seasonLabel());
  }

  /* ---------- Podio ---------- */
  function secondary(r) {
    var parts = [];
    if (r.stats) {
      if (S.metric !== 'matches' && r.stats.matches !== null) parts.push(NS.fmt.int(r.stats.matches) + ' partidas');
      if (S.metric !== 'kd' && r.stats.kd !== null) parts.push('K/D ' + NS.fmt.dec(r.stats.kd, 2));
    }
    return parts.join(' · ');
  }
  function meTag() { return el('span', { class: 'm3f-rk-me', text: 'TÚ' }); }
  function renderPodium(v) {
    var box = $('m3fRkPodium'), res = v.res, m = metric(), self = v.lb.selfId;
    var items = [1, 2, 3].map(function (n) {
      var r = res.ranked[n - 1];
      if (!r) return el('li', { class: 'm3f-pod m3f-pod--' + n + ' is-vacant' }, el('span', { class: 'm3f-pod-medal', 'aria-hidden': 'true', text: String(n) }),
        el('strong', { class: 'm3f-pod-name', text: 'Puesto libre' }), el('span', { class: 'm3f-pod-value', text: '—' }));
      return el('li', { class: 'm3f-pod m3f-pod--' + n + (r.id === self ? ' is-me' : ''), 'aria-label': 'Puesto ' + n + ', ' + MEDAL[n] + ': ' + r.name },
        el('span', { class: 'm3f-pod-medal', 'aria-hidden': 'true', text: String(n) }),
        el('strong', { class: 'm3f-pod-name' }, el('span', { class: 'm3f-pod-name-text', text: r.name }), r.id === self ? meTag() : null),
        el('span', { class: 'm3f-pod-value', text: NS.formatMetric(m, r.value, false) }),
        el('span', { class: 'm3f-pod-unit', text: m.label }),
        el('span', { class: 'm3f-pod-sub', text: secondary(r) }),
        el('span', { class: 'm3f-pod-flags' }, r.tied ? el('span', { class: 'm3f-rk-tied', title: 'Empate en ' + m.label + ' resuelto por los criterios de desempate' }, 'empate') : null, delta(r.id)));
    });
    fill(box, el('h2', { class: 'm3f-sec-title', text: 'Podio · ' + m.label }), el('ol', { class: 'm3f-podium' }, items));
  }

  /* ---------- Mi posición ---------- */
  function gapText(m, gap, aboveName, pos) {
    var g;
    if (m.id === 'kd') g = NS.fmt.dec(gap, 2), g = g === '0,00' ? null : g + ' de K/D';
    else if (m.id === 'time') g = gap > 0 ? NS.fmt.time(gap) : null;
    else g = gap > 0 ? NS.fmt.int(gap) + ' ' + UNIT[m.id][gap === 1 ? 0 : 1] : null;
    return g ? 'A ' + g + ' del puesto ' + (pos - 1) + ' (' + aboveName + ').' : 'Empatas en ' + m.label + ' con ' + aboveName + '; el desempate lo decide a su favor.';
  }
  function renderMe(v) {
    var box = $('m3fRkMe'), res = v.res, m = metric(), me = NS.findSelf(v.lb, res), synth = v.lb.synthetic;
    var head = el('div', { class: 'm3f-card-head' }, el('h2', { class: 'm3f-card-title', text: 'Tu posición' }), el('span', { class: 'm3f-rk-me', text: 'TÚ' }));
    var body, cls = '';
    if (me.state === 'none') {
      body = [el('p', { class: 'm3f-rk-me-lead', text: 'Todavía no hay una cuenta vinculada.' }), el('p', { class: 'm3f-help', text: 'Vincula tu cuenta de Epic Games y verifícala en Mi carrera para participar en el ranking competitivo' + (synth ? ' (en TEST, ambos pasos son simulados).' : '.') }),
        el('a', { class: 'm3f-btn m3f-btn-primary', href: 'mi-carrera.html' }, 'Ir a Mi carrera')];
    } else if (me.state === 'unverified') {
      cls = ' is-off';
      body = [el('p', { class: 'm3f-rk-me-lead', text: me.name + ' · sin verificar' }), el('p', { class: 'm3f-help', text: 'Las cuentas sin verificar no participan en el ranking competitivo.' + (synth ? ' En TEST la verificación es simulada.' : '') }),
        el('a', { class: 'm3f-btn m3f-btn-primary', href: 'mi-carrera.html' }, synth ? 'Verificar en Mi carrera (simulado)' : 'Verificar en Mi carrera')];
    } else if (me.state === 'ranked') {
      var r = me.row;
      body = [el('div', { class: 'm3f-rk-me-main' },
          el('div', { class: 'm3f-rk-me-pos' }, el('span', { class: 'm3f-rk-me-hash', text: '#' }), el('strong', { text: String(r.pos) }), el('span', { class: 'm3f-rk-me-of', text: 'de ' + me.of }), delta(r.id)),
          el('div', { class: 'm3f-rk-me-val' }, el('strong', { text: NS.formatMetric(m, r.value, false) }), el('span', { text: m.label + ' · ' + seasonLabel() }))),
        el('p', { class: 'm3f-help', text: me.above ? gapText(m, me.gapAbove, me.above.name, r.pos) : 'Lideras esta categoría.' + (me.below ? ' Tu ventaja sobre ' + me.below.name + ' es de ' + (m.id === 'kd' ? NS.fmt.dec(me.leadBelow, 2) + ' de K/D' : m.id === 'time' ? NS.fmt.time(me.leadBelow) : NS.fmt.int(me.leadBelow) + ' ' + UNIT[m.id][me.leadBelow === 1 ? 0 : 1]) + '.' : '') }),
        r.tied && !(me.above && /^Empatas/.test(gapText(m, me.gapAbove, me.above.name, r.pos))) ? el('p', { class: 'm3f-help' }, 'Hay empate en ' + m.label + ': tu puesto se decide por los criterios de desempate.') : null,
        el('button', { type: 'button', class: 'm3f-btn m3f-btn-ghost', onclick: goToMe }, 'Ver mi fila en la tabla')];
    } else if (me.state === 'below_min') {
      cls = ' is-off';
      body = [el('p', { class: 'm3f-rk-me-lead', text: 'Aún no clasificas en ' + m.label }),
        el('p', { class: 'm3f-help', text: 'Te faltan ' + NS.fmt.int(me.needed) + (me.needed === 1 ? ' partida' : ' partidas') + ' para llegar al mínimo de ' + me.min + ' en este periodo. Tu K/D actual es ' + NS.fmt.dec(me.row.value, 2) + '.' })];
    } else {
      cls = ' is-off';
      body = [el('p', { class: 'm3f-rk-me-lead', text: 'Sin datos tuyos en este periodo' }),
        el('p', { class: 'm3f-help', text: 'No hay estadísticas disponibles para ' + me.name + ' en ' + seasonLabel() + '. Si tu cuenta es privada, hazla pública en Fortnite y actualiza.' })];
    }
    box.className = 'm3f-card m3f-rk-mecard' + cls;
    fill(box, head, body);
  }
  function goToMe() {
    var v = view(); if (!v.lb) return;
    if (S.query) { S.query = ''; var inp = $('m3fRkSearch'); if (inp) inp.value = ''; renderTable(v); }
    var row = document.querySelector('.m3f-rk-table tr.is-me');
    if (row) { row.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); row.focus({ preventScroll: true }); }
  }

  /* ---------- Tabla ---------- */
  function th(col, active) { return el('th', { scope: 'col', class: 'c-stat' + (col.id === active ? ' is-active' : ''), text: col.label }); }
  function dataRow(r, v, unranked) {
    var m = metric(), self = v.lb.selfId, isMe = r.id === self;
    var tr = el('tr', { class: (isMe ? 'is-me ' : '') + (unranked ? 'is-unranked ' : '') + (!unranked && r.pos <= 3 ? 'is-top is-top' + r.pos : ''), tabindex: isMe ? '-1' : null, 'data-id': r.id });
    var pos = unranked ? el('span', { class: 'm3f-rk-nopos', text: '—', 'aria-label': 'Sin clasificar' }) : el('span', { class: 'm3f-rk-pos', text: String(r.pos) });
    tr.appendChild(el('th', { scope: 'row', class: 'c-pos' }, pos, unranked ? null : delta(r.id)));
    var tags = [];
    if (isMe) tags.push(meTag());
    if (unranked) tags.push(el('span', { class: 'm3f-rk-reason', text: r.reason === 'below_min' ? 'Mín. ' + v.res.minMatches + ' partidas' : 'Sin datos' }));
    else if (r.tied) tags.push(el('span', { class: 'm3f-rk-tied', title: 'Empate en ' + m.label + ' resuelto por los criterios de desempate', text: 'empate' }));
    var sub = secondary(r);
    tr.appendChild(el('td', { class: 'c-name' }, el('span', { class: 'm3f-rk-name' }, el('span', { class: 'm3f-rk-name-text', text: r.name }), tags), sub ? el('span', { class: 'm3f-rk-sub', text: sub }) : null));
    COLS.forEach(function (c) {
      var absent = !r.stats || r.stats[c.stat] === null || r.stats[c.stat] === undefined;
      tr.appendChild(el('td', { class: 'c-stat' + (c.id === m.id ? ' is-active' : '') + (absent ? ' is-absent' : ''), 'aria-label': absent ? c.label + ': sin datos' : null, text: statText(c, r.stats) }));
    });
    return tr;
  }
  function renderTable(v) {
    v = v || view();
    var body = $('m3fRkTableBody'), res = v.res, m = metric(), q = S.query;
    var ranked = NS.searchRows(res.ranked, q), unr = NS.searchRows(res.unranked, q), total = res.ranked.length + res.unranked.length;
    var table = el('table', { class: 'm3f-rk-table' }, el('caption', { class: 'm3f-sr', text: 'Clasificación de ' + m.label + ' · ' + seasonLabel() }),
      el('thead', {}, el('tr', {}, el('th', { scope: 'col', class: 'c-pos', text: '#' }), el('th', { scope: 'col', class: 'c-name', text: 'Jugador' }), COLS.map(function (c) { return th(c, m.id); }))));
    var tb = el('tbody', {});
    ranked.forEach(function (r) { tb.appendChild(dataRow(r, v, false)); });
    table.appendChild(tb);
    if (unr.length) {
      var tu = el('tbody', { class: 'm3f-rk-unranked' },
        el('tr', { class: 'm3f-rk-sep' }, el('th', { colspan: String(2 + COLS.length), scope: 'colgroup', text: 'Sin clasificar en esta categoría · ' + unr.length })));
      unr.forEach(function (r) { tu.appendChild(dataRow(r, v, true)); });
      table.appendChild(tu);
    }
    var none = (q && !ranked.length && !unr.length) ? el('div', { class: 'm3f-empty' }, icon('search'), el('strong', { text: 'Sin resultados' }), el('span', { text: 'Ningún jugador coincide con «' + q + '».' })) : null;
    fill(body, none ? none : el('div', { class: 'm3f-rk-scroll' }, table));
    var cnt = $('m3fRkCount');
    cnt.textContent = q ? 'Mostrando ' + (ranked.length + unr.length) + ' de ' + total + ' jugadores' : total + ' jugadores';
    $('m3fRkClear').hidden = !q;
  }

  /* ---------- Estados sin datos ---------- */
  function skeleton() {
    var rows = [];
    for (var i = 0; i < 8; i++) rows.push(el('div', { class: 'm3f-skel-row' }, el('span', { class: 'm3f-skel s-pos' }), el('span', { class: 'm3f-skel s-name' }), el('span', { class: 'm3f-skel s-val' })));
    return rows;
  }
  function renderEmptyAll(v) {
    var st = $('m3fRkState');
    if (v.access === 'loading') {
      st.className = 'm3f-rk-state is-loading';
      fill(st, el('div', { class: 'm3f-podium m3f-podium-skel', 'aria-hidden': 'true' }, [1, 2, 3].map(function (n) { return el('div', { class: 'm3f-pod m3f-pod--' + n + ' is-skel' }, el('span', { class: 'm3f-skel s-medal' }), el('span', { class: 'm3f-skel s-name' }), el('span', { class: 'm3f-skel s-val' })); })),
        el('div', { class: 'm3f-card m3f-rk-tablecard' }, el('div', { class: 'm3f-rk-skel', 'aria-hidden': 'true' }, skeleton()), el('p', { class: 'm3f-sr', text: 'Cargando clasificación…' })));
      return;
    }
    st.className = 'm3f-rk-state';
    fill(st, el('div', { class: 'm3f-empty' }, icon('alert'), el('strong', { text: 'No se pudo cargar la clasificación' }), el('span', { text: S.error || 'El servicio no respondió.' })));
  }

  /* ---------- Render ---------- */
  function render() {
    var v = view(), host = $('m3fRkResults');
    renderHero(v); renderBanner(v); renderMeta(v); renderControls(v);
    var data = !!v.lb && v.access !== 'empty';
    ['m3fRkPodium', 'm3fRkMe', 'm3fRkTableCard'].forEach(function (id) { $(id).hidden = !data; });
    $('m3fRkState').hidden = data;
    host.setAttribute('aria-busy', S.busy ? 'true' : 'false');
    host.classList.toggle('is-dim', data && (v.access === 'error' || v.access === 'stale'));
    $('m3fRkSearch').disabled = !data;
    if (data) fill($('m3fRkState'), []);
    if (!v.lb) renderEmptyAll(v);
    else if (v.access === 'empty') {
      var st = $('m3fRkState'); st.className = 'm3f-rk-state';
      fill(st, el('div', { class: 'm3f-empty' }, icon('users'), el('strong', { text: 'Aún no hay jugadores clasificados' }),
        el('span', { text: 'Solo participan cuentas verificadas.' + (v.res.excludedUnverified ? ' ' + v.res.excludedUnverified + (v.res.excludedUnverified === 1 ? ' cuenta sin verificar queda' : ' cuentas sin verificar quedan') + ' fuera.' : '') })));
      $('m3fRkCount').textContent = '0 jugadores';
    } else { renderPodium(v); renderMe(v); renderTable(v); }
    renderFine(v);
    document.dispatchEvent(new CustomEvent('m3f:ranking-updated'));
  }
  var STAT_WORDS = { winRate: { desc: 'mayor % de victorias' }, kd: { desc: 'mayor K/D' }, kills: { desc: 'más eliminaciones' }, wins: { desc: 'más victorias' }, matches: { desc: 'más partidas', asc: 'menos partidas' } };
  function renderFine(v) {
    var m = metric(), rules = NS.rankingRules(S.lb);
    var crit = m.tie.map(function (t) { return (STAT_WORDS[t[0]] || {})[t[1]] || t[0]; });
    var lines = [
      'Solo participan cuentas verificadas' + (v.lb && v.lb.synthetic ? ' (en TEST la verificación es simulada)' : '') + '. El orden es de mayor a menor.',
      'Empates en ' + m.label + ': ' + crit.join(', ') + '; después, nombre (A–Z) e identificador. Las posiciones son únicas y el aviso «empate» marca los puestos igualados.',
      'Un dato ausente («—») no es lo mismo que un cero: el cero puntúa y ordena; el ausente deja al jugador sin clasificar en esa categoría.',
      'K/D: mínimo de ' + rules.kdMinMatches + ' partidas en el periodo.'
    ];
    $('m3fRkFine').textContent = (v.lb && v.lb.synthetic ? 'Todos los datos de esta página son sintéticos (TEST): los jugadores no existen y no corresponden a ninguna cuenta real. ' : '')
      + 'Solo se usan estadísticas que proporciona Fortnite-API.com (victorias, eliminaciones, partidas, K/D y tiempo jugado). No hay recompensas, XP ni monedas asociadas.';
    fill($('m3fRkRules'), lines.map(function (l) { return el('li', { text: l }); }));
  }

  /* ---------- Carga ---------- */
  function computeChanges(prev, next) {
    var out = {};
    next.seasons.forEach(function (se) {
      NS.RANK_METRICS.forEach(function (m) { out[se.id + '|' + m.id] = NS.positionChanges(NS.buildRanking(prev, { metric: m, scope: se.id }), NS.buildRanking(next, { metric: m, scope: se.id })); });
    });
    return out;
  }
  function load(refresh) {
    if (!adapter) { S.error = 'No hay ningún origen de datos configurado.'; S.busy = false; return render(); }
    var id = ++S.req, call = refresh === true && typeof adapter.refreshLeaderboard === 'function' ? adapter.refreshLeaderboard : adapter.getLeaderboard;
    S.busy = true; S.error = ''; render();
    var p; try { p = call.call(adapter); } catch (e) { p = Promise.reject(e); }
    p.then(function (raw) {
      if (id !== S.req) return;
      var lb = NS.normalizeLeaderboard(raw), prev = S.lb;
      S.busy = false; S.error = '';
      S.changes = prev ? computeChanges(prev, lb) : null;
      S.lb = lb; render();
      var moved = S.changes && S.changes[seasonId() + '|' + S.metric] ? Object.keys(S.changes[seasonId() + '|' + S.metric]).filter(function (k) { return S.changes[seasonId() + '|' + S.metric][k] !== 0; }).length : 0;
      announce(prev ? 'Clasificación actualizada' + (moved ? ': ' + moved + (moved === 1 ? ' jugador cambió' : ' jugadores cambiaron') + ' de posición.' : '.') : 'Clasificación cargada.');
    }).catch(function (e) {
      if (id !== S.req) return;
      S.busy = false; S.error = (e && e.message) || 'Error desconocido.'; render(); announce('Error al cargar la clasificación');
    });
  }

  /* ---------- Eventos de los controles estáticos ---------- */
  $('m3fRkSeason').addEventListener('change', function (e) { setSeason(e.target.value); });
  $('m3fRkRefresh').addEventListener('click', function () { load(true); });
  $('m3fRkSearch').addEventListener('input', function (e) { S.query = e.target.value; var v = view(); if (v.lb && v.access !== 'empty') renderTable(v); });
  $('m3fRkClear').addEventListener('click', function () { S.query = ''; var i = $('m3fRkSearch'); i.value = ''; var v = view(); if (v.lb && v.access !== 'empty') renderTable(v); i.focus(); });

  window.GeoArmyRanking = { reload: function () { load(false); }, render: render };
  render();
  load(false);
})();

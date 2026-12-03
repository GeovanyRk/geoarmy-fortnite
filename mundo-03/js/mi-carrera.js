/* Mundo 03 — Fortnite · «Mi carrera» · controlador de interfaz.
   Solo conoce el contrato de fortnite-model.js y un adaptador (gateway si está activo; si no, el de prueba en TEST).
   Todo el texto de usuario se inserta con textContent (nunca innerHTML): el nombre de cuenta es entrada del usuario. */
(function () {
  'use strict';
  var FN = window.GeoArmyFortnite;
  var $ = function (id) { return document.getElementById(id); };
  var adapter = FN.adapters.gateway && FN.adapters.gateway.enabled ? FN.adapters.gateway : (FN.adapters.mock || null);

  var S = { profile: null, scope: 'season', busy: null, confirmUnlink: false, linkError: '', draft: '', actionError: '' };
  try { var sv = localStorage.getItem('m3f:carrera:scope'); if (sv === 'season' || sv === 'lifetime') S.scope = sv; } catch (e) { /* sin almacenamiento */ }

  /* ---------- utilidades DOM ---------- */
  function el(tag, attrs) {
    var n = document.createElement(tag), kids = Array.prototype.slice.call(arguments, 2);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v === false || v === null || v === undefined) return;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k.indexOf('on') === 0) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    });
    (function add(list) {
      list.forEach(function (c) {
        if (Array.isArray(c)) return add(c);
        if (c === null || c === undefined || c === false) return;
        n.appendChild(c.nodeType ? c : document.createTextNode(String(c)));
      });
    })(kids);
    return n;
  }
  function fill(node) { node.textContent = ''; Array.prototype.slice.call(arguments, 1).forEach(function (c) { if (c) node.appendChild(c); }); return node; }

  var ICONS = {
    shield: '<path d="M12 3l7.5 3v5.5c0 4.7-3.1 8.1-7.5 9.5-4.4-1.4-7.5-4.8-7.5-9.5V6z"/>',
    check: '<path d="M8.5 12.2l2.5 2.5 4.8-5"/>',
    help: '<path d="M9.6 9.4a2.5 2.5 0 1 1 3.4 2.3c-.7.3-1 .8-1 1.5"/><path d="M12 16.6v.2"/>',
    lock: '<rect x="5.5" y="10.5" width="13" height="9" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    sync: '<path d="M20 11a8 8 0 0 0-14.5-3.5L4 9"/><path d="M4 4v5h5"/><path d="M4 13a8 8 0 0 0 14.5 3.5L20 15"/><path d="M20 20v-5h-5"/>',
    alert: '<path d="M12 4l9 16H3z"/><path d="M12 10v4.5"/><path d="M12 17.4v.2"/>',
    info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5"/><path d="M12 8v.2"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 1.8"/>',
    flask: '<path d="M9.5 3.5h5"/><path d="M10.5 3.5v5.2L5.2 17.6A2 2 0 0 0 7 20.5h10a2 2 0 0 0 1.8-2.9l-5.3-8.9V3.5"/><path d="M8.2 14.5h7.6"/>'
  };
  function icon(name) {
    var s = el('span', { class: 'm3f-ico', 'aria-hidden': 'true' });
    s.innerHTML = '<svg viewBox="0 0 24 24" focusable="false">' + ICONS[name] + '</svg>'; // constantes propias, sin datos de usuario
    return s;
  }
  function announce(msg) { var l = $('m3fLive'); if (l) { l.textContent = ''; setTimeout(function () { l.textContent = msg; }, 30); } }

  /* ---------- vista derivada ---------- */
  function shown() {            // el perfil tal como se pinta: durante una acción, «sincronizando» sin perder datos
    var p = S.profile;
    if (!p) return null;
    if (S.busy === 'refresh' || S.busy === 'link' || S.busy === 'verify' || S.busy === 'load') {
      p = JSON.parse(JSON.stringify(p));
      p.sync.status = 'syncing';
    }
    return p;
  }

  /* ---------- Hero ---------- */
  var VERIF = {
    none: { tone: 'idle', text: 'Sin vincular', ico: 'help' },
    unverified: { tone: 'warn', text: 'Sin verificar', ico: 'help' },
    verified: { tone: 'ok', text: 'Verificada', ico: 'shield' }
  };
  // La vinculación/verificación del origen de prueba son SIMULADAS: se dice siempre que el perfil es sintético.
  function verifText(p) { return VERIF[p.link.state].text + (p.synthetic && p.link.state === 'verified' ? ' (simulada)' : ''); }
  // Estado ACTUAL de acceso a las estadísticas (no confundir con la última sincronización correcta).
  var ACCESS = {
    none: { tone: 'idle', ico: 'link', text: 'Sin datos' },
    syncing: { tone: 'info', ico: 'sync', text: 'Sincronizando…' },
    available: { tone: 'ok', ico: 'check', text: 'Estadísticas disponibles' },
    private: { tone: 'priv', ico: 'lock', text: 'Estadísticas privadas' },
    stale: { tone: 'warn', ico: 'clock', text: 'Datos desactualizados' },
    error: { tone: 'err', ico: 'alert', text: 'Error de API' },
    unavailable: { tone: 'idle', ico: 'info', text: 'Sin datos todavía' }
  };
  function chip(tone, ico, text) { return el('span', { class: 'm3f-chip m3f-tone-' + tone }, icon(ico), el('span', { text: text })); }

  function renderHero(p, v) {
    var name = p.link.epicName;
    $('m3fAvatar').textContent = name ? name.trim().charAt(0).toUpperCase() : '?';
    $('m3fAvatar').classList.toggle('is-empty', !name);
    var acc = $('m3fAccount');
    acc.textContent = name || 'Ninguna cuenta de Epic Games vinculada';
    acc.classList.toggle('is-empty', !name);
    var vf = VERIF[p.link.state], ac = ACCESS[v.access];
    fill($('m3fChips'),
      p.synthetic ? el('span', { class: 'm3f-chip m3f-tone-test', title: 'Ningún dato de esta página es real' }, icon('flask'), el('span', { text: 'TEST · datos sintéticos' })) : null,
      chip(vf.tone, vf.ico, verifText(p)),
      chip(ac.tone, ac.ico, ac.text));
  }

  /* ---------- Banner de estado (uno solo, el más importante) ----------
     Solo informa. La ÚNICA acción de actualizar vive en la tarjeta «Sincronización» (evita botones duplicados). */
  function renderBanner(p, v) {
    var slot = $('m3fBanner'), b = null;
    var last = p.sync.lastUpdated ? FN.fmt.ago(v.ageMs) + ' (' + FN.fmt.date(p.sync.lastUpdated) + ')' : null;
    var hint = ' Puedes volver a intentarlo desde la tarjeta «Sincronización».';
    if (S.actionError) {
      b = { tone: 'err', ico: 'alert', title: 'No se pudo completar la acción', text: S.actionError };
    } else if (v.access === 'error') {
      b = { tone: 'err', ico: 'alert', title: 'Error de API',
        text: (p.sync.error ? p.sync.error.message + ' ' : '') + (v.hasData ? 'Mostramos los últimos datos guardados; la última sincronización correcta fue ' + last + '.' : 'Todavía no hay ninguna sincronización correcta ni datos que mostrar.') + hint };
    } else if (v.access === 'private') {
      b = { tone: 'priv', ico: 'lock', title: 'Estadísticas privadas',
        text: 'La cuenta ' + p.link.epicName + ' tiene sus estadísticas en privado en Fortnite, así que no podemos mostrarlas ni sincronizarlas. Cuando las hagas visibles en los ajustes de privacidad del juego, vuelve a comprobarlo desde la tarjeta «Sincronización».' };
    } else if (v.access === 'stale') {
      b = { tone: 'warn', ico: 'clock', title: 'Datos desactualizados',
        text: 'La última sincronización correcta fue ' + last + '. Mostramos la última información guardada, que puede no reflejar tus partidas más recientes.' + hint };
    } else if (v.access === 'syncing') {
      b = { tone: 'info', ico: 'sync', title: 'Sincronización en curso', text: v.hasData ? 'Actualizando tus estadísticas; mientras tanto se muestran las últimas guardadas.' : 'Estamos haciendo la primera sincronización de tu cuenta. Puede tardar unos segundos.' };
    } else if (v.access === 'none') {
      b = { tone: 'info', ico: 'link', title: 'Cuenta no vinculada', text: 'Vincula tu cuenta de Epic Games para ver aquí tus estadísticas de Fortnite.' };
    } else if (v.access === 'unavailable') {
      b = { tone: 'info', ico: 'info', title: 'Sin estadísticas todavía', text: 'La cuenta está vinculada, pero aún no hay estadísticas guardadas.' + hint };
    }
    if (!b) return fill(slot);
    fill(slot, el('div', { class: 'm3f-banner m3f-tone-' + b.tone, role: b.tone === 'err' ? 'alert' : null },
      icon(b.ico),
      el('div', { class: 'm3f-banner-body' }, el('strong', { text: b.title }), el('span', { text: b.text }))));
  }

  /* ---------- Panel de cuenta (vincular / desvincular / verificar) ---------- */
  function renderLink(p, v) {
    var box = $('m3fLink'), busy = !!S.busy;
    var head = el('div', { class: 'm3f-card-head' }, el('h2', { class: 'm3f-card-title' }, 'Cuenta de Epic Games'),
      p.synthetic ? el('span', { class: 'm3f-chip m3f-chip-sm m3f-tone-test' }, icon('flask'), el('span', { text: 'Simulación' })) : null);
    var simNote = p.synthetic ? el('p', { class: 'm3f-simnote', text: 'Vincular y verificar son simulaciones de prueba: no se contacta con Epic Games ni se comprueba ninguna cuenta real.' }) : null;
    if (!v.linked) {
      var input = el('input', { id: 'm3fEpicName', class: 'm3f-input', type: 'text', maxlength: '32', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
        placeholder: 'Tu nombre en Epic Games', 'aria-describedby': 'm3fLinkHelp', 'aria-invalid': S.linkError ? 'true' : null, disabled: busy });
      input.value = S.draft;
      input.addEventListener('input', function () { S.draft = input.value; });
      var form = el('form', { class: 'm3f-form', novalidate: true, onsubmit: function (e) { e.preventDefault(); doLink(input.value); } },
        el('label', { class: 'm3f-label', for: 'm3fEpicName' }, 'Nombre visible'),
        input,
        el('p', { id: 'm3fLinkHelp', class: 'm3f-help' + (S.linkError ? ' is-error' : ''), text: S.linkError || 'Escribe el nombre con el que apareces en Fortnite (3–32 caracteres).' }),
        el('button', { type: 'submit', class: 'm3f-btn m3f-btn-primary', disabled: busy }, S.busy === 'link' ? 'Vinculando…' : (p.synthetic ? 'Vincular (simulado)' : 'Vincular cuenta')));
      return fill(box, head, simNote, form);
    }
    var vf = VERIF[p.link.state];
    var row = el('div', { class: 'm3f-linked' },
      el('div', { class: 'm3f-avatar m3f-avatar-sm', 'aria-hidden': 'true', text: p.link.epicName.trim().charAt(0).toUpperCase() }),
      el('div', { class: 'm3f-linked-text' }, el('strong', { class: 'm3f-linked-name', text: p.link.epicName }), chip(vf.tone, vf.ico, verifText(p))));
    var note = el('p', { class: 'm3f-help', text: p.synthetic
      ? (p.link.state === 'verified' ? 'Verificación simulada: no se ha comprobado nada con Epic Games.' : 'Vinculación simulada. La verificación también lo será.')
      : (p.link.state === 'verified' ? 'Hemos confirmado que esta cuenta es tuya.' : 'Aún no hemos confirmado que esta cuenta sea tuya.') });
    var actions = el('div', { class: 'm3f-actions' });
    if (p.link.state === 'unverified' && typeof adapter.verify === 'function')
      actions.appendChild(el('button', { type: 'button', class: 'm3f-btn m3f-btn-primary', disabled: busy, onclick: doVerify }, S.busy === 'verify' ? 'Verificando…' : (p.synthetic ? 'Verificar (simulado)' : 'Verificar cuenta')));
    if (!S.confirmUnlink) {
      actions.appendChild(el('button', { type: 'button', class: 'm3f-btn m3f-btn-ghost', disabled: busy, onclick: function () { S.confirmUnlink = true; render(); var b = $('m3fUnlinkNo'); if (b) b.focus(); } }, p.synthetic ? 'Desvincular (simulado)' : 'Desvincular'));
      return fill(box, head, simNote, row, note, actions);
    }
    var confirm = el('div', { class: 'm3f-confirm', role: 'alertdialog', 'aria-labelledby': 'm3fUnlinkQ' },
      el('p', { id: 'm3fUnlinkQ', text: '¿Desvincular ' + p.link.epicName + '? Dejarás de ver tus estadísticas hasta que vincules una cuenta.' }),
      el('div', { class: 'm3f-actions' },
        el('button', { type: 'button', id: 'm3fUnlinkNo', class: 'm3f-btn m3f-btn-ghost', onclick: function () { S.confirmUnlink = false; render(); } }, 'Cancelar'),
        el('button', { type: 'button', class: 'm3f-btn m3f-btn-danger', disabled: busy, onclick: doUnlink }, S.busy === 'unlink' ? 'Desvinculando…' : 'Sí, desvincular')));
    return fill(box, head, simNote, row, note, confirm);
  }

  /* ---------- Sincronización: acceso ACTUAL ≠ última sincronización CORRECTA ---------- */
  function renderSync(p, v) {
    var ac = ACCESS[v.access], busy = !!S.busy;
    var origin = p.source === 'mock' ? 'Datos de prueba (TEST)' : p.source === 'gateway' ? 'Gateway del Fortnite Tracker' : p.source;
    var ok = p.sync.lastUpdated
      ? [FN.fmt.date(p.sync.lastUpdated), el('span', { class: 'm3f-dim', text: ' · ' + FN.fmt.ago(v.ageMs) })]
      : el('span', { class: 'm3f-dim', text: v.linked ? 'Ninguna todavía' : '—' });
    // El último intento solo se muestra si aporta algo distinto de la última correcta.
    var showAttempt = v.linked && p.sync.lastAttempt && p.sync.lastAttempt !== p.sync.lastUpdated && v.access !== 'syncing';
    var attemptResult = v.access === 'error' ? 'falló' : v.access === 'private' ? 'sin acceso: estadísticas privadas' : 'correcto';
    var label = v.access === 'error' ? 'Reintentar' : v.access === 'private' ? 'Volver a comprobar' : 'Actualizar ahora';
    fill($('m3fSync'),
      el('h2', { class: 'm3f-card-title' }, 'Sincronización'),
      el('dl', { class: 'm3f-dl' },
        el('div', {}, el('dt', { text: 'Estado de acceso' }), el('dd', {}, chip(ac.tone, ac.ico, ac.text))),
        el('div', {}, el('dt', { text: 'Última sincronización correcta' }), el('dd', {}, ok)),
        showAttempt ? el('div', {}, el('dt', { text: 'Último intento' }), el('dd', {}, FN.fmt.date(p.sync.lastAttempt), el('span', { class: 'm3f-dim', text: ' · ' + attemptResult }))) : null,
        el('div', {}, el('dt', { text: 'Origen' }), el('dd', { text: origin }))),
      el('button', { type: 'button', id: 'm3fRefresh', class: 'm3f-btn m3f-btn-ghost m3f-btn-block', disabled: !v.linked || busy, onclick: doRefresh },
        icon('sync'), el('span', { text: S.busy === 'refresh' ? 'Actualizando…' : label })));
  }

  /* ---------- Selector temporada / histórico ---------- */
  var TABS = [{ key: 'season', label: 'Temporada actual' }, { key: 'lifetime', label: 'Histórico' }];
  function renderTabs() {
    var tabs = $('m3fTabs');
    fill(tabs);
    TABS.forEach(function (t, i) {
      var on = S.scope === t.key;
      var b = el('button', { type: 'button', role: 'tab', id: 'm3fTab-' + t.key, class: 'm3f-tab' + (on ? ' is-on' : ''), 'aria-selected': on ? 'true' : 'false',
        'aria-controls': 'm3fKpis', tabindex: on ? '0' : '-1', onclick: function () { setScope(t.key, false); },
        onkeydown: function (e) {
          var j = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? TABS.length - 1 : -1;
          if (j < 0) return; e.preventDefault(); setScope(TABS[(j + TABS.length) % TABS.length].key, true);
        } }, t.label);
      tabs.appendChild(b);
    });
  }
  function setScope(k, focus) {
    S.scope = k;
    try { localStorage.setItem('m3f:carrera:scope', k); } catch (e) { /* sin almacenamiento */ }
    render();
    if (focus) { var b = $('m3fTab-' + k); if (b) b.focus(); }
    announce('Mostrando ' + (k === 'season' ? 'la temporada actual' : 'el histórico'));
  }

  /* ---------- KPIs y modalidades ---------- */
  function kpi(label, value, sub, extra, cls) {
    return el('div', { class: 'm3f-kpi' + (cls ? ' ' + cls : '') + (value === '—' ? ' is-empty' : '') },
      el('span', { class: 'm3f-kpi-label', text: label }),
      el('strong', { class: 'm3f-kpi-value', text: value }),
      sub ? el('span', { class: 'm3f-kpi-sub', text: sub }) : null, extra);
  }
  function renderStats(p, v) {
    var sc = v.showStats ? p.scopes[S.scope] : null, o = sc && sc.overall ? sc.overall : {}, f = FN.fmt;
    var syncing = v.access === 'syncing' && !v.hasData;
    var tabs = $('m3fTabs'); tabs.classList.toggle('is-off', !v.showStats);
    $('m3fScopeLabel').textContent = sc ? sc.label : '';
    var main = document.querySelector('.m3f-main'); main.classList.toggle('is-dim', v.dim && v.showStats); main.classList.toggle('is-loading', syncing);

    var bp = v.showStats && p.battlePass ? p.battlePass : null;
    var bar = bp && bp.progress !== null ? el('span', { class: 'm3f-bar', role: 'img', 'aria-label': 'Progreso del nivel: ' + Math.round(bp.progress) + ' %' }, el('i', { style: 'width:' + bp.progress + '%' })) : null;
    fill($('m3fKpis'),
      kpi('Pase de Batalla', bp ? 'Nivel ' + f.int(bp.level) : '—', bp ? (bp.progress !== null ? Math.round(bp.progress) + ' % del nivel · temporada actual' : 'Temporada actual') : '', bar, 'm3f-kpi-bp'),
      kpi('Victorias', f.int(o.wins)), kpi('Eliminaciones', f.int(o.kills)), kpi('Partidas jugadas', f.int(o.matches)),
      kpi('Muertes', f.int(o.deaths)), kpi('K/D', f.dec(o.kd, 2), null, null, 'm3f-kpi-accent'), kpi('% de victorias', f.pct(o.winRate)),
      kpi('Tiempo jugado', f.time(o.minutesPlayed), null, null, 'm3f-kpi-time'));

    var modes = $('m3fModes');
    if (!v.showStats) {
      var msg = !v.linked ? ['Sin cuenta vinculada', 'Cuando vincules tu cuenta verás aquí tus estadísticas por modalidad.']
        : v.isPrivate ? ['Estadísticas privadas', 'No podemos leer las estadísticas de esta cuenta mientras estén en privado.']
        : syncing ? ['Sincronizando…', 'Tus estadísticas aparecerán en cuanto termine la primera sincronización.']
        : ['Sin datos todavía', 'Aún no hay estadísticas guardadas para esta cuenta.'];
      return fill(modes, el('div', { class: 'm3f-empty' }, icon(!v.linked ? 'link' : v.isPrivate ? 'lock' : syncing ? 'sync' : 'info'), el('strong', { text: msg[0] }), el('span', { text: msg[1] })));
    }
    if (!sc) return fill(modes, el('div', { class: 'm3f-empty' }, icon('info'), el('strong', { text: 'Sin datos para este periodo' }), el('span', { text: 'El origen no devolvió estadísticas de ' + (S.scope === 'season' ? 'la temporada actual' : 'el histórico') + '.' })));
    var cards = [], missing = [];
    FN.MODES.forEach(function (m) {
      var s = sc.modes[m.key];
      if (!s) { missing.push(m.label); return; }
      cards.push(el('article', { class: 'm3f-mode' },
        el('header', { class: 'm3f-mode-head' }, el('h3', { text: m.label }), el('span', { text: f.int(s.matches) + ' partidas' })),
        el('dl', { class: 'm3f-mode-grid' },
          [['Victorias', f.int(s.wins)], ['Elim.', f.int(s.kills)], ['Muertes', f.int(s.deaths)], ['K/D', f.dec(s.kd, 2)], ['% vict.', f.pct(s.winRate)], ['Tiempo', f.timeShort(s.minutesPlayed)]]
            .map(function (r) { return el('div', {}, el('dt', { text: r[0] }), el('dd', { text: r[1] })); }))));
    });
    fill(modes, el('h2', { class: 'm3f-sec-title', text: 'Por modalidad' }), el('div', { class: 'm3f-modes' }, cards),
      missing.length ? el('p', { class: 'm3f-dim m3f-missing', text: 'Sin datos en este periodo: ' + missing.join(', ') + '.' }) : null);
  }

  function render() {
    var p = shown();
    if (!p) {
      fill($('m3fBanner'), el('div', { class: 'm3f-banner m3f-tone-' + (S.actionError ? 'err' : 'info') },
        icon(S.actionError ? 'alert' : 'sync'), el('div', { class: 'm3f-banner-body' }, el('strong', { text: S.actionError ? 'Servicio no disponible' : 'Cargando' }), el('span', { text: S.actionError || 'Obteniendo tu información…' })),
        S.actionError ? el('button', { type: 'button', class: 'm3f-btn m3f-btn-ghost', onclick: load }, 'Reintentar') : null));
      return;
    }
    var v = FN.deriveView(p);
    renderHero(p, v); renderBanner(p, v); renderLink(p, v); renderSync(p, v); renderTabs(); renderStats(p, v);
    $('m3fFine').textContent = (p.synthetic ? 'Todos los datos de esta página son sintéticos (TEST) y no corresponden a ninguna cuenta real. ' : '')
      + 'Solo se muestran las estadísticas que proporciona la API de Fortnite.';
    document.dispatchEvent(new CustomEvent('m3f:carrera-updated'));
  }

  /* ---------- acciones ---------- */
  function run(kind, fn, okMsg) {
    if (S.busy) return;
    if (!adapter) { S.actionError = 'No hay ningún origen de datos configurado.'; return render(); }
    S.busy = kind; S.actionError = ''; render();
    fn().then(function (p) { S.profile = p; S.busy = null; S.confirmUnlink = false; S.linkError = ''; render(); if (okMsg) announce(okMsg(p)); })
      .catch(function (e) {
        S.busy = null; S.actionError = (e && e.message) || 'Error desconocido.'; render(); announce(S.actionError);
      });
  }
  function load() { S.actionError = ''; run('load', function () { return adapter.getProfile(); }); }
  function doRefresh() { run('refresh', function () { return adapter.refresh(); }, function (p) { return 'Estado: ' + ACCESS[FN.deriveView(p).access].text; }); }
  function doVerify() { run('verify', function () { return adapter.verify(); }, function () { return 'Cuenta verificada'; }); }
  function doUnlink() { run('unlink', function () { return adapter.unlink(); }, function () { return 'Cuenta desvinculada'; }); }
  function doLink(raw) {
    var name = String(raw || '').replace(/\s+/g, ' ').trim();
    S.draft = name;
    if (name.length < 3 || name.length > 32) { S.linkError = 'El nombre debe tener entre 3 y 32 caracteres.'; render(); var i = $('m3fEpicName'); if (i) i.focus(); return; }
    if (/[<>"'`\\]/.test(name)) { S.linkError = 'El nombre contiene caracteres no permitidos.'; render(); var j = $('m3fEpicName'); if (j) j.focus(); return; }
    S.linkError = '';
    run('link', function () { return adapter.link(name); }, function () { return 'Cuenta ' + name + ' vinculada'; });
  }

  window.GeoArmyCarrera = { reload: load, render: render };
  render();
  load();
})();

/* Mundo 03 — Fortnite · Ficha individual de un espíritu (diálogo accesible). Apto para producción.
   TODOS los datos salen del catálogo JSON ya normalizado (E.itemFacts): lo que el catálogo no trae NO se muestra ni se inventa.
   «Conseguido» y «Dominado» actúan sobre el mismo borrador que las tarjetas (se guardan con «Guardar progreso»).
   Todo texto se inserta con textContent (DOM seguro). */
(function () {
  'use strict';
  var UI = window.GeoArmyUI, E = window.GeoArmyEspiritus;
  if (!UI || !E) return;
  var el = UI.el, icon = UI.icon;
  var st = { id: null, opener: null, root: null, onKey: null };

  function api() { return window.GeoArmyEspiritusUI; }
  function season() { var A = api(), S = A && A.state; return S && S.catalog ? S.catalog.seasons.filter(function (s) { return s.id === S.seasonId; })[0] : null; }
  function itemById(id) { var s = season(); return s ? s.items.filter(function (i) { return i.id === id; })[0] : null; }

  function noImage() { return el('span', { class: 'm3f-es-noimg', role: 'img', 'aria-label': 'Imagen pendiente' }, icon('ghost'), el('span', { text: 'Imagen pendiente' })); }
  function bigArt(item) {
    if (!item.image) return noImage();
    var img = el('img', { src: E.assetUrl(item.image), alt: item.name, width: '183', height: '164', decoding: 'async' });
    img.addEventListener('error', function () { if (img.parentNode) img.parentNode.replaceChild(noImage(), img); });
    return img;
  }
  function factRow(f) {
    var dd = el('dd', {});
    if (f.key === 'ability') { if (f.name) dd.appendChild(el('strong', { class: 'm3f-fx-abname', text: f.name })); if (f.value) dd.appendChild(el('span', { text: f.value })); }
    else if (f.key === 'rarity') dd.appendChild(el('span', { class: 'm3f-fx-rar', style: f.color ? '--rc:' + f.color : null, text: f.value }));
    else if (f.key === 'availability') { dd.appendChild(el('span', { class: 'm3f-fx-av m3f-fx-av--' + f.tone, text: f.value })); if (f.note) dd.appendChild(el('span', { class: 'm3f-fx-note', text: f.note })); }
    else dd.appendChild(document.createTextNode(f.value));
    return el('div', { class: 'm3f-fx-row' }, el('dt', { text: f.label }), dd);
  }
  function check(item, kind, on, can) {
    var id = 'fx-' + kind + '-' + item.id, label = kind === 'owned' ? 'Conseguido' : 'Dominado';
    var input = el('input', { type: 'checkbox', id: id, checked: on ? true : false, disabled: can ? false : true, 'aria-label': label + ': ' + item.name });
    input.addEventListener('change', function () { api().toggle(item.id, kind, input.checked); render(); var n = document.getElementById(id); if (n) n.focus(); });
    return el('label', { class: 'm3f-es-check m3f-es-check--' + kind, for: id }, input, el('span', { class: 'm3f-es-box', 'aria-hidden': 'true' }, icon('check')), el('span', { text: label }));
  }
  function wishBtn(item, o) {
    var A = api(), on = A.isWished(item.id);
    var b = el('button', { type: 'button', id: 'fx-wish-' + item.id, class: 'm3f-btn m3f-btn-ghost m3f-es-wish m3f-fx-wish' + (on ? ' is-on' : ''), 'aria-pressed': on ? 'true' : 'false',
      disabled: !A.canEdit() || o ? true : false,
      title: o ? 'Ya lo tienes: no hace falta desearlo' : (on ? 'Quitar de mi lista de deseos' : 'Añadir a mi lista de deseos') }, icon('star'),
      el('span', { text: on ? 'En mi lista de deseos' : 'Añadir a deseos' }));
    b.addEventListener('click', function () { A.toggleWish(item.id, !on); render(); var n = document.getElementById('fx-wish-' + item.id); if (n) n.focus(); });
    return b;
  }
  function calendarBlock(item, s) {
    var list = E.itemCalendar(s, item); if (!list.length) return null;
    return el('div', { class: 'm3f-fx-cal' }, el('h3', { class: 'm3f-hs-sub', text: 'Calendario' }),
      el('ul', { class: 'm3f-fx-callist' }, list.map(function (c) {
        return el('li', {}, el('span', { class: 'm3f-cal-type m3f-cal-type--' + c.type, text: c.typeLabel }), el('time', { datetime: c.date, text: E.formatDate(c.date) }),
          c.note ? el('span', { class: 'm3f-dim', text: c.note }) : null,
          c.source ? el('a', { href: c.source, target: '_blank', rel: 'noopener noreferrer', class: 'm3f-cal-src', text: 'Fuente' }) : null);
      })));
  }
  function neighbours(item) {
    var list = api().visibleItems(), n = list.map(function (i) { return i.id; }), k = n.indexOf(item.id);
    return { prev: k > 0 ? list[k - 1] : null, next: k >= 0 && k < list.length - 1 ? list[k + 1] : null, pos: k >= 0 ? (k + 1) + ' de ' + list.length : '' };
  }

  function render() {
    var A = api(), item = itemById(st.id), s = season();
    if (!st.root) return;
    if (!item || !s) { close(); return; }
    var o = A.isOwned(item.id), m = A.isMastered(item.id), can = A.canEdit(), facts = E.itemFacts(item), nb = neighbours(item);
    var vcolor = (A.state.catalog.variants.filter(function (v) { return v.id === item.variant; })[0] || {}).color;
    var panel = st.root.querySelector('.m3f-fx-panel'); panel.textContent = '';
    if (vcolor) panel.style.setProperty('--vc', vcolor);
    panel.classList.toggle('is-owned', o); panel.classList.toggle('is-mastered', m);
    var dl = el('dl', { class: 'm3f-fx-facts' }, facts.map(factRow));
    panel.appendChild(el('button', { type: 'button', class: 'm3f-fx-close', 'aria-label': 'Cerrar ficha', onclick: close }, icon('x')));
    panel.appendChild(el('div', { class: 'm3f-fx-art' }, bigArt(item), m ? el('span', { class: 'm3f-es-star' }, icon('star'), el('span', { text: 'Dominado' })) : null));
    panel.appendChild(el('div', { class: 'm3f-fx-info' },
      el('p', { class: 'm3f-fx-kicker', text: s.label + ' · ' + item.spiritName }),
      el('h2', { class: 'm3f-fx-title', id: 'm3fFxTitle', text: item.name }),
      dl,
      facts.length <= 1 ? el('p', { class: 'm3f-dim m3f-fx-empty', text: 'El catálogo aún no trae más datos de este espíritu.' }) : null,
      calendarBlock(item, s),
      el('div', { class: 'm3f-es-checks m3f-fx-checks' }, check(item, 'owned', o, can), check(item, 'mastered', m, can), A.wishlistEnabled() ? wishBtn(item, o) : null),
      can ? null : el('p', { class: 'm3f-dim m3f-fx-hint', text: A.editHint() }),
      el('div', { class: 'm3f-fx-nav' },
        el('button', { type: 'button', class: 'm3f-btn m3f-btn-ghost', disabled: nb.prev ? false : true, onclick: function () { go(nb.prev); } }, icon('up'), el('span', { text: 'Anterior' })),
        el('span', { class: 'm3f-dim', text: nb.pos }),
        el('button', { type: 'button', class: 'm3f-btn m3f-btn-ghost', disabled: nb.next ? false : true, onclick: function () { go(nb.next); } }, el('span', { text: 'Siguiente' }), icon('down')))));
    panel.setAttribute('aria-labelledby', 'm3fFxTitle');
  }
  function go(item) { if (!item) return; st.id = item.id; render(); var t = st.root.querySelector('.m3f-fx-close'); if (t) t.focus(); UI.announce('Ficha de ' + item.name); }

  function focusables() { return Array.prototype.slice.call(st.root.querySelectorAll('button:not([disabled]),input:not([disabled]),[href],[tabindex]:not([tabindex="-1"])')); }
  function open(id, opener) {
    if (st.root) close(true);
    st.id = id; st.opener = opener || document.activeElement;
    var root = el('div', { class: 'm3f-fx', id: 'm3fEsFicha' },
      el('div', { class: 'm3f-fx-back', onclick: function () { close(); } }),
      el('div', { class: 'm3f-fx-panel', role: 'dialog', 'aria-modal': 'true' }));
    document.body.appendChild(root); st.root = root; document.documentElement.classList.add('m3f-fx-lock');
    render();
    st.onKey = function (e) {
      if (e.key === 'Escape') { e.preventDefault(); close(); return; }
      if (e.key !== 'Tab') return;
      var f = focusables(); if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      else if (!root.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', st.onKey);
    var c = root.querySelector('.m3f-fx-close'); if (c) c.focus();
    var it = itemById(id); if (it) UI.announce('Ficha de ' + it.name + ' abierta');
  }
  function close(silent) {
    if (!st.root) return;
    document.removeEventListener('keydown', st.onKey); st.root.remove(); st.root = null; document.documentElement.classList.remove('m3f-fx-lock');
    var op = st.opener, last = st.id; st.opener = null; st.id = null;
    if (silent) return;
    if (!(op && op.isConnected)) op = document.querySelector('.m3f-es-open[data-open="' + String(last).replace(/"/g, '') + '"]') || document.getElementById('m3fEsGrid');
    if (op) { try { op.focus(); } catch (e) { /* nada */ } }
  }
  /** La rejilla se repinta al marcar/filtrar: se refresca la ficha abierta (y se cierra si el elemento ya no existe). */
  function refresh() { if (st.root) render(); }

  window.GeoArmyEspiritusFicha = { open: open, close: close, refresh: refresh, isOpen: function () { return !!st.root; } };
})();

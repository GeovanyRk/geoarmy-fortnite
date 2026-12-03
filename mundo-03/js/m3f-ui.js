/* Mundo 03 — Fortnite · ayudas de interfaz compartidas (DOM seguro). Las usa el Ranking.
   js/mi-carrera.js (aprobado) conserva sus propias copias: no se toca; podrá migrar a este módulo más adelante.
   Todo texto se inserta con textContent/createTextNode (nunca innerHTML con datos): los nombres de jugador son entrada de usuario.
   Los iconos son constantes estáticas propias. */
(function () {
  'use strict';
  var UI = (window.GeoArmyUI = window.GeoArmyUI || {});

  UI.el = function (tag, attrs) {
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
  };
  UI.fill = function (node) {
    node.textContent = '';
    (function add(list) {
      list.forEach(function (c) {
        if (Array.isArray(c)) return add(c);
        if (c) node.appendChild(c.nodeType ? c : document.createTextNode(String(c)));
      });
    })(Array.prototype.slice.call(arguments, 1));
    return node;
  };

  UI.ICONS = {
    shield: '<path d="M12 3l7.5 3v5.5c0 4.7-3.1 8.1-7.5 9.5-4.4-1.4-7.5-4.8-7.5-9.5V6z"/>',
    check: '<path d="M8.5 12.2l2.5 2.5 4.8-5"/>',
    help: '<path d="M9.6 9.4a2.5 2.5 0 1 1 3.4 2.3c-.7.3-1 .8-1 1.5"/><path d="M12 16.6v.2"/>',
    lock: '<rect x="5.5" y="10.5" width="13" height="9" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    sync: '<path d="M20 11a8 8 0 0 0-14.5-3.5L4 9"/><path d="M4 4v5h5"/><path d="M4 13a8 8 0 0 0 14.5 3.5L20 15"/><path d="M20 20v-5h-5"/>',
    alert: '<path d="M12 4l9 16H3z"/><path d="M12 10v4.5"/><path d="M12 17.4v.2"/>',
    info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5"/><path d="M12 8v.2"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 1.8"/>',
    flask: '<path d="M9.5 3.5h5"/><path d="M10.5 3.5v5.2L5.2 17.6A2 2 0 0 0 7 20.5h10a2 2 0 0 0 1.8-2.9l-5.3-8.9V3.5"/><path d="M8.2 14.5h7.6"/>',
    trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5.5a2 2 0 0 0 2 4"/><path d="M16 6h2.5a2 2 0 0 1-2 4"/><path d="M12 13v4"/><path d="M9 20h6"/><path d="M10 17h4"/>',
    search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.2-4.2"/>',
    up: '<path d="M12 19V6"/><path d="M6.5 11.5L12 6l5.5 5.5"/>',
    down: '<path d="M12 5v13"/><path d="M6.5 12.5L12 18l5.5-5.5"/>',
    users: '<circle cx="9" cy="8.5" r="3"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0"/><circle cx="17" cy="9.5" r="2.2"/><path d="M16 14.2A4.5 4.5 0 0 1 20.5 19"/>',
    x: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
    target: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.4"/><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3"/>',
    spark: '<path d="M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9z"/>'
  };
  UI.icon = function (name) {
    var s = UI.el('span', { class: 'm3f-ico', 'aria-hidden': 'true' });
    s.innerHTML = '<svg viewBox="0 0 24 24" focusable="false">' + (UI.ICONS[name] || '') + '</svg>'; // constantes propias, sin datos de usuario
    return s;
  };
  UI.chip = function (tone, ico, text, extra) {
    return UI.el('span', { class: 'm3f-chip m3f-tone-' + tone + (extra ? ' ' + extra : '') }, UI.icon(ico), UI.el('span', { text: text }));
  };
  UI.announce = function (msg) {
    var l = document.getElementById('m3fLive');
    if (l) { l.textContent = ''; setTimeout(function () { l.textContent = msg; }, 30); }
  };
})();

/* @gaf-test-only — NO subir a producción. Simulador TEST del progreso de Espíritus: usuarios sintéticos, fallos de red/servidor/sesión,
   y «servidor» simulado. Solo habla con el adaptador simulado (js/espiritus-progress-mock.js); no toca ninguna API real. */
(function () {
  'use strict';
  var NS = window.GeoArmyEspiritusProgress, host = document.getElementById('m3fEsSim');
  var mock = NS && NS.adapters && NS.adapters.mock;
  if (!host || !mock) return;

  function mk(tag, attrs, text) { var n = document.createElement(tag); Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); }); if (text) n.textContent = text; return n; }
  function select(id, label, options, value, onchange) {
    var sel = mk('select', { id: id, class: 'm3f-sim-select' });
    options.forEach(function (o) { sel.appendChild(mk('option', { value: o.id }, o.label)); });
    sel.value = value; sel.addEventListener('change', function () { onchange(sel.value); });
    var wrap = mk('label', { class: 'm3f-sim-field', for: id }); wrap.appendChild(mk('span', {}, label)); wrap.appendChild(sel);
    return { wrap: wrap, sel: sel };
  }
  function button(id, text, fn, title) { var b = mk('button', { type: 'button', id: id, class: 'm3f-btn m3f-btn-ghost', title: title || '' }, text); b.addEventListener('click', fn); return b; }

  var current = (function () { try { var s = window.localStorage.getItem('m3f:espiritus:mock-session'); return mock.users.some(function (u) { return u.id === s; }) ? s : 'none'; } catch (e) { return 'none'; } })();
  var userOpts = [{ id: 'none', label: 'Sin sesión' }].concat(mock.users.map(function (u) { return { id: u.id, label: u.label }; }));
  var faults = [{ id: 'none', label: 'Todo correcto' }, { id: 'offline', label: 'Sin conexión' }, { id: 'server', label: 'Error del servidor' },
    { id: 'slow', label: 'Servidor lento' }, { id: 'expired', label: 'Sesión caduca al guardar' }, { id: 'limit', label: 'Límite de colección' }];
  var user = select('m3fEsSimUser', 'Usuario sintético', userOpts, current, function (v) { mock.setSession(v === 'none' ? null : v); });
  var fault = select('m3fEsSimFault', 'Fallo simulado', faults, mock.getFault(), function (v) { mock.setFault(v); });

  var bar = mk('div', { role: 'group', 'aria-label': 'Simulador de progreso de Espíritus (solo TEST)', class: 'm3f-sim-bar' });
  bar.appendChild(mk('span', { class: 'm3f-sim-label' }, 'Simulador TEST'));
  bar.appendChild(user.wrap); bar.appendChild(fault.wrap);
  bar.appendChild(button('m3fEsSimReset', 'Vaciar servidor simulado', function () { mock.resetServer(); }, 'Borra todas las colecciones sintéticas'));
  bar.appendChild(mk('span', { class: 'm3f-sim-note' }, 'Abre esta página en dos pestañas para simular dos dispositivos del mismo usuario. Todo es sintético.'));
  host.appendChild(bar);

  window.addEventListener('storage', function (ev) { if (ev.key && ev.key.indexOf('mock-session') >= 0) { try { var s = window.localStorage.getItem('m3f:espiritus:mock-session'); user.sel.value = mock.users.some(function (u) { return u.id === s; }) ? s : 'none'; } catch (e) { /* nada */ } } });
})();

/* @gaf-test-only — NO subir a producción. Simulador TEST del Historial.
   Cambia el estado del historial (cargando, usuario nuevo, datos ausentes, error…), el estado de MI cuenta (el mismo perfil de Mi carrera),
   simula partidas y el CIERRE de una temporada con el comienzo de otra (el historial se conserva; no se genera ninguna recompensa).
   No toca ninguna API: todo ocurre sobre el adaptador de datos sintéticos. */
(function () {
  'use strict';
  var NS = window.GeoArmyFortnite, host = document.getElementById('m3fSim');
  var mock = NS && NS.adapters && NS.adapters.mock;
  if (!host || !mock || !window.GeoArmyHistorial) return;
  var H = window.GeoArmyHistorial;

  function mk(tag, attrs, text) { var n = document.createElement(tag); Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); }); if (text) n.textContent = text; return n; }
  function select(id, label, options, value, onchange) {
    var sel = mk('select', { id: id, class: 'm3f-sim-select' });
    options.forEach(function (o) { sel.appendChild(mk('option', { value: o.id }, o.label)); });
    sel.value = value;
    sel.addEventListener('change', function () { onchange(sel.value); });
    var wrap = mk('label', { class: 'm3f-sim-field', for: id }); wrap.appendChild(mk('span', {}, label)); wrap.appendChild(sel);
    return { wrap: wrap, sel: sel };
  }
  function button(text, fn, title) { var b = mk('button', { type: 'button', class: 'm3f-btn m3f-btn-ghost', title: title || '' }, text); b.addEventListener('click', fn); return b; }

  var ME = ['none', 'unverified', 'verified', 'private', 'stale', 'error'].map(function (id) { return mock.scenarios.filter(function (s) { return s.id === id; })[0]; });
  var hist = select('m3fSimHist', 'Estado del historial', mock.historyScenarios, mock.getHistoryScenario(), function (v) { mock.setHistoryScenario(v); H.reload(); });
  var me = select('m3fSimMe', 'Mi cuenta', ME, ME.some(function (s) { return s.id === mock.getScenario(); }) ? mock.getScenario() : 'verified', function (v) { mock.setScenario(v); H.reload(); });
  var note = mk('span', { class: 'm3f-sim-note', 'aria-live': 'polite' });
  function say(t) { note.textContent = t; H.announce(t); }

  var bar = mk('div', { role: 'group', 'aria-label': 'Simulador del historial (solo TEST)' });
  bar.style.display = 'contents';
  bar.appendChild(mk('span', { class: 'm3f-sim-label' }, 'Simulador TEST'));
  bar.appendChild(hist.wrap); bar.appendChild(me.wrap);
  bar.appendChild(button('Juego 12 partidas', function () { mock.simulatePlay(12); H.reload(); say('Se añadieron 12 partidas simuladas a la temporada en curso (también en Mi carrera y el Ranking).'); }, 'Añade partidas a la temporada en curso: comparte fuente con Mi carrera'));
  bar.appendChild(button('Cerrar temporada (simulado)', function () {
    var r = mock.simulateSeasonClose();
    if (!r.ok) { say('La temporada en curso aún no tiene partidas: juega algunas antes de cerrarla.'); return; }
    hist.sel.value = mock.getHistoryScenario(); H.reload();
    say(r.closedLabel + ' se cerró y quedó guardada; empieza ' + r.newLabel + ' desde cero. Sin recompensas ni XP.');
  }, 'Cierra la temporada en curso (se conserva en el historial) y abre otra desde cero'));
  bar.appendChild(button('Reiniciar historial', function () { mock.resetHistory(); mock.setScenario('verified'); hist.sel.value = 'ok'; me.sel.value = 'verified'; H.reload(); say('Historial de prueba reiniciado.'); }));
  bar.appendChild(note);
  host.appendChild(bar);

  document.addEventListener('m3f:history-updated', function () {
    hist.sel.value = mock.getHistoryScenario();
    if (ME.some(function (s) { return s.id === mock.getScenario(); })) me.sel.value = mock.getScenario();
  });
})();

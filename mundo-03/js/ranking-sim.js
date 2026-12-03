/* @gaf-test-only — NO subir a producción. Simulador TEST del Ranking.
   Cambia el estado del conjunto (cargando, vacío, error, desactualizado…), el estado de MI cuenta (que es el mismo perfil de
   Mi carrera) y permite simular cambios de posición. No toca ninguna API: todo ocurre sobre el adaptador de datos sintéticos. */
(function () {
  'use strict';
  var NS = window.GeoArmyFortnite, host = document.getElementById('m3fSim');
  var mock = NS && NS.adapters && NS.adapters.mock;
  if (!host || !mock || !window.GeoArmyRanking) return;
  var R = window.GeoArmyRanking;

  function mk(tag, attrs, text) { var n = document.createElement(tag); Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); }); if (text) n.textContent = text; return n; }
  function select(id, label, options, value, onchange) {
    var sel = mk('select', { id: id, class: 'm3f-sim-select' });
    options.forEach(function (o) { var op = mk('option', { value: o.id }, o.label); sel.appendChild(op); });
    sel.value = value;
    sel.addEventListener('change', function () { onchange(sel.value); });
    var wrap = mk('label', { class: 'm3f-sim-field', for: id }); wrap.appendChild(mk('span', {}, label)); wrap.appendChild(sel);
    return { wrap: wrap, sel: sel };
  }
  function button(text, fn, title) { var b = mk('button', { type: 'button', class: 'm3f-btn m3f-btn-ghost', title: title || '' }, text); b.addEventListener('click', fn); return b; }

  var ME = ['none', 'unverified', 'verified', 'private'].map(function (id) { return mock.scenarios.filter(function (s) { return s.id === id; })[0]; });
  var board = select('m3fSimBoard', 'Estado del ranking', mock.boardScenarios, mock.getBoardScenario(), function (v) { mock.setBoardScenario(v); R.reload(); });
  var me = select('m3fSimMe', 'Mi cuenta', ME, ME.some(function (s) { return s.id === mock.getScenario(); }) ? mock.getScenario() : 'verified', function (v) { mock.setScenario(v); R.reload(); });
  var round = mk('span', { class: 'm3f-sim-note', 'aria-live': 'polite' });
  function note() { round.textContent = mock.getRound() ? 'Rondas simuladas: ' + mock.getRound() : ''; }
  note();

  var bar = mk('div', { role: 'group', 'aria-label': 'Simulador del ranking (solo TEST)' });
  bar.style.display = 'contents';
  var lab = mk('span', { class: 'm3f-sim-label' }, 'Simulador TEST');
  bar.appendChild(lab); bar.appendChild(board.wrap); bar.appendChild(me.wrap);
  bar.appendChild(button('Los demás juegan', function () { mock.simulateRound(); note(); R.reload(); }, 'Simula partidas de otros jugadores y muestra los cambios de posición'));
  bar.appendChild(button('Juego 12 partidas', function () { mock.simulatePlay(12); R.reload(); }, 'Añade partidas a tu cuenta: cambia también Mi carrera, porque comparten fuente'));
  bar.appendChild(button('Reiniciar', function () { mock.resetBoard(); mock.setScenario('verified'); board.sel.value = 'ok'; me.sel.value = 'verified'; note(); R.reload(); }));
  bar.appendChild(round);
  host.appendChild(bar);

  // Si Mi carrera (u otra pestaña) cambió la cuenta, mantener los selectores al día.
  document.addEventListener('m3f:ranking-updated', function () {
    board.sel.value = mock.getBoardScenario();
    if (ME.some(function (s) { return s.id === mock.getScenario(); })) me.sel.value = mock.getScenario();
  });
})();

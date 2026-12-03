/* @gaf-test-only — NO subir a producción. Simulador de estados de «Mi carrera» (solo entorno TEST).
   Cambia el escenario del adaptador de datos sintéticos para revisar cada estado visual. También acepta ?estado=<id> en la URL. */
(function () {
  'use strict';
  var NS = window.GeoArmyFortnite, host = document.getElementById('m3fSim');
  var mock = NS && NS.adapters && NS.adapters.mock;
  if (!host || !mock) return;

  var sel = document.createElement('select');
  sel.id = 'm3fSimSel'; sel.className = 'm3f-sim-select';
  var groups = {};
  mock.scenarios.forEach(function (s) {
    var parent = sel;
    if (s.group) {
      if (!groups[s.group]) { groups[s.group] = document.createElement('optgroup'); groups[s.group].label = s.group; sel.appendChild(groups[s.group]); }
      parent = groups[s.group];
    }
    var o = document.createElement('option'); o.value = s.id; o.textContent = s.label; parent.appendChild(o);
  });
  sel.value = mock.getScenario();
  sel.addEventListener('change', function () { mock.setScenario(sel.value); window.GeoArmyCarrera.reload(); });

  var reset = document.createElement('button');
  reset.type = 'button'; reset.className = 'm3f-btn m3f-btn-ghost m3f-sim-reset'; reset.textContent = 'Reiniciar';
  reset.addEventListener('click', function () { mock.reset(); sel.value = mock.getScenario(); window.GeoArmyCarrera.reload(); });

  var label = document.createElement('label');
  label.className = 'm3f-sim-label'; label.htmlFor = 'm3fSimSel'; label.textContent = 'Simulador TEST';

  var box = document.createElement('div');
  box.className = 'm3f-sim'; box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'Simulador de estados (solo TEST)');
  box.appendChild(label); box.appendChild(sel); box.appendChild(reset);
  host.appendChild(box);

  // La interfaz cambia el escenario por su cuenta (vincular, desvincular, verificar): mantener el selector al día.
  document.addEventListener('m3f:carrera-updated', function () { sel.value = mock.getScenario(); });
})();

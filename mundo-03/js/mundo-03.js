/* Mundo 03 — Fortnite · módulo aislado. Solo lee datos simulados locales (nada de red real). */
(function () {
  'use strict';
  var NS = (window.GeoArmyMundo03 = window.GeoArmyMundo03 || {});
  NS.loadMock = function () {
    return fetch('data/mundo-03.mock.json').then(function (r) { return r.json(); });
  };
  NS.mountPortal = function (cfg) {
    var slot = document.getElementById('m3fPortalSlot');
    if (!slot || !cfg || !cfg.portal || !cfg.portal.imagen_lista) return;   // sin imagen -> se queda el marcador
    var img = new Image(); img.alt = 'Portal dimensional — Mundo 03 Fortnite';
    img.src = '../' + cfg.portal.imagen; slot.textContent = ''; slot.appendChild(img);
  };
  NS.loadMock().then(NS.mountPortal).catch(function () {});
})();

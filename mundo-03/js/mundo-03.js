/* Mundo 03 — Fortnite · módulo aislado. Solo lee datos simulados locales (nada de red real). */
(function () {
  'use strict';
  var NS = (window.GeoArmyMundo03 = window.GeoArmyMundo03 || {});
  NS.loadMock = function () {
    return fetch('data/mundo-03.mock.json').then(function (r) { return r.json(); });
  };

  // geoarmy-account.js dibuja enlaces relativos a la raíz del sitio (p. ej. "mi-geoarmy.html").
  // Esta página vive en mundo-03/, así que se les antepone "../" sin tocar el archivo compartido.
  function fixAccountLinks() {
    var w = document.getElementById('geoAccountWidget');
    if (!w) return;
    w.querySelectorAll('a[href]').forEach(function (a) {
      var h = a.getAttribute('href');
      if (!h || /^([a-z][a-z0-9+.-]*:|\/|#|\.\.\/)/i.test(h)) return;
      a.setAttribute('href', '../' + h);
    });
  }
  var w = document.getElementById('geoAccountWidget');
  if (w) {
    fixAccountLinks();
    new MutationObserver(fixAccountLinks).observe(w, { childList: true, subtree: true });
  }
})();

/* Mundo 03 — Fortnite · Adaptador del GATEWAY (Fortnite Tracker) — ESQUELETO, DESACTIVADO por defecto.
   La interfaz nunca habla con el gateway: pide un Profile (ver fortnite-model.js) a este adaptador. Para conectar el gateway
   real solo hay que (1) definir window.GEOARMY_FORTNITE_GATEWAY = { enabled:true, baseUrl:'…' } y (2) ajustar ROUTES y
   mapGatewayResponse() de ESTE archivo si el gateway no devuelve ya la forma del contrato. No hay que tocar la interfaz.

   Contrato PROPUESTO para el gateway (no existía documentación previa; ajustar a la realidad):
     GET    {baseUrl}/profile           -> Profile
     POST   {baseUrl}/link   {epicName} -> Profile   (vincula y dispara la primera sincronización)
     DELETE {baseUrl}/link              -> Profile   (desvincula; devuelve link.state = 'none')
     POST   {baseUrl}/refresh           -> Profile   (fuerza sincronización)
     POST   {baseUrl}/verify            -> Profile   (opcional; si no existe, la interfaz oculta «Verificar»)
   La autenticación (sesión de GEO ARMY) la aporta cfg.getAuthHeaders(), si hace falta. Aquí no hay ninguna URL real. */
(function () {
  'use strict';
  var NS = (window.GeoArmyFortnite = window.GeoArmyFortnite || {});
  NS.adapters = NS.adapters || {};
  var cfg = window.GEOARMY_FORTNITE_GATEWAY || {};
  var ROUTES = { profile: '/profile', link: '/link', refresh: '/refresh', verify: '/verify' };

  function fail(code, message) { var e = new Error(message); e.code = code; return e; }

  /* Punto único de traducción: si el gateway devuelve otra forma, se adapta AQUÍ. */
  function mapGatewayResponse(raw) {
    var p = NS.normalizeProfile(raw);
    p.source = 'gateway';
    p.synthetic = false;
    return p;
  }

  function request(method, path, body) {
    if (!adapter.enabled) return Promise.reject(fail('NOT_CONFIGURED', 'El gateway de Fortnite no está configurado.'));
    var headers = { 'Accept': 'application/json' };
    if (body) headers['Content-Type'] = 'application/json';
    if (typeof cfg.getAuthHeaders === 'function') Object.assign(headers, cfg.getAuthHeaders());
    return fetch(String(cfg.baseUrl).replace(/\/$/, '') + path, {
      method: method, headers: headers, credentials: 'omit', body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      if (!r.ok) throw fail('HTTP_' + r.status, 'El servicio respondió con un error (' + r.status + ').');
      return r.json();
    }).then(mapGatewayResponse);
  }

  var adapter = {
    id: 'gateway',
    enabled: !!(cfg.enabled && cfg.baseUrl),
    getProfile: function () { return request('GET', ROUTES.profile); },
    link: function (epicName) { return request('POST', ROUTES.link, { epicName: epicName }); },
    unlink: function () { return request('DELETE', ROUTES.link); },
    refresh: function () { return request('POST', ROUTES.refresh); },
    verify: cfg.supportsVerify ? function () { return request('POST', ROUTES.verify); } : undefined
  };
  NS.adapters.gateway = adapter;
})();

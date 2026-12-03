/* Mundo 03 — Fortnite · Adaptador del GATEWAY (estadísticas de Fortnite-API.com) — ESQUELETO, DESACTIVADO por defecto.
   La interfaz nunca habla con el gateway: pide un Profile (ver fortnite-model.js) a este adaptador. Para conectar el gateway
   real solo hay que (1) definir window.GEOARMY_FORTNITE_GATEWAY = { enabled:true, baseUrl:'…' } y (2) ajustar ROUTES y
   mapGatewayResponse() de ESTE archivo si el gateway no devuelve ya la forma del contrato. No hay que tocar la interfaz.

   Contrato PROPUESTO para el gateway (no existía documentación previa; ajustar a la realidad):
     GET    {baseUrl}/profile           -> Profile
     POST   {baseUrl}/link   {epicName} -> Profile   (vincula y dispara la primera sincronización)
     DELETE {baseUrl}/link              -> Profile   (desvincula; devuelve link.state = 'none')
     POST   {baseUrl}/refresh           -> Profile   (fuerza sincronización)
     POST   {baseUrl}/verify            -> Profile   (opcional; si no existe, la interfaz oculta «Verificar»)
     GET    {baseUrl}/leaderboard         -> Leaderboard (ver js/fortnite-ranking.js)   [Ranking]
     POST   {baseUrl}/leaderboard/refresh -> Leaderboard (opcional)
     GET    {baseUrl}/history             -> History (ver js/fortnite-history.js)       [Historial]
     POST   {baseUrl}/history/refresh     -> History (opcional)
   Fortnite-API.com NO ofrece una clasificación global: solo estadísticas por cuenta (wins, kills, matches, kd, minutos…, por
   temporada actual o histórico). El Leaderboard lo compone el gateway reuniendo las estadísticas de las cuentas VERIFICADAS de
   GEO ARMY (la verificación es de GEO ARMY, no de Fortnite-API.com). La interfaz no cambia: solo recibe el Leaderboard normalizado.
   Fortnite-API.com solo entrega «season» (temporada en curso) y «lifetime». El HISTORIAL de temporadas CERRADAS no sale de esa API:
   lo guarda GEO ARMY (el gateway conserva la última instantánea de cada temporada al cerrarse y las instantáneas semanales de la
   temporada en curso). Un acumulado «lifetime» nunca se presenta como una temporada (el normalizador lo rechaza).
   La autenticación (sesión de GEO ARMY) la aporta cfg.getAuthHeaders(), si hace falta. Aquí no hay ninguna URL real. */
(function () {
  'use strict';
  var NS = (window.GeoArmyFortnite = window.GeoArmyFortnite || {});
  NS.adapters = NS.adapters || {};
  var cfg = window.GEOARMY_FORTNITE_GATEWAY || {};
  var ROUTES = { profile: '/profile', link: '/link', refresh: '/refresh', verify: '/verify', leaderboard: '/leaderboard', leaderboardRefresh: '/leaderboard/refresh', history: '/history', historyRefresh: '/history/refresh' };

  function fail(code, message) { var e = new Error(message); e.code = code; return e; }

  /* Punto único de traducción: si el gateway devuelve otra forma, se adapta AQUÍ. */
  function mapGatewayResponse(raw) {
    var p = NS.normalizeProfile(raw);
    p.source = 'gateway';
    p.synthetic = false;
    return p;
  }

  /* Punto único de traducción del RANKING: si el gateway devuelve otra forma, se adapta AQUÍ. */
  function mapLeaderboardResponse(raw) {
    var lb = NS.normalizeLeaderboard(raw);
    lb.source = 'gateway';
    lb.synthetic = false;
    return lb;
  }

  /* Punto único de traducción del HISTORIAL: si el gateway devuelve otra forma, se adapta AQUÍ. */
  function mapHistoryResponse(raw) {
    var h = NS.normalizeHistory(raw);
    h.source = 'gateway';
    h.synthetic = false;
    return h;
  }

  function request(method, path, body, mapper) {
    if (!adapter.enabled) return Promise.reject(fail('NOT_CONFIGURED', 'El gateway de Fortnite no está configurado.'));
    var headers = { 'Accept': 'application/json' };
    if (body) headers['Content-Type'] = 'application/json';
    if (typeof cfg.getAuthHeaders === 'function') Object.assign(headers, cfg.getAuthHeaders());
    return fetch(String(cfg.baseUrl).replace(/\/$/, '') + path, {
      method: method, headers: headers, credentials: 'omit', body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      if (!r.ok) throw fail('HTTP_' + r.status, 'El servicio respondió con un error (' + r.status + ').');
      return r.json();
    }).then(mapper || mapGatewayResponse);
  }

  var adapter = {
    id: 'gateway',
    enabled: !!(cfg.enabled && cfg.baseUrl),
    getProfile: function () { return request('GET', ROUTES.profile); },
    link: function (epicName) { return request('POST', ROUTES.link, { epicName: epicName }); },
    unlink: function () { return request('DELETE', ROUTES.link); },
    refresh: function () { return request('POST', ROUTES.refresh); },
    getLeaderboard: function () { return request('GET', ROUTES.leaderboard, null, mapLeaderboardResponse); },
    refreshLeaderboard: cfg.supportsLeaderboardRefresh ? function () { return request('POST', ROUTES.leaderboardRefresh, null, mapLeaderboardResponse); } : undefined,
    getHistory: function () { return request('GET', ROUTES.history, null, mapHistoryResponse); },
    refreshHistory: cfg.supportsHistoryRefresh ? function () { return request('POST', ROUTES.historyRefresh, null, mapHistoryResponse); } : undefined,
    verify: cfg.supportsVerify ? function () { return request('POST', ROUTES.verify); } : undefined
  };
  NS.adapters.gateway = adapter;
})();

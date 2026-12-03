/* @gaf-test-only — NO subir a producción (la herramienta prepare-for-production.py lo excluye).
   Mundo 03 — Fortnite · Adaptador de DATOS SINTÉTICOS (TEST). Ningún dato de aquí corresponde a una cuenta real ni se
   consulta ninguna API: todo se genera en el navegador y se guarda en localStorage (con el prefijo gaf-test: del entorno).
   Implementa la misma interfaz que el adaptador del gateway: getProfile / link / unlink / refresh / verify. */
(function () {
  'use strict';
  var NS = (window.GeoArmyFortnite = window.GeoArmyFortnite || {});
  NS.adapters = NS.adapters || {};
  var KEY = 'm3f:carrera:mock:v1';
  var DEFAULT_NAME = 'TEST_Geo';
  var H = 3600 * 1000;

  // group: agrupa el selector del simulador. «Cuenta» = estado del vínculo; «Acceso» = qué pasa con las estadísticas.
  var SCENARIOS = [
    { id: 'none', group: 'Cuenta', label: 'Sin cuenta vinculada' },
    { id: 'unverified', group: 'Cuenta', label: 'Cuenta sin verificar (estadísticas disponibles)' },
    { id: 'verified', group: 'Cuenta', label: 'Cuenta verificada (estadísticas disponibles)' },
    { id: 'private', group: 'Acceso', label: 'Estadísticas privadas' },
    { id: 'stale', group: 'Acceso', label: 'Datos desactualizados' },
    { id: 'error', group: 'Acceso', label: 'Error de API (con datos previos)' },
    { id: 'error_initial', group: 'Acceso', label: 'Error de API (sin datos)' },
    { id: 'syncing', group: 'Acceso', label: 'Sincronización en curso (con datos previos)' },
    { id: 'syncing_first', group: 'Acceso', label: 'Sincronización en curso (primera vez)' }
  ];
  // Escenarios cuyo vínculo base es «verificada» (el resto, «sin verificar»); verify() lo sube sin tocar el acceso.
  var BASE_VERIFIED = { verified: 1, stale: 1, error: 1, syncing: 1 };

  // mk(partidas, victorias, eliminaciones, minutos por partida): muertes = partidas − victorias; K/D y % se derivan, así todo cuadra.
  function mk(m, w, k, mpm) {
    var d = m - w;
    return { matches: m, wins: w, kills: k, deaths: d, kd: k / d, winRate: (w / m) * 100, minutesPlayed: Math.round(m * mpm) };
  }
  function sum(modes) {
    var o = { matches: 0, wins: 0, kills: 0, deaths: 0, minutesPlayed: 0 };
    Object.keys(modes).forEach(function (k) { Object.keys(o).forEach(function (f) { o[f] += modes[k][f]; }); });
    o.kd = o.kills / o.deaths; o.winRate = (o.wins / o.matches) * 100;
    return o;
  }
  function lifetime() {
    var modes = { solo: mk(1840, 96, 3910, 16), duo: mk(1260, 118, 2650, 18), trio: mk(420, 31, 910, 18), squad: mk(2310, 244, 4630, 17), ltm: mk(380, 52, 1120, 14) };
    return { label: 'Histórico completo (TEST)', overall: sum(modes), modes: modes };
  }
  function season() {
    var modes = { solo: mk(142, 9, 318, 16), duo: mk(96, 11, 221, 18), squad: mk(188, 21, 402, 17), ltm: mk(34, 6, 96, 14) }; // sin tríos: modalidad sin partidas
    return { label: 'Temporada actual (TEST)', overall: sum(modes), modes: modes };
  }

  function load() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }
  function save(db) { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { /* sin almacenamiento: queda en memoria */ } }

  var db = load();
  var fromUrl = new URLSearchParams(location.search).get('estado');
  if (fromUrl && SCENARIOS.some(function (s) { return s.id === fromUrl; })) { db.scenario = fromUrl; db.verified = false; db.refreshedAt = null; db.attemptAt = null; save(db); }
  if (!db.scenario) db.scenario = 'verified';
  function name() { return db.scenario === 'none' ? null : (db.epicName || DEFAULT_NAME); }

  function build() {
    var now = Date.now(), sc = db.scenario;
    var fresh = db.refreshedAt && now - db.refreshedAt < 6 * H ? db.refreshedAt : now - 3 * H; // «hace 3 h» salvo que se haya refrescado
    var linkState = sc === 'none' ? 'none' : (BASE_VERIFIED[sc] || db.verified ? 'verified' : 'unverified');
    var p = {
      schema: 1, source: 'mock', synthetic: true,
      link: { state: linkState, epicName: name() },
      privacy: sc === 'none' ? null : { stats: sc === 'private' ? 'private' : 'public' },
      sync: { status: 'ok', lastUpdated: new Date(fresh).toISOString(), lastAttempt: new Date(fresh).toISOString() },
      battlePass: { level: 47, progress: 62 },
      scopes: { season: season(), lifetime: lifetime() }
    };
    var noData = function () { p.battlePass = null; p.scopes = { season: null, lifetime: null }; };
    var attempt = function (msAgo) { return new Date(db.attemptAt && now - db.attemptAt < 6 * H ? db.attemptAt : now - msAgo).toISOString(); };
    if (sc === 'none') { p.sync = { status: 'idle', lastUpdated: null, lastAttempt: null }; noData(); }
    // En curso: el intento es «ahora»; la última correcta se conserva si la hubo.
    if (sc === 'syncing') { p.sync = { status: 'syncing', lastUpdated: new Date(now - 3 * H).toISOString(), lastAttempt: new Date(now).toISOString() }; }
    if (sc === 'syncing_first') { p.sync = { status: 'syncing', lastUpdated: null, lastAttempt: new Date(now).toISOString() }; noData(); }
    // Privadas: la API respondió (hay intento) pero NO se obtuvieron estadísticas, así que no hay sincronización correcta.
    if (sc === 'private') { p.sync = { status: 'ok', lastUpdated: null, lastAttempt: attempt(2 * H) }; noData(); }
    if (sc === 'stale') { p.sync = { status: 'stale', lastUpdated: new Date(now - 9 * 24 * H).toISOString(), lastAttempt: attempt(9 * 24 * H) }; }
    // Error con datos: la última correcta fue hace 26 h; el último intento (fallido) es posterior.
    if (sc === 'error') { p.sync = { status: 'error', lastUpdated: new Date(now - 26 * H).toISOString(), lastAttempt: attempt(0.2 * H), error: { code: 'GATEWAY_TIMEOUT', message: 'El servicio de estadísticas no respondió a tiempo (simulado).' } }; }
    if (sc === 'error_initial') { p.sync = { status: 'error', lastUpdated: null, lastAttempt: attempt(0.2 * H), error: { code: 'GATEWAY_UNAVAILABLE', message: 'No se pudo completar la primera sincronización (simulado).' } }; noData(); }
    return NS.normalizeProfile(p);
  }
  function wait(ms, fn) { return new Promise(function (res) { setTimeout(function () { res(fn()); }, ms); }); }

  var mock = {
    id: 'mock', enabled: true, scenarios: SCENARIOS,
    getScenario: function () { return db.scenario; },
    setScenario: function (id) {
      if (!SCENARIOS.some(function (s) { return s.id === id; })) return;
      db.scenario = id; db.refreshedAt = null; db.attemptAt = null; db.verified = false; save(db);
    },
    reset: function () { db = { scenario: 'verified' }; save(db); },
    getProfile: function () { return wait(350, build); },
    link: function (epicName) {
      return wait(700, function () { db.epicName = epicName; db.scenario = 'unverified'; db.verified = false; db.refreshedAt = Date.now(); db.attemptAt = Date.now(); save(db); return build(); });
    },
    unlink: function () {
      return wait(400, function () { db.scenario = 'none'; db.epicName = null; db.verified = false; db.refreshedAt = null; db.attemptAt = null; save(db); return build(); });
    },
    refresh: function () {
      return wait(1100, function () {
        // desactualizada / en curso -> se completa; privadas y errores siguen igual (para poder ver ese estado) pero registran el intento
        if (db.scenario === 'stale') db.scenario = 'verified';
        if (db.scenario === 'syncing') db.scenario = 'verified';
        if (db.scenario === 'syncing_first') db.scenario = 'unverified';
        db.attemptAt = Date.now();
        if (db.scenario !== 'error' && db.scenario !== 'error_initial' && db.scenario !== 'private') db.refreshedAt = Date.now();
        save(db); return build();
      });
    },
    // Verificación SIMULADA: solo cambia el vínculo; no altera el acceso a las estadísticas (privadas/errores se mantienen).
    verify: function () {
      return wait(900, function () { if (db.scenario !== 'none') db.verified = true; save(db); return build(); });
    }
  };
  NS.adapters.mock = mock;
})();

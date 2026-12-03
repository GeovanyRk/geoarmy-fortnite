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

  var SCENARIOS = [
    { id: 'verified', label: 'Verificada' },
    { id: 'unverified', label: 'Vinculada sin verificar' },
    { id: 'none', label: 'No vinculada' },
    { id: 'syncing_first', label: 'Primera sincronización' },
    { id: 'private', label: 'Estadísticas privadas' },
    { id: 'stale', label: 'Datos desactualizados' },
    { id: 'error', label: 'Error de sincronización (con datos)' },
    { id: 'error_initial', label: 'Error de sincronización (sin datos)' }
  ];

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
  if (fromUrl && SCENARIOS.some(function (s) { return s.id === fromUrl; })) { db.scenario = fromUrl; save(db); }
  if (!db.scenario) db.scenario = 'verified';
  function name() { return db.scenario === 'none' ? null : (db.epicName || DEFAULT_NAME); }

  function build() {
    var now = Date.now(), sc = db.scenario;
    var fresh = db.refreshedAt && now - db.refreshedAt < 6 * H ? db.refreshedAt : now - 3 * H; // «hace 3 h» salvo que se haya refrescado
    var p = {
      schema: 1, source: 'mock', synthetic: true,
      link: { state: sc === 'none' ? 'none' : (sc === 'unverified' || sc === 'private' || sc === 'syncing_first' || sc === 'error_initial' ? 'unverified' : 'verified'), epicName: name() },
      privacy: sc === 'none' ? null : { stats: sc === 'private' ? 'private' : 'public' },
      sync: { status: 'ok', lastUpdated: new Date(fresh).toISOString() },
      battlePass: { level: 47, progress: 62 },
      scopes: { season: season(), lifetime: lifetime() }
    };
    if (sc === 'none') { p.sync = { status: 'idle', lastUpdated: null }; p.battlePass = null; p.scopes = { season: null, lifetime: null }; }
    if (sc === 'syncing_first') { p.sync = { status: 'syncing', lastUpdated: null }; p.battlePass = null; p.scopes = { season: null, lifetime: null }; }
    if (sc === 'private') { p.sync.lastUpdated = new Date(now - 2 * H).toISOString(); p.battlePass = null; p.scopes = { season: null, lifetime: null }; }
    if (sc === 'stale') { p.sync = { status: 'stale', lastUpdated: new Date(now - 9 * 24 * H).toISOString() }; }
    if (sc === 'error') { p.sync = { status: 'error', lastUpdated: new Date(now - 26 * H).toISOString(), error: { code: 'GATEWAY_TIMEOUT', message: 'El servicio de estadísticas no respondió a tiempo (simulado).' } }; }
    if (sc === 'error_initial') { p.sync = { status: 'error', lastUpdated: null, error: { code: 'GATEWAY_UNAVAILABLE', message: 'No se pudo completar la primera sincronización (simulado).' } }; p.battlePass = null; p.scopes = { season: null, lifetime: null }; }
    return NS.normalizeProfile(p);
  }
  function wait(ms, fn) { return new Promise(function (res) { setTimeout(function () { res(fn()); }, ms); }); }

  var mock = {
    id: 'mock', enabled: true, scenarios: SCENARIOS,
    getScenario: function () { return db.scenario; },
    setScenario: function (id) {
      if (!SCENARIOS.some(function (s) { return s.id === id; })) return;
      db.scenario = id; db.refreshedAt = null; save(db);
    },
    reset: function () { db = { scenario: 'verified' }; save(db); },
    getProfile: function () { return wait(350, build); },
    link: function (epicName) {
      return wait(700, function () { db.epicName = epicName; db.scenario = 'unverified'; db.refreshedAt = Date.now(); save(db); return build(); });
    },
    unlink: function () {
      return wait(400, function () { db.scenario = 'none'; db.epicName = null; db.refreshedAt = null; save(db); return build(); });
    },
    refresh: function () {
      return wait(1100, function () {
        // desactualizada / primera sincronización / correcta -> se actualiza; con error sigue fallando (para poder ver ese estado)
        if (db.scenario === 'stale') db.scenario = 'verified';
        if (db.scenario === 'syncing_first') db.scenario = 'unverified';
        if (db.scenario !== 'error' && db.scenario !== 'error_initial') db.refreshedAt = Date.now();
        save(db); return build();
      });
    },
    verify: function () {
      return wait(900, function () { if (db.scenario !== 'none') db.scenario = 'verified'; save(db); return build(); });
    }
  };
  NS.adapters.mock = mock;
})();

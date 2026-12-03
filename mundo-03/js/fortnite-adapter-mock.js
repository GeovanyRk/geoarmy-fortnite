/* @gaf-test-only — NO subir a producción (la herramienta prepare-for-production.py lo excluye).
   Mundo 03 — Fortnite · Adaptador de DATOS SINTÉTICOS (TEST). Ningún dato de aquí corresponde a una cuenta real ni se
   consulta ninguna API: todo se genera en el navegador y se guarda en localStorage (con el prefijo gaf-test: del entorno).
   Implementa la misma interfaz que el adaptador del gateway: getProfile / link / unlink / refresh / verify y, para el Ranking,
   getLeaderboard / refreshLeaderboard. La cuenta «yo» del ranking sale del MISMO perfil que Mi carrera (una sola fuente de estadísticas). */
(function () {
  'use strict';
  var NS = (window.GeoArmyFortnite = window.GeoArmyFortnite || {});
  NS.adapters = NS.adapters || {};
  var KEY = 'm3f:carrera:mock:v1';
  var DEFAULT_NAME = 'TEST_Geo';
  var H = 3600 * 1000;

  // Escenarios del conjunto del Ranking (independientes de los de «Mi carrera», que describen la cuenta propia).
  var BOARD_SCENARIOS = [
    { id: 'ok', label: 'Clasificación disponible' },
    { id: 'loading', label: 'Cargando clasificación' },
    { id: 'empty', label: 'Ranking vacío (nadie verificado)' },
    { id: 'error', label: 'Error de API (sin datos)' },
    { id: 'error_cached', label: 'Error de API (con datos previos)' },
    { id: 'stale', label: 'Datos desactualizados' }
  ];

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
  function played() { var p = db.played || {}; return { m: p.m || 0, w: p.w || 0, k: p.k || 0 }; } // partidas simuladas desde el simulador del Ranking
  function lifetime() {
    var pl = played();
    var modes = { solo: mk(1840, 96, 3910, 16), duo: mk(1260, 118, 2650, 18), trio: mk(420, 31, 910, 18), squad: mk(2310 + pl.m, 244 + pl.w, 4630 + pl.k, 17), ltm: mk(380, 52, 1120, 14) };
    return { label: 'Histórico completo (TEST)', overall: sum(modes), modes: modes };
  }
  function season() {
    var pl = played();
    var modes = { solo: mk(142, 9, 318, 16), duo: mk(96, 11, 221, 18), squad: mk(188 + pl.m, 21 + pl.w, 402 + pl.k, 17), ltm: mk(34, 6, 96, 14) }; // sin tríos: modalidad sin partidas
    return { label: 'Temporada actual (TEST)', overall: sum(modes), modes: modes };
  }

  function load() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }
  function save(db) { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { /* sin almacenamiento: queda en memoria */ } }

  var db = load();
  var fromUrl = new URLSearchParams(location.search).get('estado');
  if (fromUrl && SCENARIOS.some(function (s) { return s.id === fromUrl; })) { db.scenario = fromUrl; db.verified = false; db.refreshedAt = null; db.attemptAt = null; save(db); }
  var boardFromUrl = new URLSearchParams(location.search).get('ranking');
  if (boardFromUrl && BOARD_SCENARIOS.some(function (b) { return b.id === boardFromUrl; })) { db.board = boardFromUrl; db.boardRefreshedAt = null; save(db); }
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
  function wait(ms, fn) { return new Promise(function (res, rej) { setTimeout(function () { try { res(fn()); } catch (e) { rej(e); } }, ms); }); }

  /* ===== Clasificación sintética (TEST): 60 jugadores ficticios + la cuenta propia =====
     Todo es determinista (PRNG con semilla fija): mismos jugadores en cada carga. Los nombres llevan el prefijo TEST_.
     Hay casos construidos a propósito: empates en cada categoría, ceros válidos, cuentas privadas (sin datos), sin datos de
     temporada, por debajo del mínimo de K/D y cuentas sin verificar (que quedan fuera del ranking aunque tengan buenas cifras). */
  function prng(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  // [nombre, verificado, temporada[partidas, victorias, eliminaciones, min/partida] | null, histórico | null]
  var SPECIAL = [
    ['Cobra', 1, [120, 14, 260, 16], [1500, 150, 3100, 16]], ['Halcón', 1, [150, 14, 310, 17], [1700, 160, 3300, 17]], ['Lince', 1, [150, 14, 310, 17], [1700, 160, 3300, 17]], // empate total en victorias
    ['Mirlo', 1, [60, 0, 90, 15], [400, 6, 520, 15]], ['Yeti', 1, [28, 0, 40, 12], [90, 1, 110, 12]],                                                      // CERO victorias (válido)
    ['Ónix', 1, null, null], ['Bruma', 1, null, null],                                                                                                   // cuentas privadas: sin datos
    ['Hidra', 1, null, [900, 60, 1700, 16]],                                                                                                             // sin datos de temporada, sí históricos
    ['Faro', 1, [12, 3, 30, 14], [300, 20, 600, 14]], ['Eco', 1, [20, 2, 25, 13], [250, 15, 480, 13]],                                                   // por debajo del mínimo de K/D (25)
    ['Gema', 0, [300, 60, 900, 16], [3000, 500, 7000, 16]], ['Pirata', 0, [200, 30, 500, 15], [2500, 300, 5000, 15]], ['Corsario', 0, [90, 9, 180, 15], [700, 60, 1300, 15]],
    ['Quasar', 0, [150, 20, 360, 15], [1500, 160, 3000, 15]], ['Wasabi', 0, [60, 4, 100, 14], [500, 30, 800, 14]], ['Kiwi', 0, [40, 3, 70, 14], [300, 20, 520, 14]], ['Magma', 0, null, [800, 70, 1500, 15]], // SIN verificar: excluidos
    ['Delta', 1, [130, 18, 300, 16], [1900, 200, 4000, 16]], ['Iris', 1, [130, 9, 220, 16], [1900, 140, 3300, 16]],                                      // empate en partidas
    ['Tigre', 1, [100, 10, 225, 15], [1000, 90, 2300, 15]], ['Puma', 1, [200, 20, 450, 15], [2000, 180, 4600, 15]],                                      // empate en K/D (2,50)
    ['Ñandú', 1, [75, 8, 140, 15], [600, 55, 1000, 15]],                                                                                                // acentos/ñ en el orden por nombre
    ['Zafiro', 1, [100, 11, 230, 16], [1000, 100, 2000, 16]], ['Rubí', 1, [160, 12, 300, 10], [1600, 120, 3000, 10]],                                   // empate en tiempo jugado (1600 min)
    ['Jade', 1, [110, 12, 400, 14], [1200, 110, 2600, 14]], ['Atlas', 1, [140, 15, 400, 14], [1400, 130, 2800, 14]]                                      // empate en eliminaciones
  ];
  var GENERATED = ['Aurora', 'Kraken', 'Nova', 'Lobo', 'Fénix', 'Cóndor', 'Pixel', 'Rayo', 'Zorro', 'Titán', 'Nébula', 'Halo', 'Vortex', 'Jaguar', 'Ámbar', 'Trueno', 'Sombra', 'Dragón',
    'Cometa', 'Tormenta', 'Corvus', 'Brasa', 'Alba', 'Cenit', 'Gárgola', 'Mamba', 'Neón', 'Orca', 'Quimera', 'Umbra', 'Viento', 'Xenón', 'Ébano', 'Lava'];
  var _players = null;
  function basePlayers() {
    if (_players) return _players;
    var rnd = prng(20261202), list = [];
    SPECIAL.forEach(function (sp) { list.push({ name: sp[0], verified: !!sp[1], s: sp[2], l: sp[3], skill: 0.3 + rnd() * 0.4 }); });
    GENERATED.forEach(function (nm) {
      var skill = rnd(), wr = 0.02 + skill * 0.15, kd = 0.8 + skill * 2.3, mpm = 12 + Math.floor(rnd() * 8);
      var ml = 120 + Math.floor(Math.pow(rnd(), 1.6) * 3600), wl = Math.round(ml * wr), kl = Math.round((ml - wl) * kd);
      var s = null;
      if (rnd() > 0.1) { var ms = 8 + Math.floor(rnd() * 330), ws = Math.round(ms * wr * (0.7 + rnd() * 0.6)); s = [ms, ws, Math.round((ms - ws) * kd * (0.85 + rnd() * 0.3)), mpm]; }
      list.push({ name: nm, verified: rnd() > 0.04, s: s, l: [ml, wl, kl, mpm], skill: skill });
    });
    list.forEach(function (p, i) { p.id = 'tp' + (i < 9 ? '0' : '') + (i + 1); });
    _players = list; return list;
  }
  // Partidas «jugadas» por los demás en cada ronda simulada: determinista por (ronda, jugador), se acumula sin tocar a quien no tiene datos.
  function withRounds(params, p, idx, rounds) {
    if (!params || !rounds) return params;
    var out = params.slice();
    for (var r = 1; r <= rounds; r++) {
      var g = prng(r * 977 + idx * 131);
      if (g() < 0.5) continue;
      var dm = 1 + Math.floor(g() * 18), dw = 0;
      for (var i = 0; i < dm; i++) if (g() < 0.03 + p.skill * 0.22) dw++;
      out[0] += dm; out[1] += dw; out[2] += Math.round((dm - dw) * (0.6 + p.skill * 2.2 * (0.6 + g() * 0.8)));
    }
    return out;
  }
  function scopeOf(params, label) { return params ? { label: label, overall: mk(params[0], params[1], params[2], params[3]), modes: {} } : null; }

  function buildLeaderboard() {
    var now = Date.now(), b = db.board || 'ok', rounds = db.round || 0;
    var players = basePlayers().map(function (p, i) {
      return { id: p.id, name: 'TEST_' + p.name, verified: p.verified,
        scopes: { season: scopeOf(withRounds(p.s, p, i, rounds), 'Temporada actual (TEST)'), lifetime: scopeOf(withRounds(p.l, p, i, rounds), 'Histórico (TEST)') } };
    });
    var selfId = null;
    if (b === 'empty') players = players.filter(function (p) { return !p.verified; });   // nadie verificado: solo cuentas excluidas
    else {
      var me = build();                                                                 // MISMA fuente que Mi carrera
      if (me.link.state !== 'none') {
        selfId = 'me';
        players.push({ id: 'me', name: me.link.epicName, verified: me.link.state === 'verified', scopes: { season: me.scopes.season, lifetime: me.scopes.lifetime } });
      }
    }
    var fresh = db.boardRefreshedAt && now - db.boardRefreshedAt < 6 * H ? db.boardRefreshedAt : now - 35 * 60 * 1000;
    var sync = { status: 'ok', lastUpdated: new Date(fresh).toISOString(), lastAttempt: new Date(fresh).toISOString() };
    if (b === 'stale') sync = { status: 'stale', lastUpdated: new Date(now - 5 * 24 * H).toISOString(), lastAttempt: new Date(now - 5 * 24 * H).toISOString() };
    if (b === 'error_cached') sync = { status: 'error', lastUpdated: new Date(now - 26 * H).toISOString(), lastAttempt: new Date(now - 12 * 60 * 1000).toISOString(),
      error: { code: 'GATEWAY_TIMEOUT', message: 'El servicio de estadísticas no respondió a tiempo (simulado).' } };
    return NS.normalizeLeaderboard({ source: 'mock', synthetic: true, seasons: [{ id: 'season', label: 'Temporada actual' }, { id: 'lifetime', label: 'Histórico' }],
      selfId: selfId, sync: sync, players: players });
  }
  function boardRequest(refresh) {
    var b = db.board || 'ok';
    if (b === 'loading') return new Promise(function () { /* no responde nunca: estado de carga */ });
    if (b === 'error') return wait(refresh ? 900 : 450, function () { var e = new Error('El servicio de estadísticas no respondió a tiempo (simulado).'); e.code = 'GATEWAY_TIMEOUT'; throw e; });
    return wait(refresh ? 900 : 450, function () {
      if (refresh) { if (b === 'stale') db.board = 'ok'; if (db.board !== 'error_cached') db.boardRefreshedAt = Date.now(); save(db); }
      return buildLeaderboard();
    });
  }

  var mock = {
    id: 'mock', enabled: true, scenarios: SCENARIOS,
    // ---- Ranking: misma fuente de estadísticas, otra vista ----
    boardScenarios: BOARD_SCENARIOS,
    getBoardScenario: function () { return db.board || 'ok'; },
    setBoardScenario: function (id) { if (BOARD_SCENARIOS.some(function (b) { return b.id === id; })) { db.board = id; db.boardRefreshedAt = null; save(db); } },
    getLeaderboard: function () { return boardRequest(false); },
    refreshLeaderboard: function () { return boardRequest(true); },
    simulateRound: function () { db.round = (db.round || 0) + 1; save(db); },                    // los demás jugadores juegan partidas
    simulatePlay: function (n) {                                                                  // «yo» juego n partidas (cambia Mi carrera Y el ranking)
      var p = db.played || { m: 0, w: 0, k: 0 }, g = prng(5000 + p.m);
      for (var i = 0; i < n; i++) { p.m++; if (g() < 0.35) p.w++; p.k += Math.round(g() * 5); }
      db.played = p; save(db);
    },
    resetBoard: function () { db.board = 'ok'; db.round = 0; db.played = null; db.boardRefreshedAt = null; save(db); },
    getRound: function () { return db.round || 0; },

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

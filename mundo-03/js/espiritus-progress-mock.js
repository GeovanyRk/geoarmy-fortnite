/* @gaf-test-only — NO subir a producción. Adaptador SIMULADO del progreso de Espíritus con USUARIOS SINTÉTICOS (TEST_Ana, TEST_Beto, TEST_Cira).
   Imita el comportamiento del servidor propuesto (sql/espiritus-progreso/001_espiritus_progreso.sql): filas por usuario/temporada/espíritu/
   variante, revisión por fila (rev), conflictos entre dispositivos, reintentos idempotentes, dominado ⇒ conseguido, validación de ids,
   límites, y NUNCA borra filas. El «servidor» es un localStorage del navegador (en TEST, env.js lo aísla con el prefijo «gaf-test:»);
   dos pestañas del mismo navegador actúan como dos dispositivos del mismo usuario. No hay red, ni Supabase, ni datos reales. */
(function () {
  'use strict';
  var NS = (window.GeoArmyEspiritusProgress = window.GeoArmyEspiritusProgress || {});
  NS.adapters = NS.adapters || {};
  var fail = NS.fail || function (code, m) { var e = new Error(m || code); e.code = code; return e; };

  var SERVER_KEY = 'm3f:espiritus:mock-server', SESSION_KEY = 'm3f:espiritus:mock-session', FAULT_KEY = 'm3f:espiritus:mock-fault';
  var USERS = [{ id: 'u-test-ana', label: 'TEST_Ana' }, { id: 'u-test-beto', label: 'TEST_Beto' }, { id: 'u-test-cira', label: 'TEST_Cira' }];
  var ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/, DEV_RE = /^[A-Za-z0-9_-]{1,64}$/;
  var MAX_CHANGES = 500, MAX_ROWS = 5000, LATENCY = 140;
  var listeners = { session: [], remote: [] };

  function ls(op, k, v) { try { return op === 'get' ? window.localStorage.getItem(k) : op === 'set' ? window.localStorage.setItem(k, v) : window.localStorage.removeItem(k); } catch (e) { return null; } }
  function readServer() { try { var d = JSON.parse(ls('get', SERVER_KEY)); if (d && d.users && typeof d.users === 'object') return d; } catch (e) { /* vacío */ } return { v: 1, users: {}, log: [] }; }
  function writeServer(d) { if (d.log.length > 300) d.log = d.log.slice(-300); ls('set', SERVER_KEY, JSON.stringify(d)); }
  function userOf(id) { return USERS.filter(function (u) { return u.id === id; })[0] || null; }
  function sessionNow() { var u = userOf(ls('get', SESSION_KEY)); return u ? { state: 'signed-in', userId: u.id, label: u.label } : { state: 'signed-out' }; }
  function fault() { try { return JSON.parse(ls('get', FAULT_KEY)) || { mode: 'none' }; } catch (e) { return { mode: 'none' }; } }
  function later(fn) { return new Promise(function (res, rej) { setTimeout(function () { try { res(fn()); } catch (e) { rej(e); } }, fault().mode === 'slow' ? 1800 : LATENCY); }); }
  function key(r) { return r.season + '|' + r.spirit + '|' + r.variant; }
  function pub(r) { return { season: r.season, spirit: r.spirit, variant: r.variant, owned: r.owned, mastered: r.mastered, wished: r.wished === true, rev: r.rev, updated_at: r.updated_at }; }
  function guard() {                                   // fallos inyectados desde el simulador + sesión obligatoria
    var f = fault().mode;
    if (f === 'offline') throw fail('network', 'sin conexión (simulada)');
    if (f === 'server') throw fail('server', 'error del servidor (simulado)');
    var s = sessionNow(); if (s.state !== 'signed-in') throw fail('auth', 'not_authenticated');
    if (f === 'expired') { ls('remove', SESSION_KEY); emitSession(); throw fail('auth', 'sesión caducada (simulada)'); }
    return s;
  }
  function emitSession() { var s = sessionNow(); listeners.session.slice().forEach(function (cb) { try { cb(s); } catch (e) { /* aislado */ } }); }
  function emitRemote() { listeners.remote.slice().forEach(function (cb) { try { cb(); } catch (e) { /* aislado */ } }); }
  window.addEventListener('storage', function (ev) {      // otra pestaña = otro dispositivo
    if (!ev.key) return;
    if (ev.key.indexOf(SESSION_KEY) >= 0) emitSession();
    if (ev.key.indexOf(SERVER_KEY) >= 0) emitRemote();
  });

  var mock = {
    name: 'mock', synthetic: true, features: { wishlist: true, members: true }, users: USERS,
    session: function () { return later(function () { var f = fault().mode; if (f === 'offline') throw fail('network', 'sin conexión (simulada)'); return sessionNow(); }); },
    onSession: function (cb) { listeners.session.push(cb); return function () { listeners.session = listeners.session.filter(function (x) { return x !== cb; }); }; },
    onRemote: function (cb) { listeners.remote.push(cb); return function () { listeners.remote = listeners.remote.filter(function (x) { return x !== cb; }); }; },

    load: function () {
      return later(function () {
        var s = guard(), d = readServer(), rows = (d.users[s.userId] && d.users[s.userId].rows) || {};
        return { rows: Object.keys(rows).sort().map(function (k) { return pub(rows[k]); }), serverTime: new Date().toISOString() };
      });
    },

    save: function (changes, device, expectedUser) {
      return later(function () {
        var s = guard();
        if (expectedUser != null && s.userId !== expectedUser) throw fail('auth', 'session_changed');   // como el servidor: la cuenta esperada es una precondición
        if (device != null && !DEV_RE.test(device)) throw fail('invalid', 'invalid_device');
        if (!Array.isArray(changes)) throw fail('invalid', 'invalid_changes');
        if (changes.length > MAX_CHANGES) throw fail('invalid', 'too_many_changes');
        if (fault().mode === 'limit') throw fail('limit', 'collection_limit');
        var d = readServer(), u = (d.users[s.userId] = d.users[s.userId] || { rows: {} }), rows = u.rows;
        var applied = [], conflicts = [], newRows = 0, now = new Date().toISOString();
        var list = changes.slice().sort(function (a, b) { return key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0; });
        list.forEach(function (c) {
          if (!c || typeof c !== 'object' || typeof c.season !== 'string' || typeof c.spirit !== 'string' || typeof c.variant !== 'string' ||
              typeof c.owned !== 'boolean' || typeof c.mastered !== 'boolean' || (('wished' in c) && typeof c.wished !== 'boolean') || typeof c.base_rev !== 'number' || !isFinite(c.base_rev) || Math.floor(c.base_rev) !== c.base_rev || c.base_rev < 0) throw fail('invalid', 'invalid_change');
          if (!ID_RE.test(c.season) || !ID_RE.test(c.spirit) || !ID_RE.test(c.variant)) throw fail('invalid', 'invalid_id');
        });
        var existing = Object.keys(rows).length;
        list.forEach(function (c) {
          var k = key(c), r = rows[k], owned = c.owned || c.mastered, mastered = c.mastered;
          var wish = function (base) { return (('wished' in c) ? c.wished : base) && !owned; };   // lo conseguido nunca está en deseos; sin «wished» se conserva el del servidor
          if (!r) {
            if (c.base_rev !== 0) { conflicts.push({ season: c.season, spirit: c.spirit, variant: c.variant, owned: false, mastered: false, wished: false, rev: 0, updated_at: null }); return; }
            if (existing + newRows >= MAX_ROWS) throw fail('limit', 'collection_limit');
            rows[k] = { season: c.season, spirit: c.spirit, variant: c.variant, owned: owned, mastered: mastered, wished: wish(false), rev: 1, updated_at: now, device: device || null };
            newRows++; d.log.push({ u: s.userId, k: k, o: null, n: [owned, mastered, wish(false)], at: now, dev: device || null }); applied.push(pub(rows[k]));
          } else if (r.owned === owned && r.mastered === mastered && (r.wished === true) === wish(r.wished === true)) {
            applied.push(pub(r));                               // reintento idempotente / mismo cambio desde otro dispositivo
          } else if (r.rev === c.base_rev) {
            d.log.push({ u: s.userId, k: k, o: [r.owned, r.mastered, r.wished === true], n: [owned, mastered, wish(r.wished === true)], at: now, dev: device || null });
            r.wished = wish(r.wished === true); r.owned = owned; r.mastered = mastered; r.rev += 1; r.updated_at = now; r.device = device || null; applied.push(pub(r));
          } else conflicts.push(pub(r));
        });
        writeServer(d); emitRemote();
        return { applied: applied, conflicts: conflicts, serverTime: now };
      });
    },

    /* ---- Consulta voluntaria de listas de deseos (imita la migración 005) ---- */
    sharingGet: function () { return later(function () { var s = guard(), d = readServer(); return { enabled: !!(d.sharing && d.sharing[s.userId] === true) }; }); },
    sharingSet: function (enabled, expectedUser) {
      return later(function () {
        var s = guard(); if (expectedUser != null && s.userId !== expectedUser) throw fail('auth', 'session_changed');
        if (typeof enabled !== 'boolean') throw fail('invalid', 'invalid_request');
        var d = readServer(); d.sharing = d.sharing || {}; d.sharing[s.userId] = enabled; writeServer(d); emitRemote(); return { enabled: enabled };
      });
    },
    membersList: function () {
      return later(function () {
        var s = guard(), d = readServer(), out = [];
        USERS.forEach(function (u) {
          if (u.id === s.userId || !(d.sharing && d.sharing[u.id] === true)) return;
          var rows = (d.users[u.id] && d.users[u.id].rows) || {}, n = Object.keys(rows).filter(function (k) { return rows[k].wished === true && !rows[k].owned; }).length;
          if (n) out.push({ id: u.id, name: u.label, avatar: null, wished: n });
        });
        return { members: out.sort(function (a, b) { return a.name < b.name ? -1 : 1; }) };
      });
    },
    memberGet: function (memberId) {
      return later(function () {
        var s = guard(), d = readServer(), u = userOf(memberId);
        var rows = u && memberId !== s.userId && d.sharing && d.sharing[memberId] === true && d.users[memberId] ? d.users[memberId].rows : null;
        var list = rows ? Object.keys(rows).filter(function (k) { return rows[k].wished === true && !rows[k].owned; }).sort().map(function (k) { return { season: rows[k].season, spirit: rows[k].spirit, variant: rows[k].variant }; }) : [];
        if (!list.length) throw fail('unavailable', 'not_available');
        return { member: { id: u.id, name: u.label, avatar: null }, rows: list };
      });
    },

    /* ---- Controles de la maqueta (solo TEST) ---- */
    setSession: function (userId) { if (userId && userOf(userId)) ls('set', SESSION_KEY, userId); else ls('remove', SESSION_KEY); emitSession(); },
    getFault: function () { return fault().mode; },
    setFault: function (mode) { if (mode && mode !== 'none') ls('set', FAULT_KEY, JSON.stringify({ mode: mode })); else ls('remove', FAULT_KEY); },
    resetServer: function () { ls('remove', SERVER_KEY); emitRemote(); },
    /* Solo para pruebas: lo que hay «en el servidor» de un usuario (la interfaz nunca lo usa). */
    peek: function (userId) { var d = readServer(); return d.users[userId] ? Object.keys(d.users[userId].rows).map(function (k) { return pub(d.users[userId].rows[k]); }) : []; }
  };
  NS.adapters.mock = mock;

  /* Acceso por URL para revisión: ?usuario=TEST_Ana inicia sesión con ese usuario sintético; ?usuario=ninguno la cierra. */
  try {
    var q = new URLSearchParams(location.search).get('usuario');
    if (q) { var u = USERS.filter(function (x) { return x.label.toLowerCase() === q.toLowerCase(); })[0]; ls(u ? 'set' : 'remove', SESSION_KEY, u ? u.id : ''); if (!u) ls('remove', SESSION_KEY); }
  } catch (e) { /* sin URLSearchParams */ }
})();

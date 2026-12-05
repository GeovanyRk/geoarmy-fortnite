/* Mundo 03 — Fortnite · Adaptador de PROGRESO de Espíritus (guardado permanente por cuenta de GEO ARMY). Apto para producción.
   La interfaz (espiritus.js) nunca habla con Supabase: pide el progreso a un ADAPTADOR con este contrato:

     adapter.session()            -> Promise<{state:'signed-in'|'signed-out', userId?, label?}>
     adapter.onSession(cb)        -> unsubscribe()   cb(session) cuando se inicia/cierra sesión (también desde otra pestaña)
     adapter.features             -> { wishlist: boolean }   (lista de deseos: solo si el servidor tiene aplicada la migración 004)
     adapter.load()               -> Promise<{rows:[{season,spirit,variant,owned,mastered,wished,rev,updated_at}], serverTime}>
     adapter.save(changes, device, expectedUser)-> Promise<{applied:[row], conflicts:[row], serverTime}>
                                     changes = [{season,spirit,variant,owned,mastered,wished?,base_rev}]
     adapter.onRemote(cb)         -> unsubscribe()   (opcional) cb() cuando OTRO dispositivo/pestaña guardó
   Los errores son Error con `code`: 'auth' (sin sesión / sesión caducada) · 'network' · 'rate' · 'limit' · 'invalid' · 'server'.
   `save` puede lanzar un error con `partial = {applied, conflicts}` si ya se aplicó una parte (guardado en lotes).

   Este archivo implementa el adaptador SUPABASE (RPC spirit_collection_get / spirit_collection_save, ver
   sql/espiritus-progreso/001_espiritus_progreso.sql). Está DESACTIVADO por defecto: se activa solo con
     window.GEOARMY_ESPIRITUS_PROGRESS = { enabled: true }
   en js/geoarmy-config.js (y, SOLO si además se aplicó la migración 004: { enabled: true, wishlist: true }), y SOLO después de que el propietario apruebe y aplique la migración. El cliente de Supabase y la sesión son los
   de la cuenta de GEO ARMY (window.GeoArmyAccount.client): este módulo no crea clientes ni guarda credenciales. El usuario y la sesión esperados solo actúan como precondiciones. El servidor usa la identidad del JWT. */
(function () {
  'use strict';
  var NS = (window.GeoArmyEspiritusProgress = window.GeoArmyEspiritusProgress || {});
  NS.adapters = NS.adapters || {};
  var cfg = window.GEOARMY_ESPIRITUS_PROGRESS || {};
  var BATCH = 200;          // filas por llamada (el servidor admite 500)
  var TIMEOUT_MS = 15000;

  function fail(code, message, extra) { var e = new Error(message || code); e.code = code; if (extra) for (var k in extra) e[k] = extra[k]; return e; }
  NS.fail = fail;

  /* Un solo punto de traducción de errores del servidor/red a códigos de la interfaz. */
  function mapError(err) {
    if (err && err.code && !err.status && typeof err.code === 'string' && /^(auth|network|rate|limit|invalid|server)$/.test(err.code)) return err;
    var msg = String((err && (err.message || err.error_description)) || ''), code = String((err && err.code) || ''), status = err && err.status;
    if (msg === 'not_authenticated' || code === '28000' || status === 401 || code === 'PGRST301' || /jwt|not authenticated|invalid token/i.test(msg)) return fail('auth', msg);
    if (msg === 'rate_limited' || code === 'rate_limited' || status === 429) return fail('rate', msg);
    if (msg === 'collection_limit' || code === '54000') return fail('limit', msg);
    if (/^(invalid_|too_many_changes)/.test(msg) || code === '22023') return fail('invalid', msg);
    if (/failed to fetch|networkerror|network request failed|load failed|timeout|aborted|TEST_ENV/i.test(msg) || status === 0 || status === 503 || status === 502 || status === 504) return fail('network', msg);
    return fail('server', msg);
  }
  NS.mapError = mapError;

  function withTimeout(promise) {
    return new Promise(function (resolve, reject) {
      var t = setTimeout(function () { reject(fail('network', 'timeout')); }, TIMEOUT_MS);
      promise.then(function (v) { clearTimeout(t); resolve(v); }, function (e) { clearTimeout(t); reject(mapError(e)); });
    });
  }
  function client() { var A = window.GeoArmyAccount; return A && A.client ? A.client : null; }

  function cleanRow(r) {
    if (!r || typeof r.season !== 'string' || typeof r.spirit !== 'string' || typeof r.variant !== 'string') return null;
    return { season: r.season, spirit: r.spirit, variant: r.variant, owned: r.owned === true, mastered: r.mastered === true, wished: r.wished === true, rev: Number(r.rev) || 0, updated_at: typeof r.updated_at === 'string' ? r.updated_at : null };
  }
  function cleanRows(list) { return (Array.isArray(list) ? list : []).map(cleanRow).filter(Boolean); }
  function toSession(s) {
    if (!s || !s.user || !s.user.id) return { state: 'signed-out' };
    var m = s.user.user_metadata || {};
    return { state: 'signed-in', userId: s.user.id, label: String(m.preferred_username || m.user_name || m.name || '').slice(0, 40) || null };
  }

  function saveSession(c, expectedUser) {
    return withTimeout(c.auth.getSession()).then(function (r) {
      if (r && r.error) throw mapError(r.error);
      var session = r && r.data && r.data.session;
      if (!session || session.user.id !== expectedUser) throw fail('auth', 'session_changed');
      var claims;
      try {
        claims = JSON.parse(atob(session.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      } catch (e) { throw fail('auth', 'session_changed'); }
      if (claims.sub !== expectedUser || typeof claims.session_id !== 'string') throw fail('auth', 'session_changed');
      return claims.session_id;
    });
  }

  var supabase = {
    name: 'supabase', synthetic: false,
    get features() { return { wishlist: cfg.wishlist === true }; },   // sin migración 004 el servidor no conoce «wished»: la interfaz oculta la lista de deseos
    get enabled() { return cfg.enabled === true && !!client(); },
    session: function () {
      var c = client(); if (!c) return Promise.reject(fail('server', 'sin cliente de cuenta'));
      return withTimeout(c.auth.getSession()).then(function (r) { return toSession(r && r.data && r.data.session); });
    },
    onSession: function (cb) {
      var c = client(); if (!c) return function () {};
      var sub = c.auth.onAuthStateChange(function (_evt, session) { try { cb(toSession(session)); } catch (e) { /* la interfaz no debe romper el cliente de cuenta */ } });
      var s = sub && sub.data && sub.data.subscription;
      return function () { try { if (s) s.unsubscribe(); } catch (e) { /* nada */ } };
    },
    load: function () {
      var c = client(); if (!c) return Promise.reject(fail('server', 'sin cliente de cuenta'));
      return withTimeout(Promise.resolve(c.rpc('spirit_collection_get')).then(function (res) {
        if (res.error) throw res.error;
        var d = res.data || {};
        if (!Array.isArray(d.rows)) throw fail('server', 'respuesta inválida');
        return { rows: cleanRows(d.rows), serverTime: d.server_time || null };
      }));
    },
    save: function (changes, device, expectedUser) {
      var c = client(); if (!c) return Promise.reject(fail('server', 'sin cliente de cuenta'));
      var wl = cfg.wishlist === true;
      changes = changes.map(function (c) { if (wl) return c; var o = Object.assign({}, c); delete o.wished; return o; });   // servidor anterior a 004: no se envía «wished»
      var batches = [], i; for (i = 0; i < changes.length; i += BATCH) batches.push(changes.slice(i, i + BATCH));
      var applied = [], conflicts = [], serverTime = null, expectedSession;
      var initial = saveSession(c, expectedUser).then(function (id) { expectedSession = id; });
      return batches.reduce(function (chain, batch) {
        return chain.then(function () { return saveSession(c, expectedUser); }).then(function (currentSession) {
          if (currentSession !== expectedSession) throw fail('auth', 'session_changed');
          // Si el SDK adopta otra sesión antes de enviar la petición, la RPC rechaza la precondición.
          return withTimeout(Promise.resolve(c.rpc('spirit_collection_save', {
            p_changes: batch, p_expected_user: expectedUser, p_expected_session: expectedSession, p_device: device || null
          })).then(function (res) {
            if (res.error) throw res.error;
            var d = res.data || {};
            if (!Array.isArray(d.applied) || !Array.isArray(d.conflicts)) throw fail('server', 'respuesta inválida');
            applied = applied.concat(cleanRows(d.applied)); conflicts = conflicts.concat(cleanRows(d.conflicts)); serverTime = d.server_time || serverTime;
          }));
        });
      }, initial).then(function () { return { applied: applied, conflicts: conflicts, serverTime: serverTime }; },
        function (e) { if (applied.length || conflicts.length) e.partial = { applied: applied, conflicts: conflicts }; throw e; });
    },
    onRemote: null    // Realtime es opcional (ver la sección comentada de la migración); sin él, la interfaz recarga al volver a la pestaña
  };
  NS.adapters.supabase = supabase;

  /* Selección: el adaptador real solo si está habilitado; si no, el simulado (solo existe en TEST); si no, ninguno. */
  NS.pick = function () {
    if (supabase.enabled) return supabase;
    return NS.adapters.mock || null;
  };
})();

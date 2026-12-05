/* Mundo 03 — Fortnite · Adaptador PUENTE del progreso de Espíritus para la vista protegida OWNER (apto para producción).
   La vista OWNER corre en un iframe aislado (origen opaco, sin red ni Supabase). Este adaptador cumple el MISMO contrato que
   js/espiritus-progress.js, pero cada operación se la pide por un MessageChannel a la página padre, que es la única que tiene
   la sesión de la cuenta y llama a las RPC (spirit_collection_*, spirit_wishlist_*). El padre valida cada petición
   (acciones permitidas, forma de los datos, cuenta y sesión sin cambios) y el servidor mantiene sus protecciones propias.
   Sin datos simulados: si el padre no habilita el guardado (window.GAF_SPIRITS_FEATURES.enabled !== true), NO hay adaptador y la
   página queda en modo lectura. La página padre define window.GAF_SPIRITS_FEATURES = {enabled, wishlist, members}. */
(function () {
  'use strict';
  var NS = (window.GeoArmyEspiritusProgress = window.GeoArmyEspiritusProgress || {});
  NS.adapters = NS.adapters || {};
  var F = window.GAF_SPIRITS_FEATURES || {};
  var script = document.currentScript, CHANNEL = (script && script.getAttribute('data-channel')) || '';   // el padre pone el canal en la etiqueta del paquete
  var TIMEOUT_MS = 30000;
  var CODES = /^(auth|network|rate|limit|invalid|server|unavailable)$/;
  function fail(code, message) { var e = new Error(message || code); e.code = CODES.test(code) ? code : 'server'; return e; }
  NS.fail = NS.fail || fail;

  function call(action, body) {
    return new Promise(function (resolve, reject) {
      if (!CHANNEL || !window.parent || window.parent === window) { reject(fail('server', 'sin puente')); return; }
      var mc = new MessageChannel(), done = false, timer = setTimeout(function () { finish(function () { reject(fail('network', 'timeout')); }); }, TIMEOUT_MS);
      function finish(fn) { if (done) return; done = true; clearTimeout(timer); try { mc.port1.close(); } catch (e) { /* nada */ } fn(); }
      mc.port1.onmessage = function (ev) {
        var d = ev.data || {};
        finish(function () {
          if (d.ok === true) { resolve(d.data); return; }
          var e = fail(typeof d.code === 'string' ? d.code : 'server', typeof d.message === 'string' ? d.message : 'error'); if (d.partial && typeof d.partial === 'object') e.partial = d.partial; reject(e);
        });
      };
      try { window.parent.postMessage({ type: 'gaf-owner-spirits', channel: CHANNEL, action: action, body: body === undefined ? null : body }, '*', [mc.port2]); }
      catch (e) { finish(function () { reject(fail('server', 'sin puente')); }); }
    });
  }
  function cleanRow(r) {
    if (!r || typeof r.season !== 'string' || typeof r.spirit !== 'string' || typeof r.variant !== 'string') return null;
    return { season: r.season, spirit: r.spirit, variant: r.variant, owned: r.owned === true, mastered: r.mastered === true, wished: r.wished === true,
      rev: Number(r.rev) || 0, updated_at: typeof r.updated_at === 'string' ? r.updated_at : null };
  }
  function cleanRows(list) { return (Array.isArray(list) ? list : []).map(cleanRow).filter(Boolean); }
  function cleanMember(m) {
    if (!m || typeof m.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(m.id)) return null;
    var avatar = typeof m.avatar === 'string' && /^https:\/\//.test(m.avatar) && m.avatar.length <= 400 ? m.avatar : null;
    return { id: m.id, name: String(m.name || 'Miembro').slice(0, 60), avatar: avatar, wished: Math.max(0, Number(m.wished) || 0) };
  }

  var bridge = {
    name: 'owner-bridge', synthetic: false,
    get features() { return { wishlist: F.wishlist === true, members: F.wishlist === true && F.members === true }; },
    get enabled() { return F.enabled === true && !!CHANNEL; },
    session: function () { return call('session').then(function (d) { return d && typeof d.userId === 'string' ? { state: 'signed-in', userId: d.userId, label: null } : { state: 'signed-out' }; }); },
    onSession: function () { return function () {}; },    // si la sesión cambia, el padre destruye este iframe
    load: function () {
      return call('get').then(function (d) { if (!d || !Array.isArray(d.rows)) throw fail('server', 'respuesta inválida'); return { rows: cleanRows(d.rows), serverTime: d.serverTime || null }; });
    },
    save: function (changes, device, expectedUser) {
      return call('save', { changes: changes, device: device || null, expectedUser: expectedUser }).then(function (d) {
        if (!d || !Array.isArray(d.applied) || !Array.isArray(d.conflicts)) throw fail('server', 'respuesta inválida');
        return { applied: cleanRows(d.applied), conflicts: cleanRows(d.conflicts), serverTime: d.serverTime || null };
      }, function (e) { if (e && e.partial) e.partial = { applied: cleanRows(e.partial.applied), conflicts: cleanRows(e.partial.conflicts) }; throw e; });
    },
    sharingGet: function () { return call('sharing-get').then(function (d) { return { enabled: !!(d && d.enabled === true) }; }); },
    sharingSet: function (enabled, expectedUser) {
      if (typeof enabled !== 'boolean') return Promise.reject(fail('invalid', 'invalid_request'));
      return call('sharing-set', { enabled: enabled, expectedUser: expectedUser }).then(function (d) { if (!d || typeof d.enabled !== 'boolean') throw fail('server', 'respuesta inválida'); return { enabled: d.enabled }; });
    },
    membersList: function () { return call('members').then(function (d) { if (!d || !Array.isArray(d.members)) throw fail('server', 'respuesta inválida'); return { members: d.members.map(cleanMember).filter(Boolean) }; }); },
    memberGet: function (memberId) {
      return call('member', { member: memberId }).then(function (d) {
        var m = cleanMember(d && d.member && Object.assign({ wished: 0 }, d.member));
        if (!m || !Array.isArray(d.rows)) throw fail('server', 'respuesta inválida');
        return { member: { id: m.id, name: m.name, avatar: m.avatar }, rows: d.rows.map(function (r) { return r && typeof r.season === 'string' && typeof r.spirit === 'string' && typeof r.variant === 'string' ? { season: r.season, spirit: r.spirit, variant: r.variant } : null; }).filter(Boolean) };
      });
    },
    onRemote: null
  };
  NS.adapters.bridge = bridge;
  NS.pick = function () { return bridge.enabled ? bridge : null; };   // sin habilitación: modo lectura, nunca un simulador
})();

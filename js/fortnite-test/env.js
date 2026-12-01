/* =====================================================================================================
   GEO ARMY — ENTORNO DE PRUEBAS «TEST — FORTNITE»   (js/fortnite-test/env.js)
   Debe ser el PRIMER script de <head> en TODAS las páginas de este repositorio (lo inserta tools/build o se
   añade a mano en páginas nuevas). Aísla este entorno de producción aunque comparta dominio (geoarmy.tv):

   1. ALMACENAMIENTO  localStorage y sessionStorage usan el prefijo «gaf-test:». Nada de lo que escribe este
                      entorno (sesiones de Supabase, return_to, pestañas…) puede pisar a producción ni a
                      geoarmy-v2, y viceversa. clear() solo borra las claves de este entorno.
   2. RED             fetch() hacia hosts de producción/servicios activos se bloquea (respuesta 503 simulada).
                      Además el código fuente ya apunta a hosts «.invalid» que nunca resuelven.
   3. SUPABASE        supabase.createClient() devuelve un cliente SIMULADO (sin red, sin sesión, sin datos).
                      Los datos simulados se definen en GEOARMY_TEST_MOCKS (bloque al final de este archivo).
   4. ANALÍTICA       gtag() queda como función vacía (no se contamina Google Analytics de producción).
   5. INDICADOR       pastilla discreta «TEST — FORTNITE» + prefijo «[TEST]» en el título de la pestaña.
   ===================================================================================================== */
(function () {
  'use strict';
  if (window.__GAF_TEST_ENV__) return;

  var NS = 'gaf-test:';
  var ENV = window.__GAF_TEST_ENV__ = { name: 'fortnite', ns: NS, version: 1 };
  window.GEOARMY_TEST_ENV = 'fortnite';

  /* ---------- 1. Aislamiento de localStorage / sessionStorage ---------- */
  try {
    var proto = Storage.prototype;
    var nGet = proto.getItem, nSet = proto.setItem, nRem = proto.removeItem, nKey = proto.key;
    var lenDesc = Object.getOwnPropertyDescriptor(proto, 'length');
    var nLen = lenDesc && lenDesc.get;
    var own = function (st) {
      var out = [], n = nLen.call(st);
      for (var i = 0; i < n; i++) { var k = nKey.call(st, i); if (k && k.indexOf(NS) === 0) out.push(k); }
      return out;
    };
    proto.getItem = function (k) { return nGet.call(this, NS + k); };
    proto.setItem = function (k, v) { return nSet.call(this, NS + k, v); };
    proto.removeItem = function (k) { return nRem.call(this, NS + k); };
    proto.key = function (i) { var ks = own(this); return i >= 0 && i < ks.length ? ks[i].slice(NS.length) : null; };
    proto.clear = function () { var self = this; own(this).forEach(function (k) { nRem.call(self, k); }); };
    if (nLen) Object.defineProperty(proto, 'length', { configurable: true, get: function () { return own(this).length; } });
  } catch (e) { console.warn('[TEST-FORTNITE] no se pudo aislar el almacenamiento', e); }

  /* ---------- 2. Bloqueo de red hacia producción / servicios activos ---------- */
  var BLOCKED = [
    /(^|\.)supabase\.co$/i,            // Supabase de producción (y cualquier proyecto Supabase)
    /(^|\.)duckdns\.org$/i,            // VPS tienda-server (G-Coins, canjes, piñatas)
    /^api\.twitch\.tv$/i, /^id\.twitch\.tv$/i,
    /(^|\.)giphy\.com$/i, /^betterstack\.net$/i, /(^|\.)square\.link$/i,
    /\.invalid$/i                      // hosts neutralizados del propio código (supabase-disabled / vps-disabled)
  ];
  var blockedHit = function (u) {
    try { var h = new URL(u, location.href).hostname; return BLOCKED.some(function (r) { return r.test(h); }); }
    catch (e) { return false; }
  };
  ENV.isBlocked = blockedHit;
  if (typeof window.fetch === 'function') {
    var nFetch = window.fetch.bind(window);
    window.fetch = function (input, init) {
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      if (blockedHit(url)) {
        console.info('[TEST-FORTNITE] petición bloqueada (entorno aislado):', url);
        return Promise.resolve(new Response(JSON.stringify({ error: 'TEST_ENV_BLOCKED', test_env: 'fortnite' }),
          { status: 503, headers: { 'content-type': 'application/json' } }));
      }
      return nFetch(input, init);
    };
  }
  /* Enlaces de pago externos: nunca navegan desde este entorno. */
  document.addEventListener('click', function (ev) {
    var a = ev.target && ev.target.closest ? ev.target.closest('a[href],[data-payment-url]') : null;
    if (!a) return;
    var h = a.getAttribute('href') || a.getAttribute('data-payment-url') || '';
    if (/square\.link|id\.twitch\.tv\/oauth2/i.test(h)) { ev.preventDefault(); ev.stopPropagation(); toast('Desactivado en el entorno TEST'); }
  }, true);

  /* ---------- 3. Analítica fuera ---------- */
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () {};

  /* ---------- 4. Supabase SIMULADO ---------- */
  /* ======== MOCKS (datos simulados) — editar aquí cuando haga falta ver datos en pantalla ========
     rpc:       { 'nombre_de_funcion': <valor> | function(args){ return <valor>; } }
     tables:    { 'nombre_de_tabla': [ {fila}, ... ] }
     functions: { 'nombre-edge-function': <valor> | function(body){ return <valor>; } }
     Lo que no esté definido responde: rpc/functions -> error TEST_ENV · tablas -> lista vacía.        */
  window.GEOARMY_TEST_MOCKS = window.GEOARMY_TEST_MOCKS || { rpc: {}, tables: {}, functions: {} };

  var M = function () { return window.GEOARMY_TEST_MOCKS || { rpc: {}, tables: {}, functions: {} }; };
  var pick = function (v, a) { return typeof v === 'function' ? v(a) : v; };
  var noSession = { data: { session: null, user: null }, error: null };
  var testErr = function (what) { return { data: null, error: { code: 'TEST_ENV', message: 'Sin backend en el entorno TEST (' + what + ')' } }; };

  function queryBuilder(table) {
    var single = false;
    var p = new Proxy(function () {}, {
      get: function (_, k) {
        if (k === 'then') return function (res, rej) {
          var rows = (M().tables || {})[table];
          var out = { data: single ? (rows && rows[0]) || null : (rows ? rows.slice() : []), error: null, count: rows ? rows.length : 0, status: 200 };
          return Promise.resolve(out).then(res, rej);
        };
        if (k === 'single' || k === 'maybeSingle') return function () { single = true; return p; };
        return function () { return p; };
      },
      apply: function () { return p; }
    });
    return p;
  }
  function createMockClient() {
    var listeners = [];
    var auth = new Proxy({
      getSession: function () { return Promise.resolve(noSession); },
      getUser: function () { return Promise.resolve(noSession); },
      onAuthStateChange: function (cb) {
        setTimeout(function () { try { cb('INITIAL_SESSION', null); } catch (e) {} }, 0);
        return { data: { subscription: { unsubscribe: function () {} } } };
      },
      signInWithOAuth: function () { toast('Inicio de sesión desactivado en el entorno TEST'); return Promise.resolve(testErr('login')); },
      signOut: function () { return Promise.resolve({ error: null }); }
    }, { get: function (t, k) { return k in t ? t[k] : function () { return Promise.resolve(noSession); }; } });
    var channel = function () { var c = { on: function () { return c; }, subscribe: function () { return c; }, unsubscribe: function () {} }; return c; };
    return {
      __gafMock: true,
      auth: auth,
      from: function (t) { return queryBuilder(t); },
      rpc: function (name, args) {
        var m = M().rpc || {};
        if (Object.prototype.hasOwnProperty.call(m, name)) return Promise.resolve({ data: pick(m[name], args), error: null });
        return Promise.resolve(testErr('rpc ' + name));
      },
      functions: { invoke: function (name, opts) {
        var m = M().functions || {};
        if (Object.prototype.hasOwnProperty.call(m, name)) return Promise.resolve({ data: pick(m[name], opts && opts.body), error: null });
        return Promise.resolve(testErr('function ' + name));
      } },
      channel: channel, removeChannel: function () { return Promise.resolve('ok'); }, removeAllChannels: function () { return Promise.resolve([]); },
      storage: { from: function () { return { getPublicUrl: function (p) { return { data: { publicUrl: p || '' } }; } }; } }
    };
  }
  /* window.supabase siempre expone nuestro createClient, llegue o no la librería real (CDN o lib/). */
  (function () {
    var wrap = function (target) {
      return new Proxy(target, { get: function (t, k) { return k === 'createClient' ? createMockClient : t[k]; } });
    };
    var current = wrap({});
    try {
      Object.defineProperty(window, 'supabase', { configurable: true, enumerable: true,
        get: function () { return current; },
        set: function (v) { if (v && typeof v === 'object') current = wrap(v); } });
    } catch (e) { window.supabase = { createClient: createMockClient }; }
  })();

  /* ---------- 5. Indicador visual ---------- */
  function toast(msg) {
    try {
      var t = document.createElement('div'); t.textContent = msg;
      t.style.cssText = 'position:fixed;left:50%;bottom:44px;transform:translateX(-50%);z-index:2147483647;background:#101a33;color:#eaf2ff;border:1px solid #a970ff;border-radius:10px;padding:10px 16px;font:500 13px Inter,system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.5)';
      (document.body || document.documentElement).appendChild(t); setTimeout(function () { t.remove(); }, 2600);
    } catch (e) {}
  }
  function badge() {
    if (document.getElementById('gafTestBadge')) return;
    var b = document.createElement('div'); b.id = 'gafTestBadge'; b.textContent = 'TEST — FORTNITE';
    b.setAttribute('aria-hidden', 'true');
    b.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:8px;z-index:2147483000;pointer-events:none;opacity:.82;' +
      'font:700 10px/1 Orbitron,Inter,system-ui,sans-serif;letter-spacing:.16em;color:#0a0a14;background:#f5c542;' +
      'padding:5px 9px;border-radius:999px;box-shadow:0 2px 10px rgba(0,0,0,.45)';
    (document.body || document.documentElement).appendChild(b);
    var pre = function () { if (document.title.indexOf('[TEST]') !== 0) document.title = '[TEST] ' + document.title; };
    pre();
    var t = document.querySelector('title');   // algunas páginas cambian el título por JS: se vuelve a prefijar
    if (t && window.MutationObserver) new MutationObserver(pre).observe(t, { childList: true, characterData: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', badge); else badge();
})();

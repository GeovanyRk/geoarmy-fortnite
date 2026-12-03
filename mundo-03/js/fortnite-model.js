/* Mundo 03 — Fortnite · Modelo de datos de «Mi carrera» (contrato normalizado, v1)
   Es la ÚNICA forma de datos que entiende la interfaz (js/mi-carrera.js). Cualquier origen (datos de prueba, gateway del
   Fortnite Tracker, otro) se conecta escribiendo un adaptador que devuelva un Profile con esta forma.

   Profile = {
     schema: 1,
     source: 'mock' | 'gateway' | string,          // quién lo produjo (se muestra en «Estado de sincronización»)
     synthetic: boolean,                            // true => la interfaz marca TODO como TEST
     link:   { state: 'none' | 'unverified' | 'verified', epicName: string | null },
     privacy:{ stats: 'public' | 'private' } | null,
     sync:   { status: 'idle' | 'syncing' | 'ok' | 'stale' | 'error',
               lastUpdated: ISO-8601 | null,    // última sincronización CORRECTA (con estadísticas obtenidas)
               lastAttempt?: ISO-8601 | null,   // último intento, correcto o no (para distinguirlo del anterior)
               error?: { code: string, message: string } },
     battlePass: { level: number, progress?: number (0-100) } | null,   // solo temporada actual
     scopes: { season: Scope | null, lifetime: Scope | null }
   }
   Scope = { label: string, overall: Stats | null, modes: { solo?: Stats, duo?: Stats, trio?: Stats, squad?: Stats, ltm?: Stats } }
   Stats = { wins, kills, matches, deaths, kd, winRate (0-100), minutesPlayed }   // number | null cada una

   NO forma parte del contrato (la API no lo proporciona): coronas, cofres abiertos, historial individual de partidas,
   monedas/recompensas. No añadirlos aquí sin que el origen real los entregue. */
(function () {
  'use strict';
  var NS = (window.GeoArmyFortnite = window.GeoArmyFortnite || {});
  NS.adapters = NS.adapters || {};
  NS.SCHEMA = 1;
  /* Si el adaptador dice «ok» pero lastUpdated es más viejo que esto, la interfaz lo trata como «desactualizado».
     Criterio provisional (ajustable): el origen real puede marcar 'stale' por su cuenta. */
  NS.STALE_AFTER_MS = 48 * 3600 * 1000;

  NS.MODES = [
    { key: 'solo', label: 'Solo' },
    { key: 'duo', label: 'Dúo' },
    { key: 'trio', label: 'Tríos' },
    { key: 'squad', label: 'Escuadras' },
    { key: 'ltm', label: 'Tiempo limitado' }
  ];
  var STAT_KEYS = ['wins', 'kills', 'matches', 'deaths', 'kd', 'winRate', 'minutesPlayed'];
  var LINK = ['none', 'unverified', 'verified'];
  var SYNC = ['idle', 'syncing', 'ok', 'stale', 'error'];

  function num(v) {
    if (v === null || v === undefined || v === '') return null;
    v = Number(v);
    return isFinite(v) && v >= 0 ? v : null;
  }
  function normStats(s) {
    if (!s || typeof s !== 'object') return null;
    var o = {};
    STAT_KEYS.forEach(function (k) { o[k] = num(s[k]); });
    // Solo se calculan K/D y % de victorias cuando el origen no los trae pero sí trae sus ingredientes; nada más se inventa.
    if (o.kd === null && o.kills !== null && o.deaths) o.kd = o.kills / o.deaths;
    if (o.winRate === null && o.wins !== null && o.matches) o.winRate = (o.wins / o.matches) * 100;
    return o;
  }
  function normScope(sc) {
    if (!sc || typeof sc !== 'object') return null;
    var modes = {};
    NS.MODES.forEach(function (m) {
      var st = normStats(sc.modes && sc.modes[m.key]);
      if (st) modes[m.key] = st;
    });
    var overall = normStats(sc.overall);
    if (!overall && !Object.keys(modes).length) return null;
    return { label: String(sc.label || ''), overall: overall, modes: modes };
  }

  /* Estado de sincronización (idéntico en Profile y en Leaderboard). */
  function normSync(sync) {
    sync = sync && typeof sync === 'object' ? sync : {};
    var o = {
      status: SYNC.indexOf(sync.status) >= 0 ? sync.status : 'error',
      lastUpdated: sync.lastUpdated && !isNaN(Date.parse(sync.lastUpdated)) ? new Date(sync.lastUpdated).toISOString() : null,
      lastAttempt: sync.lastAttempt && !isNaN(Date.parse(sync.lastAttempt)) ? new Date(sync.lastAttempt).toISOString() : null
    };
    if (sync.error) o.error = { code: String(sync.error.code || 'ERROR'), message: String(sync.error.message || 'Error desconocido') };
    return o;
  }
  // Piezas compartidas con el Ranking (js/fortnite-ranking.js): una sola definición de «estadísticas», «periodo» y «sincronización».
  NS.normStats = normStats; NS.normScope = normScope; NS.normSync = normSync;

  /** Valida y completa un Profile venido de cualquier adaptador. Nunca lanza: lo dudoso pasa a null/'error'. */
  NS.normalizeProfile = function (raw) {
    raw = raw && typeof raw === 'object' ? raw : {};
    var link = raw.link || {};
    var sync = raw.sync || {};
    var bp = raw.battlePass && num(raw.battlePass.level) !== null
      ? { level: num(raw.battlePass.level), progress: num(raw.battlePass.progress) } : null;
    if (bp && bp.progress !== null) bp.progress = Math.min(100, bp.progress);
    var out = {
      schema: NS.SCHEMA,
      source: String(raw.source || 'desconocido'),
      synthetic: raw.synthetic === true,
      link: {
        state: LINK.indexOf(link.state) >= 0 ? link.state : 'none',
        epicName: link.epicName ? String(link.epicName) : null
      },
      privacy: raw.privacy && raw.privacy.stats === 'private' ? { stats: 'private' } : (raw.privacy ? { stats: 'public' } : null),
      sync: normSync(sync),
      battlePass: bp,
      scopes: {
        season: normScope(raw.scopes && raw.scopes.season),
        lifetime: normScope(raw.scopes && raw.scopes.lifetime)
      }
    };
    return out;
  };

  /** Lo que la interfaz necesita decidir a partir de un Profile.
     Dos ejes distintos:
       · `sync`   = estado del proceso de sincronización (idle | syncing | ok | stale | error).
       · `access` = qué pasa AHORA con el acceso a las estadísticas:
           none (sin cuenta) | syncing | available | private | stale | error | unavailable (vinculada pero sin datos).
     «Sincronizado/ok» nunca se muestra como bueno si el acceso es privado, erróneo o inexistente: se usa `access`. */
  /* Núcleo común del eje «acceso» (Mi carrera, Historial): mismas reglas, una sola definición.
     link = {state}, privacy = {stats}|null, sync = {status,lastUpdated,lastAttempt}, hasData = hay algo que mostrar. */
  NS.deriveAccess = function (link, privacy, sync, hasData, now) {
    now = now || Date.now();
    var st = sync.status;
    var age = sync.lastUpdated ? now - Date.parse(sync.lastUpdated) : null;
    var attemptAge = sync.lastAttempt ? now - Date.parse(sync.lastAttempt) : null;
    if (st === 'ok' && age !== null && age > NS.STALE_AFTER_MS) st = 'stale';
    var linked = link.state !== 'none';
    var isPrivate = linked && !!privacy && privacy.stats === 'private';
    var access = !linked ? 'none'
      : st === 'syncing' ? 'syncing'
      : st === 'error' ? 'error'
      : isPrivate ? 'private'
      : st === 'stale' ? 'stale'
      : hasData ? 'available' : 'unavailable';
    return { link: link.state, linked: linked, isPrivate: isPrivate, sync: st, access: access, ageMs: age, attemptAgeMs: attemptAge,
             hasData: hasData, showStats: linked && !isPrivate && hasData, dim: st === 'stale' || st === 'error' };
  };
  NS.deriveView = function (p, now) {
    return NS.deriveAccess(p.link, p.privacy, p.sync, !!(p.scopes.season || p.scopes.lifetime), now);
  };

  /* ---- Formato (es) ---- */
  var nf;
  try { nf = new Intl.NumberFormat('es-ES', { useGrouping: 'always' }); } catch (e) { nf = new Intl.NumberFormat('es-ES'); } // es-ES no agrupa 4 cifras por defecto: 1.037, no 1037
  NS.fmt = {
    int: function (v) { return v === null || v === undefined ? '—' : nf.format(Math.round(v)); },
    dec: function (v, d) { return v === null || v === undefined ? '—' : v.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d }); },
    pct: function (v) { return v === null || v === undefined ? '—' : v.toLocaleString('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' %'; },
    time: function (min) {
      if (min === null || min === undefined) return '—';
      var h = Math.floor(min / 60), m = Math.round(min % 60);
      if (m === 60) { h += 1; m = 0; }
      return h > 0 ? nf.format(h) + ' h ' + m + ' min' : m + ' min';
    },
    timeShort: function (min) {   // para tarjetas estrechas: «37 h 52 m»
      if (min === null || min === undefined) return '—';
      var h = Math.floor(min / 60), m = Math.round(min % 60);
      if (m === 60) { h += 1; m = 0; }
      return h > 0 ? nf.format(h) + ' h ' + m + ' m' : m + ' m';
    },
    date: function (iso) {
      if (!iso) return '—';
      try { return new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso)); }
      catch (e) { return new Date(iso).toLocaleString('es'); }
    },
    ago: function (ms) {
      if (ms === null || ms === undefined) return '';
      var s = Math.max(0, Math.round(ms / 1000));
      if (s < 60) return 'hace unos segundos';
      var m = Math.round(s / 60); if (m < 60) return 'hace ' + m + (m === 1 ? ' minuto' : ' minutos');
      var h = Math.round(m / 60); if (h < 48) return 'hace ' + h + (h === 1 ? ' hora' : ' horas');
      var d = Math.round(h / 24); return 'hace ' + d + ' días';
    }
  };
})();

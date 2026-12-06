/* Mundo 03 — Fortnite · Controlador de «Espíritus».
   Pinta el catálogo (data/espiritus.json, normalizado por js/fortnite-espiritus.js) y gestiona el progreso del usuario.
   El progreso se GUARDA A MANO («Guardar progreso») en la cuenta de GEO ARMY mediante un ADAPTADOR (js/espiritus-progress.js; en TEST,
   js/espiritus-progress-mock.js con usuarios sintéticos). Esta interfaz nunca habla con Supabase. No usa estadísticas de Fortnite.
   Todo texto se inserta con textContent (DOM seguro). */
(function () {
  'use strict';
  var UI = window.GeoArmyUI, E = window.GeoArmyEspiritus;
  if (!UI || !E) return;
  var el = UI.el, fill = UI.fill, icon = UI.icon, chip = UI.chip, announce = UI.announce;
  var IS_TEST = !!window.__GAF_TEST_ENV__;
  var CATALOG_URL = 'data/espiritus.json';
  var DEVICE_KEY = 'm3f:espiritus:device';
  var P = window.GeoArmyEspiritusProgress || null;

  UI.ICONS.ghost = '<path d="M6 20.5V10.5a6 6 0 0 1 12 0v10l-2-1.8-2 1.8-2-1.8-2 1.8-2-1.8z"/><circle cx="9.9" cy="10.6" r=".9"/><circle cx="14.1" cy="10.6" r=".9"/>';
  UI.ICONS.save = '<path d="M5 4.5h11.5L19.5 7.5V19a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1V5.5a1 1 0 0 1 1-1z"/><path d="M8 4.5v4.5h7V4.5"/><path d="M8 20v-6h8v6"/>';
  UI.ICONS.star = '<path d="M12 3.6l2.4 5 5.5.8-4 3.9.9 5.5-4.8-2.6-4.9 2.6.9-5.5-4-3.9 5.5-.8z"/>';
  UI.ICONS.undo = '<path d="M9 7L4.5 11.5 9 16"/><path d="M5 11.5h8.5a5.5 5.5 0 0 1 0 11"/>';

  var $ = function (id) { return document.getElementById(id); };
  var S = { catalog: null, saved: null, draft: null, seasonId: null, q: '', variant: 'all', spirit: 'all', status: 'all', generation: 'all', availability: 'all', sort: 'catalog', view: 'grid',
    confirmReset: false, savedNote: '',
    adapter: null, session: null, owner: null, revs: {}, orphans: 0,
    mem: { enabled: null, busy: false, err: null, list: null, view: null, open: false },
    loaded: false, loading: false, loadError: null, saving: false, saveError: null, keptDraft: false, lastRefresh: 0 };

  /* ---------- progreso en la cuenta (adaptador) ---------- */
  /* Identificador aleatorio de este navegador (sin datos personales): permite saber qué dispositivo hizo el último cambio. */
  var DEVICE = (function () {
    var v = null;
    try { v = window.localStorage.getItem(DEVICE_KEY); } catch (e) { /* sin almacenamiento */ }
    if (!v || !/^[A-Za-z0-9_-]{1,64}$/.test(v)) {
      v = 'd' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
      try { window.localStorage.setItem(DEVICE_KEY, v); } catch (e) { /* se usa solo en memoria */ }
    }
    return v;
  })();
  function signedIn() { return !!S.session && S.session.state === 'signed-in'; }
  function hasItems() { return !!S.catalog && S.catalog.seasons.some(function (x) { return x.items.length > 0; }); }
  function canEdit() { return signedIn() && S.loaded && !S.saving; }
  /* La lista de deseos solo existe si el servidor la soporta (migración 004 aplicada): sin ella no hay botones, filtro ni modo de compartir. */
  /* Consulta voluntaria de listas de deseos entre miembros: solo si el servidor tiene aplicada la migración 005. */
  function membersEnabled() { return wishlistEnabled() && !!(S.adapter.features && S.adapter.features.members); }
  function wishlistEnabled() { return !!(S.adapter && S.adapter.features && S.adapter.features.wishlist); }
  var ERR_TEXT = {
    network: 'No se pudo conectar con tu cuenta. Tus marcas siguen aquí, sin guardar: comprueba tu conexión y vuelve a pulsar «Guardar progreso».',
    auth: 'Tu sesión terminó. Inicia sesión de nuevo para guardar: tus marcas pendientes se conservan en esta página.',
    rate: 'Has guardado muchas veces en poco tiempo. Espera un minuto y vuelve a pulsar «Guardar progreso».',
    limit: 'Tu colección alcanzó el límite de elementos guardables. Escribe al equipo de GEO ARMY.',
    invalid: 'El servidor rechazó los datos. Recarga la página; si se repite, avisa al equipo de GEO ARMY.',
    server: 'Hubo un error del servidor al guardar. Tus marcas siguen aquí: inténtalo de nuevo en unos minutos.'
  };
  function errInfo(e) { var c = e && e.code && ERR_TEXT[e.code] ? e.code : 'server'; return { code: c, text: ERR_TEXT[c] }; }

  /* ---------- utilidades ---------- */
  function season() { return S.catalog.seasons.filter(function (s) { return s.id === S.seasonId; })[0]; }
  function dirty() { return !!S.catalog && !E.sameProgress(S.draft, S.saved, S.catalog); }
  function fmtDate(iso) {
    var d = new Date(iso); if (isNaN(d)) return null;
    return new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeStyle: 'short' }).format(d);
  }
  function setVar(node, name, hex) { if (hex) node.style.setProperty(name, hex); }

  /* ---------- cabecera: chips y avisos ---------- */
  function renderChips() {
    var list = [];
    if (IS_TEST) list.push(chip('test', 'flask', 'TEST · ' + (S.adapter && S.adapter.synthetic ? 'cuenta sintética' + (signedIn() && S.session.label ? ': ' + S.session.label : '') : 'entorno de pruebas')));
    if (!S.catalog || !hasItems()) { fill($('m3fChips'), list); return; }
    if (!S.adapter) list.push(chip('err', 'alert', 'Guardado no disponible'));
    else if (!S.session) list.push(chip('idle', 'info', 'Comprobando sesión…'));
    else if (!signedIn() && !(S.keptDraft && dirty())) list.push(chip('warn', 'info', 'Sin sesión'));
    else if (S.saving) list.push(chip('idle', 'info', 'Guardando…'));
    else if (S.saveError) list.push(chip('err', 'alert', S.saveError.code === 'auth' ? 'Sesión terminada' : 'Error al guardar'));
    else if (!S.loaded && S.loadError) list.push(chip('err', 'alert', 'Error al cargar tu colección'));
    else if (!S.loaded) list.push(chip('idle', 'info', 'Cargando tu colección…'));
    else if (dirty()) list.push(chip('warn', 'alert', 'Cambios sin guardar'));
    else if (S.loadError) list.push(chip('warn', 'alert', 'No se pudo actualizar'));
    else if (S.saved.savedAt && fmtDate(S.saved.savedAt)) list.push(chip('ok', 'check', 'Guardado · ' + fmtDate(S.saved.savedAt)));
    else list.push(chip('idle', 'info', 'Sin progreso guardado'));
    fill($('m3fChips'), list);
  }
  function banner(tone, ico, title, text) {
    return el('div', { class: 'm3f-banner m3f-tone-' + tone, role: tone === 'err' ? 'alert' : 'status' }, icon(ico),
      el('div', { class: 'm3f-banner-body' }, el('strong', { text: title }), text ? el('span', { text: text }) : null));
  }
  function renderBanner() {
    var b = [];
    if (S.catalog && hasItems()) {
      if (!S.adapter) b.push(banner('err', 'alert', 'El guardado de la colección no está disponible',
        'No hay ningún origen de datos de progreso configurado. Puedes mirar el catálogo, pero no marcar ni guardar.'));
      else if (S.session && !signedIn()) {
        var kept = S.keptDraft && dirty();
        var body = el('div', { class: 'm3f-banner-body' },
          el('strong', { text: kept ? 'Cerraste sesión con cambios sin guardar' : 'Inicia sesión para marcar y guardar tu colección' }),
          el('span', { text: (kept ? 'Siguen en esta página mientras no la cierres: vuelve a iniciar sesión con la misma cuenta para guardarlos. ' : '') +
            'Tu colección se guarda en tu cuenta de GEO ARMY, aparece en todos tus dispositivos y se conserva al cerrar sesión.' + (IS_TEST ? ' En TEST usa el simulador de usuarios, al final de la página.' : '') }));
        if (!IS_TEST && window.GeoArmyAccount && typeof window.GeoArmyAccount.signInWithTwitch === 'function')
          body.appendChild(el('button', { type: 'button', class: 'm3f-btn m3f-btn-primary', onclick: function () { window.GeoArmyAccount.signInWithTwitch(); }, text: 'Iniciar sesión con Twitch' }));
        b.push(el('div', { class: 'm3f-banner m3f-tone-warn', role: 'status' }, icon('info'), body));
      }
      if (S.loadError && !S.loaded) b.push(el('div', { class: 'm3f-banner m3f-tone-err', role: 'alert' }, icon('alert'),
        el('div', { class: 'm3f-banner-body' }, el('strong', { text: 'No se pudo cargar tu colección' }),
          el('span', { text: S.loadError.code === 'network' ? 'Sin conexión con tu cuenta. Tu progreso guardado no se ha tocado.' : 'Hubo un problema al leer tu colección. Tu progreso guardado no se ha tocado.' }),
          el('button', { type: 'button', class: 'm3f-btn m3f-btn-primary', onclick: function () { loadProgress(); }, text: 'Reintentar' }))));
      if (S.saveError) b.push(banner('err', 'alert', S.saveError.code === 'auth' ? 'Tu sesión terminó' : 'No se pudo guardar', S.saveError.text));
      if (S.notice) b.push(banner(S.notice.tone, S.notice.tone === 'warn' ? 'alert' : 'info', S.notice.title, S.notice.text));
    }
    fill($('m3fBanner'), b);
  }

  /* ---------- temporadas ---------- */
  function renderSeasons() {
    var host = $('m3fEsSeasons');
    $('m3fEsSeasonBar').hidden = S.catalog.seasons.length < 2;   // con una sola temporada no hay selector visible
    fill(host, S.catalog.seasons.map(function (s) {
      var on = s.id === S.seasonId;
      return el('button', { type: 'button', role: 'tab', id: 'm3fEsTab-' + s.id, class: 'm3f-tab' + (on ? ' is-on' : ''), 'aria-selected': on ? 'true' : 'false',
        tabindex: on ? '0' : '-1', 'data-season': s.id, onclick: function () { selectSeason(s.id, true); } },
        el('span', { text: s.label }), s.status === 'coming_soon' ? el('span', { class: 'm3f-es-soon', text: 'Próximamente' }) : null);
    }));
  }
  function onSeasonKeys(e) {
    var keys = { ArrowRight: 1, ArrowLeft: -1, Home: 'first', End: 'last' };
    if (!(e.key in keys)) return;
    var ids = S.catalog.seasons.map(function (s) { return s.id; }), i = ids.indexOf(S.seasonId), n;
    n = keys[e.key] === 'first' ? 0 : keys[e.key] === 'last' ? ids.length - 1 : (i + keys[e.key] + ids.length) % ids.length;
    e.preventDefault(); selectSeason(ids[n], true); var t = $('m3fEsTab-' + ids[n]); if (t) t.focus();
  }
  function selectSeason(id, fromUser) {
    if (!S.catalog.seasons.some(function (s) { return s.id === id; })) id = S.catalog.seasons[0].id;
    S.seasonId = id; S.q = ''; S.variant = 'all'; S.spirit = 'all'; S.status = 'all'; S.generation = 'all'; S.availability = 'all'; S.sort = 'catalog'; S.confirmReset = false;
    try { if (fromUser && window.history && history.replaceState) history.replaceState(null, '', '#' + id); } catch (e) { /* sin historial: no pasa nada */ }
    renderSeasons(); setupTools(); render();
    if (fromUser) announce(season().label + (season().status === 'coming_soon' ? ': próximamente.' : ': ' + season().items.length + ' espíritus.'));
  }

  /* ---------- resumen ---------- */
  function statCard(label, big, sub, pct, accent) {
    return el('div', { class: 'm3f-kpi' + (accent ? ' m3f-kpi-accent' : '') },
      el('span', { class: 'm3f-kpi-label', text: label }), el('span', { class: 'm3f-kpi-value', text: big }),
      el('span', { class: 'm3f-kpi-sub', text: sub }),
      el('span', { class: 'm3f-bar', role: 'progressbar', 'aria-label': label, 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.round(pct)) }, el('i', { style: 'width:' + Math.max(0, Math.min(100, pct)) + '%' })));
  }
  function renderStats() {
    var host = $('m3fEsStats'), s = season();
    if (s.status === 'coming_soon') { host.hidden = true; return; }
    var st = E.seasonStats(s, S.draft, S.catalog), pctO = st.total ? st.owned / st.total * 100 : 0, pctM = st.total ? st.mastered / st.total * 100 : 0;
    var variants = el('ul', { class: 'm3f-es-vlist', 'aria-label': 'Progreso por variante' }, st.byVariant.map(function (v) {
      var b = el('button', { type: 'button', class: 'm3f-es-vtile' + (S.variant === v.id ? ' is-on' : ''), 'aria-pressed': S.variant === v.id ? 'true' : 'false',
        'aria-label': v.label + ': ' + v.owned + ' de ' + v.total + ' conseguidos, ' + v.mastered + ' dominados. Filtrar por esta variante',
        onclick: function () { S.variant = S.variant === v.id ? 'all' : v.id; $('m3fEsVariant').value = S.variant; render(); } },
        el('span', { class: 'm3f-es-vname', text: v.label }),
        el('span', { class: 'm3f-es-vnum', text: v.owned + '/' + v.total }),
        el('span', { class: 'm3f-es-vsub', text: v.mastered + ' dominados' }));
      setVar(b, '--vc', v.color); return el('li', {}, b);
    }));
    fill(host, el('div', { class: 'm3f-kpis m3f-es-kpis' },
      statCard('Colección', E.formatPct(st.owned, st.total), st.owned + ' de ' + st.total + ' conseguidos', pctO, true),
      statCard('Conseguidos', st.owned + ' / ' + st.total, st.total - st.owned + ' por conseguir', pctO),
      statCard('Dominados', st.mastered + ' / ' + st.total, E.formatPct(st.mastered, st.total) + ' de la colección', pctM),
      wishlistEnabled() ? statCard('Lista de deseos', String(st.wished), st.wished === 1 ? 'espíritu por conseguir' : 'espíritus por conseguir', st.total ? st.wished / st.total * 100 : 0) : null),
      el('h2', { class: 'm3f-hs-sub', text: 'Por variante' }), variants);
    host.hidden = false;
  }

  /* ---------- guardado manual ---------- */
  function renderSave() {
    var host = $('m3fEsSave'), s = season();
    if (s.status === 'coming_soon') { host.hidden = true; return; }
    var d = dirty(), note;
    if (!S.adapter) note = 'El guardado no está disponible ahora.';
    else if (!S.session) note = 'Comprobando tu sesión…';
    else if (!signedIn()) note = 'Inicia sesión para marcar y guardar tu colección.';
    else if (S.saving) note = 'Guardando tu progreso…';
    else if (S.saveError) note = 'No se guardó. Tus cambios siguen aquí.';
    else if (!S.loaded) note = S.loadError ? 'No se pudo cargar tu colección.' : 'Cargando tu colección…';
    else if (d) note = 'Tienes cambios sin guardar. El progreso no se guarda solo.';
    else if (S.savedNote) note = S.savedNote;
    else note = S.saved.savedAt ? 'Todo guardado en tu cuenta.' : 'Marca los espíritus que tienes y pulsa «Guardar progreso».';
    if (S.orphans) note += S.orphans === 1 ? ' Se conserva 1 marca de un elemento que ya no está en el catálogo.' : ' Se conservan ' + S.orphans + ' marcas de elementos que ya no están en el catálogo.';
    var ready = signedIn() && S.loaded && !S.saving;
    var reset = S.confirmReset
      ? el('div', { class: 'm3f-confirm', role: 'alertdialog', 'aria-label': 'Confirmar reinicio' },
          el('p', { text: '¿Quitar TODAS las marcas de la colección? Se aplicará al pulsar «Guardar progreso»; antes puedes deshacerlo con «Descartar cambios».' }),
          el('div', { class: 'm3f-actions' },
            el('button', { type: 'button', class: 'm3f-btn m3f-btn-danger', id: 'm3fEsResetOk', onclick: doReset, text: 'Sí, quitar todo' }),
            el('button', { type: 'button', class: 'm3f-btn m3f-btn-ghost', onclick: function () { S.confirmReset = false; renderSave(); focusId('m3fEsResetAsk'); }, text: 'Cancelar' })))
      : null;
    fill(host, el('div', { class: 'm3f-card m3f-es-savecard' },
      el('p', { class: 'm3f-es-savenote' + (d ? ' is-dirty' : ''), role: 'status', text: note }),
      el('div', { class: 'm3f-actions m3f-es-saveactions' },
        el('button', { type: 'button', id: 'm3fEsSaveBtn', class: 'm3f-btn m3f-btn-primary', disabled: !d || !ready ? true : false, onclick: doSave }, icon('save'), el('span', { text: S.saving ? 'Guardando…' : (S.saveError && d ? 'Reintentar guardado' : 'Guardar progreso') })),
        el('button', { type: 'button', id: 'm3fEsDiscard', class: 'm3f-btn m3f-btn-ghost', disabled: !d || S.saving, onclick: doDiscard }, icon('undo'), el('span', { text: 'Descartar cambios' })),
        el('button', { type: 'button', id: 'm3fEsShareBtn', class: 'm3f-btn m3f-btn-ghost', disabled: !ready ? true : false, title: ready ? 'Crea una imagen con tu progreso guardado' : 'Inicia sesión y espera a que cargue tu colección',
          onclick: function (e) { if (window.GeoArmyEspiritusShare) window.GeoArmyEspiritusShare.open(e.currentTarget, 'all'); } }, icon('spark'), el('span', { text: 'Compartir colección' })),
        wishlistEnabled() ? el('button', { type: 'button', id: 'm3fEsShareWishBtn', class: 'm3f-btn m3f-btn-ghost', disabled: !ready ? true : false, title: ready ? 'Crea una imagen con tu lista de deseos guardada' : 'Inicia sesión y espera a que cargue tu colección',
          onclick: function (e) { if (window.GeoArmyEspiritusShare) window.GeoArmyEspiritusShare.open(e.currentTarget, 'wished'); } }, icon('star'), el('span', { text: 'Compartir lista de deseos' })) : null,
        el('button', { type: 'button', id: 'm3fEsResetAsk', class: 'm3f-btn m3f-btn-ghost m3f-es-resetbtn', disabled: !ready ? true : false, onclick: function () { S.confirmReset = true; renderSave(); focusId('m3fEsResetOk'); }, text: 'Reiniciar progreso' })),
      reset));
    host.hidden = false;
  }
  function focusId(id) { var n = $(id); if (n) n.focus(); }
  function refreshAll() { renderChips(); renderBanner(); renderStats(); renderSave(); renderMembers(); renderGrid(); }

  function doSave() {
    if (S.saving || !signedIn() || !S.loaded || !S.adapter) return;
    var changes = E.diffRows(S.saved, S.draft, S.catalog, S.revs);
    if (!changes.length) return;
    var uid = S.session.userId;
    var operation = {};
    S.saving = operation; S.saveError = null; S.notice = null; S.savedNote = ''; renderChips(); renderBanner(); renderSave(); renderGrid();
    announce('Guardando tu progreso.');
    function finish(res) {                                         // aplica lo que el servidor confirmó (aplicado o en conflicto)
      if (S.session && S.session.userId !== uid) return;
      E.applyRows(S.saved, S.revs, (res.applied || []).concat(res.conflicts || []), S.catalog);
      var latest = (res.applied || []).concat(res.conflicts || []).map(function (r) { return r.updated_at; }).filter(Boolean).sort().pop();
      if (latest && (!S.saved.savedAt || latest > S.saved.savedAt)) S.saved.savedAt = latest;
    }
    S.adapter.save(changes, DEVICE, uid).then(function (res) {
      if (S.saving !== operation) return;
      S.saving = false; finish(res);
      var conflicts = (res.conflicts || []).filter(function (r) {   // un «conflicto» cuyo valor del servidor ya coincide con lo marcado no lo es
        var wishDiff = wishlistEnabled() && E.isWished(S.draft, seasonOf(r), itemOf(r)) !== (r.wished === true);
        return E.isOwned(S.draft, r.season && seasonOf(r), itemOf(r)) !== r.owned || E.isMastered(S.draft, seasonOf(r), itemOf(r)) !== r.mastered || wishDiff;
      });
      if (conflicts.length) {
        S.notice = { tone: 'warn', title: 'Otro dispositivo cambió ' + conflicts.length + (conflicts.length === 1 ? ' espíritu' : ' espíritus'),
          text: 'No se sobrescribió nada. Se conservaron tus marcas pendientes sobre lo último guardado: revísalas y vuelve a pulsar «Guardar progreso».' };
        S.savedNote = '';
        announce('Hay ' + conflicts.length + ' cambios en conflicto con otro dispositivo. Revisa y vuelve a guardar.');
      } else {
        S.savedNote = 'Progreso guardado en tu cuenta' + (S.adapter.synthetic ? ' (cuenta sintética de pruebas).' : '.');
        announce('Progreso guardado.');
      }
      refreshAll(); focusId('m3fEsSaveBtn');
    }, function (e) {
      if (S.saving !== operation) return;
      S.saving = false; if (e && e.partial) finish(e.partial);
      S.saveError = errInfo(e);
      if (S.saveError.code === 'auth') { S.keptDraft = true; S.session = { state: 'signed-out' }; }
      refreshAll(); announce('No se pudo guardar el progreso.'); focusId('m3fEsSaveBtn');
    });
  }
  /* Una fila del servidor → (temporada, id de tarjeta) del catálogo actual. */
  function seasonOf(r) { return r.season; }
  function itemOf(r) {
    var sn = S.catalog.seasons.filter(function (x) { return x.id === r.season; })[0];
    var it = sn && sn.items.filter(function (i) { return i.spiritId === r.spirit && i.variant === r.variant; })[0];
    return it ? it.id : null;
  }
  function doDiscard() {
    S.draft = E.cloneProgress(S.saved); S.savedNote = 'Cambios descartados.'; S.notice = null; S.saveError = null;
    refreshAll(); announce('Cambios descartados.');
  }
  function doReset() {
    S.draft = E.emptyProgress(); S.confirmReset = false; S.notice = null;
    S.savedNote = dirty() ? 'Marcas quitadas. Pulsa «Guardar progreso» para confirmarlo o «Descartar cambios» para deshacerlo.' : 'No había marcas que quitar.';
    refreshAll(); announce('Marcas quitadas. Falta guardar.');
  }

  /* ---------- carga y sincronización con la cuenta ---------- */
  function resetProgress() {
    S.saving = false; S.loading = false;
    S.saved = E.emptyProgress(); S.draft = E.emptyProgress(); S.revs = {}; S.orphans = 0; S.loaded = false; S.keptDraft = false;
    S.saveError = null; S.loadError = null; S.notice = null; S.savedNote = ''; S.confirmReset = false;
    S.mem = { enabled: null, busy: false, err: null, list: null, view: null, open: false };
  }
  function applySession(sess) {
    var prevOwner = S.owner;
    S.session = sess;
    if (sess.state === 'signed-in') {
      if (prevOwner && prevOwner !== sess.userId) resetProgress();        // otra cuenta: jamás se arrastran marcas ni cambios ajenos
      S.owner = sess.userId; S.saveError = null;
      loadProgress();
    } else if (S.loaded && dirty()) {
      S.keptDraft = true;                                                 // se conservan en memoria SOLO para la misma cuenta
    } else { resetProgress(); S.owner = null; }
    if (S.catalog) { if (hasItems()) { refreshAll(); } }
  }
  function loadProgress() {
    if (!S.catalog || !S.adapter || !signedIn() || S.loading || S.saving || !hasItems()) return;
    var uid = S.session.userId, first = !S.loaded, operation = {};
    S.loading = operation; S.loadError = null; if (first) { renderChips(); renderBanner(); renderSave(); renderGrid(); }
    S.adapter.load().then(function (res) {
      if (S.loading !== operation) return;
      S.loading = false; S.lastRefresh = Date.now();
      if (!signedIn() || S.session.userId !== uid) return;                // la sesión cambió mientras se cargaba: se descarta
      var server = E.rowsToProgress(res.rows, S.catalog);
      if (first && !S.keptDraft) {
        S.saved = server.progress; S.draft = E.cloneProgress(server.progress);
      } else {
        var wasDirty = dirty(), rb = E.rebase(S.saved, S.draft, server.progress, S.catalog);
        S.saved = server.progress; S.draft = rb.draft; S.keptDraft = false;
        if (rb.conflicts) {
          S.notice = { tone: 'warn', title: 'Otro dispositivo cambió ' + rb.conflicts + (rb.conflicts === 1 ? ' espíritu' : ' espíritus') + ' que también tocaste',
            text: 'Se conservaron tus marcas pendientes sobre lo último guardado. Revísalas y pulsa «Guardar progreso» si son las correctas.' };
          announce('Hay cambios de otro dispositivo en espíritus que también tocaste. Revisa tus marcas.');
        } else if (rb.remoteChanges) {
          S.notice = null;
          S.savedNote = wasDirty ? 'Se actualizó desde otro dispositivo; tus cambios pendientes se mantienen.' : 'Colección actualizada desde otro dispositivo.';
          announce('Colección actualizada desde otro dispositivo.');
        }
      }
      S.revs = server.revs; S.orphans = server.orphans; S.loaded = true; S.owner = uid;
      refreshAll();
    }, function (e) {
      if (S.loading !== operation) return;
      S.loading = false; S.lastRefresh = Date.now();
      if (e && e.code === 'auth') { S.session = { state: 'signed-out' }; if (S.loaded && dirty()) S.keptDraft = true; else resetProgress(); }
      else S.loadError = { code: (e && e.code) || 'server' };
      refreshAll();
    });
  }
  /* Sincronización entre dispositivos: al volver a la pestaña, al recuperar la conexión y cuando otro dispositivo guarda. */
  function softRefresh(force) {
    if (!S.loaded || S.loading || S.saving || !signedIn()) return;
    if (!force && Date.now() - S.lastRefresh < 4000) return;
    loadProgress();
  }
  function startSession() {
    if (!S.adapter) { if (S.catalog) refreshAll(); return; }   // sin adaptador (guardado no habilitado): solo lectura
    S.adapter.session().then(applySession, function (e) { S.session = { state: 'signed-out' }; S.loadError = { code: (e && e.code) || 'server' }; if (S.catalog) refreshAll(); });
    S.adapter.onSession(applySession);
    if (typeof S.adapter.onRemote === 'function') S.adapter.onRemote(function () { softRefresh(true); });
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') softRefresh(false); });
    window.addEventListener('online', function () { softRefresh(true); });
  }

  /* ---------- buscador y filtros ---------- */
  function fillSelect(id, options, value) {
    var sel = $(id); fill(sel, options.map(function (o) { return el('option', { value: o.id, text: o.label }); })); sel.value = value;
  }
  function setupTools() {
    var s = season(); if (s.status === 'coming_soon') return;
    fillSelect('m3fEsVariant', [{ id: 'all', label: 'Todas' }].concat(S.catalog.variants.filter(function (v) { return s.items.some(function (i) { return i.variant === v.id; }); }).map(function (v) { return { id: v.id, label: v.label }; })), 'all');
    fillSelect('m3fEsSpirit', [{ id: 'all', label: 'Todos' }].concat(s.spirits.map(function (sp) { return { id: sp.id, label: sp.name }; })), 'all');
    var gens = E.generationsIn(S.catalog, s), av = E.availabilityIn(s);
    $('m3fEsGenWrap').hidden = !gens.length; $('m3fEsAvailWrap').hidden = !av.length;     // sin datos no se ofrecen filtros vacíos
    fillSelect('m3fEsGen', [{ id: 'all', label: 'Todas' }].concat(gens.map(function (g) { return { id: g.id, label: g.label }; }), s.items.some(function (i) { return !i.generation; }) && gens.length ? [{ id: 'none', label: 'Sin indicar' }] : []), 'all');
    fillSelect('m3fEsAvail', [{ id: 'all', label: 'Todas' }].concat(av), 'all');
    fillSelect('m3fEsStatus', E.STATUSES.filter(function (x) { return x.id !== 'wished' || wishlistEnabled(); }), 'all');
    fillSelect('m3fEsSort', E.SORTS, 'catalog');
    $('m3fEsSearch').value = '';
  }
  function bindTools() {
    var timer;
    $('m3fEsSearch').addEventListener('input', function (e) { S.q = e.target.value; clearTimeout(timer); timer = setTimeout(renderGrid, 90); });
    [['m3fEsVariant', 'variant'], ['m3fEsSpirit', 'spirit'], ['m3fEsGen', 'generation'], ['m3fEsAvail', 'availability'], ['m3fEsStatus', 'status'], ['m3fEsSort', 'sort']].forEach(function (p) {
      $(p[0]).addEventListener('change', function (e) { S[p[1]] = e.target.value; render(); });
    });
    ['Grid', 'List'].forEach(function (k) {
      $('m3fEsView' + k).addEventListener('click', function () { S.view = k === 'Grid' ? 'grid' : 'list'; renderView(); renderGrid(); });
    });
  }
  function renderView() {
    [['Grid', 'grid'], ['List', 'list']].forEach(function (p) {
      var b = $('m3fEsView' + p[0]), on = S.view === p[1]; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  function clearFilters() {
    S.q = ''; S.variant = 'all'; S.spirit = 'all'; S.status = 'all'; S.generation = 'all'; S.availability = 'all'; $('m3fEsSearch').value = '';
    $('m3fEsVariant').value = 'all'; $('m3fEsSpirit').value = 'all'; $('m3fEsStatus').value = 'all'; $('m3fEsGen').value = 'all'; $('m3fEsAvail').value = 'all'; render();
  }

  /* ---------- tarjetas ---------- */
  function placeholderArt() {
    var s = el('span', { class: 'm3f-es-noimg', role: 'img', 'aria-label': 'Imagen pendiente' }, icon('ghost'), el('span', { text: 'Imagen pendiente' })); return s;
  }
  function art(item) {
    if (!item.image) return placeholderArt();
    var img = el('img', { src: E.assetUrl(item.image), alt: '', width: '183', height: '164', loading: 'lazy', decoding: 'async' });
    img.addEventListener('error', function () { if (img.parentNode) img.parentNode.replaceChild(placeholderArt(), img); });
    return img;
  }
  function check(item, kind, on) {
    var id = 'es-' + kind + '-' + item.id, label = kind === 'owned' ? 'Conseguido' : 'Dominado';
    var input = el('input', { type: 'checkbox', id: id, 'data-id': item.id, 'data-kind': kind, checked: on ? true : false, disabled: canEdit() ? false : true, 'aria-label': label + ': ' + item.name });
    input.addEventListener('change', onToggle);
    return el('label', { class: 'm3f-es-check m3f-es-check--' + kind, for: id }, input, el('span', { class: 'm3f-es-box', 'aria-hidden': 'true' }, icon('check')), el('span', { text: label }));
  }
  function wishCheck(item, owned, on) {
    var id = 'es-wished-' + item.id;
    var input = el('input', { type: 'checkbox', id: id, 'data-id': item.id, 'data-kind': 'wished', checked: on ? true : false, disabled: canEdit() && !owned ? false : true, 'aria-label': 'Deseado: ' + item.name });
    input.addEventListener('change', onToggle);
    return el('label', { class: 'm3f-es-check m3f-es-check--wished', for: id, title: owned ? 'Ya lo tienes: no hace falta desearlo' : null }, input, el('span', { class: 'm3f-es-box', 'aria-hidden': 'true' }, icon('star')), el('span', { text: 'Deseado' }));
  }
  function card(item, spiritStat) {
    var o = E.isOwned(S.draft, S.seasonId, item.id), m = E.isMastered(S.draft, S.seasonId, item.id);
    var vcolor = (S.catalog.variants.filter(function (v) { return v.id === item.variant; })[0] || {}).color;
    var wish = wishlistEnabled() ? E.isWished(S.draft, S.seasonId, item.id) : false;
    var c = el('article', { class: 'm3f-es-card' + (o ? ' is-owned' : '') + (m ? ' is-mastered' : '') + (wish ? ' is-wished' : ''), 'data-item': item.id },
      el('div', { class: 'm3f-es-art', 'data-open': item.id }, art(item), el('span', { class: 'm3f-es-vtag', text: item.variantLabel }),
        m ? el('span', { class: 'm3f-es-star' }, icon('star'), el('span', { text: 'Dominado' })) : null,
        item.availability && item.availability !== 'available' ? el('span', { class: 'm3f-es-av m3f-fx-av--' + item.availability, text: E.availabilityLabel(item.availability) }) : null),
      el('div', { class: 'm3f-es-body' },
        el('h3', { class: 'm3f-es-name' }, el('button', { type: 'button', class: 'm3f-es-open', 'data-open': item.id, 'aria-haspopup': 'dialog', 'aria-label': 'Ver ficha de ' + item.name, text: item.name })),
        el('p', { class: 'm3f-es-sub', text: item.spiritName + ' · ' + spiritStat.owned + '/' + spiritStat.total }),
        item.generation ? el('p', { class: 'm3f-es-gen', text: item.info.generationLabel }) : null,
        el('div', { class: 'm3f-es-checks' }, check(item, 'owned', o), check(item, 'mastered', m), wishlistEnabled() ? wishCheck(item, o, wish) : null)));
    setVar(c, '--vc', vcolor); return c;
  }
  /* Marcar/desmarcar (tarjetas y ficha comparten esta ruta): solo cambia el borrador; se guarda con «Guardar progreso». */
  function applyToggle(id, kind, on) {
    if (!canEdit()) return false;
    if (kind === 'wished') { if (!wishlistEnabled() || !E.setWished(S.draft, S.seasonId, id, on)) return false; }
    else if (kind === 'owned') E.setOwned(S.draft, S.seasonId, id, on); else E.setMastered(S.draft, S.seasonId, id, on);
    S.savedNote = ''; S.confirmReset = false; S.saveError = null; S.notice = null;
    renderChips(); renderBanner(); renderStats(); renderSave(); renderGrid();
    return true;
  }
  function onToggle(e) {
    var keep = e.target.id;
    if (!applyToggle(e.target.getAttribute('data-id'), e.target.getAttribute('data-kind'), e.target.checked)) { e.target.checked = !e.target.checked; return; }
    focusId(keep);
  }
  function editHint() {
    if (!S.adapter) return 'El guardado no está disponible ahora: puedes ver la ficha, pero no marcar.';
    if (!S.session) return 'Comprobando tu sesión…';
    if (!signedIn()) return 'Inicia sesión para marcar y guardar tu colección.';
    if (S.saving) return 'Guardando tu progreso…';
    if (!S.loaded) return S.loadError ? 'No se pudo cargar tu colección.' : 'Cargando tu colección…';
    return '';
  }
  function openFromGrid(e) {
    var t = e.target.closest ? e.target.closest('[data-open]') : null; if (!t || !window.GeoArmyEspiritusFicha) return;
    window.GeoArmyEspiritusFicha.open(t.getAttribute('data-open'), t.matches('button') ? t : (t.closest('.m3f-es-card') || t).querySelector('.m3f-es-open'));
  }
  function renderGrid() {
    var s = season(), host = $('m3fEsGrid'), state = $('m3fEsState'), count = $('m3fEsCount');
    if (s.status === 'coming_soon') return;
    var items = E.filterItems(s, S.draft, { q: S.q, variant: S.variant, spirit: S.spirit, status: S.status, generation: S.generation, availability: S.availability, sort: S.sort });
    var stats = E.seasonStats(s, S.draft, S.catalog), bySp = {}; stats.bySpirit.forEach(function (x) { bySp[x.id] = x; });
    count.textContent = 'Mostrando ' + items.length + ' de ' + s.items.length + ' espíritus';
    host.className = 'm3f-es-grid' + (S.view === 'list' ? ' is-list' : '');
    if (!items.length) {
      fill(host); host.hidden = true;
      fill(state, el('div', { class: 'm3f-empty' }, icon('search'), el('strong', { text: 'Ningún espíritu coincide' }),
        el('span', { class: 'm3f-dim', text: 'Prueba con otra búsqueda o quita los filtros.' }),
        el('button', { type: 'button', class: 'm3f-btn m3f-btn-ghost', onclick: clearFilters, text: 'Limpiar filtros' })));
      state.className = 'm3f-es-state'; return;
    }
    fill(state); state.className = 'm3f-es-state';
    fill(host, items.map(function (i) { return card(i, bySp[i.spiritId]); })); host.hidden = false;
    S.visible = items; if (window.GeoArmyEspiritusFicha) window.GeoArmyEspiritusFicha.refresh();
  }

  /* ---------- estados ---------- */
  function showComing(s) {
    ['m3fEsStats', 'm3fEsSave', 'm3fEsTools', 'm3fEsGrid', 'm3fEsCal'].forEach(function (id) { $(id).hidden = true; });
    fill($('m3fEsGrid'));
    var msg = s.message || ('Próximamente — Nueva colección de ' + s.label);
    fill($('m3fEsState'), el('div', { class: 'm3f-empty m3f-es-coming' }, icon('clock'), el('strong', { text: msg }),
      el('span', { class: 'm3f-dim', text: 'Los espíritus aparecerán aquí en cuanto se publiquen.' })));
    $('m3fEsState').className = 'm3f-es-state';
  }
  function showError() {
    ['m3fEsStats', 'm3fEsSave', 'm3fEsTools', 'm3fEsGrid'].forEach(function (id) { $(id).hidden = true; });
    fill($('m3fEsGrid'));
    fill($('m3fEsSeasons')); $('m3fEsMain').setAttribute('aria-busy', 'false');
    fill($('m3fEsState'), el('div', { class: 'm3f-empty', role: 'alert' }, icon('alert'), el('strong', { text: 'No se pudo cargar el catálogo de espíritus' }),
      el('span', { class: 'm3f-dim', text: 'Revisa tu conexión e inténtalo de nuevo. Tu progreso guardado no se ha tocado.' }),
      el('button', { type: 'button', class: 'm3f-btn m3f-btn-primary', onclick: load, text: 'Reintentar' })));
    $('m3fEsState').className = 'm3f-es-state'; renderChips();
  }
  function showLoading() {
    var sk = []; for (var i = 0; i < 6; i++) sk.push(el('div', { class: 'm3f-es-card is-skel' }, el('span', { class: 'm3f-skel s-art' }), el('span', { class: 'm3f-skel s-name' }), el('span', { class: 'm3f-skel s-line' })));
    fill($('m3fEsState'), el('div', { class: 'm3f-es-grid', 'aria-hidden': 'true' }, sk)); $('m3fEsState').className = 'm3f-es-state is-loading';
  }

  /* ---------- render principal ---------- */
  function render() {
    var s = season(); $('m3fEsMain').setAttribute('aria-busy', 'false');
    renderChips(); renderBanner(); renderCredit(); renderPending();
    if (s.status === 'coming_soon') { showComing(s); return; }
    $('m3fEsTools').hidden = false; fill($('m3fEsState')); $('m3fEsState').className = 'm3f-es-state';
    renderView(); renderStats(); renderSave(); renderCalendar(); renderMembers(); renderGrid();
  }
  /* ---------- espíritus anunciados sin combinación espíritu–variante confirmada (solo lectura: sin tarjeta, sin marcas, sin guardado) ---------- */
  function renderPending() {
    var host = $('m3fEsPending'); if (!host) return;
    var s = S.catalog && season(), list = (s && s.pending) || [];
    if (!list.length) { host.hidden = true; fill(host); return; }
    var src = {}; (S.catalog.sources || []).forEach(function (x) { src[x.id] = x; });
    var rows = list.map(function (p) {
      var i = p.info || {};
      return el('li', { class: 'm3f-cal-row' }, el('strong', { text: p.name }),
        i.generationLabel ? el('span', { class: 'm3f-cal-type', text: i.generationLabel }) : null,
        i.ability && i.ability.text ? el('span', { class: 'm3f-dim m3f-cal-note', text: (i.ability.name ? i.ability.name + ': ' : '') + i.ability.text }) : null);
    });
    var vars = (S.catalog.variants || []).filter(function (v) { return v.effect; }).map(function (v) {
      return el('li', { class: 'm3f-cal-row' }, el('strong', { text: v.label }), el('span', { class: 'm3f-dim m3f-cal-note', text: v.effect }));
    });
    var used = {}; list.forEach(function (p) { if (p.info && p.info.source) used[p.info.source] = true; }); (S.catalog.variants || []).forEach(function (v) { if (v.source) used[v.source] = true; });
    var notes = Object.keys(used).map(function (id) { var x = src[id]; if (!x) return null;
      return el('p', { class: 'm3f-fineprint' }, 'Fuente de los datos: ', x.url ? el('a', { href: x.url, target: '_blank', rel: 'noopener noreferrer', text: x.label }) : x.label, x.date ? ' (' + E.formatDate(x.date) + ')' : '', x.note ? '. ' + x.note : ''); });
    var kids = [el('h2', { class: 'm3f-hs-sub', id: 'm3fEsPendTitle', text: 'Espíritus anunciados · variantes por confirmar' }),
      el('p', { class: 'm3f-dim', text: 'Todavía no están confirmadas las combinaciones de espíritu y variante, así que por ahora no se pueden marcar ni guardar. Rareza, imágenes y fechas siguen pendientes.' }),
      el('ul', { class: 'm3f-cal-list' }, rows)];
    if (vars.length) kids.push(el('h3', { class: 'm3f-cal-weekhead', text: 'Variantes anunciadas' }), el('ul', { class: 'm3f-cal-list' }, vars));
    fill(host, kids.concat(notes)); host.hidden = false;
  }
  /* ---------- calendario semanal de llegadas, regresos y retiradas (solo con fechas del catálogo; nunca inventadas) ---------- */
  function renderCalendar() {
    var host = $('m3fEsCal'), s = season();
    if (!host) return;
    if (!s || s.status === 'coming_soon' || !(s.calendar || []).length) { host.hidden = true; fill(host); return; }
    var view = E.calendarWeeks(s, E.isoToday()), byItem = {}; s.items.forEach(function (i) { byItem[i.id] = i; });
    function row(c) {
      var sp = byItem[c.itemIds[0]], label = sp ? sp.spiritName + (c.variant && sp.variantLabel ? ' · ' + sp.variantLabel : '') : c.spiritId;
      return el('li', { class: 'm3f-cal-row' }, el('time', { class: 'm3f-cal-date', datetime: c.date, text: E.formatDate(c.date) }),
        el('span', { class: 'm3f-cal-type m3f-cal-type--' + c.type, text: c.typeLabel }),
        el('button', { type: 'button', class: 'm3f-cal-name m3f-es-open', 'data-open': c.itemIds[0], 'aria-haspopup': 'dialog', text: label }),
        c.note ? el('span', { class: 'm3f-dim m3f-cal-note', text: c.note }) : null,
        c.source ? el('a', { class: 'm3f-cal-src', href: c.source, target: '_blank', rel: 'noopener noreferrer', text: 'Fuente oficial' }) : null);
    }
    function week(w) {
      return el('section', { class: 'm3f-cal-week' + (w.current ? ' is-current' : ''), 'data-week': w.start, 'aria-label': 'Semana del ' + E.formatDate(w.start) + ' al ' + E.formatDate(w.end) },
        el('h3', { class: 'm3f-cal-weekhead' }, el('span', { text: 'Semana del ' + E.formatDate(w.start) + ' al ' + E.formatDate(w.end) }), w.current ? el('span', { class: 'm3f-cal-now', text: 'Esta semana' }) : null),
        el('ul', { class: 'm3f-cal-list' }, w.entries.map(row)));
    }
    var kids = [el('h2', { class: 'm3f-hs-sub', id: 'm3fEsCalTitle', text: 'Calendario semanal: llegadas, regresos y retiradas' })];
    if (view.weeks.length) view.weeks.forEach(function (w) { kids.push(week(w)); });
    else kids.push(el('p', { class: 'm3f-dim', text: 'No hay próximas fechas confirmadas.' }));
    if (view.past.length) kids.push(el('details', { class: 'm3f-cal-past' }, el('summary', { text: 'Semanas pasadas (' + view.past.length + ')' }), view.past.map(week)));
    fill(host, kids); host.hidden = false;
  }
  /* ---------- listas de deseos de otros miembros (voluntario, solo lectura) ---------- */
  var MEM_ERR = {
    auth: 'Tu sesión terminó. Inicia sesión de nuevo.', rate: 'Demasiadas consultas seguidas. Espera un minuto.', network: 'No se pudo conectar. Inténtalo de nuevo.',
    unavailable: 'Esta lista ya no está disponible: el miembro dejó de compartirla o no tiene deseos pendientes.', invalid: 'No se pudo completar la consulta.', server: 'Hubo un error del servidor. Inténtalo más tarde.'
  };
  function memErr(e) { return MEM_ERR[e && e.code] ? e.code : 'server'; }
  function memRun(task, onOk) {
    if (S.mem.busy) return; var uid = S.session && S.session.userId;
    S.mem.busy = true; S.mem.err = null; renderMembers();
    task().then(function (r) { S.mem.busy = false; if (!signedIn() || S.session.userId !== uid) return; onOk(r); renderMembers(); },
      function (e) { S.mem.busy = false; if (e && e.code === 'auth') { renderMembers(); return; } S.mem.err = memErr(e); if (S.mem.err === 'unavailable') S.mem.view = null; renderMembers(); });
  }
  function loadSharing() {
    if (S.mem.enabled !== null || S.mem.busy) return;
    memRun(function () { return S.adapter.sharingGet(); }, function (r) { S.mem.enabled = r.enabled; });
  }
  function toggleSharing(on) { var uid = S.session.userId; memRun(function () { return S.adapter.sharingSet(on, uid); }, function (r) { S.mem.enabled = r.enabled; }); }
  function openMembers() { S.mem.open = true; S.mem.view = null; memRun(function () { return S.adapter.membersList(); }, function (r) { S.mem.list = r.members; }); }
  function openMember(id) { memRun(function () { return S.adapter.memberGet(id); }, function (r) { S.mem.view = r; }); }
  function renderMembers() {
    var host = $('m3fEsMembers'); if (!host) return;
    var s = S.catalog && season();
    if (!membersEnabled() || !signedIn() || !s || s.status === 'coming_soon') { host.hidden = true; fill(host); return; }
    if (S.mem.enabled === null && !S.mem.busy && !S.mem.err) setTimeout(loadSharing, 0);
    var m = S.mem, kids = [el('h2', { class: 'm3f-hs-sub', id: 'm3fEsMembersTitle', text: 'Listas de deseos de otros miembros' }),
      el('p', { class: 'm3f-dim', text: 'Es voluntario y está desactivado por defecto. Si lo activas, los miembros con sesión podrán ver solo los espíritus que deseas y aún no tienes (nunca lo que ya tienes ni lo que dominas). Puedes desactivarlo cuando quieras y deja de verse al instante.' }),
      el('label', { class: 'm3f-check m3f-es-share-toggle' },
        el('input', { type: 'checkbox', id: 'm3fEsShareOn', checked: m.enabled === true ? true : null, disabled: m.enabled === null || m.busy ? true : null,
          onchange: function (e) { toggleSharing(e.target.checked); } }),
        el('span', { text: 'Permitir que otros miembros vean mi lista de deseos' }))];
    if (m.err) kids.push(el('p', { class: 'm3f-es-memerr', role: 'alert', text: MEM_ERR[m.err] }));
    if (m.view) {
      var items = m.view.rows.filter(function (r) { return r.season === s.id; }).map(function (r) { return s.items.filter(function (i) { return i.spiritId === r.spirit && i.variant === r.variant; })[0]; }).filter(Boolean);
      kids.push(el('div', { class: 'm3f-es-memview' },
        el('h3', { text: 'Lista de deseos de ' + m.view.member.name }),
        items.length ? el('ul', { class: 'm3f-es-memlist' }, items.map(function (i) { return el('li', {}, el('button', { type: 'button', class: 'm3f-es-open', 'data-open': i.id, 'aria-haspopup': 'dialog', text: i.name })); }))
          : el('p', { class: 'm3f-dim', text: 'Sus deseos no están en esta colección.' }),
        el('button', { type: 'button', class: 'm3f-btn m3f-btn-ghost', id: 'm3fEsMemBack', onclick: function () { S.mem.view = null; renderMembers(); focusId('m3fEsMemOpen'); }, text: 'Volver a la lista' })));
    } else if (m.open && m.list) {
      kids.push(m.list.length
        ? el('ul', { class: 'm3f-es-memlist', 'aria-label': 'Miembros que comparten su lista' }, m.list.map(function (x) { return el('li', {}, el('button', { type: 'button', class: 'm3f-btn m3f-btn-ghost m3f-es-mem', 'data-member': x.id, disabled: m.busy ? true : null, onclick: function () { openMember(x.id); },
          text: x.name + ' · ' + x.wished + (x.wished === 1 ? ' deseo' : ' deseos') })); }))
        : el('p', { class: 'm3f-dim', id: 'm3fEsMemEmpty', text: 'Todavía nadie comparte su lista de deseos.' }));
    }
    if (!m.view) kids.push(el('div', { class: 'm3f-actions' }, el('button', { type: 'button', id: 'm3fEsMemOpen', class: 'm3f-btn m3f-btn-ghost', disabled: m.busy ? true : null, onclick: openMembers, text: m.open ? 'Actualizar lista de miembros' : 'Ver listas de otros miembros' })));
    fill(host, kids); host.hidden = false;
  }
  function renderCredit() {
    var s = season(), c = s && s.imageCredit;
    $('m3fEsCredit').textContent = c ? ('Imágenes: ' + c.source + (c.owner ? ' Propiedad de ' + c.owner + '.' : '') + (c.permission ? ' ' + c.permission : '')) : '';
    $('m3fEsCredit').hidden = !c;
    if (S.catalog.disclaimer) $('m3fEsLegal').textContent = S.catalog.disclaimer;
  }
  function rules() {
    var r = [
      'Cada tarjeta es un espíritu en una variante (las variantes las define el catálogo). «Conseguido» y «Dominado» se marcan por separado en cada una.',
      'Dominar un espíritu implica tenerlo: al marcar «Dominado» se marca también «Conseguido», y al quitar «Conseguido» se quita «Dominado».',
      'El porcentaje de colección es conseguidos ÷ total de espíritus de la colección.',
      'Tus marcas NO se guardan solas: pulsa «Guardar progreso». Se guardan en tu cuenta de GEO ARMY (hace falta iniciar sesión), aparecen en todos tus dispositivos y se conservan al cerrar sesión. Nadie más puede ver ni cambiar tu colección. No dan recompensas.' + (IS_TEST ? ' En TEST se usa una cuenta sintética y un servidor simulado en este navegador.' : ''),
      'Si guardas desde dos dispositivos a la vez, nada se sobrescribe en silencio: la página te avisa de lo que cambió en el otro y conserva tus marcas pendientes para que las revises.',
      'Mientras no haya espíritus publicados (hoy, la colección de Infinite S1) se muestra «Próximamente»: no se inventan espíritus, cantidades, variantes, fechas ni ubicaciones. Todo dato (generación, disponibilidad, habilidad, ubicación, calendario) sale del catálogo y solo aparece si está confirmado.',
      'Disponibilidad: «Disponible», «Próximamente» o «Retirado temporalmente». El calendario muestra cuándo llega, regresa o se retira un espíritu, siempre con fecha y fuente oficial.',
      'Lista de deseos: marca «Deseado» en los espíritus que aún no tienes (lo que ya tienes no se puede desear, y al conseguirlo sale de la lista). Se guarda con «Guardar progreso» y puedes compartirla como imagen.',
      'Los espíritus nuevos se añaden desde el catálogo (data/espiritus.json) sin tocar la página. Cuando el catálogo cambia, tu progreso se conserva: las marcas de elementos retirados se guardan igualmente por si vuelven.'
    ];
    fill($('m3fEsRules'), r.map(function (t) { return el('li', { text: t }); }));
  }

  /* ---------- carga ---------- */
  function load() {
    showLoading(); $('m3fEsMain').setAttribute('aria-busy', 'true');
    /* Vista protegida OWNER: el catálogo viaja dentro de la página (el iframe aislado no puede hacer peticiones). */
    var embedded = document.getElementById('gafCatalog');
    (embedded ? new Promise(function (res, rej) { try { res(JSON.parse(embedded.textContent)); } catch (e) { rej(e); } })
      : fetch(CATALOG_URL, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }))
      .then(function (raw) {
        S.catalog = E.normalizeCatalog(raw);
        resetProgress();
        var want = (location.hash || '').replace('#', '');
        var first = S.catalog.seasons.filter(function (s) { return s.status === 'available'; })[0] || S.catalog.seasons[0];
        S.seasonId = S.catalog.seasons.some(function (s) { return s.id === want; }) ? want : first.id;
        renderSeasons(); setupTools(); render();
        if (S.session && signedIn()) { S.owner = null; loadProgress(); }
      })
      .catch(function () { S.catalog = null; showError(); });
  }

  /* Aviso oficial de Epic (Fan Content Policy 1.10) en inglés: debe estar siempre en la página. Si la vista entregada no lo trae (versiones anteriores del HTML), se añade aquí. */
  function ensureEpicNotice() {
    var es = $('m3fEsLegal'); if (!es || $('m3fEsLegalEn') || !es.parentNode) return;
    var p = document.createElement('p'); p.className = 'm3f-fineprint'; p.id = 'm3fEsLegalEn'; p.lang = 'en'; p.textContent = E.EPIC_NOTICE_EN;
    es.parentNode.insertBefore(p, es.nextSibling);
  }
  function init() {
    ensureEpicNotice();
    rules(); bindTools();
    $('m3fEsSeasons').addEventListener('keydown', onSeasonKeys);
    window.addEventListener('hashchange', function () {
      var want = (location.hash || '').replace('#', '');
      if (S.catalog && want !== S.seasonId && S.catalog.seasons.some(function (x) { return x.id === want; })) selectSeason(want, false);
    });
    window.addEventListener('beforeunload', function (e) { if (dirty()) { e.preventDefault(); e.returnValue = ''; } });
    $('m3fEsGrid').addEventListener('click', openFromGrid);
    $('m3fEsCal').addEventListener('click', openFromGrid);
    $('m3fEsMembers').addEventListener('click', openFromGrid);
    S.adapter = P && P.pick ? P.pick() : null;
    startSession();
    renderChips(); load();
  }
  /* API para los módulos de ficha y de compartir (solo lectura de estado + el mismo toggle que usan las tarjetas). */
  window.GeoArmyEspiritusUI = {
    reload: load, state: S, canEdit: canEdit, editHint: editHint, toggle: applyToggle,
    wishlistEnabled: wishlistEnabled, isWished: function (id) { return wishlistEnabled() && E.isWished(S.draft, S.seasonId, id); },
    toggleWish: function (id, on) { return applyToggle(id, 'wished', on); },
    visibleItems: function () { return S.visible || []; },
    isOwned: function (id) { return E.isOwned(S.draft, S.seasonId, id); },
    isMastered: function (id) { return E.isMastered(S.draft, S.seasonId, id); },
    /* Solo lo GUARDADO (nunca el borrador) y sin datos de cuenta: lo usa «Compartir colección». */
    savedSnapshot: function () { return { catalog: S.catalog, seasonId: S.seasonId, saved: S.saved, dirty: dirty(), ready: signedIn() && S.loaded }; }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();

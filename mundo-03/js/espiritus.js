/* Mundo 03 — Fortnite · Controlador de «Espíritus».
   Pinta el catálogo (data/espiritus.json, normalizado por js/fortnite-espiritus.js) y gestiona el progreso del usuario.
   El progreso se GUARDA A MANO («Guardar progreso») en localStorage; en TEST, env.js aísla ese almacenamiento con el prefijo «gaf-test:».
   No usa estadísticas de Fortnite, Supabase ni ninguna API. Todo texto se inserta con textContent (DOM seguro). */
(function () {
  'use strict';
  var UI = window.GeoArmyUI, E = window.GeoArmyEspiritus;
  if (!UI || !E) return;
  var el = UI.el, fill = UI.fill, icon = UI.icon, chip = UI.chip, announce = UI.announce;
  var IS_TEST = !!window.__GAF_TEST_ENV__;
  var CATALOG_URL = 'data/espiritus.json';
  var STORE_KEY = 'm3f:espiritus:progress';

  UI.ICONS.ghost = '<path d="M6 20.5V10.5a6 6 0 0 1 12 0v10l-2-1.8-2 1.8-2-1.8-2 1.8-2-1.8z"/><circle cx="9.9" cy="10.6" r=".9"/><circle cx="14.1" cy="10.6" r=".9"/>';
  UI.ICONS.save = '<path d="M5 4.5h11.5L19.5 7.5V19a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1V5.5a1 1 0 0 1 1-1z"/><path d="M8 4.5v4.5h7V4.5"/><path d="M8 20v-6h8v6"/>';
  UI.ICONS.star = '<path d="M12 3.6l2.4 5 5.5.8-4 3.9.9 5.5-4.8-2.6-4.9 2.6.9-5.5-4-3.9 5.5-.8z"/>';
  UI.ICONS.undo = '<path d="M9 7L4.5 11.5 9 16"/><path d="M5 11.5h8.5a5.5 5.5 0 0 1 0 11"/>';

  var $ = function (id) { return document.getElementById(id); };
  var S = { catalog: null, saved: null, draft: null, seasonId: null, q: '', variant: 'all', spirit: 'all', status: 'all', sort: 'catalog', view: 'grid',
    storageOk: true, corrupt: false, confirmReset: false, savedNote: '' };

  /* ---------- almacenamiento ---------- */
  var store = {
    get: function () { try { return window.localStorage.getItem(STORE_KEY); } catch (e) { S.storageOk = false; return null; } },
    set: function (v) { try { window.localStorage.setItem(STORE_KEY, v); return true; } catch (e) { S.storageOk = false; return false; } },
    del: function () { try { window.localStorage.removeItem(STORE_KEY); return true; } catch (e) { S.storageOk = false; return false; } }
  };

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
    if (IS_TEST) list.push(chip('test', 'flask', 'TEST · progreso solo en este navegador'));
    if (!S.catalog) { fill($('m3fChips'), list); return; }
    if (dirty()) list.push(chip('warn', 'alert', 'Cambios sin guardar'));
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
    if (!S.storageOk) b.push(banner('err', 'alert', 'No se puede guardar en este navegador',
      'El almacenamiento local está bloqueado o lleno: puedes marcar espíritus, pero el progreso se perderá al cerrar la página.'));
    if (S.corrupt) b.push(banner('warn', 'alert', 'El progreso guardado no se pudo leer',
      'Estaba dañado, así que empiezas con la colección vacía. Si guardas ahora, se sustituirá.'));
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
    S.seasonId = id; S.q = ''; S.variant = 'all'; S.spirit = 'all'; S.status = 'all'; S.sort = 'catalog'; S.confirmReset = false;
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
      statCard('Dominados', st.mastered + ' / ' + st.total, E.formatPct(st.mastered, st.total) + ' de la colección', pctM)),
      el('h2', { class: 'm3f-hs-sub', text: 'Por variante' }), variants);
    host.hidden = false;
  }

  /* ---------- guardado manual ---------- */
  function renderSave() {
    var host = $('m3fEsSave'), s = season();
    if (s.status === 'coming_soon') { host.hidden = true; return; }
    var d = dirty(), note;
    if (!S.storageOk) note = 'No se puede guardar en este navegador.';
    else if (d) note = 'Tienes cambios sin guardar. El progreso no se guarda solo.';
    else if (S.savedNote) note = S.savedNote;
    else note = S.saved.savedAt ? 'Todo guardado.' : 'Marca los espíritus que tienes y pulsa «Guardar progreso».';
    var reset = S.confirmReset
      ? el('div', { class: 'm3f-confirm', role: 'alertdialog', 'aria-label': 'Confirmar reinicio' },
          el('p', { text: '¿Borrar TODO el progreso guardado de todas las temporadas? No se puede deshacer.' }),
          el('div', { class: 'm3f-actions' },
            el('button', { type: 'button', class: 'm3f-btn m3f-btn-danger', id: 'm3fEsResetOk', onclick: doReset, text: 'Sí, borrar todo' }),
            el('button', { type: 'button', class: 'm3f-btn m3f-btn-ghost', onclick: function () { S.confirmReset = false; renderSave(); focusId('m3fEsResetAsk'); }, text: 'Cancelar' })))
      : null;
    fill(host, el('div', { class: 'm3f-card m3f-es-savecard' },
      el('p', { class: 'm3f-es-savenote' + (d ? ' is-dirty' : ''), role: 'status', text: note }),
      el('div', { class: 'm3f-actions m3f-es-saveactions' },
        el('button', { type: 'button', id: 'm3fEsSaveBtn', class: 'm3f-btn m3f-btn-primary', disabled: !d || !S.storageOk ? true : false, onclick: doSave }, icon('save'), el('span', { text: 'Guardar progreso' })),
        el('button', { type: 'button', id: 'm3fEsDiscard', class: 'm3f-btn m3f-btn-ghost', disabled: !d, onclick: doDiscard }, icon('undo'), el('span', { text: 'Descartar cambios' })),
        el('button', { type: 'button', id: 'm3fEsResetAsk', class: 'm3f-btn m3f-btn-ghost m3f-es-resetbtn', onclick: function () { S.confirmReset = true; renderSave(); focusId('m3fEsResetOk'); }, text: 'Reiniciar progreso' })),
      reset));
    host.hidden = false;
  }
  function focusId(id) { var n = $(id); if (n) n.focus(); }
  function doSave() {
    var at = new Date().toISOString(), text = E.serializeProgress(S.draft, S.catalog, at);
    if (!store.set(text)) { renderBanner(); renderSave(); renderChips(); announce('No se pudo guardar el progreso en este navegador.'); return; }
    S.saved = E.parseProgress(text, S.catalog).progress; S.draft = E.cloneProgress(S.saved); S.corrupt = false;
    S.savedNote = 'Progreso guardado' + (IS_TEST ? ' en este navegador (almacenamiento de pruebas aislado).' : ' en este navegador.');
    renderBanner(); renderChips(); renderSave(); focusId('m3fEsSaveBtn'); announce('Progreso guardado.');
  }
  function doDiscard() {
    S.draft = E.cloneProgress(S.saved); S.savedNote = 'Cambios descartados.';
    render(); announce('Cambios descartados.');
  }
  function doReset() {
    store.del(); S.saved = E.emptyProgress(); S.draft = E.emptyProgress(); S.confirmReset = false; S.corrupt = false; S.savedNote = 'Progreso reiniciado.';
    renderBanner(); render(); announce('Progreso reiniciado.');
  }

  /* ---------- buscador y filtros ---------- */
  function fillSelect(id, options, value) {
    var sel = $(id); fill(sel, options.map(function (o) { return el('option', { value: o.id, text: o.label }); })); sel.value = value;
  }
  function setupTools() {
    var s = season(); if (s.status === 'coming_soon') return;
    fillSelect('m3fEsVariant', [{ id: 'all', label: 'Todas' }].concat(S.catalog.variants.filter(function (v) { return s.items.some(function (i) { return i.variant === v.id; }); }).map(function (v) { return { id: v.id, label: v.label }; })), 'all');
    fillSelect('m3fEsSpirit', [{ id: 'all', label: 'Todos' }].concat(s.spirits.map(function (sp) { return { id: sp.id, label: sp.name }; })), 'all');
    fillSelect('m3fEsStatus', E.STATUSES, 'all');
    fillSelect('m3fEsSort', E.SORTS, 'catalog');
    $('m3fEsSearch').value = '';
  }
  function bindTools() {
    var timer;
    $('m3fEsSearch').addEventListener('input', function (e) { S.q = e.target.value; clearTimeout(timer); timer = setTimeout(renderGrid, 90); });
    [['m3fEsVariant', 'variant'], ['m3fEsSpirit', 'spirit'], ['m3fEsStatus', 'status'], ['m3fEsSort', 'sort']].forEach(function (p) {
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
    S.q = ''; S.variant = 'all'; S.spirit = 'all'; S.status = 'all'; $('m3fEsSearch').value = '';
    $('m3fEsVariant').value = 'all'; $('m3fEsSpirit').value = 'all'; $('m3fEsStatus').value = 'all'; render();
  }

  /* ---------- tarjetas ---------- */
  function placeholderArt() {
    var s = el('span', { class: 'm3f-es-noimg', role: 'img', 'aria-label': 'Imagen pendiente' }, icon('ghost'), el('span', { text: 'Imagen pendiente' })); return s;
  }
  function art(item) {
    if (!item.image) return placeholderArt();
    var img = el('img', { src: item.image, alt: '', width: '183', height: '164', loading: 'lazy', decoding: 'async' });
    img.addEventListener('error', function () { if (img.parentNode) img.parentNode.replaceChild(placeholderArt(), img); });
    return img;
  }
  function check(item, kind, on) {
    var id = 'es-' + kind + '-' + item.id, label = kind === 'owned' ? 'Conseguido' : 'Dominado';
    var input = el('input', { type: 'checkbox', id: id, 'data-id': item.id, 'data-kind': kind, checked: on ? true : false, 'aria-label': label + ': ' + item.name });
    input.addEventListener('change', onToggle);
    return el('label', { class: 'm3f-es-check m3f-es-check--' + kind, for: id }, input, el('span', { class: 'm3f-es-box', 'aria-hidden': 'true' }, icon('check')), el('span', { text: label }));
  }
  function card(item, spiritStat) {
    var o = E.isOwned(S.draft, S.seasonId, item.id), m = E.isMastered(S.draft, S.seasonId, item.id);
    var vcolor = (S.catalog.variants.filter(function (v) { return v.id === item.variant; })[0] || {}).color;
    var c = el('article', { class: 'm3f-es-card' + (o ? ' is-owned' : '') + (m ? ' is-mastered' : ''), 'data-item': item.id },
      el('div', { class: 'm3f-es-art' }, art(item), el('span', { class: 'm3f-es-vtag', text: item.variantLabel }),
        m ? el('span', { class: 'm3f-es-star' }, icon('star'), el('span', { text: 'Dominado' })) : null),
      el('div', { class: 'm3f-es-body' },
        el('h3', { class: 'm3f-es-name', text: item.name }),
        el('p', { class: 'm3f-es-sub', text: item.spiritName + ' · ' + spiritStat.owned + '/' + spiritStat.total }),
        el('div', { class: 'm3f-es-checks' }, check(item, 'owned', o), check(item, 'mastered', m))));
    setVar(c, '--vc', vcolor); return c;
  }
  function onToggle(e) {
    var id = e.target.getAttribute('data-id'), kind = e.target.getAttribute('data-kind'), on = e.target.checked;
    if (kind === 'owned') E.setOwned(S.draft, S.seasonId, id, on); else E.setMastered(S.draft, S.seasonId, id, on);
    S.savedNote = ''; S.confirmReset = false;
    var keep = e.target.id;
    renderChips(); renderStats(); renderSave(); renderGrid();
    focusId(keep);
  }
  function renderGrid() {
    var s = season(), host = $('m3fEsGrid'), state = $('m3fEsState'), count = $('m3fEsCount');
    if (s.status === 'coming_soon') return;
    var items = E.filterItems(s, S.draft, { q: S.q, variant: S.variant, spirit: S.spirit, status: S.status, sort: S.sort });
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
  }

  /* ---------- estados ---------- */
  function showComing(s) {
    ['m3fEsStats', 'm3fEsSave', 'm3fEsTools', 'm3fEsGrid'].forEach(function (id) { $(id).hidden = true; });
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
    renderChips(); renderBanner(); renderCredit();
    if (s.status === 'coming_soon') { showComing(s); return; }
    $('m3fEsTools').hidden = false; fill($('m3fEsState')); $('m3fEsState').className = 'm3f-es-state';
    renderView(); renderStats(); renderSave(); renderGrid();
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
      'Tus marcas NO se guardan solas: pulsa «Guardar progreso». ' + (IS_TEST ? 'En TEST se guardan solo en este navegador, en un almacenamiento aislado de pruebas.' : 'Se guardan solo en este navegador.') + ' No se envían a ningún servidor ni dan recompensas.',
      'Mientras no haya espíritus publicados (hoy, la colección de Infinite S1) se muestra «Próximamente»: no se inventan espíritus, cantidades ni variantes.',
      'Los espíritus nuevos se añaden desde el catálogo (data/espiritus.json) sin tocar la página: tu progreso guardado se conserva.'
    ];
    fill($('m3fEsRules'), r.map(function (t) { return el('li', { text: t }); }));
  }

  /* ---------- carga ---------- */
  function load() {
    showLoading(); $('m3fEsMain').setAttribute('aria-busy', 'true');
    fetch(CATALOG_URL, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (raw) {
        S.catalog = E.normalizeCatalog(raw);
        var parsed = E.parseProgress(store.get(), S.catalog); S.corrupt = parsed.corrupt;
        S.saved = parsed.progress; S.draft = E.cloneProgress(S.saved);
        var want = (location.hash || '').replace('#', '');
        var first = S.catalog.seasons.filter(function (s) { return s.status === 'available'; })[0] || S.catalog.seasons[0];
        S.seasonId = S.catalog.seasons.some(function (s) { return s.id === want; }) ? want : first.id;
        renderSeasons(); setupTools(); render();
      })
      .catch(function () { S.catalog = null; showError(); });
  }

  function init() {
    rules(); bindTools();
    $('m3fEsSeasons').addEventListener('keydown', onSeasonKeys);
    window.addEventListener('hashchange', function () {
      var want = (location.hash || '').replace('#', '');
      if (S.catalog && want !== S.seasonId && S.catalog.seasons.some(function (x) { return x.id === want; })) selectSeason(want, false);
    });
    window.addEventListener('beforeunload', function (e) { if (dirty()) { e.preventDefault(); e.returnValue = ''; } });
    renderChips(); load();
  }
  window.GeoArmyEspiritusUI = { reload: load, state: S };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();

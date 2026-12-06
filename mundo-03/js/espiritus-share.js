/* Mundo 03 — Fortnite · «Compartir colección» de Espíritus. Apto para producción.
   Genera una imagen PNG (canvas, en el navegador: no se sube nada a ningún servidor) con el logo de GEO ARMY, la temporada, las imágenes,
   los nombres y el porcentaje de progreso. Reglas:
   · Usa ÚNICAMENTE el progreso GUARDADO (nunca el borrador con cambios sin guardar).
   · No incluye identificadores privados: ni id de cuenta, ni nombre de usuario, ni correo, ni dispositivo. Solo datos del catálogo y los conteos.
   · Cuatro listas: colección completa · los que faltan por conseguir · los que ya tengo pero falta dominar · mi LISTA DE DESEOS (solo si el guardado de deseos está activo).
   Todo texto de la interfaz se inserta con textContent (DOM seguro). */
(function () {
  'use strict';
  var UI = window.GeoArmyUI, E = window.GeoArmyEspiritus;
  if (!UI || !E) return;
  var el = UI.el, icon = UI.icon;
  var W = 1200, PAD = 48, MAX_ITEMS = 300, MAX_H = 9000, LOGO = (window.GAF_SHARE_LOGO || '../logo.png');
  var st = { root: null, opener: null, mode: 'all', onKey: null, token: 0, blob: null, canvas: null };

  function api() { return window.GeoArmyEspiritusUI; }
  function snap() { var A = api(); return A ? A.savedSnapshot() : null; }

  /* ---------- dibujo (sin DOM de la página; recibe todo lo que necesita) ---------- */
  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) { ctx.roundRect(x, y, w, h, r); return; }
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function lines(ctx, text, maxW, maxLines) {
    var words = String(text).split(/\s+/), out = [], cur = '';
    words.forEach(function (w) {
      var t = cur ? cur + ' ' + w : w;
      if (ctx.measureText(t).width <= maxW || !cur) cur = t; else { out.push(cur); cur = w; }
    });
    if (cur) out.push(cur);
    if (out.length > maxLines) { out = out.slice(0, maxLines); var l = out[maxLines - 1]; while (l.length > 1 && ctx.measureText(l + '…').width > maxW) l = l.slice(0, -1); out[maxLines - 1] = l + '…'; }
    return out.map(function (l) { return ctx.measureText(l).width > maxW ? l.slice(0, Math.max(1, Math.floor(l.length * maxW / ctx.measureText(l).width) - 1)) + '…' : l; });
  }
  function gridCols(n) { return n <= 3 ? Math.max(1, n) : n <= 8 ? 4 : n <= 18 ? 5 : n <= 40 ? 6 : n <= 84 ? 8 : 10; }

  /** Dibuja la imagen. d = { season, mode, items, summary, imgs:{itemId→Image|null}, logo:Image|null, saved, disclaimer } → canvas */
  function draw(d) {
    var items = d.items.slice(0, MAX_ITEMS), extra = d.items.length - items.length, n = items.length;
    var cols = gridCols(Math.max(n, 1)), gap = n > 40 ? 12 : 18, cw = Math.min(280, Math.floor((W - 2 * PAD - (cols - 1) * gap) / cols)), small = cw < 150;
    var artH = Math.round(cw * 164 / 183), nameH = small ? 34 : 50, ch = artH + nameH + 12, rows = Math.max(1, Math.ceil(n / cols));
    var gridW = cols * cw + (cols - 1) * gap, gx = Math.round((W - gridW) / 2);
    var headH = 250, footH = 134, emptyH = n ? 0 : 140;
    var H = Math.min(MAX_H, headH + rows * (ch + gap) + (extra > 0 ? 40 : 0) + emptyH + footH);
    var cv = document.createElement('canvas'); cv.width = W; cv.height = H; var c = cv.getContext('2d');
    // fondo
    var g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#0a1230'); g.addColorStop(1, '#04070f'); c.fillStyle = g; c.fillRect(0, 0, W, H);
    var glow = c.createRadialGradient(W * .85, 0, 10, W * .85, 0, 700); glow.addColorStop(0, 'rgba(23,224,196,.20)'); glow.addColorStop(1, 'rgba(23,224,196,0)'); c.fillStyle = glow; c.fillRect(0, 0, W, 700);
    // cabecera: logo + títulos
    if (d.logo) { c.save(); rr(c, PAD, 44, 96, 96, 20); c.clip(); c.drawImage(d.logo, PAD, 44, 96, 96); c.restore(); }
    c.textBaseline = 'alphabetic'; c.fillStyle = '#17e0c4'; c.font = '700 22px Orbitron, Inter, sans-serif'; c.fillText('GEO ARMY', PAD + 120, 76);
    c.fillStyle = '#fff'; c.font = '800 44px Inter, system-ui, sans-serif'; c.fillText(d.mode === 'wished' ? 'Lista de deseos de Espíritus' : 'Colección de Espíritus', PAD + 120, 124);
    c.fillStyle = '#a8f5ea'; c.font = '600 24px Inter, system-ui, sans-serif'; c.fillText(d.season.label + ' · ' + d.modeLabel, PAD + 120, 160);
    // progreso
    var s = d.summary, bx = PAD, by = 188, bw = W - 2 * PAD;
    var wishMode = d.mode === 'wished';
    c.fillStyle = '#fff'; c.font = '800 30px Inter, system-ui, sans-serif';
    c.fillText(wishMode ? s.wished + (s.wished === 1 ? ' espíritu que quiero conseguir' : ' espíritus que quiero conseguir') : s.owned + ' / ' + s.total + ' conseguidos · ' + s.ownedPct, bx, by + 30);
    c.fillStyle = wishMode ? '#a8f5ea' : '#ffc83d'; c.font = '700 22px Inter, system-ui, sans-serif';
    var t2 = wishMode ? 'Colección: ' + s.owned + ' / ' + s.total + ' · ' + s.ownedPct : s.mastered + ' / ' + s.total + ' dominados · ' + s.masteredPct; c.textAlign = 'right'; c.fillText(t2, W - PAD, by + 30); c.textAlign = 'left';
    rr(c, bx, by + 42, bw, 12, 6); c.fillStyle = 'rgba(147,166,198,.25)'; c.fill();
    if (s.total && s.owned) { var f = c.createLinearGradient(bx, 0, bx + bw, 0); f.addColorStop(0, '#12c8ae'); f.addColorStop(1, '#5cf2dd'); rr(c, bx, by + 42, Math.max(12, bw * s.owned / s.total), 12, 6); c.fillStyle = f; c.fill(); }
    // cuadrícula
    var y0 = headH;
    if (!n) { c.fillStyle = '#93a6c6'; c.font = '600 26px Inter, system-ui, sans-serif'; c.textAlign = 'center'; c.fillText(d.mode === 'wished' ? 'Tu lista de deseos está vacía.' : 'No hay espíritus en esta lista.', W / 2, y0 + 70); c.textAlign = 'left'; }
    items.forEach(function (it, k) {
      var col = k % cols, row = Math.floor(k / cols), x = gx + col * (cw + gap), y = y0 + row * (ch + gap);
      if (y + ch > H - footH + 10) return;
      var o = E.isOwned(d.saved, d.season.id, it.id), m = E.isMastered(d.saved, d.season.id, it.id);
      var dim = d.mode === 'all' && !o;
      rr(c, x, y, cw, ch, 16); c.fillStyle = 'rgba(14,22,46,.92)'; c.fill(); c.lineWidth = 2; c.strokeStyle = m ? 'rgba(255,200,61,.9)' : o ? 'rgba(23,224,196,.75)' : 'rgba(130,190,255,.18)'; c.stroke();
      c.save(); rr(c, x + 1, y + 1, cw - 2, artH, 15); c.clip();
      var im = d.imgs[it.id];
      if (im) { c.globalAlpha = dim ? .38 : 1; c.drawImage(im, x + 1, y + 1, cw - 2, artH); c.globalAlpha = 1; }
      else { c.fillStyle = '#0b1226'; c.fillRect(x, y, cw, artH); c.fillStyle = '#4b5d82'; c.font = '700 ' + Math.round(cw * .28) + 'px Inter, sans-serif'; c.textAlign = 'center'; c.fillText('?', x + cw / 2, y + artH * .62); c.textAlign = 'left'; }
      c.restore();
      if (!small && it.variantLabel) { c.font = '700 13px Inter, sans-serif'; var tw = c.measureText(it.variantLabel.toUpperCase()).width + 18; rr(c, x + 8, y + 8, tw, 24, 12); c.fillStyle = 'rgba(2,6,16,.78)'; c.fill(); c.fillStyle = '#fff'; c.fillText(it.variantLabel.toUpperCase(), x + 17, y + 25); }
      if (!small && (it.availability === 'upcoming' || it.availability === 'retired')) {     // solo los indicadores oficiales que importan al compartir
        var al = E.availabilityLabel(it.availability); c.font = '700 13px Inter, sans-serif'; var aw = c.measureText(al).width + 18;
        rr(c, x + 8, y + artH - 30, aw, 24, 12); c.fillStyle = it.availability === 'upcoming' ? 'rgba(23,224,196,.92)' : 'rgba(255,200,61,.92)'; c.fill(); c.fillStyle = '#04100e'; c.fillText(al, x + 17, y + artH - 13);
      }
      if (d.mode === 'wished' && E.isWished(d.saved, d.season.id, it.id)) {
        var ws = small ? 22 : 30, wx = x + cw - ws - 8, wy = y + 8; c.beginPath(); c.arc(wx + ws / 2, wy + ws / 2, ws / 2, 0, 6.2832); c.fillStyle = '#ff7ac8'; c.fill();
        c.strokeStyle = '#2a0a1d'; c.lineWidth = small ? 2 : 2.6; c.lineJoin = 'round'; c.beginPath();
        var sx = wx + ws / 2, sy = wy + ws / 2, SR = ws * .3, sr = SR * .45; for (var q = 0; q < 10; q++) { var rd = q % 2 ? sr : SR, an = -Math.PI / 2 + q * Math.PI / 5; c[q ? 'lineTo' : 'moveTo'](sx + Math.cos(an) * rd, sy + Math.sin(an) * rd); } c.closePath(); c.stroke();
      } else
      if (m || o) { var bs = small ? 22 : 30, bxx = x + cw - bs - 8, byy = y + 8; c.beginPath(); c.arc(bxx + bs / 2, byy + bs / 2, bs / 2, 0, 6.2832); c.fillStyle = m ? '#ffc83d' : '#17e0c4'; c.fill();
        c.strokeStyle = '#04100e'; c.lineWidth = small ? 2.4 : 3.2; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath();
        if (m) { var cx = bxx + bs / 2, cy = byy + bs / 2, R = bs * .3, r2 = R * .45; for (var i = 0; i < 10; i++) { var rad = i % 2 ? r2 : R, a = -Math.PI / 2 + i * Math.PI / 5; c[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * rad, cy + Math.sin(a) * rad); } c.closePath(); c.fillStyle = '#04100e'; c.fill(); }
        else { c.moveTo(bxx + bs * .28, byy + bs * .52); c.lineTo(bxx + bs * .45, byy + bs * .68); c.lineTo(bxx + bs * .74, byy + bs * .34); c.stroke(); } }
      c.fillStyle = dim ? '#93a6c6' : '#fff'; c.font = '800 ' + (small ? 14 : 18) + 'px Inter, system-ui, sans-serif';
      lines(c, it.name, cw - 20, small ? 2 : 2).forEach(function (l, li) { c.fillText(l, x + 10, y + artH + (small ? 17 : 24) + li * (small ? 15 : 21)); });
    });
    if (extra > 0) { c.fillStyle = '#93a6c6'; c.font = '600 22px Inter, system-ui, sans-serif'; c.textAlign = 'center'; c.fillText('… y ' + extra + ' más', W / 2, y0 + rows * (ch + gap) + 22); c.textAlign = 'left'; }
    // pie
    c.fillStyle = '#93a6c6'; c.font = '500 14px Inter, system-ui, sans-serif';
    lines(c, d.disclaimer || 'Fortnite y los espíritus son marcas y obras de Epic Games, Inc. Material no oficial.', W - 2 * PAD - 200, 3).forEach(function (l, i) { c.fillText(l, PAD, H - footH + 34 + i * 18); });
    c.font = '500 13px Inter, system-ui, sans-serif';
    lines(c, E.EPIC_NOTICE_EN, W - 2 * PAD - 200, 2).forEach(function (l, i) { c.fillText(l, PAD, H - footH + 34 + 3 * 18 + 6 + i * 17); });
    c.fillStyle = '#17e0c4'; c.font = '700 20px Orbitron, Inter, sans-serif'; c.textAlign = 'right'; c.fillText('geoarmy.tv', W - PAD, H - footH + 48); c.textAlign = 'left';
    return cv;
  }

  function loadImg(src) { return new Promise(function (res) { if (!src) return res(null); var i = new Image(); if (/^https:\/\//.test(src)) i.crossOrigin = 'anonymous'; i.onload = function () { res(i); }; i.onerror = function () { res(null); }; i.src = src; }); }
  function fontsReady() { return document.fonts && document.fonts.load ? Promise.all([document.fonts.load('800 20px Inter'), document.fonts.load('700 20px Orbitron')]).catch(function () {}) : Promise.resolve(); }

  /* ---------- panel ---------- */
  function modeInfo(id) { return E.SHARE_MODES.filter(function (m) { return m.id === id; })[0]; }
  function caption(season, mode, sum, n) {
    if (mode === 'wished') return 'Mi lista de deseos de Espíritus de ' + season.label + ' en GEO ARMY: ' + n + (n === 1 ? ' espíritu' : ' espíritus') + ' por conseguir.';
    if (mode === 'missing') return 'Me faltan ' + n + ' espíritus de ' + season.label + ' en GEO ARMY. Llevo ' + sum.owned + '/' + sum.total + ' (' + sum.ownedPct + ').';
    if (mode === 'unmastered') return 'Me faltan por dominar ' + n + ' espíritus de ' + season.label + ' en GEO ARMY. Dominados: ' + sum.mastered + '/' + sum.total + ' (' + sum.masteredPct + ').';
    return 'Mi colección de Espíritus de ' + season.label + ' en GEO ARMY: ' + sum.owned + '/' + sum.total + ' (' + sum.ownedPct + '), ' + sum.mastered + ' dominados.';
  }
  function fileName(season, mode) { return 'geoarmy-espiritus-' + String(season.id).replace(/[^A-Za-z0-9_-]/g, '') + '-' + mode + '.png'; }

  function generate() {
    var sn = snap(); if (!sn || !sn.ready || !st.root) return;
    var season = sn.catalog.seasons.filter(function (s) { return s.id === sn.seasonId; })[0], my = ++st.token;
    var body = st.root.querySelector('.m3f-sh-preview'), status = st.root.querySelector('.m3f-sh-status'), mode = st.mode;
    var items = E.shareList(season, sn.saved, mode), sum = E.shareSummary(season, sn.saved);
    status.textContent = 'Generando imagen…'; setActions(false);
    Promise.all([fontsReady(), loadImg(LOGO), Promise.all(items.slice(0, MAX_ITEMS).map(function (i) { return loadImg(E.assetUrl(i.image)).then(function (im) { return [i.id, im]; }); }))]).then(function (r) {
      if (my !== st.token || !st.root) return;
      var imgs = {}; r[2].forEach(function (p) { imgs[p[0]] = p[1]; });
      var cv = draw({ season: season, mode: mode, modeLabel: modeInfo(mode).label, items: items, summary: sum, imgs: imgs, logo: r[1], saved: sn.saved, disclaimer: sn.catalog.disclaimer });
      cv.className = 'm3f-sh-canvas'; cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'Vista previa de la imagen: ' + modeInfo(mode).label + ', ' + season.label + ', ' + sum.owned + ' de ' + sum.total + ' conseguidos');
      body.textContent = ''; body.appendChild(cv); st.canvas = cv; st.blob = null;
      cv.toBlob(function (b) {
        if (my !== st.token) return; st.blob = b; st.caption = caption(season, mode, sum, items.length); st.file = fileName(season, mode);
        status.textContent = items.length ? items.length + (items.length === 1 ? ' espíritu en la imagen.' : ' espíritus en la imagen.') : 'No hay espíritus en esta lista: no hay nada que compartir.';
        setActions(!!b && items.length > 0);
      }, 'image/png');
    });
  }
  function setActions(on) { if (!st.root) return; Array.prototype.forEach.call(st.root.querySelectorAll('[data-needs-img]'), function (b) { b.disabled = !on; if (b.tagName === 'A') b.setAttribute('aria-disabled', on ? 'false' : 'true'); }); }
  function flash(msg) { var s = st.root && st.root.querySelector('.m3f-sh-status'); if (s) s.textContent = msg; UI.announce(msg); }

  function download() {
    if (!st.blob) return; var url = URL.createObjectURL(st.blob), a = el('a', { href: url, download: st.file }); document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000); flash('Imagen descargada.');
  }
  function nativeShare() {
    if (!st.blob) return; var f = new File([st.blob], st.file, { type: 'image/png' });
    navigator.share({ files: [f], title: 'Mi colección de Espíritus · GEO ARMY', text: st.caption }).then(function () { flash('Compartido.'); }, function (e) { if (e && e.name !== 'AbortError') flash('No se pudo abrir el menú de compartir: descarga la imagen.'); });
  }
  function copyImage() {
    if (!st.blob) return;
    navigator.clipboard.write([new ClipboardItem({ 'image/png': st.blob })]).then(function () { flash('Imagen copiada: pégala en tu red social.'); }, function () { flash('No se pudo copiar: descarga la imagen.'); });
  }
  function copyText() { navigator.clipboard.writeText(st.caption || '').then(function () { flash('Texto copiado.'); }, function () { flash('No se pudo copiar el texto.'); }); }
  function canNative() { try { return !!(navigator.share && navigator.canShare && navigator.canShare({ files: [new File([new Blob(['x'], { type: 'image/png' })], 'x.png', { type: 'image/png' })] })); } catch (e) { return false; } }
  function canCopyImg() { return !!(navigator.clipboard && navigator.clipboard.write && window.ClipboardItem); }

  function build(sn) {
    var season = sn.catalog.seasons.filter(function (s) { return s.id === sn.seasonId; })[0];
    var radios = E.SHARE_MODES.filter(function (m) { return m.id !== 'wished' || api().wishlistEnabled(); }).map(function (m) {
      var id = 'm3fShMode-' + m.id, input = el('input', { type: 'radio', name: 'm3fShMode', id: id, value: m.id, checked: m.id === st.mode ? true : false });
      input.addEventListener('change', function () { st.mode = m.id; generate(); });
      return el('label', { class: 'm3f-sh-opt', for: id }, input, el('span', { class: 'm3f-sh-optbody' }, el('strong', { text: m.label }), el('span', { class: 'm3f-dim', text: m.hint })));
    });
    var link = function (label, hrefFn) { var a = el('a', { class: 'm3f-btn m3f-btn-ghost', 'data-needs-img': '1', target: '_blank', rel: 'noopener noreferrer', href: '#', text: label });
      a.addEventListener('click', function (e) { if (a.getAttribute('aria-disabled') === 'true') { e.preventDefault(); return; } a.href = hrefFn(encodeURIComponent(st.caption || '')); }); return a; };
    return el('div', { class: 'm3f-fx-panel m3f-sh-panel', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'm3fShTitle' },
      el('button', { type: 'button', class: 'm3f-fx-close', 'aria-label': 'Cerrar', onclick: function () { close(); } }, icon('x')),
      el('div', { class: 'm3f-sh-side' },
        el('p', { class: 'm3f-fx-kicker', text: season.label }),
        el('h2', { class: 'm3f-fx-title', id: 'm3fShTitle', text: st.mode === 'wished' ? 'Compartir lista de deseos' : 'Compartir colección' }),
        el('p', { class: 'm3f-dim m3f-sh-note', text: 'La imagen se crea en tu navegador con tu progreso GUARDADO' + (sn.dirty ? ' (tus cambios sin guardar no aparecen)' : '') + '. No incluye tu nombre, tu cuenta ni ningún identificador.' }),
        el('fieldset', { class: 'm3f-sh-modes' }, el('legend', { class: 'm3f-sr', text: 'Qué compartir' }), radios),
        el('div', { class: 'm3f-sh-actions' },
          el('button', { type: 'button', class: 'm3f-btn m3f-btn-primary', 'data-needs-img': '1', disabled: true, onclick: download }, el('span', { text: 'Descargar PNG' })),
          canNative() ? el('button', { type: 'button', class: 'm3f-btn m3f-btn-ghost', 'data-needs-img': '1', disabled: true, onclick: nativeShare }, el('span', { text: 'Compartir…' })) : null,
          canCopyImg() ? el('button', { type: 'button', class: 'm3f-btn m3f-btn-ghost', 'data-needs-img': '1', disabled: true, onclick: copyImage }, el('span', { text: 'Copiar imagen' })) : null),
        el('p', { class: 'm3f-dim m3f-sh-note', text: 'Redes sociales: usa «Compartir…» en el móvil, o descarga/copia la imagen y adjúntala. Estos enlaces solo llevan el texto (las redes no permiten adjuntar la imagen por enlace):' }),
        el('div', { class: 'm3f-sh-actions' },
          link('X', function (t) { return 'https://twitter.com/intent/tweet?text=' + t; }),
          link('WhatsApp', function (t) { return 'https://wa.me/?text=' + t; }),
          el('button', { type: 'button', class: 'm3f-btn m3f-btn-ghost', 'data-needs-img': '1', disabled: true, onclick: copyText }, el('span', { text: 'Copiar texto' }))),
        el('p', { class: 'm3f-sh-status m3f-dim', role: 'status', text: '' })),
      el('div', { class: 'm3f-sh-preview', 'aria-live': 'off' }));
  }

  /** open(opener, mode?) — `mode` ('all'|'missing'|'unmastered'|'wished') preselecciona la lista; 'wished' solo si el guardado de deseos está activo. */
  function open(opener, mode) {
    var sn = snap(), A = api(); if (!sn || !sn.ready || st.root) return false;
    st.mode = modeInfo(mode) && (mode !== 'wished' || A.wishlistEnabled()) ? mode : (st.mode === 'wished' && !A.wishlistEnabled() ? 'all' : st.mode);
    st.opener = opener || document.activeElement;
    var root = el('div', { class: 'm3f-fx', id: 'm3fEsShare' }, el('div', { class: 'm3f-fx-back', onclick: function () { close(); } }), build(sn));
    document.body.appendChild(root); st.root = root; document.documentElement.classList.add('m3f-fx-lock');
    st.onKey = function (e) {
      if (e.key === 'Escape') { e.preventDefault(); close(); return; }
      if (e.key !== 'Tab') return;
      var f = Array.prototype.slice.call(root.querySelectorAll('button:not([disabled]),input:not([disabled]),a[href]:not([aria-disabled="true"])')); if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); } else if (!root.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', st.onKey);
    var c = root.querySelector('.m3f-fx-close'); if (c) c.focus();
    generate(); return true;
  }
  function close() {
    if (!st.root) return; st.token++; document.removeEventListener('keydown', st.onKey); st.root.remove(); st.root = null; st.blob = null; st.canvas = null;
    document.documentElement.classList.remove('m3f-fx-lock');
    var op = st.opener; st.opener = null; if (op && op.isConnected) { try { op.focus(); } catch (e) { /* nada */ } }
  }

  window.GeoArmyEspiritusShare = { open: open, close: close, draw: draw, isOpen: function () { return !!st.root; } };
})();

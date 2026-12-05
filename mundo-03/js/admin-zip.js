/* @gaf-test-only — Administrador de Espíritus (herramienta local, no va a producción).
   Escritor ZIP mínimo y propio (método «store», sin compresión; nombres UTF-8). Sin librerías de terceros.
   zipFiles([{ name, data: Uint8Array|Blob|string }]) → Promise<Blob> */
(function () {
  'use strict';
  var T = (function () { var t = [], c, n, k; for (n = 0; n < 256; n++) { c = n; for (k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(u8) { var c = 0xFFFFFFFF; for (var i = 0; i < u8.length; i++) c = T[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function dos(d) { return { time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() }; }
  function bytes(x) {
    if (x instanceof Uint8Array) return Promise.resolve(x);
    if (typeof x === 'string') return Promise.resolve(new TextEncoder().encode(x));
    return x.arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }
  function zipFiles(files) {
    var now = dos(new Date());
    return Promise.all(files.map(function (f) { return bytes(f.data); })).then(function (datas) {
      var parts = [], central = [], offset = 0;
      files.forEach(function (f, i) {
        var name = new TextEncoder().encode(f.name), d = datas[i], crc = crc32(d);
        var lh = new DataView(new ArrayBuffer(30));
        lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
        lh.setUint16(10, now.time, true); lh.setUint16(12, now.date, true); lh.setUint32(14, crc, true); lh.setUint32(18, d.length, true); lh.setUint32(22, d.length, true);
        lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
        parts.push(lh.buffer, name, d);
        var ch = new DataView(new ArrayBuffer(46));
        ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
        ch.setUint16(12, now.time, true); ch.setUint16(14, now.date, true); ch.setUint32(16, crc, true); ch.setUint32(20, d.length, true); ch.setUint32(24, d.length, true);
        ch.setUint16(28, name.length, true); ch.setUint32(42, offset, true);
        central.push(ch.buffer, name);
        offset += 30 + name.length + d.length;
      });
      var csize = 0; central.forEach(function (c) { csize += c.byteLength || c.length; });
      var end = new DataView(new ArrayBuffer(22));
      end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, csize, true); end.setUint32(16, offset, true);
      return new Blob(parts.concat(central, [end.buffer]), { type: 'application/zip' });
    });
  }
  window.GeoArmyZip = { zipFiles: zipFiles, crc32: crc32 };
})();

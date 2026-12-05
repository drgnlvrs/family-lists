/* List & Item Chat photos (Dec 5, 2026): every photo is saved upright, straightened and cropped before it is sent.
 *   upright     the camera's turn flag (EXIF) is applied when the picture is read (from-image)
 *   straighten  a slightly tilted shot of something with straight lines (a flyer, receipt, label, shelf) is turned
 *               level, only when the lines clearly say so (1-10 degrees); the slanted edges are cropped off
 *   crop        empty borders (a scan's white margin, black bars) are trimmed
 *   size        longest side 1600 px, JPEG - small enough to send and to keep on the phone
 * FLP.prep(file) and FLP.turn(blob) (the Turn button) both give { blob, w, h }. */
(function () {
  var MAX = 1600;
  function load(src) {
    if (window.createImageBitmap) return createImageBitmap(src, { imageOrientation: 'from-image' }).catch(function () { return viaImg(src); });
    return viaImg(src);
  }
  function viaImg(src) {
    return new Promise(function (ok, bad) {
      var u = URL.createObjectURL(src), im = new Image();
      im.onload = function () { ok(im); setTimeout(function () { URL.revokeObjectURL(u); }, 1000); };
      im.onerror = bad; im.src = u;
    });
  }
  function canvas(w, h) { var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
  function out(c) {
    return new Promise(function (ok) { c.toBlob(function (b) { ok({ blob: b, w: c.width, h: c.height }); }, 'image/jpeg', 0.85); });
  }
  function gray(c, n) { // small grayscale copy: { g: Float32Array, w, h }
    var s = Math.min(1, n / Math.max(c.width, c.height)), w = Math.max(8, Math.round(c.width * s)), h = Math.max(8, Math.round(c.height * s));
    var k = canvas(w, h), x = k.getContext('2d'); x.drawImage(c, 0, 0, w, h);
    var d = x.getImageData(0, 0, w, h).data, g = new Float32Array(w * h);
    for (var i = 0; i < w * h; i++) g[i] = d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11;
    return { g: g, w: w, h: h };
  }
  /* Tilt: horizontal lines (strong up/down brightness changes) projected at each angle; the angle where they stack
     up the most is the tilt. Only used when it beats level by a clear margin. */
  function tilt(c) {
    var G = gray(c, 360), w = G.w, h = G.h, pts = [], i, x, y;
    for (y = 1; y < h - 1; y++) for (x = 1; x < w - 1; x++) {
      var dy = Math.abs(G.g[(y + 1) * w + x] - G.g[(y - 1) * w + x]), dx = Math.abs(G.g[y * w + x + 1] - G.g[y * w + x - 1]);
      if (dy > 40 && dy > dx * 2) pts.push(x, y);
    }
    if (pts.length < 400) return 0;
    function score(a) {
      var r = a * Math.PI / 180, sn = Math.sin(r), cs = Math.cos(r), bins = {}, s = 0;
      for (var j = 0; j < pts.length; j += 2) { var b = Math.round(pts[j + 1] * cs - pts[j] * sn); bins[b] = (bins[b] || 0) + 1; }
      for (var k in bins) s += bins[k] * bins[k];
      return s;
    }
    var level = score(0), best = 0, bestS = level;
    for (var a = -10; a <= 10; a += 0.5) { if (!a) continue; var sc = score(a); if (sc > bestS) { bestS = sc; best = a; } }
    for (i = best - 0.4; i <= best + 0.4; i += 0.2) { var s2 = score(i); if (s2 > bestS) { bestS = s2; best = i; } }
    return Math.abs(best) >= 1 && bestS > level * 1.3 ? best : 0;
  }
  function straighten(c, a) {
    var r = a * Math.PI / 180, sn = Math.abs(Math.sin(r)), cs = Math.cos(r), w = c.width, h = c.height;
    var nw = w * cs - h * sn, nh = h * cs - w * sn; // the level rectangle that fits inside the turned picture
    if (nw < w * 0.6 || nh < h * 0.6) return c;
    var k = canvas(nw, nh), x = k.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, k.width, k.height);
    x.translate(k.width / 2, k.height / 2); x.rotate(-r); x.drawImage(c, -w / 2, -h / 2);
    return k;
  }
  /* Empty borders: rows/columns from each edge that are all one even color like the edge itself. */
  function trim(c) {
    var G = gray(c, 300), w = G.w, h = G.h;
    function flat(get, n) { var s = 0, s2 = 0; for (var i = 0; i < n; i++) { var v = get(i); s += v; s2 += v * v; } var m = s / n; return { m: m, sd: Math.sqrt(Math.max(0, s2 / n - m * m)) }; }
    function row(y) { return flat(function (i) { return G.g[y * w + i]; }, w); }
    function col(x) { return flat(function (i) { return G.g[i * w + x]; }, h); }
    function edge(first, get, n, step) {
      var e = get(first); if (e.sd > 10) return first;
      for (var i = first; i >= 0 && i < n; i += step) { var f = get(i); if (f.sd > 10 || Math.abs(f.m - e.m) > 14) return i; }
      return first;
    }
    var t = edge(0, row, h, 1), b = edge(h - 1, row, h, -1), l = edge(0, col, w, 1), r = edge(w - 1, col, w, -1);
    if (b - t < h * 0.5 || r - l < w * 0.5 || (t < h * 0.02 && h - 1 - b < h * 0.02 && l < w * 0.02 && w - 1 - r < w * 0.02)) return c;
    var sx = c.width / w, sy = c.height / h, k = canvas((r - l + 1) * sx, (b - t + 1) * sy);
    k.getContext('2d').drawImage(c, l * sx, t * sy, k.width, k.height, 0, 0, k.width, k.height);
    return k;
  }
  function prep(file) {
    return load(file).then(function (im) {
      var w = im.width, h = im.height, s = Math.min(1, MAX / Math.max(w, h));
      var c = canvas(w * s, h * s); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      try { var a = tilt(c); if (a) c = straighten(c, a); c = trim(c); } catch (e) {}
      return out(c);
    });
  }
  function turn(blob) {
    return load(blob).then(function (im) {
      var c = canvas(im.height, im.width), x = c.getContext('2d');
      x.translate(c.width, 0); x.rotate(Math.PI / 2); x.drawImage(im, 0, 0);
      return out(c);
    });
  }
  window.FLP = { prep: prep, turn: turn };
})();

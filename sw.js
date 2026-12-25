/* Family Lists offline support: the app's own files are kept on the phone so it opens with no connection.
   Bump VERSION whenever the app files change; phones pick up the new copy on the next open. */
var VERSION = 'fl-v20'; // Dec 24, 2026: public link shows no Paraiso II choices; fixed this file (v19 had a typo that stopped offline setup)
var FILES = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png',
  'apple-touch-icon.png', 'favicon-48.png', 'apps-script/Code.gs',
  'chat.js', 'chat.css', 'chat-photo.js'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== VERSION && k !== 'fl-fonts' && k !== 'fl-chat-photos'; /* chat photos kept across updates */ }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  /* Fonts: keep a copy so the app looks the same offline. */
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.open('fl-fonts').then(function (c) {
      return c.match(req).then(function (hit) {
        var net = fetch(req).then(function (res) { c.put(req, res.clone()); return res; }).catch(function () { return hit; });
        return hit || net;
      });
    }));
    return;
  }
  if (url.origin !== self.location.origin) return;
  /* App files: the network first (so updates show up), the saved copy when offline. */
  var net = fetch(req, { cache: 'no-cache' }).then(function (res) { // Dec 2, 2026: skip the browser's 10-minute copy so updates show on the next open
    if (res.ok) { var copy = res.clone(); caches.open(VERSION).then(function (c) { c.put(req, copy); }); }
    return res;
  });
  /* A slow connection waits at most 4 seconds before the saved copy is used. */
  var slow = new Promise(function (resolve, reject) { setTimeout(reject, 4000); });
  e.respondWith(Promise.race([net, slow]).catch(function () {
    return caches.match(req, { ignoreSearch: true }).then(function (hit) { return hit || caches.match('index.html'); });
  }));
});

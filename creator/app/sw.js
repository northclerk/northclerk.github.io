/* Offline copy of the app. Network first, so updates arrive; cache only when offline. */
var NAME = 'creator-desk-5829cc41da0315cb6d1694bc160704ebfeb46b069c700a22c4ce5b816cffbbd9', FILES = ['./', 'app.css', 'core.js', 'app.js', 'icon.svg', 'manifest.webmanifest'];
self.addEventListener('install', function (e) { e.waitUntil(caches.open(NAME).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); })); });
self.addEventListener('activate', function (e) { e.waitUntil(caches.keys().then(function (k) { return Promise.all(k.filter(function (x) { return x.indexOf('creator-desk-') === 0 && x !== NAME; }).map(function (x) { return caches.delete(x); })); }).then(function () { return self.clients.claim(); })); });
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  /* on a very weak connection, stop waiting after 5 seconds and use the saved copy */
  var wait = new Promise(function (ok, no) { setTimeout(no, 5000); });
  e.respondWith(Promise.race([fetch(e.request), wait]).then(function (r) { if (r.ok) { var c = r.clone(); caches.open(NAME).then(function (x) { x.put(e.request, c); }); } return r; }).catch(function () { return caches.match(e.request, { ignoreSearch: true }).then(function (m) { return m || (e.request.mode === 'navigate' ? caches.match('./') : Response.error()); }); }));
});

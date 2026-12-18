var CACHE = 'khatma-v14';
var CORE = ['./', './index.html', './manifest.json', './kt-192.png', './kt-512.png', './kt-mask512.png'];
var IMG_HOSTS = ['cdn.jsdelivr.net', 'raw.githubusercontent.com'];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      return Promise.all(CORE.map(function (u) {
        return c.add(new Request(u, { cache: 'reload' })).catch(function () {});
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (ks) {
      return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url;
  try { url = new URL(req.url); } catch (err) { return; }

  /* the api and google never get cached */
  if (url.hostname.indexOf('script.google.com') > -1 || url.hostname.indexOf('googleusercontent.com') > -1 ||
      url.hostname.indexOf('accounts.google.com') > -1 || url.hostname.indexOf('ipify.org') > -1) return;

  var isPage = (req.mode === 'navigate') || (url.origin === self.location.origin && /(\/|index\.html)$/.test(url.pathname));
  if (isPage) {
    /* always ask the network for the page itself, never a stale HTTP copy */
    e.respondWith(
      fetch(req, { cache: 'no-store' }).then(function (r) {
        if (r && r.status === 200) {
          var cp = r.clone();
          caches.open(CACHE).then(function (c) { c.put('./index.html', cp); });
        }
        return r;
      }).catch(function () {
        return caches.match('./index.html').then(function (hit) { return hit || caches.match('./'); });
      })
    );
    return;
  }

  e.respondWith(
    caches.match(req).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (r) {
        var keep = r && r.status === 200 && (url.origin === self.location.origin || IMG_HOSTS.indexOf(url.hostname) > -1);
        if (keep) {
          var cp = r.clone();
          caches.open(CACHE).then(function (c) { c.put(req, cp); });
        }
        return r;
      });
    })
  );
});

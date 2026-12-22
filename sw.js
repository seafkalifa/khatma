/* تحدي الختمة — service worker
   نسخة الكاش: khatma-v17
   - بيشيل أي كاش قديم أول ما يتفعل، عشان أي تثبيت قديم يتصلح لوحده.
   - الصفحة والنسخة (version.txt) وملف التطبيق: من النت الأول، ولو النت واقع من الكاش.
   - بيحتفظ بآخر نسختين بس من ملفات التطبيق. */
var CACHE = 'khatma-v17';
var CORE = ['./', './index.html', './manifest.json', './version.txt',
            './kt-192.png', './kt-512.png', './kt-mask512.png',
            './icon-180.png', './icon-192.png', './icon-512.png', './kt-180.png'];
var FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];
var SKIP_HOSTS = ['script.google.com', 'googleusercontent.com', 'accounts.google.com', 'ipify.org'];
var KEEP_APP = 2;

function isApp(path) { return /\/app-\d+\.html$/.test(path); }
function isVersion(path) { return /\/version\.txt$/.test(path); }
function canon(url) { return new Request(url.origin + url.pathname); }

self.addEventListener('message', function (e) {
  if (e.data && e.data.type === 'skip') { try { self.skipWaiting(); } catch (err) {} }
});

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
      return Promise.all(ks.filter(function (k) { return k !== CACHE; })
        .map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

function pruneApps(c) {
  return c.keys().then(function (reqs) {
    var apps = [];
    for (var i = 0; i < reqs.length; i++) {
      var p = '';
      try { p = new URL(reqs[i].url).pathname; } catch (e) { continue; }
      var m = p.match(/app-(\d+)\.html$/);
      if (m) apps.push({ req: reqs[i], n: parseInt(m[1], 10) });
    }
    apps.sort(function (a, b) { return b.n - a.n; });
    return Promise.all(apps.slice(KEEP_APP).map(function (a) { return c.delete(a.req); }));
  }).catch(function () {});
}

/* ملف سليم = 200 ومش فاضي */
function ok(r) { return r && r.status === 200; }

function netFirst(req, key, fallback) {
  return fetch(req, { cache: 'no-store' }).then(function (r) {
    if (ok(r)) {
      var cp = r.clone();
      caches.open(CACHE).then(function (c) {
        c.put(key, cp).then(function () { return pruneApps(c); }).catch(function () {});
      });
    }
    return r;
  }).catch(function () {
    return caches.open(CACHE).then(function (c) { return c.match(key); }).then(function (hit) {
      if (hit) return hit;
      return fallback ? fallback() : new Response('', { status: 503, statusText: 'offline' });
    });
  });
}

function cachedIndex() {
  return caches.open(CACHE).then(function (c) { return c.match('./index.html') || c.match('./'); })
    .then(function (hit) {
      if (!hit) return new Response('', { status: 503, statusText: 'offline' });
      return hit;
    });
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url;
  try { url = new URL(req.url); } catch (err) { return; }

  for (var i = 0; i < SKIP_HOSTS.length; i++) {
    if (url.hostname.indexOf(SKIP_HOSTS[i]) > -1) return; /* الـAPI ما بيتخزنش */
  }

  /* ملف التطبيق: اسمه فيه رقم النسخة، فلو موجود في الكاش هو صح — بنقدمه فورًا
     (ده اللي بيخلي الفتح سريع على الشبكة الضعيفة)، ولو مش موجود بنجيبه من النت */
  if (isApp(url.pathname)) {
    e.respondWith(caches.open(CACHE).then(function (c) { return c.match(canon(url)); }).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (r) {
        if (ok(r)) {
          var cp = r.clone();
          caches.open(CACHE).then(function (c) {
            c.put(canon(url), cp).then(function () { return pruneApps(c); }).catch(function () {});
          });
        }
        return r;
      }).catch(function () {
        return new Response('', { status: 503, statusText: 'offline' });
      });
    }));
    return;
  }

  /* رقم النسخة */
  if (isVersion(url.pathname)) {
    e.respondWith(netFirst(req, canon(url), function () {
      return caches.open(CACHE).then(function (c) { return c.match(canon(url)); }).then(function (hit) {
        return hit || new Response('', { status: 503, statusText: 'offline' });
      });
    }));
    return;
  }

  /* صفحة الموقع (اللودر): من الشبكة دايمًا. الكاش بيتستخدم بس لو الشبكة فشلت.
     يعني مستحيل ياخد نسخة قديمة وهو عنده نت. */
  if (req.mode === 'navigate' || (url.origin === self.location.origin && /(\/|index\.html)$/.test(url.pathname))) {
    e.respondWith(caches.open(CACHE).then(function (c) {
      return c.match('./index.html') || c.match('./');
    }).then(function (hit) {
      /* بنحدّث اللودر في الخلفية دايمًا، وبنسلّمه فورًا لو موجود في الكاش */
      var fresh = fetch(req, { cache: 'no-store' }).then(function (r) {
        if (ok(r)){
          var cp = r.clone();
          caches.open(CACHE).then(function (c) { c.put('./index.html', cp).catch(function(){}); }).catch(function(){});
        }
        return r;
      }).catch(function () { return null; });
      if (hit) { fresh; return hit; }
      return fresh.then(function (r) { return r || new Response('', { status: 503, statusText: 'offline' }); });
    }));
    return;
  }

  /* الخطوط: من الكاش فورًا وبتتجدد في الخلفية */
  if (FONT_HOSTS.indexOf(url.hostname) > -1) {
    e.respondWith(caches.open(CACHE).then(function (c) {
      return c.match(req).then(function (hit) {
        var net = fetch(req).then(function (r) {
          if (r && (r.status === 200 || r.type === 'opaque')) {
            var cp = r.clone();
            c.put(req, cp).catch(function () {});
          }
          return r;
        }).catch(function () { return hit; });
        return hit || net;
      });
    }));
    return;
  }

  /* أي حاجة تانية على نفس الموقع (أيقونات وصور) */
  e.respondWith(caches.match(req).then(function (hit) {
    if (hit) return hit;
    return fetch(req).then(function (r) {
      if (ok(r) && url.origin === self.location.origin) {
        var cp = r.clone();
        caches.open(CACHE).then(function (c) { c.put(req, cp); }).catch(function () {});
      }
      return r;
    }).catch(function () { return new Response('', { status: 503, statusText: 'offline' }); });
  }));
});

/* تحدي الختمة — service worker (نسخة الأوفلاين)
   khatma-v19
   - بيحفظ اللودر وملف التطبيق ورقم النسخة.
   - أي تنقّل من غير نت بيرجع صفحة أوفلاين عربية حقيقية، مش جسم فاضي.
   - صور صفحات المصحف اللي بيشوفها بتتحفظ، والصفحة اللي عليها واللي قبلها بتتسخن. */
var CACHE = 'khatma-v19';
var CORE = ['./', './index.html', './offline.html', './version.txt', './manifest.json',
            './kt-192.png', './kt-512.png', './kt-mask512.png',
            './icon-180.png', './icon-192.png', './icon-512.png', './kt-180.png'];
var FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];
var SKIP_HOSTS = ['script.google.com', 'googleusercontent.com', 'accounts.google.com', 'ipify.org'];
var MUSH_HOSTS = ['cdn.jsdelivr.net', 'raw.githubusercontent.com'];
var KEEP_APP = 3, KEEP_MUSH = 12;

function isApp(p){ return /\/app-\d+\.html$/.test(p); }
function isVersion(p){ return /\/version\.txt$/.test(p); }
function isMush(u){ return /\/images\/\d{3}\.jpg$/.test(u.pathname) && MUSH_HOSTS.indexOf(u.hostname) > -1; }
function canon(u){ return new Request(u.origin + u.pathname); }
function ok(r){ return r && r.status === 200; }

/* صفحة الأوفلاين: من الكاش، ولو الكاش فاضي نرجّع نسخة مدمجة — عمرها ما تبقى فاضية */
function offlinePage(){
  return caches.open(CACHE).then(function(c){ return c.match('./offline.html'); }).then(function(hit){
    if (hit) return hit;
    var html = '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>مفيش نت</title><body style="margin:0;min-height:100vh;display:flex;align-items:center;' +
      'justify-content:center;background:#0b1a16;color:#eaf6f1;font-family:system-ui,-apple-system,sans-serif;padding:24px">' +
      '<div style="max-width:340px;text-align:center"><div style="font-size:19px;font-weight:800;margin-bottom:10px">' +
      'مفيش نت دلوقتي</div><div style="font-size:13.5px;line-height:1.9;color:#a8c6bc">' +
      'اللي حفظته على جهازك زي ما هو. جرّب تاني لما الشبكة ترجع.</div>' +
      '<button onclick="location.replace(\'./?t=\'+Date.now())" style="margin-top:18px;width:100%;min-height:48px;' +
      'border:0;border-radius:14px;font-family:inherit;font-size:15px;font-weight:800;color:#04150f;' +
      'background:linear-gradient(160deg,#8ff0d6,#57d3a8)">جرّب تاني</button></div></body></html>';
    return new Response(html, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  });
}

self.addEventListener('message', function(e){
  var d = e.data || {};
  if (d.type === 'skip'){ try { self.skipWaiting(); } catch (err) {} return; }
  if (d.type === 'warm' && d.pages && d.pages.length){
    e.waitUntil(caches.open(CACHE).then(function(c){
      return Promise.all(d.pages.map(function(n){
        n = Number(n); if (!n || n < 1 || n > 604) return null;
        var u = 'https://cdn.jsdelivr.net/gh/akram-seid/quran-hd-images@main/images/' + ('00' + n).slice(-3) + '.jpg';
        return c.match(u).then(function(hit){
          if (hit) return null;
          return fetch(u, { mode: 'cors' }).then(function(r){ if (ok(r)) return c.put(u, r.clone()); }).catch(function(){});
        });
      }));
    }).then(function(){ return pruneMush(); }));
  }
});

self.addEventListener('install', function(e){
  e.waitUntil(caches.open(CACHE).then(function(c){
    return Promise.all(CORE.map(function(u){
      return c.add(new Request(u, { cache: 'reload' })).catch(function(){});
    }));
  }).then(function(){
    /* نسخة التطبيق الحالية كمان، عشان فتحة أوفلاين باردة تشتغل */
    return caches.open(CACHE).then(function(c){
      return fetch('version.txt?t=' + Date.now(), { cache: 'no-store' }).then(function(r){ return r.ok ? r.text() : ''; })
        .then(function(t){
          var v = String(t || '').replace(/[^0-9]/g, '');
          if (!v) return null;
          var url = './app-' + v + '.html';
          return c.match(url).then(function(hit){ if (hit) return null; return c.add(new Request(url, { cache: 'reload' })).catch(function(){}); });
        }).catch(function(){});
    });
  }).then(function(){ return self.skipWaiting(); }));
});

self.addEventListener('activate', function(e){
  e.waitUntil(caches.keys().then(function(ks){
    return Promise.all(ks.filter(function(k){ return k !== CACHE; }).map(function(k){ return caches.delete(k); }));
  }).then(function(){ return self.clients.claim(); }));
});

function pruneApps(c){
  return c.keys().then(function(reqs){
    var apps = [];
    for (var i=0;i<reqs.length;i++){
      var p=''; try { p = new URL(reqs[i].url).pathname; } catch(e){ continue; }
      var m = p.match(/app-(\d+)\.html$/);
      if (m) apps.push({ req: reqs[i], n: parseInt(m[1],10) });
    }
    apps.sort(function(a,b){ return b.n - a.n; });
    return Promise.all(apps.slice(KEEP_APP).map(function(a){ return c.delete(a.req); }));
  }).catch(function(){});
}

function pruneMush(){
  return caches.open(CACHE).then(function(c){
    return c.keys().then(function(reqs){
      var imgs = [];
      for (var i=0;i<reqs.length;i++){
        var u; try { u = new URL(reqs[i].url); } catch(e){ continue; }
        if (isMush(u)) imgs.push(reqs[i]);
      }
      if (imgs.length <= KEEP_MUSH) return null;
      return Promise.all(imgs.slice(0, imgs.length - KEEP_MUSH).map(function(r){ return c.delete(r); }));
    });
  }).catch(function(){});
}

function netFirst(req, key){
  return fetch(req, { cache: 'no-store' }).then(function(r){
    if (ok(r)){ var cp = r.clone(); caches.open(CACHE).then(function(c){ c.put(key, cp).catch(function(){}); }); }
    return r;
  }).catch(function(){
    return caches.open(CACHE).then(function(c){ return c.match(key); }).then(function(hit){ return hit || null; });
  });
}

self.addEventListener('fetch', function(e){
  var req = e.request;
  if (req.method !== 'GET') return;
  var url; try { url = new URL(req.url); } catch(err){ return; }

  for (var i=0;i<SKIP_HOSTS.length;i++){ if (url.hostname.indexOf(SKIP_HOSTS[i]) > -1) return; }

  /* صور صفحات المصحف: من الكاش الأول (قراءة أوفلاين) وبعدين النت */
  if (isMush(url)){
    e.respondWith(caches.open(CACHE).then(function(c){ return c.match(req); }).then(function(hit){
      if (hit) return hit;
      return fetch(req).then(function(r){
        if (ok(r) || r.type === 'opaque'){ var cp = r.clone(); caches.open(CACHE).then(function(c){ c.put(req, cp).then(pruneMush).catch(function(){}); }); }
        return r;
      }).catch(function(){ return new Response('', { status: 504, statusText: 'offline' }); });
    }));
    return;
  }

  if (isApp(url.pathname)){
    e.respondWith(caches.open(CACHE).then(function(c){ return c.match(canon(url)); }).then(function(hit){
      if (hit) return hit;
      return fetch(req).then(function(r){
        if (ok(r)){ var cp = r.clone(); caches.open(CACHE).then(function(c){ c.put(canon(url), cp).then(function(){ return pruneApps(c); }).catch(function(){}); }); }
        return r;
      }).catch(function(){ return offlinePage(); });
    }));
    return;
  }

  if (isVersion(url.pathname)){
    e.respondWith(netFirst(req, canon(url)).then(function(r){
      if (r) return r;
      return caches.open(CACHE).then(function(c){ return c.match(canon(url)); })
        .then(function(hit){ return hit || new Response('', { status: 503 }); });
    }));
    return;
  }

  if (req.mode === 'navigate' || (url.origin === self.location.origin && /(\/|index\.html)$/.test(url.pathname))){
    e.respondWith(fetch(req, { cache: 'no-store' }).then(function(r){
      if (ok(r)){ var cp = r.clone(); caches.open(CACHE).then(function(c){ c.put('./index.html', cp).catch(function(){}); }); }
      return r;
    }).catch(function(){
      return caches.open(CACHE).then(function(c){
        return c.match('./index.html').then(function(hit){
          if (hit) return hit;
          return c.match('./').then(function(h2){ return h2 || offlinePage(); });
        });
      });
    }));
    return;
  }

  if (FONT_HOSTS.indexOf(url.hostname) > -1){
    e.respondWith(caches.open(CACHE).then(function(c){
      return c.match(req).then(function(hit){
        var net = fetch(req).then(function(r){
          if (r && (r.status === 200 || r.type === 'opaque')){ var cp = r.clone(); c.put(req, cp).catch(function(){}); }
          return r;
        }).catch(function(){ return hit; });
        return hit || net;
      });
    }));
    return;
  }

  e.respondWith(caches.match(req).then(function(hit){
    if (hit) return hit;
    return fetch(req).then(function(r){
      if (ok(r) && url.origin === self.location.origin){ var cp = r.clone(); caches.open(CACHE).then(function(c){ c.put(req, cp); }).catch(function(){}); }
      return r;
    }).catch(function(){ return offlinePage(); });
  }));
});

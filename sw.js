/* The Daily Class — Service Worker (Offline-first textbook PWA, v4) */
const CACHE_NAME = 'daily-class-v4';
const CORE_ASSETS = [
  './',
  './styles.css',
  './app.js',
  './manifest.json',
  './vendor/d3.min.js',
  './vendor/topojson-client.min.js',
  './data/schedule.json',
  './data/countries.json',
  './data/world.json',
  './data/manifest-lessons.json',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-512.png',
  './icons/apple-touch-icon.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async cache => {
      await cache.addAll(CORE_ASSETS);
      // Best-effort precache of published lessons so offline works immediately
      try {
        const res = await fetch('./data/manifest-lessons.json');
        if (res.ok) {
          const data = await res.json();
          const dates = Array.isArray(data.published) ? data.published : [];
          await Promise.all(
            dates.map(d => cache.add(`./lessons/${d}.json`).catch(() => {}))
          );
        }
      } catch (e) {}
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== location.origin) {
    if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
      event.respondWith(
        caches.open(CACHE_NAME).then(cache =>
          cache.match(req).then(hit => hit || fetch(req).then(res => {
            if (res.ok && !res.redirected) cache.put(req, res.clone());
            return res;
          }).catch(() => hit))
        )
      );
    }
    return;
  }

  // Handle all page navigations (including legacy /index.html icons) safely without returning redirected responses
  if (req.mode === 'navigate' || url.pathname === '/index.html') {
    event.respondWith(
      fetch('./').then(res => {
        if (res.ok && !res.redirected) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then(c => c.put('./', clone));
        }
        return res;
      }).catch(() => caches.match('./'))
    );
    return;
  }

  // Network-first for manifest-lessons.json and individual lessons so weekly updates appear immediately
  if (url.pathname.endsWith('manifest-lessons.json') || url.pathname.includes('/lessons/')) {
    event.respondWith(
      fetch(req).then(res => {
        if (res.ok && !res.redirected) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then(c => c.put(req, clone));
        }
        return res;
      }).catch(() => caches.match(req))
    );
    return;
  }

  // Cache-first for static shell, vendor libs, flags, icons, world.json
  event.respondWith(
    caches.match(req).then(hit => {
      if (hit && !hit.redirected) return hit;
      return fetch(req).then(res => {
        if (res.ok && !res.redirected && (url.pathname.includes('/flags/') || url.pathname.includes('/vendor/') || url.pathname.includes('/data/'))) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then(c => c.put(req, clone));
        }
        return res;
      });
    })
  );
});

self.addEventListener('message', event => {
  if (event.data && event.data.type === 'CACHE_ALL_PUBLISHED') {
    event.waitUntil(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        try {
          const res = await fetch('./data/manifest-lessons.json?t=' + Date.now());
          if (!res.ok) return;
          const data = await res.json();
          await cache.put('./data/manifest-lessons.json', new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } }));
          const dates = Array.isArray(data.published) ? data.published : [];
          let count = 0;
          for (const d of dates) {
            try {
              const lr = await fetch(`./lessons/${d}.json`);
              if (lr.ok && !lr.redirected) {
                await cache.put(`./lessons/${d}.json`, lr.clone());
                count++;
              }
            } catch (e) {}
          }
          const schedRes = await cache.match('./data/schedule.json');
          if (schedRes) {
            const sched = await schedRes.json();
            const codes = [...new Set(sched.map(s => s.c.toLowerCase()))];
            for (const c of codes) {
              const fp = `./flags/${c}.svg`;
              if (!(await cache.match(fp))) {
                fetch(fp).then(r => { if (r.ok && !r.redirected) cache.put(fp, r); }).catch(() => {});
              }
            }
          }
          if (event.source) {
            event.source.postMessage({ type: 'CACHE_DONE', count });
          }
        } catch (e) {
          if (event.source) event.source.postMessage({ type: 'CACHE_ERROR' });
        }
      })()
    );
  }
});

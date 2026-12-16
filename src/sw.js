// Service worker template: the build (serviceWorker() in vite.config.ts) fills in the version and the file list and
// writes it to dist/sw.js. Not loaded by the dev server.
//
// - Install: cache every file of this build (the game, the 3D models, the icons), so the installed game plays offline.
// - Pages: network first, so a new deploy shows on the next start; the cached page when offline.
// - Everything else: cache first (built files have hashed names; models change only with a new deploy and cache name).
// - Activate: drop the caches of older builds.
const CACHE = 'hs-__VERSION__';
const PRECACHE = __PRECACHE__;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('hs-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put('/', copy)); return res; })
        .catch(() => caches.match('/', { cacheName: CACHE, ignoreVary: true }).then((r) => r || caches.match('/', { ignoreVary: true }))),
    );
    return;
  }
  e.respondWith(
    // ignoreVary: module scripts are requested with an Origin header the cached copies were not stored with
    caches.match(req, { ignoreVary: true }).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    })),
  );
});

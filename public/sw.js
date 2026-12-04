/* BOL CHAAL service worker: offline app shell + downloaded lessons. */
const VERSION = 'bolchaal-v10';
const SHELL = [
  '/',
  '/index.html',
  '/css/theme.css',
  '/css/app.css',
  '/js/app.js',
  '/js/api.js',
  '/js/i18n.js',
  '/js/speech.js',
  '/js/voice.js',
  '/js/store.js',
  '/js/ui.js',
  '/js/record.js',
  '/js/views/course.js',
  '/js/views/translate.js',
  '/js/views/practice.js',
  '/js/views/grammar.js',
  '/js/views/script.js',
  '/js/views/test.js',
  '/js/views/admin.js',
  '/js/views/profile.js',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png'
];
const API_CACHE = 'bolchaal-api-v1';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== VERSION && k !== API_CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Personalized API data: network first, fall back to explicitly downloaded copies.
  if (url.pathname.startsWith('/api/')) {
    // Audio blobs are immutable (the URL carries the recording version) and safe to
    // cache. The manifest must always be fresh, so it is not part of this branch.
    if (url.pathname.startsWith('/api/audio/') || /^\/api\/voice\/\d+$/.test(url.pathname)) {
      event.respondWith(caches.open(API_CACHE).then(async (cache) => {
        const hit = await cache.match(request);
        return hit || fetch(request).then((res) => { cache.put(request, res.clone()); return res; });
      }));
      return;
    }
    event.respondWith(
      fetch(request).catch(async () => {
        const cached = await caches.match(request, { cacheName: API_CACHE });
        if (cached) return cached;
        return new Response(JSON.stringify({ error: 'offline', message: 'You are offline. Downloaded lessons still work.' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' }
        });
      })
    );
    return;
  }

  // App shell and static assets: network first so design and code updates
  // appear on the next load, with the cache as the offline fallback.
  event.respondWith(
    fetch(request)
      .then((res) => {
        if (res.ok) caches.open(VERSION).then((cache) => cache.put(request, res.clone()));
        return res;
      })
      .catch(() => caches.match(request))
  );
});

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'CACHE_URLS' && Array.isArray(data.urls)) {
    event.waitUntil(
      caches.open(API_CACHE).then((cache) => Promise.all(data.urls.map((u) => fetch(u).then((r) => r.ok && cache.put(u, r.clone())))))
    );
  }
  if (data.type === 'SKIP_WAITING') self.skipWaiting();
});

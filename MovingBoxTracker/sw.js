// BoxTracker — Service Worker
// Caches the app shell so it works offline after the first visit.

const CACHE_NAME = 'boxtracker-v17';
const ASSETS = [
  './index.html',
  './app.js?v=17',
  './manifest.json',
  './icon-192.svg',
  './icon-512.svg'
];

// Install: cache all app-shell assets
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

// Activate: delete outdated caches
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

// Fetch: keep Firebase/CDN online, update local app files when online, fall back offline.
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);

  const passthroughs = ['firebaseapp.com', 'googleapis.com', 'gstatic.com', 'firestore.googleapis.com'];
  if (passthroughs.some(h => url.hostname.includes(h))) return;

  event.respondWith(
    fetch(event.request).then(response => {
      if (response.ok && url.origin === self.location.origin) {
        const clone = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(event.request, clone));
      }
      return response;
    }).catch(() =>
      caches.match(event.request).then(cached => {
        if (cached) return cached;
        if (event.request.mode === 'navigate') return caches.match('./index.html');
      })
    )
  );
});

// ============================================================
// SERVICE WORKER — offline-first cache strategy
// ============================================================
// CACHE_NAME must be bumped on every release that changes any cached asset,
// and ASSETS must list every deployable file (checked by scripts/validate-sw.mjs)
const CACHE_NAME = 'mind-challenge-v14';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './manifest.json',
  './js/utils.js',
  './js/round.js',
  './js/storage.js',
  './js/audio.js',
  './js/gl.js',
  './js/scene.js',
  './js/game.js',
  './data/questions.json',
  './fonts/fonts.css',
  './fonts/amiri-400-arabic.woff2',
  './fonts/amiri-400-latin-ext.woff2',
  './fonts/amiri-400-latin.woff2',
  './fonts/amiri-700-arabic.woff2',
  './fonts/amiri-700-latin-ext.woff2',
  './fonts/amiri-700-latin.woff2',
  './fonts/tajawal-400-arabic.woff2',
  './fonts/tajawal-400-latin.woff2',
  './fonts/tajawal-500-arabic.woff2',
  './fonts/tajawal-500-latin.woff2',
  './fonts/tajawal-700-arabic.woff2',
  './fonts/tajawal-700-latin.woff2',
  './fonts/tajawal-800-arabic.woff2',
  './fonts/tajawal-800-latin.woff2',
  './fonts/tajawal-900-arabic.woff2',
  './fonts/tajawal-900-latin.woff2',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-512-maskable.png',
  './icons/favicon.png',
  './icons/emblem.webp',
  './assets/world/far-night.webp',
  './assets/world/mid-night.webp',
  './assets/world/near-night.webp',
  './assets/world/far-day.webp',
  './assets/world/mid-day.webp',
  './assets/world/near-day.webp'
];

// Icons and the heavier Latin font subsets may fail without breaking the
// app (Arabic subsets and fonts.css are what the UI actually needs);
// everything else is critical.
const OPTIONAL = new Set([
  './fonts/amiri-400-latin-ext.woff2',
  './fonts/amiri-400-latin.woff2',
  './fonts/amiri-700-latin-ext.woff2',
  './fonts/amiri-700-latin.woff2',
  './fonts/tajawal-400-latin.woff2',
  './fonts/tajawal-500-latin.woff2',
  './fonts/tajawal-700-latin.woff2',
  './fonts/tajawal-800-latin.woff2',
  './fonts/tajawal-900-latin.woff2',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-512-maskable.png',
  './icons/favicon.png',
  './assets/world/far-night.webp',
  './assets/world/mid-night.webp',
  './assets/world/near-night.webp',
  './assets/world/far-day.webp',
  './assets/world/mid-day.webp',
  './assets/world/near-day.webp'
]);

self.addEventListener('install', (event) => {
  const core = ASSETS.filter((a) => !OPTIONAL.has(a));
  const optional = ASSETS.filter((a) => OPTIONAL.has(a));
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      // addAll is atomic: if any critical asset fails, install fails and the
      // old worker keeps serving — no half-cached, partially-broken release.
      cache.addAll(core).then(() =>
        Promise.all(
          optional.map((url) =>
            cache.add(url).catch((err) => console.warn('Failed to cache', url, err))
          )
        )
      )
    )
  );
});

// The page posts this once it is not mid-round; until then the new worker
// waits rather than activating (and dropping the old cache) underneath it.
self.addEventListener('message', (event) => {
  if (event.data === 'skip-waiting') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((names) =>
      Promise.all(
        names.filter((n) => n !== CACHE_NAME).map((n) => caches.delete(n))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // Cache-first: precached assets are served straight from the cache with no
  // per-request background revalidation, so a single load can't mix a new
  // index.html with a stale game.js. Updates ship via a CACHE_NAME bump.
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((res) => {
        if (res && res.ok) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return res;
      }).catch(() => {
        if (event.request.destination === 'document') {
          return caches.match('./index.html');
        }
      });
    })
  );
});

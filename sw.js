// ============================================================
// SERVICE WORKER — offline-first cache strategy
// ============================================================
// CACHE_NAME must be bumped on every release that changes any cached asset,
// and ASSETS must list every deployable file (checked by scripts/validate-sw.mjs)
const CACHE_NAME = 'mind-challenge-v20';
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
  './assets/world/far-night.avif',
  './assets/world/mid-night.avif',
  './assets/world/near-night.avif',
  './assets/world/far-day.avif',
  './assets/world/mid-day.avif',
  './assets/world/near-day.avif',
  './assets/world/far-sunset.avif',
  './assets/world/mid-sunset.avif',
  './assets/world/near-sunset.avif',
  './assets/icons/ach-category_explorer.webp',
  './assets/icons/ach-category_perfect.webp',
  './assets/icons/ach-daily_player.webp',
  './assets/icons/ach-first_game.webp',
  './assets/icons/ach-hard_master.webp',
  './assets/icons/ach-no_help.webp',
  './assets/icons/ach-perfect_round.webp',
  './assets/icons/ach-score_1000.webp',
  './assets/icons/ach-score_2000.webp',
  './assets/icons/ach-speedster.webp',
  './assets/icons/ach-streak_10.webp',
  './assets/icons/ach-streak_5.webp',
  './assets/icons/ach-survivor_10.webp',
  './assets/icons/ach-survivor_25.webp',
  './assets/icons/ach-time_racer.webp',
  './assets/icons/cat-all.webp',
  './assets/icons/cat-general.webp',
  './assets/icons/cat-history.webp',
  './assets/icons/cat-islamic.webp',
  './assets/icons/cat-literature.webp',
  './assets/icons/cat-puzzle.webp',
  './assets/icons/cat-science.webp',
  './assets/icons/diff-easy.webp',
  './assets/icons/diff-hard.webp',
  './assets/icons/diff-medium.webp',
  './assets/icons/mode-category.webp',
  './assets/icons/mode-classic.webp',
  './assets/icons/mode-daily.webp',
  './assets/icons/mode-survival.webp',
  './assets/icons/mode-timeattack.webp',
  './assets/owl/owl-excited.webp',
  './assets/owl/owl-happy.webp',
  './assets/owl/owl-reading.webp',
  './assets/owl/owl-sad.webp',
  './assets/owl/owl-surprised.webp',
  './assets/owl/owl-thinking.webp',
  './assets/owl/result-good.webp',
  './assets/owl/result-great.webp',
  './assets/owl/result-legendary.webp',
  './assets/owl/result-retry.webp',
  './assets/ui/card-frame.avif',
  './assets/ui/sound-on.webp',
  './assets/ui/sound-off.webp',
  './assets/ui/moon.webp',
  './assets/ui/sun.webp',
  './assets/ui/pause.webp',
  './assets/ui/home.webp',
  './assets/fx/lantern.webp',
  './assets/fx/flame-1.webp',
  './assets/fx/flame-2.webp',
  './assets/fx/flame-3.webp',
  './assets/fx/sparkle.webp',
  './assets/fx/star.webp'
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
  './assets/world/far-night.avif',
  './assets/world/mid-night.avif',
  './assets/world/near-night.avif',
  './assets/world/far-day.avif',
  './assets/world/mid-day.avif',
  './assets/world/near-day.avif',
  './assets/world/far-sunset.avif',
  './assets/world/mid-sunset.avif',
  './assets/world/near-sunset.avif',
  './assets/icons/ach-category_explorer.webp',
  './assets/icons/ach-category_perfect.webp',
  './assets/icons/ach-daily_player.webp',
  './assets/icons/ach-first_game.webp',
  './assets/icons/ach-hard_master.webp',
  './assets/icons/ach-no_help.webp',
  './assets/icons/ach-perfect_round.webp',
  './assets/icons/ach-score_1000.webp',
  './assets/icons/ach-score_2000.webp',
  './assets/icons/ach-speedster.webp',
  './assets/icons/ach-streak_10.webp',
  './assets/icons/ach-streak_5.webp',
  './assets/icons/ach-survivor_10.webp',
  './assets/icons/ach-survivor_25.webp',
  './assets/icons/ach-time_racer.webp',
  './assets/icons/cat-all.webp',
  './assets/icons/cat-general.webp',
  './assets/icons/cat-history.webp',
  './assets/icons/cat-islamic.webp',
  './assets/icons/cat-literature.webp',
  './assets/icons/cat-puzzle.webp',
  './assets/icons/cat-science.webp',
  './assets/icons/diff-easy.webp',
  './assets/icons/diff-hard.webp',
  './assets/icons/diff-medium.webp',
  './assets/icons/mode-category.webp',
  './assets/icons/mode-classic.webp',
  './assets/icons/mode-daily.webp',
  './assets/icons/mode-survival.webp',
  './assets/icons/mode-timeattack.webp',
  './assets/owl/owl-excited.webp',
  './assets/owl/owl-happy.webp',
  './assets/owl/owl-reading.webp',
  './assets/owl/owl-sad.webp',
  './assets/owl/owl-surprised.webp',
  './assets/owl/owl-thinking.webp',
  './assets/owl/result-good.webp',
  './assets/owl/result-great.webp',
  './assets/owl/result-legendary.webp',
  './assets/owl/result-retry.webp',
  './assets/ui/sound-on.webp',
  './assets/ui/sound-off.webp',
  './assets/ui/moon.webp',
  './assets/ui/sun.webp',
  './assets/ui/pause.webp',
  './assets/ui/home.webp',
  './assets/fx/lantern.webp',
  './assets/fx/flame-1.webp',
  './assets/fx/flame-2.webp',
  './assets/fx/flame-3.webp',
  './assets/fx/sparkle.webp',
  './assets/fx/star.webp'
]);

// 'no-cache' revalidates with the server instead of trusting the browser's HTTP
// cache. The host serves files with max-age=600, so without it a release could
// be precached from ten-minute-old copies and stay stale until the next bump.
const fresh = (url) => new Request(url, { cache: 'no-cache' });

self.addEventListener('install', (event) => {
  const core = ASSETS.filter((a) => !OPTIONAL.has(a));
  const optional = ASSETS.filter((a) => OPTIONAL.has(a));
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      // addAll is atomic: if any critical asset fails, install fails and the
      // old worker keeps serving — no half-cached, partially-broken release.
      cache.addAll(core.map(fresh)).then(() =>
        Promise.all(
          optional.map((url) =>
            cache.add(fresh(url)).catch((err) => console.warn('Failed to cache', url, err))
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

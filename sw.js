const CACHE = 'my-exam-pro-v57';
const CDN_CACHE = 'my-exam-pro-cdn-v57';
const ASSETS = [
  './index.html',
  './manifest.json',
  './icon.svg',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './apple-touch-icon.png',
  './css/01-base.css',
  './css/02-tutor.css',
  './css/03-study-ui.css',
  './css/04-exam-weapons.css',
  './js/secrets.js',
  './js/core/config.js',
  './js/core/utils.js',
  './js/core/db.js',
  './js/core/state.js',
  './js/core/slide-renderer.js',
  './js/ai/transport.js',
  './js/ai/vision.js',
  './js/ai/prompts.js',
  './js/ingestion/cards-builder.js',
  './js/ingestion/readers.js',
  './js/ingestion/pdf-figures.js',
  './js/ingestion/pipeline.js',
  './js/ingestion/pdf-export.js',
  './js/views/upload.js',
  './js/views/hub.js',
  './js/views/study-groups.js',
  './js/views/study-deck.js',
  './js/views/train-setup.js',
  './js/views/exams-setup.js',
  './js/views/quiz-runner.js',
  './js/views/exam-weapons.js',
  './js/features/tutor-agent.js',
  './js/features/slide-notes.js',
  './js/features/lightbox.js',
  './js/features/term-popover.js',
  './js/app/chrome.js',
  './js/app/boot.js'
];

const ALLOWED_CDNS = [
  'cdnjs.cloudflare.com',
  'cdn.jsdelivr.net',
  'fonts.googleapis.com',
  'fonts.gstatic.com'
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE).then(cache =>
      Promise.allSettled(
        ASSETS.map(url =>
          fetch(url).then(res => {
            if (res && res.ok) return cache.put(url, res);
          }).catch(() => {})
        )
      )
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(k => k !== CACHE && k !== CDN_CACHE).map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);

  // Never cache API endpoints
  if (url.pathname.startsWith('/api/')) return;

  // 1. Navigation requests -> Network-first with offline fallback to ./index.html
  if (e.request.mode === 'navigate') {
    e.respondWith(
      fetch(e.request).then(res => {
        if (res && res.ok && res.type === 'basic') {
          const clone = res.clone();
          e.waitUntil(caches.open(CACHE).then(c => c.put('./index.html', clone)).catch(() => {}));
        }
        return res;
      }).catch(() => caches.match('./index.html', { ignoreSearch: true }))
    );
    return;
  }

  // 2. Allowed CDN libraries & fonts -> Cache-first with background refresh
  if (ALLOWED_CDNS.includes(url.hostname)) {
    e.respondWith(
      caches.open(CDN_CACHE).then(cache =>
        cache.match(e.request).then(cached => {
          const netFetch = fetch(e.request).then(res => {
            if (res && (res.ok || res.type === 'opaque')) {
              const clone = res.clone();
              e.waitUntil(cache.put(e.request, clone).catch(() => {}));
            }
            return res;
          }).catch(() => cached);
          return cached || netFetch;
        })
      )
    );
    return;
  }

  // 3. Same-origin static assets -> Stale-While-Revalidate (instant load + background update)
  if (url.origin === self.location.origin) {
    e.respondWith(
      caches.open(CACHE).then(cache =>
        cache.match(e.request, { ignoreSearch: true }).then(cached => {
          const netFetch = fetch(e.request).then(res => {
            if (res && res.ok && res.type === 'basic') {
              const clone = res.clone();
              e.waitUntil(cache.put(e.request, clone).catch(() => {}));
            }
            return res;
          }).catch(() => cached);
          return cached || netFetch;
        })
      )
    );
  }
});

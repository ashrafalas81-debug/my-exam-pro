const CACHE = 'my-exam-pro-v50';
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon.svg',
  './css/theme.css',
  './js/secrets.js',
  './js/core.js',
  './js/ai-engine.js',
  './js/ingestion.js',
  './js/study-mode.js',
  './js/exam-mode.js',
  './js/tutor-agent.js',
  './js/exam-weapons.js',
  './js/app.js'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request).then(res => {
      const clone = res.clone();
      caches.open(CACHE).then(c => c.put(e.request, clone));
      return res;
    }).catch(() => caches.match(e.request))
  );
});

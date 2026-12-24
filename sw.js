const CACHE = 'my-exam-pro-v53';
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon.svg',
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
  './js/features/lightbox.js',
  './js/features/term-popover.js',
  './js/app/chrome.js',
  './js/app/boot.js'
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

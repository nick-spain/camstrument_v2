// Service worker: lets Camstrument run offline once it has been opened online.
//  - The app's own files: network first (so updates show up), cached copy when offline.
//  - Hand-tracking files from the CDN: cached after first use (they're versioned
//    and never change), so fingertip mode works offline too.

const SHELL = 'camstrument-shell-v2';
const CDN_CACHE = 'camstrument-cdn-v1';

const SHELL_FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/style.css',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'js/audio.js',
  'js/camera.js',
  'js/demo.js',
  'js/hands.js',
  'js/main.js',
  'js/midi.js',
  'js/motion.js',
  'js/music.js',
  'js/panel.js',
  'js/presets.js',
  'js/recorder.js',
  'js/settings.js',
  'js/visuals.js',
];

const isCdn = (url) =>
  (url.hostname === 'cdn.jsdelivr.net' && url.pathname.startsWith('/npm/@mediapipe/')) ||
  (url.hostname === 'storage.googleapis.com' && url.pathname.startsWith('/mediapipe-models/'));

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SHELL && k !== CDN_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(SHELL).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || caches.match('./'))),
    );
  } else if (isCdn(url)) {
    event.respondWith(
      caches.open(CDN_CACHE).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      }),
    );
  }
});

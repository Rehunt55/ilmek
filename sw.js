// İlmek service worker: keeps the whole app on the device so it opens without internet.
// Registered as a module worker so the cache helpers in js/core/offline.js stay testable.
import {
  CACHE_PREFIX,
  CACHE_VERSION,
  cacheName,
  isNavigationRequest,
  shouldHandleRequest,
} from './js/core/offline.js';

// Everything the app needs to start. Keep this list in sync with the files the shell loads.
const PRECACHE = [
  'index.html',
  'manifest.webmanifest',
  'icons/icon.svg',
  'icons/icon-180.png',
  'icons/icon-512.png',
  'css/main.css',
  'js/i18n.js',
  'js/core/router.js',
  'js/core/a11y.js',
  'js/core/about.js',
  'js/core/privacy.js',
  'js/core/offline.js',
  'js/core/lazy.js',
  'js/core/mobile.js',
  'js/core/increase.js',
  'js/core/decrease.js',
  'js/core/gauge.js',
  'js/core/scale.js',
  'js/core/yarn.js',
  'js/core/motifs.js',
  'js/core/needles.js',
  'js/core/yarn-weights.js',
  'js/core/duration.js',
  'js/core/counter.js',
  'js/core/amigurumi-base.js',
  'js/core/sphere.js',
  'js/core/ellipse.js',
  'js/core/cylinder.js',
  'js/core/parser.js',
  'js/core/count-check.js',
  'js/core/translate.js',
  'js/core/chart.js',
  'js/core/chart-storage.js',
  'js/core/chart-export.js',
  'js/ui/app.js',
  'js/ui/increase.js',
  'js/ui/decrease.js',
  'js/ui/gauge.js',
  'js/ui/scale.js',
  'js/ui/yarn.js',
  'js/ui/motifs.js',
  'js/ui/needles.js',
  'js/ui/yarn-weights.js',
  'js/ui/duration.js',
  'js/ui/counter.js',
  'js/ui/amigurumi.js',
  'js/ui/translate.js',
  'js/ui/count-check.js',
  'js/ui/chart.js',
  'data/i18n/tr.json',
  'data/i18n/en.json',
  'data/i18n/es.json',
  'data/i18n/pt-BR.json',
  'data/i18n/ru.json',
  'data/i18n/de.json',
  'data/i18n/fr.json',
  'data/i18n/it.json',
  'data/i18n/pl.json',
  'data/i18n/nl.json',
  'data/i18n/uk.json',
  'data/i18n/ja.json',
  'data/tablolar/sisler.json',
  'data/tablolar/tiglar.json',
  'data/tablolar/ip_kalinliklari.json',
  'data/terimler/kavramlar.json',
  'data/terimler/en-US.json',
  'data/terimler/en-GB.json',
  'data/terimler/tr.json',
  'data/terimler/es.json',
  'data/terimler/pt-BR.json',
  'data/terimler/ru.json',
  'data/terimler/de.json',
  'data/terimler/fr.json',
  'data/terimler/it.json',
  'data/terimler/pl.json',
  'data/terimler/nl.json',
  'data/terimler/uk.json',
  'data/terimler/ja.json',
];

const CACHE = cacheName(CACHE_VERSION);
const SHELL = 'index.html';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      // 'reload' skips the HTTP cache, which could otherwise hand back the previous release.
      .then((cache) => cache.addAll(PRECACHE.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (!shouldHandleRequest(request, self.location.origin)) return;

  if (isNavigationRequest(request)) {
    event.respondWith(networkFirstShell(request));
    return;
  }
  event.respondWith(cacheFirst(request));
});

// Page loads try the network first so a new version shows up on the next visit,
// then fall back to the cached shell when the device is offline.
async function networkFirstShell(request) {
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      const cache = await caches.open(CACHE);
      await cache.put(SHELL, response.clone());
    }
    return response;
  } catch {
    const cache = await caches.open(CACHE);
    return (await cache.match(SHELL)) || Response.error();
  }
}

// Static files come from the cache first; a successful fresh copy is stored for next time.
async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      const cache = await caches.open(CACHE);
      await cache.put(request, response.clone());
    }
    return response;
  } catch {
    return Response.error();
  }
}

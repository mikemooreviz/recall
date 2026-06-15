/*
 * Service worker for the Recall PWA.
 *
 * Strategy:
 *   - Navigations: network-first, falling back to the cached app shell so the
 *     app still launches offline (and after the port-less iPhone loses signal).
 *   - Static assets (Vite emits content-hashed, immutable filenames):
 *     stale-while-revalidate — serve from cache instantly, refresh in the
 *     background.
 *
 * Bump CACHE_VERSION to force old caches to be discarded on the next load.
 */

const CACHE_VERSION = 'recall-v2';
// Paths are relative to the service worker's location so the app works whether
// it's served from the domain root or a subpath (e.g. GitHub Pages /recall/).
const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
];
const SHELL_FALLBACK = new URL('./index.html', self.location).href;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => cache.addAll(APP_SHELL)),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_VERSION).then((cache) => cache.put(SHELL_FALLBACK, copy));
          return response;
        })
        .catch(() => caches.match(SHELL_FALLBACK).then((r) => r || caches.match('./'))),
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then((response) => {
          if (response && response.status === 200) {
            const copy = response.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached);
      return cached || network;
    }),
  );
});

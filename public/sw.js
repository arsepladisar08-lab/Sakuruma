// Sakuruma Service Worker — Offline-First App Shell & Asset Cache (v9)
// Menjaga aplikasi tetap bisa dibuka tanpa internet setelah kunjungan pertama,
// sementara data sensitif API selalu dikelola oleh lapisan IndexedDB & dibersihkan saat logout.

const CACHE_NAME = 'sakuruma-shell-v9';
const PRECACHE_URLS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/apple-touch-icon.png',
  '/sakuruma-login-poster.webp',
  '/sakuruma-mobile-preview.webp',
  '/sakuruma-login-hero.webp',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Jangan pernah cache atau timpa halaman publik statis (termasuk clean URL Cloudflare Pages /info, /privacy, /terms, /panduan), API, auth callback, atau version.json
  const STATIC_PUBLIC_PATH_RE = /^\/(?:info|privacy|terms|panduan)(?:\.html)?\/?$/i;
  const isStaticPublicHtml =
    STATIC_PUBLIC_PATH_RE.test(url.pathname) ||
    (url.pathname.endsWith('.html') && url.pathname !== '/index.html');

  if (
    isStaticPublicHtml ||
    url.pathname.startsWith('/api/') ||
    url.pathname === '/version.json' ||
    url.searchParams.has('code') ||
    url.searchParams.has('access_token')
  ) {
    return;
  }

  // Navigasi halaman (SPA): network-first dengan fallback instan ke cached /index.html saat offline.
  // Hanya simpan ke cache /index.html jika path awal dan URL respons akhir benar-benar app shell (/ atau /index.html),
  // bukan halaman publik statis hasil redirect.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res && res.ok) {
            const finalPath = res.url ? new URL(res.url).pathname : url.pathname;
            const isAppShellPath =
              (url.pathname === '/' || url.pathname === '/index.html') &&
              (finalPath === '/' || finalPath === '/index.html') &&
              !STATIC_PUBLIC_PATH_RE.test(finalPath);
            if (isAppShellPath) {
              const clone = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', clone)).catch(() => {});
            }
          }
          return res;
        })
        .catch(() => caches.match('/index.html').then((cached) => cached || caches.match('/')))
    );
    return;
  }

  // Aset statis ter-hash (/assets/*) & ikon/manifest: cache-first dengan pengisian latar belakang
  if (
    url.pathname.startsWith('/assets/') ||
    /\.(?:js|css|woff2?|png|svg|ico|webp|webmanifest)$/i.test(url.pathname)
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request)
          .then((res) => {
            if (res && res.ok) {
              const clone = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, clone)).catch(() => {});
            }
            return res;
          })
          .catch(() => cached);
      })
    );
  }
});

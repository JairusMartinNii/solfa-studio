const CACHE = 'solfa-shell-v46';
const ASSETS = ['./', 'reader.json', 'index.html', 'style.css', 'app.js', 'music.js', 'engraving.js', 'updates.js', 'mxl.js', 'webreader.js', 'manifest.webmanifest', 'icon-1024.png', 'favicon.png', 'solfa-logo.png', 'splash.mp4', 'fonts/outfit-latin.woff2', 'fonts/inter-latin.woff2', 'licenses/AGPL-3.0.txt', 'licenses/Apache-2.0.txt', 'fonts/OFL-Inter.txt', 'fonts/OFL-Outfit.txt', 'vendor/pdfjs/compat.mjs', 'vendor/pdfjs/pdf.mjs', 'vendor/pdfjs/pdf.worker.mjs'];
// The hosted web version sets this (scripts/build-web.mjs). GitHub Pages cannot send the headers that let a page use
// several processor cores for reading scores, so they are added here.
const ISOLATE = true;
const READER = new URL('reader/', self.registration.scope).pathname;
function isolated(response) {
  if (!ISOLATE || !response) return response;
  const headers = new Headers(response.headers);
  headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
  headers.set('Cross-Origin-Resource-Policy', 'same-origin');
  return new Response([204, 304].includes(response.status) ? null : response.body, {status: response.status, statusText: response.statusText, headers});
}

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('solfa-shell-') && key !== CACHE).map(key => caches.delete(key)))));
  self.clients.claim();
});

// Network-first so updates reach users promptly; the cache keeps the app usable offline.
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== location.origin) return;
  // The browser score-reader experiment manages its own large files.
  if (url.pathname.startsWith('/omr-lab/')) return;
  // Score reader files: webreader.js downloads and checks them, then they are only read from its cache.
  if (url.pathname.startsWith(READER)) {
    if (url.search === '?download') return;
    event.respondWith(caches.open('solfa-reader').then(cache => cache.match(url.href)).then(hit => hit || fetch(event.request).then(isolated)));
    return;
  }
  event.respondWith(
    fetch(event.request).then(response => {
      if (response.status === 200) {
        const copy = response.clone();
        caches.open(CACHE).then(cache => cache.put(event.request, copy));
      }
      return isolated(response);
    }).catch(() => caches.match(event.request).then(hit => hit || (event.request.mode === 'navigate' ? caches.match('index.html') : undefined)).then(isolated))
  );
});

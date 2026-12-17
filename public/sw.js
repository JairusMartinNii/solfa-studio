const CACHE = 'solfa-shell-v43';
const ASSETS = ['./', 'index.html', 'style.css', 'app.js', 'music.js', 'engraving.js', 'updates.js', 'mxl.js', 'manifest.webmanifest', 'icon-1024.png', 'favicon.png', 'solfa-logo.png', 'splash.mp4', 'fonts/outfit-latin.woff2', 'fonts/inter-latin.woff2', 'licenses/AGPL-3.0.txt', 'licenses/Apache-2.0.txt', 'fonts/OFL-Inter.txt', 'fonts/OFL-Outfit.txt', 'vendor/pdfjs/pdf.mjs', 'vendor/pdfjs/pdf.worker.mjs'];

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
  event.respondWith(
    fetch(event.request).then(response => {
      if (response.status === 200) {
        const copy = response.clone();
        caches.open(CACHE).then(cache => cache.put(event.request, copy));
      }
      return response;
    }).catch(() => caches.match(event.request).then(hit => hit || (event.request.mode === 'navigate' ? caches.match('index.html') : undefined)))
  );
});

const CACHE = 'pantok-shell-376d7f4b66b5';
const ASSETS = ['/', '/app.js?v=376d7f4b66b5', '/app.css?v=376d7f4b66b5', '/manifest.webmanifest', '/icons/icon.svg'];
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS)));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith('pantok-shell-') && key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/output/')) return;
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).catch(() => caches.match('/').then((response) => response || Response.error())));
  } else if (ASSETS.includes(url.pathname + url.search)) {
    event.respondWith(caches.match(event.request).then((response) => response || fetch(event.request)));
  }
});

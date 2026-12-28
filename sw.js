/* Hält die App ohne Internet lauffähig. Bei jeder Änderung an der App die Versionsnummer erhöhen. */
const SHELL = 'bw-app-2';
const FILES = ['./', 'index.html', 'style.css', 'core.js', 'app.js', 'manifest.webmanifest', 'symbol-180.png', 'symbol-192.png', 'symbol-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((names) => Promise.all(names.filter((n) => n.startsWith('bw-app-') && n !== SHELL).map((n) => caches.delete(n)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // Die Wörterbuchdateien verwaltet app.js selbst
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.endsWith('.bin')) return;
  e.respondWith(caches.open(SHELL).then(async (c) => (await c.match(e.request.mode === 'navigate' ? 'index.html' : e.request, { ignoreSearch: true })) || fetch(e.request)));
});

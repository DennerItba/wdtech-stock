// Service Worker PWA - sempre busca a versão mais recente do HTML e APIs do servidor
const CACHE_NAME = 'wdtech-stock-shell-v2';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (
    event.request.mode === 'navigate' ||
    url.pathname === '/' ||
    url.pathname === '/index.html' ||
    url.pathname.startsWith('/api') ||
    url.pathname.startsWith('/download')
  ) {
    return;
  }
  event.respondWith(fetch(event.request));
});

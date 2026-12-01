// Service Worker mínimo para habilitar instalação PWA nativa no Android e iOS
// Nunca faz cache de rotas /api para garantir leitura em tempo real do PostgreSQL ansg
const CACHE_NAME = 'wdtech-stock-shell-v1';

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (url.pathname.startsWith('/api') || url.pathname.startsWith('/download')) {
    return;
  }
  event.respondWith(
    fetch(event.request).catch(() => caches.match(event.request))
  );
});

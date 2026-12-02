// Service Worker para Frutos Secos Pro
// Requerido por Chrome/Brave para que la PWA sea instalable.
//
// Estrategia:
//   - Archivos del MISMO origen (index.html, manifest.json, iconos, sw.js):
//     NETWORK-FIRST. Siempre intenta traer la versión nueva de la red.
//     Solo usa el caché si no hay internet (offline). Esto hace que las
//     actualizaciones se vean enseguida en el celular.
//   - Recursos de CDN externos (Tailwind, Font Awesome):
//     CACHE-FIRST (no cambian, los cacheamos la primera vez).
//   - Páginas de navegación (HTML) sin red: fallback al index.html cacheado.

const CACHE_NAME = 'frutos-secos-pro-v2';
const PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './apple-touch-icon.png',
  './favicon.png'
];

// INSTALL: pre-cachear recursos locales esenciales (no bloqueantes)
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS).catch(err => {
        console.log('Precache parcial:', err);
      }))
      .then(() => self.skipWaiting())  // activar el SW nuevo de inmediato
  );
});

// ACTIVATE: borrar TODAS las cachés viejas (v1, v0, etc.) y tomar control
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))
      );
    }).then(() => self.clients.claim())  // controlar pestañas abiertas de inmediato
  );
});

// FETCH: estrategia según el origen del request
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  const sameOrigin = url.origin === self.location.origin;
  const isNavigation = event.request.mode === 'navigate';

  // Helper: devolver caché o red para recursos externos (cache-first)
  const cacheFirst = () => caches.match(event.request).then((cached) => {
    if (cached) return cached;
    return fetch(event.request).then((response) => {
      if (response && response.status === 200 && response.type !== 'opaque') {
        const clone = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone).catch(() => {}));
      }
      return response;
    }).catch(() => cached || new Response('', { status: 504 }));
  });

  // Helper: red primero, caché como fallback (network-first)
  const networkFirst = () => fetch(event.request).then((response) => {
    if (response && response.status === 200) {
      const clone = response.clone();
      caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone).catch(() => {}));
    }
    return response;
  }).catch(() => caches.match(event.request).then((cached) => {
    if (cached) return cached;
    // Si es navegación y no hay nada cacheado, devolver el index
    if (isNavigation) return caches.match('./index.html');
    return new Response('', { status: 504 });
  }));

  if (isNavigation) {
    // Navegación (index.html): siempre red primero
    event.respondWith(networkFirst());
  } else if (sameOrigin) {
    // Archivos propios (iconos, manifest, etc.): red primero para detectar cambios
    event.respondWith(networkFirst());
  } else {
    // Recursos externos (Tailwind CDN, Font Awesome): cache primero (no cambian)
    event.respondWith(cacheFirst());
  }
});

// Permitir forzar activación desde el cliente (por si hace falta)
self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

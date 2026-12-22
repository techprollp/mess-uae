// Service worker: caches the application shell for fast repeat loads and shows an offline page when offline.
// Static files and pages are served from the cache at once, then updated in the background.
const CACHE = 'room308-shell-v17';
const SHELL = [
  '/', '/offline.html', '/css/style.css', '/js/app.js', '/js/core.js', '/js/icons.js',
  '/js/views-main.js', '/js/views-finance.js', '/js/views-other.js',
  '/manifest.json', '/assets/icon.svg', '/assets/favicon.svg',
  '/assets/icon-192.png', '/assets/icon-512.png', '/assets/icon-maskable.svg',
  '/assets/icon-maskable-512.png', '/assets/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Returns the cached copy right away and refreshes it from the network in the background.
async function staleWhileRevalidate(event, cacheKey) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(cacheKey);
  const network = fetch(event.request).then((res) => {
    if (res && res.ok) cache.put(cacheKey, res.clone());
    return res;
  }).catch(() => null);
  if (cached) {
    event.waitUntil(network);
    return cached;
  }
  return (await network) || (await caches.match('/offline.html'));
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // API calls, uploads, and the APK download always go to the network. No offline writes.
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/uploads/') || url.pathname.startsWith('/download-apk')) return;

  // Page navigation: cached shell at once, refreshed in the background.
  if (req.mode === 'navigate') {
    event.respondWith(staleWhileRevalidate(event, '/index.html'));
    return;
  }

  // Static files: cached copy at once, refreshed in the background.
  event.respondWith(staleWhileRevalidate(event, req));
});
// Toymover driver app: caches the app shell only. API calls (Supabase) are never cached.
const CACHE = 'toymover-app-v27';
const SHELL = ['./', './index.html', './app.js', './app.js?v=26', './findcustomer.js', './findcustomer.js?v=26', './style.css?v=17', './jspdf.umd.min.js', './bol.js', './bol.js?v=25', './bol-logo.js', './bol-logo.js?v=20', './style.css', './supabase.js', './manifest.webmanifest', './pdf-lib.min.js', './leaflet.js', './leaflet.css',
  './logo.png', './icon-192.png', './icon-512.png', './apple-touch-icon.png', './icon-maskable-512.png'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;            // Supabase (incl. /rest/v1/rpc/find_customers, find_customer_detail), signed photo URLs: network only
  if (url.pathname.indexOf('/rpc/') >= 0 || /find_customer/.test(url.pathname)) return; // customer search is online only: never cached
  if (!url.pathname.startsWith(new URL('./', self.location).pathname)) return; // ../bols, ../photos: network only
  // network first, fall back to cache so the shell opens offline and updates are picked up
  e.respondWith(fetch(req, { cache: 'no-cache' }).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match(req).then((r) => r || (req.mode === 'navigate' ? caches.match('./index.html') : Response.error()))));
});

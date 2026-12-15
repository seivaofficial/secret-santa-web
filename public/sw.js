// Only cache the public offline page. Invitations and API responses are never cached.
const prefix = "santa-web-offline-";
const cacheName = prefix + "v1";
const files = ["/offline.html", "/offline.css", "/offline.js", "/art/cabin.webp", "/art/winter.webp", "/fonts/onest-cyrillic-wght-normal.woff2"];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(files)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(prefix) && name !== cacheName).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === "navigate" && url.pathname === "/") {
    event.respondWith(fetch(request).catch(() => caches.match("/offline.html", {cacheName})));
  } else if (files.includes(url.pathname) && !url.search) {
    event.respondWith(fetch(request).catch(() => caches.match(url.pathname, {cacheName})));
  }
});

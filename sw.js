const CACHE = "jarvis-v8";
const SHELL = ["./", "index.html", "app.js", "config.js", "manifest.webmanifest",
  "icon-180.png", "icon-192.png", "icon-512.png", "sphere.png"];
self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys()
  .then(keys => Promise.all(keys.filter(k => k.startsWith("jarvis-") && k !== CACHE).map(k => caches.delete(k))))
  .then(() => self.clients.claim())));
// Network first so updates show up; cache when offline. Server calls are never cached.
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy))); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});

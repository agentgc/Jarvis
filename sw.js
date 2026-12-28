/* Jarvis service worker v12.0.0
 * Fix for gray-blob bug: old cache-first shell could serve index.html
 * without matching CSS. Now: network-first for the app shell (fresh
 * HTML/CSS/JS whenever online), cache only as offline fallback.
 * CSS is also inlined in index.html, so HUD renders even if this
 * worker or styles.css fails entirely.
 * Only deletes caches with its own prefix (shared github.io origin).
 */
'use strict';
const VERSION = '12.0.0';
const PREFIX = 'jarvis-shell-';
const CACHE = PREFIX + VERSION;
const CORE = ['./index.html', './styles.css', './app.js', './orb3d.js', './learn.js', './agent.js', './brian-voice.js', './manifest.webmanifest'];
const url = (p) => new URL(p, self.registration.scope).href;
self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(CORE.map((p) => cache.add(new Request(url(p), { cache: 'reload' })).catch(() => {})));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith(PREFIX) && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
  if (event.data === 'VERSION' && event.ports[0]) event.ports[0].postMessage(VERSION);
});
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.origin !== self.location.origin || !u.href.startsWith(self.registration.scope)) return;
  const scopePath = new URL(self.registration.scope).pathname;
  if (u.pathname.startsWith(scopePath + 'tools/')) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const fresh = await fetch(req, { cache: 'no-cache' });
      if (fresh && fresh.ok) cache.put(req, fresh.clone()).catch(() => {});
      return fresh;
    } catch (err) {
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      if (req.mode === 'navigate') {
        const page = await cache.match(url('./index.html'));
        if (page) return page;
      }
      return Response.error();
    }
  })());
});

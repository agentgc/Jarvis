/* Jarvis v11 service worker.
 * The whole app shell is served from one versioned cache, so index.html, app.js and
 * styles.css can never be mixed across versions. Bump VERSION on every deploy.
 *
 * username.github.io is ONE origin shared by every project page you publish, and so is its
 * cache storage. This worker only ever deletes caches that carry its own prefix.
 */
'use strict';
const VERSION = '11.2.1';
const PREFIX = 'jarvis-shell-';
const CACHE = PREFIX + VERSION;
const CORE = ['./index.html', './styles.css', './app.js', './brian-voice.js', './manifest.webmanifest'];
const OPTIONAL = ['./icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png'];
const url = (p) => new URL(p, self.registration.scope).href;
const fresh = (p) => new Request(url(p), { cache: 'reload' });

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const before = await caches.keys();
    const cache = await caches.open(CACHE);
    await cache.addAll(CORE.map(fresh));                 // all or nothing
    await Promise.all(OPTIONAL.map((p) => cache.add(fresh(p)).catch(() => {})));
    // First v10 install replaces v9 straight away, because v9 has no "update ready" button.
    // Later updates wait until the person accepts, so a conversation is never cut off.
    const hasOwnOlder = before.some((k) => k.startsWith(PREFIX) && k !== CACHE);
    if (!hasOwnOlder) await self.skipWaiting();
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
  // APIs, weather and everything else off-origin always goes straight to the network.
  if (u.origin !== self.location.origin || !u.href.startsWith(self.registration.scope)) return;

  // Wolf Tools live under tools/ on the same origin. They are NOT the Jarvis
  // app: never intercept them. (11.2.0 matched any */index.html and served
  // the dim Jarvis HUD for /tools/index.html -- the "grayed out" page.)
  const scopePath = new URL(self.registration.scope).pathname;
  if (u.pathname.startsWith(scopePath + 'tools/')) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const isAppPage = req.mode === 'navigate' &&
      (u.pathname === scopePath || u.pathname === scopePath + 'index.html');
    const hit = await cache.match(isAppPage ? url('./index.html') : req, { ignoreSearch: true });
    if (hit) return hit;
    try {
      return await fetch(req);
    } catch (err) {
      if (req.mode === 'navigate') {
        const page = await cache.match(url('./index.html'));
        if (page) return page;
      }
      return Response.error();
    }
  })());
});

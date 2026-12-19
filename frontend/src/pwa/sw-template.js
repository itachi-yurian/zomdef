/* Zombie Defense service worker (generated at build time by vite.config.js — do not edit dist/sw.js).
 *
 * Strategy
 *  - App shell + hashed build assets are precached on install, so the installed app opens offline.
 *  - Navigations are NETWORK-FIRST: when online you always get the newest index.html (and through it
 *    the newest hashed JS/CSS), so old code is never served indefinitely. Offline -> cached shell,
 *    or offline.html if even that is missing.
 *  - Hashed /assets/* are cache-first (their names change whenever their content does).
 *  - Only same-origin GET requests are touched. The game server (Socket.IO), Supabase and any
 *    other API are cross-origin and always go straight to the network: no account data and no
 *    live multiplayer state is ever cached.
 */
const VERSION = '__VERSION__';
const PRECACHE = __PRECACHE__;
const CACHE = `zd-${VERSION}`;
const SHELL = '/index.html';

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)));
  // No skipWaiting() here: the page asks the player before switching versions (never mid-match).
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith('zd-') && key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
  if (event.data?.type === 'VERSION') event.source?.postMessage({ type: 'VERSION', version: VERSION });
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // game server, Supabase, fonts CDN...: network only

  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const res = await fetch(req);
        if (res.ok) { const c = await caches.open(CACHE); c.put(SHELL, res.clone()); }
        return res;
      } catch {
        return (await caches.match(SHELL)) || (await caches.match('/offline.html')) || Response.error();
      }
    })());
    return;
  }

  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/') || PRECACHE.includes(url.pathname)) {
    event.respondWith((async () => {
      const hit = await caches.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok && res.type === 'basic') { const c = await caches.open(CACHE); c.put(req, res.clone()); }
      return res;
    })());
  }
});

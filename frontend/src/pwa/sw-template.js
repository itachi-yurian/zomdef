/* Zombie Defense service worker (generated at build time by vite.config.js — do not edit dist/sw.js).
 *
 * Strategy
 *  - App shell + hashed build assets are precached on install, so the installed app opens offline.
 *  - Navigations are NETWORK-FIRST: when online you always get the newest index.html (and through it
 *    the newest hashed JS/CSS), so old code is never served indefinitely. Offline, or if the website says nothing for a
 *    while or has nothing but an error page -> cached shell, or offline.html if even that is missing.
 *  - Hashed /assets/* are cache-first (their names change whenever their content does).
 *  - Spritesheets, sounds and music are cached when they are first used, in a cache of their own that survives
 *    updates: a new version only downloads the files that changed, and those no longer in use are removed.
 *  - Only same-origin GET requests are touched. The game server (Socket.IO), Supabase and any
 *    other API are cross-origin and always go straight to the network: no account data and no
 *    live multiplayer state is ever cached.
 */
const VERSION = '__VERSION__';
const PRECACHE = __PRECACHE__;
const ART = new Set(__ART__); // every spritesheet and sound file of this version
const CACHE = `zd-${VERSION}`;
const ART_CACHE = 'art-sheets'; // not 'zd-…': kept when a new version takes over
const SHELL = '/index.html';
const PATIENCE = 5000; // ms the website has to say something: a line can die without a word, and there is nothing on the screen yet

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)));
  // No skipWaiting() here: the page asks the player before switching versions (never mid-match).
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith('zd-') && key !== CACHE) await caches.delete(key);
    const art = await caches.open(ART_CACHE);
    for (const req of await art.keys()) if (!ART.has(new URL(req.url).pathname)) await art.delete(req);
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
    const game = url.pathname === '/' || url.pathname === SHELL; // (not the privacy page or the rules)
    const net = fetch(req).then(async (res) => {
      if (res.ok && game) { const copy = res.clone(), c = await caches.open(CACHE); await c.put(SHELL, copy).catch(() => {}); }
      return res;
    });
    const late = game ? new Promise((r) => setTimeout(r, PATIENCE)) : net;
    event.waitUntil(net.catch(() => {})); // (what comes too late is there the next time)
    event.respondWith((async () => {
      const res = await Promise.race([net, late]).catch(() => null);
      if (res && (res.status < 400 || !game)) return res;
      return (await caches.match(SHELL)) || res || (await net.catch(() => null)) || (await caches.match('/offline.html')) || Response.error();
    })());
    return;
  }

  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/') || PRECACHE.includes(url.pathname)) {
    event.respondWith((async () => {
      const hit = await caches.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok && res.type === 'basic') { const copy = res.clone(), c = await caches.open(ART.has(url.pathname) ? ART_CACHE : CACHE); c.put(req, copy).catch(() => {}); } // (storage may be full: play on)
      return res;
    })());
  }
});

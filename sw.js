/* SARGE COMMAND service worker: offline-first app shell. Hand-written, no dependencies.
 * - Install: precache the shell and every built asset referenced by index.html (fetched no-store).
 * - Navigations: network first with cache: 'no-store' (so GitHub Pages' 10-minute HTTP cache can't
 *   serve a stale index.html), fall back to the cached shell offline.
 * - Hashed build assets: cache first (their names change every build).
 * - skipWaiting + clients.claim: a new worker takes over straight away; the page reloads once
 *   (see src/main.tsx) so the new build shows straight away.
 * All data lives in the browser (localStorage); the worker never touches it. */
const CACHE = 'sarge-command-v8';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png', './icons/icon.svg'];

const fresh = (url) => new Request(url, { cache: 'no-store', credentials: 'same-origin' });

async function precache() {
  const cache = await caches.open(CACHE);
  await Promise.all(SHELL.map(async (u) => {
    try { const r = await fetch(fresh(u)); if (r.ok) await cache.put(u, r); } catch { /* offline */ }
  }));
  try {
    const html = await (await fetch(fresh('./index.html'))).text();
    const assets = [...html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g)].map((m) => m[1]);
    await cache.addAll(assets);
  } catch { /* offline install of assets is best-effort */ }
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => { await precache(); await self.skipWaiting(); })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  const path = new URL(req.url).pathname;
  if (path.endsWith('/sw.js')) return; // let the browser's own update check handle it
  if (req.mode === 'navigate' || path.endsWith('/index.html') || path.endsWith('/')) {
    event.respondWith((async () => {
      try {
        const res = await fetch(fresh(req.url));
        if (res.ok) (await caches.open(CACHE)).put('./index.html', res.clone());
        return res;
      } catch {
        return (await caches.match('./index.html')) || (await caches.match('./')) || Response.error();
      }
    })());
    return;
  }
  event.respondWith((async () => {
    const hit = await caches.match(req);
    if (hit) return hit;
    try {
      const res = await fetch(req);
      if (res.ok) (await caches.open(CACHE)).put(req, res.clone());
      return res;
    } catch { return Response.error(); }
  })());
});

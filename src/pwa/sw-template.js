/* Ultimate Street Racing - service worker (classic script).
 * The build (vite.config.js -> pwaPlugin) replaces the two placeholders below and writes the result to dist/sw.js:
 *   __BUILD_VERSION__  a hash of every built file, so any change to the game gives a NEW cache name
 *   __PRECACHE__       the list of built files (relative to the service worker)
 * Strategy
 *   - install: download the whole app shell into cache "usr-<version>"; the new worker WAITS (it does not take over a
 *     running race). The page shows "Update now"; that posts SKIP_WAITING.
 *   - activate: delete every cache of an older version (old game versions are never kept), then take control.
 *   - fetch (same-origin GET only): app shell = cache first; page navigations = network first with the cached
 *     index.html as the offline fallback; anything else = network first, cached copy only as an offline fallback.
 *   - Cross-origin requests and non-GET requests (e.g. a future multiplayer server) are never touched or cached.
 */
const VERSION = '__BUILD_VERSION__';
const PRECACHE = '__PRECACHE__';
const CACHE_PREFIX = 'usr-';
const CACHE = CACHE_PREFIX + VERSION;
const RUNTIME_MAX = 40;

const scopeUrl = (p) => new URL(p, self.registration.scope).href;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // cache:'reload' bypasses the browser HTTP cache so a half-old file can never end up in the new cache
    await cache.addAll(PRECACHE.map((p) => new Request(scopeUrl(p), { cache: 'reload' })));
  })());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
  else if (event.data && event.data.type === 'GET_VERSION' && event.source) event.source.postMessage({ type: 'VERSION', version: VERSION });
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

async function cachePut(req, res) {
  if (!res || !res.ok || res.status === 206 || res.type === 'opaque') return;
  const cache = await caches.open(CACHE);
  await cache.put(req, res.clone());
  const keys = await cache.keys();
  const shell = new Set(PRECACHE.map(scopeUrl));
  const extra = keys.filter((k) => !shell.has(k.url));
  for (const k of extra.slice(0, Math.max(0, extra.length - RUNTIME_MAX))) await cache.delete(k); // bounded runtime cache
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;               // never cache other origins
  if (url.pathname.endsWith('/sw.js')) return;                   // the worker itself is always fetched fresh

  const shell = new Set(PRECACHE.map(scopeUrl));
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const res = await fetch(req);
        if (res.ok) cachePut(scopeUrl('index.html'), res.clone()).catch(() => {});
        return res;
      } catch {
        return (await caches.match(scopeUrl('index.html'))) || (await caches.match(scopeUrl('./'))) || Response.error();
      }
    })());
    return;
  }
  if (shell.has(url.origin + url.pathname)) {
    event.respondWith((async () => (await caches.match(url.origin + url.pathname)) || fetch(req))());
    return;
  }
  event.respondWith((async () => {
    try {
      const res = await fetch(req);
      cachePut(req, res.clone()).catch(() => {});
      return res;
    } catch {
      const hit = await caches.match(req);
      return hit || Response.error();
    }
  })());
});

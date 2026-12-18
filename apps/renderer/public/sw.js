// Offline support for trip apps. Hashed assets: cache-first. Trip pages and their
// data: network-first with the cached copy as fallback, so a trip opened once works
// without internet and still picks up new versions when online.
const CACHE = 'trip-planner-v1';

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

// The page reports what it loaded before the worker took control.
self.addEventListener('message', (event) => {
  if (event.data?.type !== 'cache' || !Array.isArray(event.data.urls)) return;
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await Promise.all(
        event.data.urls
          .filter(
            (u) => typeof u === 'string' && new URL(u, self.location.origin).origin === self.location.origin,
          )
          .map(async (u) => {
            if (await cache.match(u)) return;
            const res = await fetch(u, { credentials: 'same-origin' }).catch(() => null);
            if (res?.ok) await cache.put(u, res);
          }),
      );
    })(),
  );
});

// On a weak signal (slopes, trails) fetch can hang for a long time: give the network a few
// seconds, then show the saved copy.
const NETWORK_TIMEOUT_MS = 4000;

function fetchWithTimeout(request) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), NETWORK_TIMEOUT_MS);
  });
  return Promise.race([fetch(request), timeout]).finally(() => clearTimeout(timer));
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetchWithTimeout(request);
    if (res.ok) await cache.put(request, res.clone());
    return res;
  } catch (err) {
    const hit = (await cache.match(request)) ?? (await cache.match(request, { ignoreSearch: true }));
    if (hit) return hit;
    throw err;
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) await cache.put(request, res.clone());
  return res;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/fonts/')) {
    event.respondWith(cacheFirst(req));
  } else if (url.pathname.startsWith('/t/')) {
    event.respondWith(networkFirst(req));
  }
});

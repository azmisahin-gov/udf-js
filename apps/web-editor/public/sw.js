/* UDF-JS editor service worker: offline shell + automatic update checks. */
const CACHE = "udf-js-editor-v1";
const CORE = [
  "./",
  "./index.html",
  "./manifest.json",
  "./icons/icon-32.png",
  "./icons/icon-180.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-512-maskable.png"
];

function scopeUrl(path) {
  return new URL(path, self.registration.scope).href;
}

async function discoverAssets() {
  const indexUrl = scopeUrl("./index.html");
  const response = await fetch(indexUrl, { cache: "reload" });
  const html = await response.text();
  const urls = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
    .map((match) => match[1])
    .map((path) => new URL(path, indexUrl).href)
    .filter((url) => url.startsWith(self.registration.scope));
  return [...new Set(urls)];
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const assets = await discoverAssets().catch(() => []);
    await cache.addAll([...new Set([...CORE.map(scopeUrl), ...assets])]);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const keep = new Set([...CORE.map(scopeUrl), ...(await discoverAssets().catch(() => []))]);
    for (const request of await cache.keys()) {
      if (!keep.has(request.url)) await cache.delete(request);
    }
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        const cache = await caches.open(CACHE);
        cache.put(scopeUrl("./index.html"), response.clone());
        return response;
      } catch {
        return (await caches.match(request)) ||
          (await caches.match(scopeUrl("./index.html"))) ||
          Response.error();
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cached = await caches.match(request);
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response.ok) {
        const cache = await caches.open(CACHE);
        cache.put(request, response.clone());
      }
      return response;
    } catch {
      return Response.error();
    }
  })());
});

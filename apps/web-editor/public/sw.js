/* UDF-JS editor service worker: offline shell + automatic update checks. */
const CACHE = "udf-js-editor-v3";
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

// PDF export embeds these fonts; cache them so exporting works offline.
const FONTS = [
  "./assets/fonts/LiberationSerif-Regular.ttf",
  "./assets/fonts/LiberationSerif-Bold.ttf",
  "./assets/fonts/LiberationSerif-Italic.ttf",
  "./assets/fonts/LiberationSerif-BoldItalic.ttf",
  "./assets/fonts/LiberationSans-Regular.ttf",
  "./assets/fonts/LiberationSans-Bold.ttf",
  "./assets/fonts/LiberationSans-Italic.ttf",
  "./assets/fonts/LiberationSans-BoldItalic.ttf",
  "./assets/fonts/Fallback.ttf"
];

function scopeUrl(path) {
  return new URL(path, self.registration.scope).href;
}

// The Vite manifest lists every emitted chunk, including the lazily loaded PDF
// writer, so precaching it keeps offline export working.
async function discoverManifestAssets() {
  const manifestUrl = scopeUrl("vite-manifest.json");
  try {
    const response = await fetch(manifestUrl, { cache: "reload" });
    if (!response.ok) return [];
    const manifest = await response.json();
    const urls = [];
    for (const entry of Object.values(manifest)) {
      if (entry.file) urls.push(new URL(entry.file, manifestUrl).href);
      for (const css of entry.css ?? []) urls.push(new URL(css, manifestUrl).href);
      for (const asset of entry.assets ?? []) urls.push(new URL(asset, manifestUrl).href);
    }
    return urls.filter((url) => url.startsWith(self.registration.scope));
  } catch {
    return [];
  }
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
    const [htmlAssets, manifestAssets] = await Promise.all([
      discoverAssets().catch(() => []),
      discoverManifestAssets()
    ]);
    await cache.addAll([...new Set([...CORE.map(scopeUrl), ...htmlAssets, ...manifestAssets])]);
    await Promise.all(FONTS.map(async (path) => {
      const url = scopeUrl(path);
      try {
        const response = await fetch(url);
        if (response.ok) await cache.put(url, response);
      } catch {
        // Fonts stay optional; the first online export caches them at runtime.
      }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const keep = new Set([
      ...CORE.map(scopeUrl),
      ...FONTS.map(scopeUrl),
      ...(await discoverAssets().catch(() => [])),
      ...(await discoverManifestAssets())
    ]);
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

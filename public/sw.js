/* TNGO static-only cache. No skipWaiting, clients.claim, write replay or runtime caching. */
const CACHE = "tngo-install-v2-branding-20261008";
const STATIC = [
  "/offline",
  "/icons/install-192.png",
  "/icons/install-512.png",
  "/icons/maskable-512.png",
  "/icons/apple-touch-icon.png",
];
const PUBLIC_PAGES = new Set([
  "/",
  "/watch",
  "/install",
  "/manufacturers",
  "/creators",
  "/shooting-sports",
]);
self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      for (const path of STATIC) {
        const response = await fetch(
          new Request(path, {
            credentials: "omit",
            cache: "reload",
            redirect: "error",
          }),
        );
        if (!response.ok || response.type === "opaque")
          throw new Error("Static install asset unavailable");
        await cache.put(path, response);
      }
    })(),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith("tngo-install-") && name !== CACHE)
          await caches.delete(name);
      }
    })(),
  );
});
self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (
    request.method !== "GET" ||
    url.origin !== self.location.origin ||
    url.search ||
    request.headers.has("authorization") ||
    request.headers.has("range")
  )
    return;
  if (STATIC.includes(url.pathname)) {
    event.respondWith(
      (async () =>
        (await (await caches.open(CACHE)).match(url.pathname)) || fetch(request))(),
    );
    return;
  }
  if (request.mode === "navigate" && PUBLIC_PAGES.has(url.pathname)) {
    event.respondWith(
      fetch(request).catch(
        async () =>
          (await (await caches.open(CACHE)).match("/offline")) || Response.error(),
      ),
    );
  }
});

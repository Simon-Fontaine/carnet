// Carnet's service worker: the app works offline once visited. Everything
// it caches is Carnet's own code; a visitor's data lives in IndexedDB and
// never passes through here. Built by vite.config.ts (version and file list).
const VERSION = "__VERSION__";
const FILES = __FILES__;
const CACHE = `carnet-${VERSION}`;

// A new version waits until the visitor chooses "Mettre à jour" (or closes
// every Carnet tab): a page never runs with half its files replaced.
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)));
});

self.addEventListener("message", (event) => {
  if (event.data === "skip-waiting") self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("carnet-") && key !== CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  // Only Carnet's own files: requests to AI providers go straight out.
  if (url.origin !== self.location.origin) return;
  // A page of the app has no dot in its path, as in vercel.json's rewrite: a
  // file opened in the tab (profile.schema.json, og.png) is that file.
  if (request.mode === "navigate" && !url.pathname.includes(".")) {
    // Serve this version's cached app shell so active tabs stay atomically on
    // one release until the visitor chooses "Update" (or closes all tabs).
    event.respondWith(
      caches
        .open(CACHE)
        .then((cache) => cache.match("/index.html", { ignoreVary: true }))
        .then(
          (cached) => cached || fetch(request).catch(() => Response.error()),
        ),
    );
    return;
  }
  event.respondWith(
    caches
      .open(CACHE)
      .then((cache) => cache.match(request, { ignoreVary: true }))
      .then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            // The landing page's pictures are not in FILES (a visitor needs one
            // language and one theme): each is kept once shown, for offline.
            if (
              response.status === 200 &&
              url.pathname.startsWith("/screens/")
            ) {
              const copy = response.clone();
              event.waitUntil(
                caches.open(CACHE).then((cache) => cache.put(request, copy)),
              );
            }
            return response;
          }),
      ),
  );
});

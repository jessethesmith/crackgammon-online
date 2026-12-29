"use strict";
/* Crackgammon service worker — keeps the app shell (game page,
   manifest, icons) in the cache so the installed app opens offline
   for single-player. Online games still need the network: the
   WebSocket to the server is never cached or intercepted.
   The game page is network-first so a fresh deploy always wins
   when there is a connection; the cached copy is the offline
   fallback. Bump CACHE when the shell assets change. */
const CACHE = "crackgammon-shell-v1";
const ASSETS = [
  "/",
  "/manifest.json",
  "/icon-192.png",
  "/icon-512.png",
  "/icon-maskable-512.png"
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE)
      .then(function (cache) { return cache.addAll(ASSETS); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys()
      .then(function (keys) {
        return Promise.all(keys.filter(function (k) { return k !== CACHE; })
                               .map(function (k) { return caches.delete(k); }));
      })
      .then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function (event) {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  /* Page loads: network-first, fall back to the cached page. */
  if (event.request.mode === "navigate" || url.pathname === "/" || url.pathname === "/index.html") {
    event.respondWith(
      fetch(event.request)
        .then(function (res) {
          const copy = res.clone();
          caches.open(CACHE).then(function (cache) { cache.put("/", copy); });
          return res;
        })
        .catch(function () { return caches.match("/"); })
    );
    return;
  }

  /* Shell assets: cache-first, then network. */
  if (ASSETS.indexOf(url.pathname) >= 0) {
    event.respondWith(
      caches.match(event.request).then(function (hit) { return hit || fetch(event.request); })
    );
  }
});

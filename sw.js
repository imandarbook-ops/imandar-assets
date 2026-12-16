// Minimal pass-through service worker. It exists only so the browser treats
// this origin as an installable app. It does not intercept or cache anything,
// so there is never a stale screen.
self.addEventListener("install", function () {
  self.skipWaiting();
});

self.addEventListener("activate", function (event) {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", function () {
  // No respondWith call, so every request is handled by the network as normal.
});

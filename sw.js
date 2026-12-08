// This small helper keeps a copy of the app on your phone,
// so it opens instantly and works without internet.
// If you change the app later, bump the version number below
// so phones pick up the new copy.
const CACHE = "vitamins-v4";
const FILES = ["./", "index.html", "style.css", "app.js", "manifest.json", "icon.png", "cloud.js", "firebase.js", "firebase-config.js",
  "fonts/fraunces.woff2", "fonts/nunito.woff2"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// Try the internet first (to get updates), and fall back to the saved copy when offline
self.addEventListener("fetch", (event) => {
  // Only handle the app's own files (never Firebase's online traffic)
  if (event.request.method !== "GET") return;
  if (new URL(event.request.url).origin !== self.location.origin) return;
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(event.request, copy));
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});

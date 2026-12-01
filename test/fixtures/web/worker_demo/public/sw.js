// Caches the page for offline use.
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open("reader").then((c) => c.addAll(["/", "/ui/index.html"])));
});

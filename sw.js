const CACHE = "smena-shell-v108";
const FILES = [
  "./",
  "./index.html",
  "./app.css?v=108",
  "./assets/ocr/tesseract.min.js?v=62",
  "./assets/ocr/importer.js?v=62",
  "./supabase.js?v=91",
  "./project.js?v=91",
  "./cloud.js?v=91",
  "./security.js?v=91",
  "./views.js?v=108",
  "./app.js?v=108",
  "./ui.js?v=101",
  "./manifest.json",
  "./icon.svg",
  "./assets/fonts/golos-400.ttf",
  "./assets/fonts/golos-500.ttf",
  "./assets/fonts/golos-600.ttf",
  "./assets/fonts/golos-700.ttf",
  "./assets/fonts/golos-800.ttf"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(FILES))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith("smena-shell-") && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (!event.request.url.startsWith(self.registration.scope)) return;
  if (event.request.method !== "GET") return;

  if (event.request.mode === "navigate") {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put("./index.html", copy));
          }
          return response;
        })
        .catch(() => caches.match("./index.html"))
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then(
      (hit) =>
        hit ||
        fetch(event.request)
          .then((response) => {
            if (response.ok && FILES.some(file=>new URL(file,self.registration.scope).href===event.request.url)) {
              const copy = response.clone();
              caches.open(CACHE).then((cache) => cache.put(event.request, copy));
            }
            return response;
          })
          .catch(() => caches.match("./index.html"))
    )
  );
});



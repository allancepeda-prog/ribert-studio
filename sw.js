/* Ribert Studio móvil — funciona sin internet */
const VERSION = "ribert-movil-1.0.0";
const ARCHIVOS = ["./", "index.html", "app.css", "app.js", "manifest.webmanifest", "vendor/jszip.min.js", "vendor/soundtouch.js",
  "iconos/icono-192.png", "iconos/icono-512.png", "iconos/icono-180.png", "fuentes/Poppins-Regular.ttf", "fuentes/Poppins-SemiBold-latin.woff2"];
self.addEventListener("install", (e) => e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ARCHIVOS)).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((r) => r || fetch(e.request)));
});

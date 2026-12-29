// Généré par tools/build.mjs — ne pas modifier à la main.
// Tout est mis en réserve à l'installation : ensuite l'application n'a plus besoin d'Internet.
const CACHE = 'pupitre-6b56c0576ec6';
const FILES = [
 "./",
 "css/app.css",
 "icons/icon-192.png",
 "icons/icon-512.png",
 "icons/icon.svg",
 "icons/maskable-512.png",
 "index.html",
 "js/annotate.js",
 "js/app.js",
 "js/core/anchor.js",
 "js/core/display.js",
 "js/core/features.js",
 "js/core/fft.js",
 "js/core/files.js",
 "js/core/follower.js",
 "js/core/nuances.js",
 "js/core/pipes.js",
 "js/core/playlist.js",
 "js/core/project.js",
 "js/core/reference.js",
 "js/core/score.js",
 "js/core/timeline.js",
 "js/core/tracker.js",
 "js/core/transport.js",
 "js/core/xml.js",
 "js/engrave-worker.js",
 "js/listen-worker.js",
 "js/listen.js",
 "js/mic-worklet.js",
 "js/organ-worker.js",
 "js/pages.js",
 "js/player.js",
 "js/store.js",
 "manifest.webmanifest",
 "vendor/verovio/verovio-module.mjs",
 "vendor/verovio/verovio.mjs"
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('pupitre-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then((c) => c.match(e.request, { ignoreSearch: true })).then((r) => r ?? fetch(e.request)));
});

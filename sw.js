// Progression service worker — versioned full-app precache, cache-first.
// This file is a TEMPLATE: scripts/build-site.mjs fills the two placeholder constants
// below when building the hosted standalone site. The LAN server serves it verbatim but
// the app only registers it in standalone mode, so it never runs on the Mac.
//
// Update model: a new deploy = new VERSION = new cache name. The fresh worker precaches
// everything while the old one keeps serving; it takes over on the next launch (no
// skipWaiting — never swap assets under a running session).

const VERSION = '1ce90bc3438c';
const PRECACHE = [
  "./",
  "./apple-touch-icon.png",
  "./css/game.css",
  "./favicon.ico",
  "./favicon.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./index.html",
  "./js/celebrate.mjs",
  "./js/climber.mjs",
  "./js/clock.mjs",
  "./js/dataPanel.mjs",
  "./js/goalView.mjs",
  "./js/localApi.mjs",
  "./js/main.mjs",
  "./js/mode.mjs",
  "./js/mountain.mjs",
  "./js/net.mjs",
  "./js/prng.mjs",
  "./js/range.mjs",
  "./js/rescue.mjs",
  "./js/sfx.mjs",
  "./js/sky.mjs",
  "./js/store.mjs",
  "./js/ui.mjs",
  "./js/wizard.mjs",
  "./manifest.webmanifest",
  "./shared/dates.mjs",
  "./shared/engine.mjs",
  "./shared/format.mjs",
  "./shared/progress.mjs",
  "./shared/schema.mjs",
  "./shared/solver.mjs"
];
const CACHE = `progression-${VERSION}`;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith((async () => {
    // ignoreSearch on navigations: a home-screen launch may carry tracking params
    const cached = await caches.match(req, { ignoreSearch: req.mode === 'navigate' });
    if (cached) return cached;
    try {
      return await fetch(req);
    } catch (err) {
      // offline navigation to an uncached URL still gets the app shell
      if (req.mode === 'navigate') {
        const shell = await caches.match('./index.html');
        if (shell) return shell;
      }
      throw err;
    }
  })());
});

// Service worker: app shell offline. Bump VERSION when files change.
const VERSION = "tl-v248";
const SHELL = ["./", "index.html", "map.html", "about.html", "guide.html", "privacy.html", "src/site.js", "src/ersave.js", "src/rules.js", "src/pipeline.js", "src/ar.js", "src/build.js", "src/icons.js", "src/app.js", "src/i18n.js", "src/shell.css", "src/shell.js", "src/glossary.js", "src/marks.js", "src/cloud.js", "src/drive.js", "src/quests.js", "src/spoilers.js", "data/items.json", "data/flags.json", "data/places.json", "data/map.json", "data/progression.json", "data/reqs.json", "data/unobtainable.json", "data/achievements.json", "data/user_markers.json", "data/overrides/boss_places.json", "vendor/leaflet/leaflet.js", "vendor/leaflet/leaflet.css", "vendor/fonts/fonts.css", "vendor/fonts/cinzel-latin.woff2", "vendor/fonts/ebgaramond-latin.woff2", "vendor/fonts/ebgaramond-italic-latin.woff2", "manifest.webmanifest", "favicon.svg"];
self.addEventListener("install", e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/")) return;
  // icons and map tiles: cache on first use (index.json and the tiles manifest always network-first); shell: network first, cache fallback
  if (url.pathname.includes("/icons/") && !url.pathname.endsWith("/icons/index.json") && !url.pathname.endsWith("/manifest.json")) { // map tiles live under a revision folder, so cache-first is safe; their manifest is not
    e.respondWith(caches.open(VERSION + "-icons").then(async c => (await c.match(e.request)) || fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; })));
    return;
  }
  // game data and site data change in place: always revalidate with the server (etag → 304), never trust the HTTP cache
  const req = /^\/(gamedata|data)\//.test(url.pathname) ? new Request(e.request, { cache: "no-cache" }) : e.request;
  e.respondWith(fetch(req).then(r => { if (r.ok) caches.open(VERSION).then(c => c.put(e.request, r.clone())); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});

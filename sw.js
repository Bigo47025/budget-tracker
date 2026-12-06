// Offline support: cache the app shell on first visit, then serve it from the cache.
// It only ever caches files from this site; no data or network calls are involved.
const VERSION = "budget-tracker-v3";
const SHELL = [
  "./", "index.html", "assets/css/styles.css", "manifest.webmanifest", "assets/img/icon.svg", "assets/img/icon-192.png", "assets/img/icon-512.png",
  "assets/js/theme.js", "assets/js/app.js", "assets/js/core.js", "assets/js/ui.js", "assets/js/store.js", "assets/js/money.js", "assets/js/dates.js", "assets/js/dates-ui.js", "assets/js/csv.js", "assets/js/charts.js", "assets/js/sample.js",
  "assets/js/view-dashboard.js", "assets/js/view-transactions.js", "assets/js/view-budget.js", "assets/js/view-bills.js", "assets/js/view-goals.js", "assets/js/view-debt.js",
  "assets/js/view-reports.js", "assets/js/view-accounts.js", "assets/js/view-settings.js", "assets/js/view-import.js"
];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => {
      const net = fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
        return res;
      }).catch(() => hit || caches.match("index.html"));
      return hit || net; // cache first; the network copy refreshes the cache for next time
    })
  );
});

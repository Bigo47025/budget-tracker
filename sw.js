// Offline support: cache the app shell on first visit, then serve it from the cache.
// It only ever caches files from this site; no data or network calls are involved.
const VERSION = "budget-tracker-v1";
const SHELL = [
  "./", "index.html", "styles.css", "manifest.webmanifest", "assets/icon.svg", "assets/icon-192.png", "assets/icon-512.png",
  "js/theme.js", "js/app.js", "js/core.js", "js/ui.js", "js/store.js", "js/money.js", "js/dates.js", "js/dates-ui.js", "js/csv.js", "js/charts.js", "js/sample.js",
  "js/view-dashboard.js", "js/view-transactions.js", "js/view-budget.js", "js/view-bills.js", "js/view-goals.js", "js/view-debt.js",
  "js/view-reports.js", "js/view-accounts.js", "js/view-settings.js", "js/view-import.js"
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

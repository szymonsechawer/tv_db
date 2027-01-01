// tv_db - service worker: cache the app shell so it opens instantly offline.
// Network calls to TMDb (api.themoviedb.org) always go to the network - never cached.
const CACHE_NAME = "tv-db-shell-v4.57";
const SHELL_FILES = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./css/styles.css?v=4.57",
  "./css/themes.css?v=4.57",
  "./css/books.css?v=4.57",
  "./js/books.js?v=4.57",
  "./js/config.js?v=4.57",
  "./js/utils.js?v=4.57",
  "./js/storage.js?v=4.57",
  "./js/tmdb.js?v=4.57",
  "./js/dialogs.js?v=4.57",
  "./js/tables.js?v=4.57",
  "./js/item-dialog.js?v=4.57",
  "./js/info-layout.js?v=4.57",
  "./js/notes.js?v=4.57",
  "./js/stats-extra.js?v=4.57",
  "./js/stats-layout.js?v=4.57",
  "./js/achievements.js?v=4.57",
  "./js/diary.js?v=4.57",
  "./js/flags.js?v=4.57",
  "./js/movie-new.js?v=4.57",
  "./js/recommended.js?v=4.57",
  "./js/series-groups.js?v=4.57",
  "./js/platforms.js?v=4.57",
  "./icons/flagi.svg",
  "./icons/osiagniecia.svg",
  "./icons/dziennik.svg",
  "./icons/polecane.svg",
  "./icons/serie.svg",
  "./js/add-wizard.js?v=4.57",
  "./js/search.js?v=4.57",
  "./js/stats.js?v=4.57",
  "./js/themes.js?v=4.57",
  "./js/reminder.js?v=4.57",
  "./js/settings.js?v=4.57",
  "./js/tabs.js?v=4.57",
  "./js/main.js?v=4.57",
  "./js/cards.js?v=4.57",
  "./js/home.js?v=4.57",
  "./js/menu.js?v=4.57",
  "./icons/icon-192-v3.png",
  "./icons/icon-512-v3.png",
  "./icons/apple-touch-icon-v3.png",
  "./icons/dodaj.png",
  "./icons/zapisz.png",
  "./icons/otworz.png",
  "./icons/stats.png",
  "./icons/settings.png",
  "./icons/sortuj.png",
  "./icons/sprawdz-doc.png",
  "./icons/widok.svg",
  "./icons/podsumowanie.svg",
  "./icons/start.svg",
  "./icons/filtr.svg"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_FILES.map((u) => new Request(u, {cache: "reload"})))).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);

  // Never intercept TMDb API / image CDN calls - always live network.
  if (url.hostname.includes("themoviedb.org")) return;
  if (event.request.method !== "GET") return;

  // Strona (index.html): najpierw sieć, żeby po wydaniu nowej wersji od razu
  // wczytać nowe pliki (mają w adresie ?v=wersja); bez sieci – z pamięci.
  if (event.request.mode === "navigate" && url.origin === self.location.origin) {
    event.respondWith(
      fetch(event.request, {cache: "no-cache"})
        .then((response) => {
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put("./", clone));
          }
          return response;
        })
        .catch(() => caches.match(event.request, {ignoreSearch: true}).then((c) => c || caches.match("./")))
    );
    return;
  }

  // App shell: cache-first, fall back to network, and refresh cache in background.
  event.respondWith(
    caches.match(event.request).then((cached) => {
      const networkFetch = fetch(event.request, url.origin === self.location.origin ? {cache: "no-cache"} : undefined)
        .then((response) => {
          if (response && response.status === 200 && url.origin === self.location.origin) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return response;
        })
        .catch(() => cached);
      return cached || networkFetch;
    })
  );
});


// Cahier : garde l'appli disponible sans connexion.
// Ne touche qu'à ses propres caches (le site voisin, Studio, a les siens).
const VERSION = 'cahier-v8';
const EXT = VERSION + '-ext';
const SHELL = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png', './apple-touch-icon.png', './vendor/mammoth.min.js',
  './fonts/schibsted-grotesk-latin-wght-normal.woff2', './fonts/newsreader.woff2', './fonts/newsreader-italique.woff2',
  './fonts/libre-bodoni-romain-latin.woff2', './fonts/libre-bodoni-romain-latin-ext.woff2', './fonts/cinzel-latin-400-normal.woff2', './fonts/cinzel-latin-700-normal.woff2', './fonts/im-fell-english-latin-400-normal.woff2', './fonts/uncial-antiqua-latin-400-normal.woff2',
  './fonts/unifrakturmaguntia-latin-400-normal.woff2', './fonts/dm-serif-display-latin-400-normal.woff2', './fonts/special-elite-latin-400-normal.woff2', './fonts/archivo-black-latin-400-normal.woff2',
  './fonts/playfair-display-latin-400-normal.woff2', './fonts/playfair-display-latin-700-normal.woff2', './fonts/libre-bodoni-italique-latin.woff2'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('cahier-') && k !== VERSION && k !== EXT).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // La synchro passe toujours par le réseau.
  if (url.pathname.includes('/rest/v1/') || url.pathname.includes('/auth/v1/')) return;

  if (url.origin === self.location.origin) {
    // Réponse immédiate depuis le cache, mise à jour en arrière-plan.
    e.respondWith(
      caches.open(VERSION).then(async (cache) => {
        const key = req.mode === 'navigate' ? './index.html' : req;
        const hit = await cache.match(key, { ignoreSearch: true });
        const net = fetch(req)
          .then((res) => {
            if (res && res.ok) cache.put(key, res.clone());
            return res;
          })
          .catch(() => hit);
        return hit || net;
      })
    );
    return;
  }

  if (/fonts\.googleapis\.com|fonts\.gstatic\.com/.test(url.host)) {
    e.respondWith(
      caches.open(EXT).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        cache.put(req, res.clone());
        return res;
      })
    );
  }
});

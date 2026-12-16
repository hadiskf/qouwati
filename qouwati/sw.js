// Qouwati service worker – lets the site open offline without ever hiding new content.
//   Pages and data/content.json: network first (Aya's new posts show at once), cache if offline.
//   Scripts and styles: also network first, so a page never mixes old and new code.
//   Images and fonts: cache first, refreshed in the background.
//   /api/* (chat, comments, newsletter) and /admin/: never touched.
const CACHE_NAME = 'qouwati-v6';
const ASSETS = ['/', '/index.html', '/manifest.json', '/data/content.json'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE_NAME).then(c => c.addAll(ASSETS)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys =>
    Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
  ));
  self.clients.claim();
});

function save(req, res) {
  if (res && res.status === 200 && res.type === 'basic') {
    const copy = res.clone();
    caches.open(CACHE_NAME).then(c => c.put(req, copy));
  }
  return res;
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/admin') || url.pathname.startsWith('/.netlify/')) return;

  const fresh = req.mode === 'navigate' || /\.(html|json|js|css)$/.test(url.pathname);
  if (fresh) {
    e.respondWith(
      fetch(req).then(res => save(req, res))
        .catch(() => caches.match(req).then(r => r || caches.match('/index.html')))
    );
    return;
  }
  e.respondWith(
    caches.match(req).then(cached => {
      const net = fetch(req).then(res => save(req, res)).catch(() => cached);
      return cached || net;
    })
  );
});

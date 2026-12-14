// prepare-site.mjs injects the exact revisioned asset URLs used by index.html.
const manifest = /* build */ null;
if (!manifest) throw new Error('Run prepare-site.mjs before enabling offline playback.');
const base = self.registration.scope;
const prefix = 'reenis-shell:' + base + ':';
const name = prefix + manifest.version;
const index = new URL('index.html', base).href;
const urls = new Set([index, ...manifest.files.map(file => new URL(file, base).href)]);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(name);
    await cache.addAll([...urls].map(url => new Request(url, { cache: 'reload' })));
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(prefix) && key !== name).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || !request.url.startsWith(base)) return;
  const page = request.mode === 'navigate';
  if (!page && !urls.has(request.url)) return;
  event.respondWith((async () => {
    if (page) {
      // GitHub Pages serves deep links via 404.html.
      try {
        const response = await fetch(request, { signal: AbortSignal.timeout(4500) });
        if (response.ok || response.status === 404) return response;
      } catch { /* use the last complete build */ }
    }
    const cached = await caches.match(page ? index : request.url, { cacheName: name });
    return cached || fetch(request);
  })());
});

// prepare-site.mjs injects the exact revisioned asset URLs used by index.html.
const manifest = /* build */ null;
if (!manifest) throw new Error('Run prepare-site.mjs before enabling offline playback.');
const base = self.registration.scope;
const prefix = 'reenis-shell:' + base + ':';
const name = prefix + manifest.version;
const index = new URL('index.html', base).href;
const urls = new Set([index, ...manifest.files.map(file => new URL(file, base).href)]);

async function cacheBuild() {
  const cache = await caches.open(name);
  // One batch keeps a failed update from replacing a working installation.
  await cache.addAll([...urls].map(url => new Request(url, { cache: 'reload' })));
  const html = await (await cache.match(index)).text();
  if (!html.includes('./app.mjs' + manifest.version)) {
    await caches.delete(name);
    throw new Error('The deployment is still updating.');
  }
}

self.addEventListener('install', event => {
  event.waitUntil(cacheBuild().then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(prefix) && key !== name).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

// Verify the full shell, including imports that the current view hasn't used.
self.addEventListener('message', event => {
  if (event.data?.type !== 'check-shell' || !event.ports[0]) return;
  event.waitUntil((async () => {
    let ready = false;
    try {
      const cache = await caches.open(name);
      const stored = new Set((await cache.keys()).map(request => request.url));
      ready = [...urls].every(url => stored.has(url));
      if (!ready && event.data.repair && event.data.version === manifest.version) {
        await cacheBuild();
        ready = true;
      }
    } catch { /* Report a failed check, leaving any saved songs intact. */ }
    event.ports[0].postMessage({ ready, version: manifest.version });
  })());
});

async function navigate(request) {
  try {
    const response = await fetch(request, { signal: AbortSignal.timeout(3000), cache: 'no-cache' });
    // GitHub Pages serves deep links via 404.html.
    if (response.ok || (response.status === 404 && request.url !== base)) return response;
  } catch { /* No network or an unresponsive connection. */ }
  const cached = await caches.match(index, { cacheName: name });
  if (!cached) return fetch(request);
  // Wi-Fi with no internet can still report navigator.onLine === true.
  const html = (await cached.text()).replace('<html ', '<html data-offline-start="true" ');
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || !request.url.startsWith(base)) return;
  if (request.mode === 'navigate') event.respondWith(navigate(request));
  else if (urls.has(request.url)) {
    event.respondWith(caches.match(request.url, { cacheName: name }).then(hit => hit || fetch(request)));
  }
});

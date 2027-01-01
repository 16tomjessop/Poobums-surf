/* Keeps a copy of the app itself, so it opens at the beach with no signal. The newest
   version always wins when there is signal. Forecasts, maps and GitHub are left alone. */
const CACHE = 'poobums-app-1';
const SLOW = 6000;   // with a weak signal, stop waiting after this long and use the copy

const isApp = url => url.origin === location.origin && !/\/(maps|vendor)\//.test(url.pathname)
  && /(\/|\.html|\.js|\.css|\.json|\.svg|\.png)$/.test(url.pathname);

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
  await self.clients.claim();
  // The page that started this loaded before there was anything to catch its files.
  const cache = await caches.open(CACHE);
  await cache.addAll(['./', 'styles.css', 'maps.js', 'ask.js', 'surfs.js', 'app.js', 'manifest.json', 'icon.svg']).catch(() => {});
})()));

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || !isApp(new URL(request.url))) return;
  const fresh = fetch(request);
  event.waitUntil(fresh.then(r => {
    const keep = r.ok && r.clone();
    return keep && caches.open(CACHE).then(cache => cache.put(request, keep));
  }).catch(() => {}));
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const copy = await cache.match(request, { ignoreSearch: true });
    if (!copy) return fresh;
    return Promise.race([fresh, new Promise(done => setTimeout(done, SLOW, copy))]).catch(() => copy);
  })());
});

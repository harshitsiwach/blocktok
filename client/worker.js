// Build injects a version and a list of public assets.
self.addEventListener('install', event => {
  event.waitUntil(caches.open(version).then(cache => cache.addAll(files)))
})
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith('blocktok-static-') && key !== version)
    .map(key => caches.delete(key)))))
})
self.addEventListener('fetch', event => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return
  const path = url.pathname === '/' ? '/index.html' : url.pathname
  if (!files.includes(path)) return
  event.respondWith(caches.open(version).then(async cache => (await cache.match(path)) || fetch(request)))
})

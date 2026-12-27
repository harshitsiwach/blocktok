// Keeps games that were opened playable without a connection. Never stores accounts, wallets or anything under /api.
const KEEP = 'play-v1', MOST = 400
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const name of await caches.keys()) if (name.startsWith('play-') && name !== KEEP) await caches.delete(name)
  await self.clients.claim()
})()))
self.addEventListener('fetch', event => {
  const { request } = event, url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== location.origin) return
  const page = request.mode === 'navigate' && url.pathname.startsWith('/play/'), fixed = /^\/(assets|stickers|arcade)\//.test(url.pathname)
  if (!page && !fixed) return
  event.respondWith((async () => {
    const cache = await caches.open(KEEP), key = url.origin + url.pathname, saved = await cache.match(key)
    if (fixed && saved) return saved
    try {
      const fresh = await fetch(request)
      if (fresh.ok) {
        await cache.put(key, fresh.clone())
        const all = await cache.keys()
        await Promise.all(all.slice(0, Math.max(0, all.length - MOST)).map(old => cache.delete(old)))
      }
      return fresh
    } catch (error) { if (saved) return saved; throw error }
  })())
})

// Retire the previous offline guest arcade. Never cache signed-in pages or wallet data.
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()))
self.addEventListener('activate', event => event.waitUntil((async()=>{
  const keys=await caches.keys()
  await Promise.all(keys.filter(k=>k.startsWith('blocktok-static-')).map(k=>caches.delete(k)))
  await self.registration.unregister()
  for(const tab of await self.clients.matchAll({type:'window'})) await tab.navigate(tab.url)
})()))


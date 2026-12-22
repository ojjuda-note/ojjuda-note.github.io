// Scope is /sleep/ only. Large CDN responses use a separate on-demand cache.
const version='sleep-shell-16'
const shell=['./','index.html','standalone.mjs?v=16','app.mjs?v=16',...[
  'media.mjs','probe.js','core.mjs','sleep.css','catalog.json',
  'manifest.webmanifest','icon-192.png','icon-512.png','icon-maskable-512.png'
].map(path=>path+'?v=14')]
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(version).then(cache=>cache.addAll(shell)).then(()=>self.skipWaiting()))
})
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys
    .filter(key=>(key.startsWith('sleep-shell-') && key!==version) ||
      (key.startsWith('sleep-recordings-') && key!=='sleep-recordings-15'))
    .map(key=>caches.delete(key)))).then(()=>self.clients.claim()))
})
self.addEventListener('fetch',event=>{
  const request=event.request
  if(request.method!=='GET'||!request.url.startsWith(self.registration.scope))return
  event.respondWith(fetch(request).catch(async()=>{
    const cached=await caches.open(version)
    return (await cached.match(request,{ignoreSearch:true}))||Response.error()
  }))
})

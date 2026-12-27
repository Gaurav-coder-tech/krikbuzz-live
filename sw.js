const cacheName='krikbuzz-v1'
self.addEventListener('install',e=>e.waitUntil(caches.open(cacheName).then(c=>c.addAll(['/','/client.js','/style.css']))))
self.addEventListener('fetch',e=>{
 if(['/','/client.js','/style.css'].includes(new URL(e.request.url).pathname))
 e.respondWith(fetch(e.request).catch(()=>caches.match(e.request)))
})

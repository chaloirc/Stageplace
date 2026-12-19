const CACHE='stagespace-shell-v4';
const CORE=['./','./index.html','./style.css','./app.js','./manifest.webmanifest','./icon.svg','./sw.js'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(CORE))));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k))))));
self.addEventListener('fetch',event=>{
  const u=new URL(event.request.url);
  if(event.request.method!=='GET'||u.origin!==self.location.origin)return;
  event.respondWith(caches.match(event.request).then(hit=>hit||fetch(event.request).then(res=>{
    const copy=res.clone();caches.open(CACHE).then(cache=>cache.put(event.request,copy));return res;
  }).catch(()=>caches.match('./index.html'))));
});

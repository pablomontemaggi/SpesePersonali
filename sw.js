
const VERSION='spese40-13';
const PREFIX='spese-v4:'+self.registration.scope+':';
const CACHE=PREFIX+VERSION;
const root=new URL(self.registration.scope);
const shell=['index.html','app.css','core.js','google.js','app.js','manifest.webmanifest','icon.png'];
const urls=shell.map(file=>new URL(file,root).href);
self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const assets=await Promise.all(urls.map(async path=>{
      const response=await fetch(path,{cache:'reload'});
      if(!response.ok || new URL(response.url).origin!==root.origin) throw new Error('Risorsa offline non disponibile');
      const finalPath=new URL(response.url).pathname;
      if(finalPath!==new URL(path).pathname && !(path===urls[0]&&finalPath===root.pathname))
        throw new Error('Reindirizzamento fuori dalla pagina offline');
      if(response.redirected){
        const headers=new Headers(response.headers);
        headers.delete('content-encoding');
        headers.delete('content-length');
        return [path,new Response(await response.arrayBuffer(),{status:response.status,headers})];
      }
      return [path,response];
    }));
    const cache=await caches.open(CACHE);
    await Promise.all(assets.map(([path,response])=>cache.put(path,response)));
  })());
});
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith(PREFIX)&&key!==CACHE).map(key=>caches.delete(key))))
    .then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET'||request.headers.has('Authorization'))return;
  const url=new URL(request.url);
  const scopePage=url.origin===root.origin&&[root.pathname,new URL('index.html',root).pathname].includes(url.pathname);
  const key=request.mode==='navigate'&&scopePage?urls[0]:request.url;
  if(!urls.includes(key))return;
  event.respondWith(caches.open(CACHE).then(async cache=>(await cache.match(key))??fetch(request)));
});


self.addEventListener('message',event=>{
  if(event.data?.type==='SPESE_ACTIVATE')event.waitUntil(self.skipWaiting());
});


const VERSION='spese30-1';
const PREFIX='spese:'+self.registration.scope+':';
const CACHE=PREFIX+VERSION;
const root=new URL(self.registration.scope);
const shell=['index.html','app.css','core.js','google.js','app.js','manifest.webmanifest','icon.png'];
const urls=shell.map(file=>new URL(file,root).href);
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(urls.map(url=>new Request(url,{cache:'reload'})))));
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


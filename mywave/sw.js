const CACHE='mywave-0.37.0';
const SHELL=['./index.html','./manifest.json','./assets/bg.jpg','./assets/wave-mark.png',...Array.from({length:8},(_,i)=>'./assets/i'+(i+1)+'.png')];
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(CACHE);
 await cache.addAll(SHELL.map(path=>new Request(new URL(path,self.registration.scope),{cache:'reload'})));
 const page=await cache.match('./index.html');
 if(!page||!(await page.text()).includes("APP_VER='0.37.0'"))throw Error('My wave: incomplete release');
 await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
 const req=event.request,u=new URL(req.url);
 if(req.method!=='GET'||!req.url.startsWith(self.registration.scope))return;
 const root=new URL(self.registration.scope).pathname;
 event.respondWith((async()=>{
  const cache=await caches.open(CACHE);
  if(req.mode==='navigate'&&(u.pathname===root||u.pathname===root+'index.html')){
   return await cache.match('./index.html')||fetch(req);
  }
  const asset=u.pathname.startsWith(root+'assets/');
  const audio=u.pathname.startsWith(root+'audio/');
  if(!asset&&!audio&&u.pathname!==root+'manifest.json')return fetch(req);
  const hit=await cache.match(req)||await caches.match(req);
  if(hit)return hit;
  const res=await fetch(req);
  if(res.status===200)try{await cache.put(req,res.clone())}catch(_){}
  return res;
 })());
});

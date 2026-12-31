const CACHE='my-china-v2.84.0';
const SHELL = './index.html?v=2.84.0';
const ASSETS=[
  './media/saved/extra/pagody-1.jpg','./books/geography-images/6bb7630f8ec8c291bea8.webp',
  './favorite-routes.html','./guide-places.html','./visit-stats-data.js?v=2.84.0','./visit-stats.js?v=2.84.0','./guide-gallery.js?v=2.84.0','./guide-places.css?v=2.84.0','./guide-places.js?v=2.84.0','./guide-catalog.js?v=2.84.0',
  './tea/classification.html',
  './tea/cards.css?v=2.84.0','./tea/cards.js?v=2.84.0',
  './tea/reader.css?v=2.84.0','./tea/green.html','./tea/yellow.html','./tea/white.html','./tea/black.html','./tea/oolong.html','./tea/red.html','./tea/gaba.html','./tea/scented.html',
  './travel/catalog.js?v=2.84.0','./travel/index.html','./travel/reader.css','./travel/reader.js',
  './books/chinese-tea-culture.html','./books/culture-outline.html','./books/culture-course.html','./books/china-and-chinese.html','./books/tan-picture.html','./books/chinese-mythology.html','./books/chinese-mythology-cover.webp','./books/chinese-culture.html','./books/chinese-culture-cover.webp','./books/chinese-gardens.html','./books/chinese-gardens-cover.webp','./books/hanzi.html','./books/hanzi-cover.webp','./books/houses.html','./books/houses-cover.webp','./books/tibet.html','./books/tibet-cover.webp','./books/yangtze.html','./books/yangtze-cover.webp','./books/huanghe.html','./books/huanghe-cover.webp','./books/great-wall.html','./books/great-wall-cover.webp','./books/chinese-food.html','./books/chinese-food-cover.webp','./books/chinese-tea-culture-cover.webp','./books/tea-history.html','./books/tea-history-cover.svg','./books/geography.html','./tea.html','./books/history.html','./books/culture.html',
  './books/caps.html','./books/charms.html','./books/cities.html','./books/clay.html','./books/cloth.html','./books/fest.html','./books/med.html','./books/paint.html','./books/poet.html','./books/thea.html','./books/wine.html',
  './cities.html','./cities.css','./cities.css?v=2.84.0','./cities-data.js','./saved.html','./saved.css','./saved.css?v=2.84.0','./saved-data.js?v=2.84.0','./myth.html','./myth-data.js','./offline.js?v=2.84.0','./books/culture-cover.webp','./books/history-cover.webp','./books/reader-theme.css','./books/reader.js?v=2.84.0',SHELL,'./styles.css?v=2.84.0','./data.js?v=2.84.0','./favorites.js?v=2.84.0','./app.js?v=2.84.0','./manifest.json?v=2.84.0',
  './assets/tea/classification-landscape.svg','./assets/tea/class-green.svg','./assets/tea/leaf-green.webp','./assets/tea/extra-puer.webp','./assets/tea/extra-jasmine.webp','./assets/tea/extra-chrys.webp','./assets/tea/extra-gaba.webp','./assets/tea/leaf-yellow.webp','./assets/tea/leaf-black.webp','./assets/tea/leaf-white.webp','./assets/tea/leaf-oolong.webp','./assets/tea/leaf-red.webp','./assets/tea/class-yellow.svg','./assets/tea/class-black.svg','./assets/tea/class-white.svg','./assets/tea/class-oolong.svg','./assets/tea/class-red.svg','./assets/brand/logo-main.webp','./assets/brand/logo-main.png','./assets/brand/app-icon-192.png','./assets/brand/app-icon-512.png','./assets/guide/china-relief-map.webp','./assets/maps/china-guide.svg','./assets/maps/china-library.svg','./assets/maps/relief-guide.webp','./assets/maps/relief-color.webp','./assets/maps/relief-gray.webp','./assets/guide/mobile-bg.jpg','./assets/guide/desktop-bg.jpg','./assets/library/china-geography-cover.webp','./assets/library/china-geography-territory-page.webp','./assets/library/china-geography-relief-page.webp','./assets/sections/library.svg','./assets/sections/tea.svg','./assets/sections/trips.svg','./assets/icons/menu/guide.svg','./assets/icons/menu/library.svg','./assets/icons/menu/tea.svg','./assets/icons/menu/trips.svg','./assets/icons/menu/reference.svg','./assets/icons/brand/sidebar-mark.svg','./assets/icons/browser/favicon.svg','./assets/icons/browser/favicon-32.png','./assets/icons/browser/favicon.ico','./assets/fonts/noto-serif-sc-reg.woff2','./assets/fonts/noto-serif-sc-bold.woff2'
];
const PREFIX='my-china-';
const OFFLINE_CACHE='my-china-offline-v1';

self.addEventListener('install',e=>e.waitUntil((async()=>{
  const c=await caches.open(CACHE);
  // addAll падает целиком, если хоть один файл отсутствует: грузим по одному
  await Promise.all(ASSETS.map(u=>c.add(u).catch(()=>{})));
  await self.skipWaiting();
})()));

self.addEventListener('activate',e=>e.waitUntil((async()=>{
  // Удаляем старые версии только если новый кэш реально наполнился.
  // Иначе (обновление оборвалось) остаёмся на старом: белый экран в самолёте хуже старой версии.
  let fresh=0;
  try { const c=await caches.open(CACHE); fresh=(await c.keys()).length; } catch(e){}
  if (fresh>=30){
    const keys=await caches.keys();
    for (const k of keys){
      if (k===CACHE || k===OFFLINE_CACHE || k.indexOf(PREFIX)!==0) continue; // скачанное для офлайна не трогаем
      try { await caches.delete(k); } catch(e){}
    }
  }
  await self.clients.claim();
})()));

function offlinePage(){
  const html='<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<title>Мой Китай</title><body style="margin:0;background:#f7faf7;color:#124738;font:18px/1.5 Georgia,serif;display:flex;align-items:center;justify-content:center;min-height:100vh;text-align:center;padding:24px">'+
    '<div><div style="font-size:38px">中国</div><p>Эта страница не сохранена для офлайна.</p>'+
    '<p style="font-size:14px;color:#5b6f63">Включи интернет и обнови страницу — дальше всё откроется из кэша.</p>'+
    '<a href="./index.html" style="display:inline-block;margin-top:8px;padding:10px 18px;border-radius:999px;background:#124738;color:#f2f8f3;text-decoration:none;font:600 15px system-ui,sans-serif">На главную</a></div></body></html>';
  return new Response(html,{status:200,headers:{'Content-Type':'text/html; charset=utf-8'}});
}

/* Ищем файл в любом нашем кэше: текущем, старых версиях и скачанном офлайн-кэше.
   loose=true — сверяем только путь (без ?v=), чтобы старая версия файла всё равно нашлась. */
async function matchInCaches(request, loose){
  const want=new URL(request.url);
  let names=[];
  try { names=await caches.keys(); } catch(e){ return null; }
  names.sort((a,b)=> a===CACHE ? -1 : b===CACHE ? 1 : 0);
  for (const n of names){
    if (n.indexOf(PREFIX)!==0) continue;
    let c; try { c=await caches.open(n); } catch(e){ continue; }
    if (!loose){
      const hit=await c.match(request);
      if (hit) return hit;
      continue;
    }
    const keys=await c.keys();
    for (const k of keys){
      const ku=new URL(k.url);
      if (ku.origin===want.origin && ku.pathname===want.pathname){
        const hit=await c.match(k);
        if (hit) return hit;
      }
    }
  }
  return null;
}

async function withTimeoutFetch(req, opts, ms){
  const ctrl=new AbortController();
  const t=setTimeout(()=>ctrl.abort(), ms);
  try { return await fetch(req, Object.assign({}, opts||{}, {signal:ctrl.signal})); }
  finally { clearTimeout(t); }
}

async function handle(request, path, isNav, shellNavigation, event){
  const cache=await caches.open(CACHE);
  /* Главная оболочка: сначала отдаём сохранённую (мгновенно, в том числе в самолёте),
     а свежую версию докачиваем в фоне. Раньше network-first на iOS мог «повиснуть»
     в офлайне до белого экрана. */
  if (shellNavigation){
    const target=new Request(new URL(SHELL,self.registration.scope));
    const hit=(await cache.match(target)) || (await matchInCaches(target,true));
    if (hit){
      const upd=(async()=>{
        try{
          const live=await withTimeoutFetch(request,{cache:'no-store'},2500);
          if (live && live.ok) { try { await cache.put(SHELL, live.clone()); } catch(e){} }
        }catch(e){}
      })();
      if (event && event.waitUntil) event.waitUntil(upd);
      return hit;
    }
    try{
      const live=await withTimeoutFetch(request,{cache:'no-store'},4000);
      if (live && live.ok){ try{ await cache.put(SHELL, live.clone()); }catch(e){} return live; }
    }catch(e){}
    return isNav ? offlinePage() : Response.error();
  }
  const netFirst=path==='guide-places.html' || path==='cities.html' || path==='favorite-routes.html' || path==='tea.html' || /^tea\/[^/]+\.html$/.test(path);
  if (netFirst){
    try {
      const live=await withTimeoutFetch(request,{cache:'no-store'},2500);
      if (live && live.ok){
        try { await cache.put(request, live.clone()); } catch(e){}
        return live;
      }
    } catch(e){}
    const hit=(await cache.match(request)) || (await matchInCaches(request,true));
    if (hit) return hit;
    return isNav ? offlinePage() : Response.error();
  }
  const cached=await cache.match(request);
  if (cached) return cached;
  const loose=await matchInCaches(request,true);
  if (loose) return loose;
  try {
    const response=await fetch(request);
    if (response && response.ok && (path.startsWith('travel/') || path.startsWith('media/saved/') ||
        path.startsWith('assets/myth/') || /^books\/(geography|history|culture)-images\//.test(path))){
      try { await cache.put(request, response.clone()); } catch(e){}
    }
    return response;
  } catch(e){
    return isNav ? offlinePage() : Response.error();
  }
}

self.addEventListener('fetch', event => {
  const request=event.request;
  if (request.method!=='GET') return;
  const url=new URL(request.url);
  const scope=new URL(self.registration.scope);
  if (url.origin!==scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  const path=url.pathname.slice(scope.pathname.length);
  const isNav=request.mode==='navigate' || request.destination==='document';
  const shellNavigation=isNav && (path==='' || path==='index.html');
  event.respondWith(handle(request,path,isNav,shellNavigation,event).catch(()=> isNav ? offlinePage() : Response.error()));
});

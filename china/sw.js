const CACHE='my-china-v2.78.0';
const SHELL = './index.html?v=2.78.0';
const ASSETS=[
  './tea/classification.html',
  './tea/cards.css?v=2.78.0','./tea/cards.js?v=2.78.0',
  './tea/reader.css?v=2.78.0','./tea/green.html','./tea/yellow.html','./tea/white.html','./tea/black.html','./tea/oolong.html','./tea/red.html','./tea/gaba.html','./tea/scented.html',
  './travel/catalog.js?v=2.78.0','./travel/index.html','./travel/reader.css','./travel/reader.js','./books/chinese-tea-culture.html','./books/culture-outline.html','./books/culture-course.html','./books/china-and-chinese.html','./books/tan-picture.html','./books/chinese-mythology.html','./books/chinese-mythology-cover.webp','./books/chinese-culture.html','./books/chinese-culture-cover.webp','./books/chinese-gardens.html','./books/chinese-gardens-cover.webp','./books/hanzi.html','./books/hanzi-cover.webp','./books/houses.html','./books/houses-cover.webp','./books/tibet.html','./books/tibet-cover.webp','./books/yangtze.html','./books/yangtze-cover.webp','./books/huanghe.html','./books/huanghe-cover.webp','./books/great-wall.html','./books/great-wall-cover.webp','./books/chinese-food.html','./books/chinese-food-cover.webp','./books/chinese-tea-culture-cover.webp','./books/tea-history.html','./books/tea-history-cover.svg','./books/geography.html','./tea.html','./books/history.html','./books/culture.html','./cities.html','./cities.css','./cities-data.js','./saved.html','./saved.css','./saved-data.js','./myth.html','./myth-data.js','./offline.js?v=2.78.0','./books/culture-cover.webp','./books/history-cover.webp','./books/reader-theme.css','./books/reader.js',SHELL,'./styles.css?v=2.78.0','./data.js?v=2.78.0','./favorites.js?v=2.78.0','./app.js?v=2.78.0','./manifest.json?v=2.78.0',
  './assets/tea/classification-landscape.svg','./assets/tea/class-green.svg','./assets/tea/leaf-green.webp','./assets/tea/extra-puer.webp','./assets/tea/extra-jasmine.webp','./assets/tea/extra-chrys.webp','./assets/tea/extra-gaba.webp','./assets/tea/leaf-yellow.webp','./assets/tea/leaf-black.webp','./assets/tea/leaf-white.webp','./assets/tea/leaf-oolong.webp','./assets/tea/leaf-red.webp','./assets/tea/class-yellow.svg','./assets/tea/class-black.svg','./assets/tea/class-white.svg','./assets/tea/class-oolong.svg','./assets/tea/class-red.svg','./assets/brand/logo-main.webp','./assets/brand/logo-main.png','./assets/brand/app-icon-192.png','./assets/brand/app-icon-512.png','./assets/guide/china-relief-map.webp','./assets/maps/china-guide.svg','./assets/maps/china-library.svg','./assets/maps/relief-guide.webp','./assets/maps/relief-color.webp','./assets/maps/relief-gray.webp','./assets/guide/mobile-bg.jpg','./assets/guide/desktop-bg.jpg','./assets/library/china-geography-cover.webp','./assets/library/china-geography-territory-page.webp','./assets/library/china-geography-relief-page.webp','./assets/sections/library.svg','./assets/sections/tea.svg','./assets/sections/trips.svg','./assets/icons/menu/guide.svg','./assets/icons/menu/library.svg','./assets/icons/menu/tea.svg','./assets/icons/menu/trips.svg','./assets/icons/menu/reference.svg','./assets/icons/brand/sidebar-mark.svg','./assets/icons/browser/favicon.svg','./assets/icons/browser/favicon-32.png','./assets/icons/browser/favicon.ico','./assets/fonts/noto-serif-sc-reg.woff2','./assets/fonts/noto-serif-sc-bold.woff2'
];
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const c=await caches.open(CACHE);
  // addAll падает целиком, если хоть один файл отсутствует: грузим по одному
  await Promise.all(ASSETS.map(u=>c.add(u).catch(()=>{})));
  await self.skipWaiting();
})()));
const PREFIX='my-china-';
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE&&k.indexOf(PREFIX)===0).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const scope = new URL(self.registration.scope);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  const path = url.pathname.slice(scope.pathname.length);
  const shellNavigation = request.mode === 'navigate' && (path === '' || path === 'index.html');
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // Network-first for the main app HTML, so a new release is visible
    // without requiring users to manually clear the old app cache.
    if (shellNavigation || path === 'tea.html' || /^tea\/[^/]+\.html$/.test(path)) {
      try {
        const live = await fetch(request, {cache: 'no-store'});
        if (live.ok) {
          try { await cache.put(shellNavigation ? SHELL : request, live.clone()); } catch {}
          return live;
        }
      } catch {}
      const offlineShell = await cache.match(shellNavigation ? SHELL : request);
      if (offlineShell) return offlineShell;
      return fetch(request);
    }
    const cached = await cache.match(request);
    if (cached) return cached;
    const offline = await caches.open('my-china-offline-v1');
    const offlineHit = await offline.match(request);
    if (offlineHit) return offlineHit;
    const response = await fetch(request);
    if (response.ok && (path.startsWith('travel/') || path.startsWith('media/saved/') ||
        path.startsWith('assets/myth/') || /^books\/(geography|history|culture)-images\//.test(path))) {
      try { await cache.put(request, response.clone()); } catch {}
    }
    return response;
  })());
});

(function(){
'use strict';
const G=window.ChinaGuide, root=document.getElementById('catalogStats');
if(!G||!root)return;
const H=window.CHINA_HERITAGE_VISITS||[], cityIds=window.CHINA_CITY_VISIT_IDS||[], A=window.APP_DATA||{};
const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback}catch(e){return fallback}};
const regionMarks=()=>{const v=read('my-china-visited-v2',A.visitedDefaults||[]);return Array.isArray(v)?v:A.visitedDefaults||[]};
const cityMarks=()=>{const v=read('my-china-city-visits-v1',[]);return Array.isArray(v)?new Set(v):new Set()};
const heritageVisited=x=>{try{return localStorage.getItem('my-china-heritage:'+x.key)==='1'}catch(e){return false}};
const count=(rows,p)=>rows.filter(p).length;
function render(){
 if(root.hidden)return;
 const citySet=cityMarks();
 const opened=root.querySelector('details')?.open;
 const places=G.list().filter(G.isPlace), routes=G.list().filter(e=>e.kind==='route'), regions=G.C.regions,rmarks=new Set(regionMarks());
 const stat=(n,total,label,link)=>'<a class="gc-stat" href="'+link+'"><strong>'+n+'/'+total+'</strong><span>'+label+'</span><progress max="'+Math.max(total,1)+'" value="'+n+'" aria-label="'+label+'"></progress></a>';
 root.innerHTML='<h2>Мои путешествия</h2><div class="gc-statgrid">'+stat(count(regions,r=>rmarks.has(r.id)),regions.length,'Регионы','index.html?section=guide')+stat(count(cityIds,id=>citySet.has(id)),cityIds.length,'Города справочника','cities.html')+stat(count(places,e=>G.status(e.id)==='visited'),places.length,'Места каталога','guide-places.html?mark=visited&kind=place')+stat(count(H,heritageVisited),H.length,'Объекты ЮНЕСКО','books/geography.html#heritage-region')+stat(count(routes,e=>G.status(e.id)==='visited'),routes.length,'Маршруты','guide-places.html?mark=visited&kind=route')+'</div><details class="gc-stat-regions"'+(opened?' open':'')+'><summary>По регионам</summary><div class="gc-stat-table">'+regions.map(r=>{const p=places.filter(e=>e.regions.includes(r.id)),h=H.filter(e=>e.regions.includes(r.id)),t=routes.filter(e=>e.regions.includes(r.id));return '<a href="'+G.esc(G.href(r.id))+'"><b>'+G.esc(r.ru)+(rmarks.has(r.id)?' ✓':'')+'</b><span>Места '+count(p,e=>G.status(e.id)==='visited')+'/'+p.length+' · ЮНЕСКО '+count(h,heritageVisited)+'/'+h.length+' · Маршруты '+count(t,e=>G.status(e.id)==='visited')+'/'+t.length+'</span></a>'}).join('')+'</div><p class="gc-filter-summary">Объекты в нескольких регионах показаны в каждом из них, но в общем счётчике учитываются один раз. Отметки независимы.</p></details>';
}
window.addEventListener('pageshow',render);window.addEventListener('storage',render);render();
})();

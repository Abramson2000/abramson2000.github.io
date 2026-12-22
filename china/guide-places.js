
(function(){
'use strict';
const G=window.ChinaGuide;if(!G)return;
const {C,esc,region,href,isPlace,media,cover,kinds}=G;
const params=new URLSearchParams(location.search);
const province=region(params.get('province'))?.id||'';
const item=G.get(params.get('place'));
const listRoot=document.getElementById('catalogList'), detailRoot=document.getElementById('catalogDetail');
const filters=document.getElementById('catalogFilters'), q=document.getElementById('catalogSearch'), kind=document.getElementById('catalogKind'), mark=document.getElementById('catalogMark'), regionSel=document.getElementById('catalogProvince');
const heading=document.getElementById('catalogTitle'), sub=document.getElementById('catalogNote');
const stateText=e=>G.status(e.id)==='visited'?(e.kind==='route'?'✓ Маршрут пройден':'✓ Я здесь был'):G.status(e.id)==='want'?'☆ Хочу '+(e.kind==='route'?'проехать':'посетить'):'';
const mapurl=e=>'https://uri.amap.com/search?'+new URLSearchParams({keyword:e.cn||e.title,city:e.cityCn||region(e.regions[0])?.cn||'',view:'map',src:'mychina',callnative:'1'}).toString();
const regionTags=e=>e.regions.map(id=>region(id)).filter(Boolean).map(r=>'<a href="'+esc(href(r.id))+'">'+esc(r.ru)+'</a>').join(' · ');
function statusButtons(e){if(e.kind==='tip')return '';let s=G.status(e.id);return '<div class="gc-actions"><button type="button" class="gc-mark" data-mark="want" data-id="'+esc(e.id)+'" aria-pressed="'+(s==='want')+'">☆ Хочу '+(e.kind==='route'?'проехать':'посетить')+'</button><button type="button" class="gc-mark" data-mark="visited" data-id="'+esc(e.id)+'" aria-pressed="'+(s==='visited')+'">✓ '+(e.kind==='route'?'Маршрут пройден':'Я здесь был')+'</button></div>'}
function renderCard(e){const c=cover(e);let st=stateText(e);let n=media(e);return '<article class="gc-card"><a class="gc-card-main" href="'+esc(href(regionSel.value,e.id))+'">'+(c?'<img loading="lazy" src="'+esc(c)+'" alt="" class="gc-thumb">':'')+'<div><h3>'+esc(e.title)+'</h3>'+(e.cn?'<span class="gc-cn" lang="zh">'+esc(e.cn)+'</span>':'')+'<small>'+esc(kinds[e.kind])+' · '+esc(e.city)+(n.length?' · '+n.filter(m=>m.type!=='video').length+' фото, '+n.filter(m=>m.type==='video').length+' видео':'')+'</small>'+(st?'<span class="gc-state">'+esc(st)+'</span>':'')+'</div></a></article>'}
function renderList(){
 const rid=regionSel.value, reg=region(rid), value=q.value.trim().toLocaleLowerCase('ru'), k=kind.value, m=mark.value;
 const all=G.list(rid);const arr=all.filter(e=>(!k||(k==='place'?isPlace(e):e.kind===k))&&(!m||(m==='unvisited'?isPlace(e)&&G.status(e.id)!=='visited':G.status(e.id)===m))&&(!value||[e.title,e.cn,e.city,e.cityCn,...e.regions.map(r=>region(r)?.ru||''),...e.materials.flatMap(m=>m.parts.map(p=>p.text||p.html||''))].join(' ').toLocaleLowerCase('ru').includes(value)));
 heading.textContent=reg?reg.ru+' · '+reg.cn:'Места и маршруты Китая';document.title=heading.textContent+' — Мой Китай';
 const places=all.filter(isPlace), visited=places.filter(e=>G.status(e.id)==='visited').length,want=places.filter(e=>G.status(e.id)==='want').length;
 sub.textContent='Мест: '+places.length+' · Посещено: '+visited+' · Хочу посетить: '+want+' · Показано: '+arr.length;
 document.getElementById('catalogBack').href=reg?G.regionHref(rid):'index.html?section=guide';
 document.getElementById('catalogBack').textContent=reg?'← '+reg.ru:'← Путеводитель';
 const groups=new Map();for(let e of arr){const group=e.kind==='tip'?'Практика поездок':rid?e.city:e.regions.length>1?'Межрегиональные поездки':(region(e.regions[0])?.ru||'')+' · '+e.city;if(!groups.has(group))groups.set(group,[]);groups.get(group).push(e);}
 listRoot.innerHTML=arr.length?[...groups].sort(([a],[b])=>a.localeCompare(b,'ru')).map(([g,items])=>'<section class="gc-group"><h2>'+esc(g)+'</h2>'+items.sort((a,b)=>(a.kind==='route')-(b.kind==='route')||a.title.localeCompare(b.title,'ru')).map(renderCard).join('')+'</section>').join(''):'<p class="gc-empty">Нет материалов по выбранным условиям.</p>';
}
function gallery(ms){
 return ms.length?'<div class="gc-gallery">'+ms.map(m=>'<a class="gc-media-open" href="'+esc(m.src)+'" data-media="'+(m.type==='video'?'video':'photo')+'" aria-label="'+(m.type==='video'?'Открыть видео':'Открыть фотографию')+'"><img loading="lazy" src="'+esc(m.type==='video'?m.src.replace('/videos/','/videos/posters/').replace(/\.mp4$/i,'.jpg'):m.src)+'" alt="'+(m.type==='video'?'Видео места':'Фотография места')+'">'+(m.type==='video'?'<span class="gc-play">▶ Видео</span>':'')+'</a>').join('')+'</div>':'';
}
function material(m){const s=m.source;return '<section class="gc-material"><div class="gc-source">'+esc(s.name)+(s.date?' · '+esc(s.date):'')+(s.url&&/^https?:\/\//i.test(s.url)?' · <a href="'+esc(s.url)+'" target="_blank" rel="noopener noreferrer">'+(s.post?'Источник':'Канал / источник')+' ↗</a>':'')+'</div>'+m.parts.map(p=>gallery(p.media||[])+(p.html?'<div class="body">'+p.html+'</div>':p.text?'<div class="body">'+esc(p.text).replace(/\n/g,'<br>')+'</div>':'')).join('')+'</section>'}
function renderDetail(){
 const e=item;filters.hidden=true;document.getElementById('catalogStats').hidden=true;listRoot.hidden=true;detailRoot.hidden=false;heading.textContent=e.title;document.title=e.title+' — Мой Китай';
 sub.innerHTML=regionTags(e)+(e.city?' · '+esc(e.city):'')+(e.cn?' · <span lang="zh">'+esc(e.cn)+'</span>':'');
 const rid=e.regions.includes(province)?province:(e.regions[0]||'');document.getElementById('catalogBack').href=href(rid);document.getElementById('catalogBack').textContent='← '+(rid?region(rid).ru:'Все места');
 const linked=(e.routes||[]).map(G.get).filter(Boolean);
 const stops=(e.stops||[]).map(G.get).filter(Boolean);
 detailRoot.innerHTML='<article class="post gc-detail">'+statusButtons(e)+(isPlace(e)?'<a class="gc-map" href="'+esc(mapurl(e))+'" target="_blank" rel="noopener noreferrer">Найти на карте Amap 高德地图 ↗</a>':'')+(e.kind!=='tip'?'<p class="gc-disclaimer">Часы работы, стоимость и рекомендации приведены по датированным материалам. Уточняйте перед поездкой.</p>':'')+e.materials.map(material).join('')+(stops.length?'<h2>Остановки маршрута</h2><ol class="gc-stop-list">'+stops.map(x=>'<li><a href="'+esc(href(x.regions.includes(rid)?rid:x.regions[0],x.id))+'">'+esc(x.title)+(x.cn?' · '+esc(x.cn):'')+'</a>'+(G.status(x.id)==='visited'?' ✓':'')+'</li>').join('')+'</ol>':'')+(linked.length?'<h2>Связанные маршруты и фотографии</h2><div class="gc-links">'+linked.map(x=>'<a href="'+esc(href(rid,x.id))+'">'+esc(x.title)+'</a>').join('')+'</div>':'')+(e.regions.length?'<div class="gc-return">'+e.regions.map(r=>'<a href="'+esc(G.regionHref(r))+'">← Путеводитель: '+esc(region(r).ru)+'</a>').join('')+'</div>':'')+'</article>';
}
regionSel.innerHTML='<option value="">Весь Китай</option>'+C.regions.map(r=>'<option value="'+esc(r.id)+'">'+esc(r.ru)+' · '+esc(r.cn)+'</option>').join('');
regionSel.value=province;kind.innerHTML='<option value="">Все категории</option><option value="place">Все места</option>'+Object.entries(kinds).map(([v,n])=>'<option value="'+v+'">'+n+'</option>').join('');
const dlg=document.getElementById('gcFilterDialog'),open=document.getElementById('gcFilterOpen'),form=document.getElementById('gcFilterForm'),summary=document.getElementById('gcFilterSummary'),badge=document.getElementById('gcFilterBadge');
if([...kind.options].some(o=>o.value===params.get('kind')))kind.value=params.get('kind');
if([...mark.options].some(o=>o.value===params.get('mark')))mark.value=params.get('mark');
let applied=[regionSel.value,kind.value,mark.value];
function updateFilters(){
 const labels=[regionSel,kind,mark].filter(el=>el.value).map(el=>el.options[el.selectedIndex].text);
 badge.textContent=labels.length?'('+labels.length+')':'';summary.hidden=!labels.length;summary.textContent=labels.join(' · ');
 renderList();
}
open.onclick=()=>{[regionSel.value,kind.value,mark.value]=applied;dlg.showModal()};
document.getElementById('gcFilterClose').onclick=()=>dlg.close();
document.getElementById('gcFilterReset').onclick=()=>{regionSel.value='';kind.value='';mark.value=''};
form.onsubmit=e=>{e.preventDefault();applied=[regionSel.value,kind.value,mark.value];dlg.close();updateFilters()};
dlg.addEventListener('close',()=>{[regionSel.value,kind.value,mark.value]=applied;open.focus()});
dlg.addEventListener('click',e=>{if(e.target===dlg){const r=dlg.getBoundingClientRect();if(e.clientY<r.top||e.clientY>r.bottom||e.clientX<r.left||e.clientX>r.right)dlg.close()}});
q.addEventListener('input',updateFilters);
document.addEventListener('click',e=>{const b=e.target.closest('[data-mark]');if(!b)return;if(!G.toggle(b.dataset.id,b.dataset.mark)){document.getElementById('catalogFeedback').textContent='Не удалось сохранить отметку в браузере.';return;}document.getElementById('catalogFeedback').textContent='Отметка сохранена.';const entry=G.get(b.dataset.id);b.closest('.gc-actions').outerHTML=statusButtons(entry);});
if(item)renderDetail();else updateFilters();
window.addEventListener('pageshow',e=>{if(e.persisted){if(item)renderDetail();else renderList();}});
const top=document.getElementById('totop');const scroll=()=>top.classList.toggle('show',scrollY>400);window.addEventListener('scroll',scroll,{passive:true});top.onclick=()=>window.scrollTo({top:0,behavior:'smooth'});scroll();
})();

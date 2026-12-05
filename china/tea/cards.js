(function(){
const data=window.APP_DATA?.tea||[];
const photos={
'tea-yanxun-06005':'https://daochai.ru/optim/detailed/614/IMGP3572.jpg',
'tea-daoxueshan-0678':'https://daochai.ru/optim/detailed/619/IMGP7377.jpg',
'tea-yesheng-2026':'https://daochai.ru/images/thumbnails/50/50/detailed/670/IMGP6957.jpg'
};
const candidates=new Set(['tea-dancong','tea-gaba-yunnan','tea-gaba-terms','tea-zhaoan-milan','tea-rougui','tea-huoyan','tea-dongfanghong','tea-jinxiuhongyun','tea-bulang']);
const negative=new Set(['tea-krastea-black-dragon','tea-thai-gaba','tea-hongyu','tea-hainan']);
const neutral=new Set(['tea-mixiang','tea-longyan']);
const merge={'tea-daxueshan':'tea-daoxueshan-0678'};
const root=location.pathname.includes('/tea/')?'../':'';
const el=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt)n.textContent=txt;return n};
const link=(href,label)=>{const a=el('a',null,label);a.href=href;return a};
const groups={};for(const t of data){const k=merge[t.id]||t.id;(groups[k]??=[]).push(t)}
function makeCard(items){const t=items[0],card=el('article','tea-entry');card.id=t.id;const head=el('div','tea-entry-head'),copy=el('div');const url=photos[t.id];if(url){const img=el('img');img.src=url;img.alt=t.title;img.loading='lazy';img.onerror=()=>img.remove();head.append(img)}copy.append(el('h3',null,t.id==='tea-daoxueshan-0678'?'大雪山野生古树晒红 · Дасюэшань, дикий шайхун':t.title));if(items.length===1){copy.append(el('small',null,t.subtitle));if(t.rating&&!['?','—','справка'].includes(t.rating))copy.append(el('div','tea-score',t.rating));}head.append(copy);card.append(head);for(const q of items){const batch=el('div',items.length>1?'tea-batch':'');if(q.id!==t.id){const anchor=el('span','tea-alias');anchor.id=q.id;batch.append(anchor)}if(items.length>1)batch.append(el('small',null,q.subtitle),el('div','tea-score',q.rating));batch.append(el('p',null,q.note));batch.append(el('small',null,q.favoriteHint));if(q.sourceUrl)batch.append(link(q.sourceUrl,'Продавец →'));if(photos[q.id])batch.append(el('small','photo-credit','Фото: Дао-чай'));card.append(batch)}return card}
function fill(id,filter){const node=document.getElementById(id);if(!node)return;node.className='tea-catalog-grid';node.replaceChildren();for(const items of Object.values(groups))if(filter(items[0]))node.append(makeCard(items));}
fill('tea-liked',t=>!candidates.has(t.id)&&!negative.has(t.id)&&!neutral.has(t.id)&&t.rating!=='?');
fill('tea-disliked',t=>negative.has(t.id));
fill('tea-neutral',t=>neutral.has(t.id));
fill('tea-unrated',t=>!candidates.has(t.id)&&t.rating==='?');
fill('tea-candidates',t=>candidates.has(t.id));
window.TEA_CATALOG={data,groups,candidates,makeCard};
})();
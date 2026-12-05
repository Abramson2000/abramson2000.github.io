(function(){
const data=window.APP_DATA?.tea||[];
const photos={
"tea-longyan":"https://www.pahjihue.com.tw/upload/202210171435351tz6o1.jpg",
"tea-mixiang":"https://www.tenren.co.jp/html/upload/save_image/1102231325_6ae89a8530344.jpg",
"tea-luye":"https://img.shoplineapp.com/media/image_clips/6ae2d6b85d57e9ea97b2c64c/original.png?1793250999=&owner_id=5d202d62ec3a6d00018445e0",
"tea-red-oolong":"https://img.shoplineapp.com/media/image_clips/6ae2d6b85d57e9ea97b2c64c/original.png?1793250999=&owner_id=5d202d62ec3a6d00018445e0",
"tea-taiwan-orange":"https://liuyutea.com.tw/img/banner1.jpg",
"tea-gaba-kv":"https://teadao.ru/uploads/cb2ac44a-568c-b6ef-0ed4-b9f2de984da1.webp",
"tea-krastea-puer-resin":"https://krastea.ru/image/cache/data/tea_image/oolong/GABAsmolaP-248x325.jpg",
"tea-krastea-black-dragon":"https://krastea.ru/image/cache/data/tea_image/oolong/DragonBlack-300x400.jpg",
"tea-jibian":"https://img.alicdn.com/bao/uploaded/i3/839891608/O1CN0105eeJA1NkVxVf6SIB_!!4611686018427386520-0-item_pic.jpg",
"tea-huoyan":"https://img10.360buyimg.com/cms/jfs/t1/358146/15/16476/33631/69295ba9F4ed36482/bf10f5afde990c68.jpg",
"tea-yanxun-06005":"https://daochai.ru/images/detailed/689/IMGP3572.jpg",
'tea-daoxueshan-0678':'https://daochai.ru/optim/detailed/619/IMGP7377.jpg',
"tea-yesheng-2026":"https://daochai.ru/images/detailed/670/IMGP6957.jpg"
};
const fallback={"tea-hainan":"extra-jasmine.webp","tea-hongyu":"leaf-red.webp","tea-bj":"extra-gaba.webp","tea-thai-gaba":"leaf-red.webp","tea-ailaoshan":"leaf-red.webp","tea-daxueshan":"leaf-red.webp","tea-daoxueshan-0678":"leaf-red.webp","tea-jibian":"leaf-oolong.webp","tea-taiwan-orange":"leaf-oolong.webp","tea-krastea-puer-resin":"extra-gaba.webp","tea-krastea-black-dragon":"extra-gaba.webp","tea-gaba-kv":"leaf-red.webp","tea-longyan":"leaf-oolong.webp","tea-mixiang":"leaf-oolong.webp","tea-luye":"leaf-oolong.webp","tea-red-oolong":"leaf-oolong.webp"};
const referenceOnly=new Set(['tea-dancong','tea-gaba-yunnan','tea-gaba-terms']);
const negative=new Set(['tea-krastea-black-dragon','tea-thai-gaba','tea-hongyu','tea-hainan']);
const neutral=new Set(['tea-mixiang','tea-longyan']);
const hasRating=t=>/^[0-5](?:[,.]\d+)?\/5$/.test(String(t.rating||'').trim())||t.rating==='★';
function status(t){if(negative.has(t.id)||/не понравил/i.test(t.favoriteHint||''))return 'disliked';if(neutral.has(t.id))return 'neutral';if(hasRating(t))return 'liked';if(referenceOnly.has(t.id))return 'reference';if(t.rating==='—')return 'neutral';return 'unrated';}
const merge={'tea-daxueshan':'tea-daoxueshan-0678'};
const root=location.pathname.includes('/tea/')?'../':'';
const el=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt)n.textContent=txt;return n};
const link=(href,label)=>{const a=el('a',null,label);a.href=href;return a};
const groups={};for(const t of data){const k=merge[t.id]||t.id;(groups[k]??=[]).push(t)}
function makeCard(items){const t=items[0],card=el('article','tea-entry');card.id=t.id;const head=el('div','tea-entry-head'),copy=el('div');const local=root+'assets/tea/'+(fallback[t.id]||'leaf-red.webp');const url=photos[t.id]||local;if(url){const img=el('img');img.src=url;img.alt=t.title;img.loading='lazy';img.referrerPolicy='no-referrer';img.onerror=()=>{img.onerror=null;img.src=local;img.alt='Иллюстрация вида чая';};head.append(img)}copy.append(el('h3',null,t.id==='tea-daoxueshan-0678'?'大雪山野生古树晒红 · Дасюэшань, дикий шайхун':t.title));if(items.length===1){copy.append(el('small',null,t.subtitle));if(t.rating&&!['?','—','справка'].includes(t.rating))copy.append(el('div','tea-score',t.rating));}head.append(copy);card.append(head);for(const q of items){const batch=el('div',items.length>1?'tea-batch':'');if(q.id!==t.id){const anchor=el('span','tea-alias');anchor.id=q.id;batch.append(anchor)}if(items.length>1)batch.append(el('small',null,q.subtitle),el('div','tea-score',q.rating));batch.append(el('p',null,q.note));batch.append(el('small',null,q.favoriteHint));if(q.sourceUrl)batch.append(link(q.sourceUrl,'Продавец →'));if(photos[q.id])batch.append(el('small','photo-credit',['tea-longyan','tea-mixiang','tea-luye','tea-red-oolong'].includes(q.id)?'Фото сорта у производителя':q.id.startsWith('tea-krastea')?'Фото: KRASTEA': ['tea-jibian','tea-huoyan'].includes(q.id)?'Фирменная упаковка: 极边':q.id==='tea-gaba-kv'?'Фото: TEADAO':q.id==='tea-taiwan-orange'?'Фото чайного дома 柳隅茶舍':'Фото: Дао-чай'));card.append(batch)}return card}
function fill(id,filter){const node=document.getElementById(id);if(!node)return;node.className='tea-catalog-grid';node.replaceChildren();for(const items of Object.values(groups))if(filter(items[0]))node.append(makeCard(items));}
for(const key of ['liked','disliked','neutral','unrated'])fill('tea-'+key,t=>status(t)===key);
window.TEA_CATALOG={data,groups,status,makeCard};
})();
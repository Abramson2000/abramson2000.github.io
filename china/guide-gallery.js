(function(){
'use strict';
if(!document.getElementById('catalogDetail'))return;
const dlg=document.createElement('dialog');dlg.className='gc-viewer';dlg.setAttribute('aria-label','Фото и видео места');
dlg.innerHTML='<header class="gc-viewer-head"><span id="gcMediaCount" aria-live="polite"></span><button type="button" class="gc-view-btn" data-close aria-label="Закрыть галерею">✕</button></header><div class="gc-view-stage"></div><footer class="gc-viewer-foot"><button type="button" class="gc-view-btn" data-prev aria-label="Предыдущий материал">‹</button><button type="button" class="gc-view-btn" data-zoom aria-label="Увеличить фотографию">+</button><a class="gc-view-btn" data-original target="_blank" rel="noopener" aria-label="Открыть файл отдельно">↗</a><button type="button" class="gc-view-btn" data-next aria-label="Следующий материал">›</button></footer>';
document.body.appendChild(dlg);
const stage=dlg.querySelector('.gc-view-stage'),prev=dlg.querySelector('[data-prev]'),next=dlg.querySelector('[data-next]'),zoom=dlg.querySelector('[data-zoom]'),original=dlg.querySelector('[data-original]');
let entries=[],index=0,opener,photo=null,scale=1,x=0,y=0,pointers=new Map(),gesture=null,pinchUsed=false;
function transform(){if(photo){const mx=Math.max(0,(photo.clientWidth*scale-stage.clientWidth)/2),my=Math.max(0,(photo.clientHeight*scale-stage.clientHeight)/2);x=Math.max(-mx,Math.min(mx,x));y=Math.max(-my,Math.min(my,y));photo.style.transform='translate('+x+'px,'+y+'px) scale('+scale+')';zoom.textContent=scale>1?'−':'+';zoom.setAttribute('aria-label',scale>1?'Уменьшить фотографию':'Увеличить фотографию')}}
function render(){
 stage.replaceChildren();photo=null;scale=1;x=0;y=0;pointers.clear();gesture=null;pinchUsed=false;
 const a=entries[index],video=a.dataset.media==='video';
 dlg.querySelector('#gcMediaCount').textContent=(index+1)+' / '+entries.length;prev.disabled=index===0;next.disabled=index===entries.length-1;zoom.hidden=video;original.href=a.href;
 if(video){const v=document.createElement('video');v.src=a.href;v.controls=true;v.playsInline=true;v.preload='metadata';stage.append(v)}
 else{photo=document.createElement('img');photo.src=a.href;photo.alt='Фотография '+(index+1);photo.draggable=false;stage.append(photo);transform()}
}
function move(delta){const n=index+delta;if(n>=0&&n<entries.length){index=n;render()}}
function resetZoom(){scale=scale>1?1:2.5;x=0;y=0;transform()}
document.addEventListener('click',e=>{const a=e.target.closest('.gc-media-open');if(!a||e.defaultPrevented||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||!dlg.showModal)return;e.preventDefault();entries=[...document.querySelectorAll('#catalogDetail .gc-media-open')];index=entries.indexOf(a);if(index<0)return;opener=a;render();dlg.showModal();document.body.classList.add('gc-modal-open');dlg.querySelector('[data-close]').focus()});
dlg.querySelector('[data-close]').onclick=()=>dlg.close();prev.onclick=()=>move(-1);next.onclick=()=>move(1);zoom.onclick=resetZoom;
dlg.addEventListener('close',()=>{stage.replaceChildren();document.body.classList.remove('gc-modal-open');opener?.focus({preventScroll:true})});
dlg.addEventListener('keydown',e=>{if(e.target.tagName==='VIDEO')return;if(e.key==='ArrowRight'){e.preventDefault();move(1)}if(e.key==='ArrowLeft'){e.preventDefault();move(-1)}});
stage.addEventListener('dblclick',e=>{if(photo)resetZoom()});
const dist=a=>Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y);
stage.addEventListener('pointerdown',e=>{if(!photo||e.button!==0)return;stage.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});const a=[...pointers.values()];if(a.length===1){pinchUsed=false;gesture={x:e.clientX,y:e.clientY,tx:x,ty:y,time:Date.now()}}else if(a.length===2){pinchUsed=true;gesture={distance:dist(a),scale,tx:x,ty:y,cx:(a[0].x+a[1].x)/2,cy:(a[0].y+a[1].y)/2}}});
stage.addEventListener('pointermove',e=>{if(!pointers.has(e.pointerId)||!gesture)return;pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});const a=[...pointers.values()];if(a.length===2&&gesture.distance){scale=Math.min(4,Math.max(1,gesture.scale*dist(a)/Math.max(1,gesture.distance)));x=gesture.tx+(a[0].x+a[1].x)/2-gesture.cx;y=gesture.ty+(a[0].y+a[1].y)/2-gesture.cy;transform()}else if(a.length===1&&scale>1&&!pinchUsed){x=gesture.tx+e.clientX-gesture.x;y=gesture.ty+e.clientY-gesture.y;transform()}});
stage.addEventListener('pointerup',e=>{if(!pointers.has(e.pointerId))return;pointers.delete(e.pointerId);if(!pointers.size){if(!pinchUsed&&scale===1&&gesture&&!gesture.distance){const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y;if(Math.abs(dx)>60&&Math.abs(dx)>Math.abs(dy)*1.3)move(dx<0?1:-1);else if(dy>90&&dy>Math.abs(dx)*1.3)dlg.close()}gesture=null;pinchUsed=false}});
stage.addEventListener('pointercancel',()=>{pointers.clear();gesture=null;pinchUsed=false});
window.addEventListener('resize',transform);
})();

/* Кнопка «上» наверх для страниц книг */
(function(){
  if(document.getElementById('cnTop')) return;
  var st=document.createElement('style');
  st.textContent='#cnTop{position:fixed;right:18px;bottom:calc(22px + env(safe-area-inset-bottom));z-index:60;'+
    'width:50px;height:50px;border-radius:50%;border:1px solid rgba(18,71,56,.18);background:#124738;'+
    'color:#f2f8f3;cursor:pointer;display:flex;align-items:center;justify-content:center;'+
    'font-family:"CidianSerif","Songti SC",serif;font-size:24px;line-height:1;'+
    'box-shadow:0 12px 28px rgba(18,71,56,.3);opacity:0;pointer-events:none;transform:translateY(10px);'+
    'transition:opacity .18s ease,transform .18s ease}'+
    '#cnTop.show{opacity:1;pointer-events:auto;transform:none}'+
    '@media(max-width:640px){#cnTop{width:44px;height:44px;font-size:21px;right:14px}}';
  document.head.appendChild(st);
  var b=document.createElement('button');
  b.id='cnTop'; b.type='button'; b.setAttribute('aria-label','Наверх'); b.title='Наверх'; b.textContent='上';
  document.body.appendChild(b);
  function upd(){ b.classList.toggle('show', window.scrollY>500); }
  window.addEventListener('scroll', upd, {passive:true});
  b.addEventListener('click', function(){ window.scrollTo({top:0, behavior:'smooth'}); });
  upd();
})();

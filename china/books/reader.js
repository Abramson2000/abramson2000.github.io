/* Страницы книг: кнопка «上» наверх + «Прочитано» + выделить кусок → в избранное */
(function(){
  if(!document.getElementById('cnTop')){
    var st=document.createElement('style');
    st.textContent='#cnTop{position:fixed;right:18px;bottom:calc(22px + env(safe-area-inset-bottom));z-index:60;'+
      'width:50px;height:50px;border-radius:50%;border:1px solid rgba(18,71,56,.18);background:#124738;'+
      'color:#f2f8f3;cursor:pointer;display:flex;align-items:center;justify-content:center;'+
      'font-family:"CidianSerif","Songti SC",serif;font-size:24px;line-height:1;'+
      'box-shadow:0 12px 28px rgba(18,71,56,.3);opacity:0;pointer-events:none;transform:translateY(10px);'+
      'transition:opacity .18s ease,transform .18s ease}'+
      '#cnTop.show{opacity:1;pointer-events:auto;transform:none}'+
      '#cnRead{display:inline-flex;align-items:center;gap:6px;margin-left:12px;vertical-align:middle;padding:7px 14px;'+
      'border-radius:999px;border:1px solid rgba(18,71,56,.25);background:#fff;color:#124738;'+
      'font:600 13.5px/1 system-ui,sans-serif;cursor:pointer;-webkit-tap-highlight-color:transparent}'+
      '#cnRead.active{background:#124738;border-color:#124738;color:#f2f8f3}'+
      '@media(max-width:640px){#cnTop{width:44px;height:44px;font-size:21px;right:14px}'+
      '#cnRead{font-size:13px;padding:6px 12px;margin-left:8px}}';
    document.head.appendChild(st);
    var b=document.createElement('button');
    b.id='cnTop'; b.type='button'; b.setAttribute('aria-label','Наверх'); b.title='Наверх'; b.textContent='上';
    document.body.appendChild(b);
    function upd(){ b.classList.toggle('show', window.scrollY>500); }
    window.addEventListener('scroll', upd, {passive:true});
    b.addEventListener('click', function(){ window.scrollTo({top:0, behavior:'smooth'}); });
    upd();
  }

  var isBook = /\/books\//.test(location.pathname);
  if (!isBook) return;

  /* slug из имени файла: книги.html -> slug */
  var slug = (location.pathname.split('/').pop() || '').replace(/\.html?$/, '') || 'book';
  var PAGE_TO_BOOK = {
    'chinese-tea-culture':'book-tea-culture','tea-history':'book-tea-history','culture':'book-culture',
    'history':'book-history','geography':'book-geo','culture-outline':'book-culture-outline',
    'culture-course':'book-culture-course','china-and-chinese':'book-china-and-chinese',
    'tan-picture':'book-tan-picture','chinese-food':'book-chinese-food','chinese-gardens':'book-chinese-gardens',
    'chinese-culture':'book-chinese-culture','chinese-mythology':'book-chinese-mythology'
  };
  var bookId = PAGE_TO_BOOK[slug] || ('book-' + slug);
  var docTitle = (document.title || '').split(' — ')[0].split(' · Мой Китай')[0].trim() || 'Книга';

  /* «Прочитано» — рядом со ссылкой «← Библиотека» */
  var back = document.querySelector('a[href*="section=library"]');
  if (back && window.BookRead) {
    var btn = document.createElement('button');
    btn.id = 'cnRead'; btn.type = 'button';
    var paint = function(on){
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', String(on));
      btn.textContent = on ? '✓ Прочитано' : '✓ Отметить прочитано';
    };
    paint(window.BookRead.is(bookId));
    btn.addEventListener('click', function(){
      paint(window.BookRead.toggle(bookId));
    });
    if (back.parentNode) back.parentNode.insertBefore(btn, back.nextSibling);
  }

  /* Выделил кусок текста — «★ В избранное» */
  if (window.FavPicker) {
    window.FavPicker.mount(document.querySelector('main') || document.body, { slug: slug, title: docTitle });
  }
})();

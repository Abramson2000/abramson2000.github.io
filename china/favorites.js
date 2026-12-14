(function(){
  const KEY = 'my-china-favorites-v2';
  const READ_KEY = 'my-china-books-read';
  const AI_ENDPOINT = 'https://api.crmuro.ru/api/china-beautify';

  function load(){ try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch(e){ return []; } }
  function save(items){ localStorage.setItem(KEY, JSON.stringify(items)); }
  function all(){ return load(); }
  function has(id){ return load().some(x => x.id === id); }
  function toggle(item){
    const items = load();
    const index = items.findIndex(x => x.id === item.id);
    if(index >= 0) items.splice(index, 1); else items.unshift(item);
    save(items);
    return index < 0;
  }
  async function beautify(item){
    const r = await fetch(AI_ENDPOINT, {
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ id:item.id, type:item.type, title:item.title, text:item.raw, source:item.source })
    });
    if(!r.ok) throw new Error('AI request failed');
    const j = await r.json();
    return (j.text || j.result || j.beautiful || '').trim();
  }
  window.Favorites = { all, has, toggle, beautify };

  /* Прочитанные книги: { bookId: timestamp } */
  function readAll(){
    try {
      const v = JSON.parse(localStorage.getItem(READ_KEY) || '{}');
      if (Array.isArray(v)) { const o = {}; v.forEach(id => { o[id] = 1; }); return o; }
      return (v && typeof v === 'object') ? v : {};
    } catch(e){ return {}; }
  }
  function isRead(id){ return Object.prototype.hasOwnProperty.call(readAll(), id); }
  function toggleRead(id){
    const m = readAll();
    if (Object.prototype.hasOwnProperty.call(m, id)) { delete m[id]; localStorage.setItem(READ_KEY, JSON.stringify(m)); return false; }
    m[id] = Date.now();
    localStorage.setItem(READ_KEY, JSON.stringify(m));
    return true;
  }
  window.BookRead = { all: readAll, is: isRead, toggle: toggleRead, KEY: READ_KEY };

  /* Выделил кусок текста → «В избранное».
     Одна кнопка на весь сайт: монтируется в книги (reader.js) и в книги внутри app.js. */
  let picker = null, pickerRoot = null, pickerMeta = null, toastTimer = null;

  function hidePicker(){ if (picker) picker.hidden = true; }

  function showToast(text){
    let t = document.getElementById('favToast');
    if (!t) {
      t = document.createElement('div');
      t.id = 'favToast';
      t.style.cssText = 'position:fixed;left:50%;bottom:calc(24px + env(safe-area-inset-bottom));transform:translateX(-50%) translateY(8px);' +
        'background:#124738;color:#f2f8f3;padding:10px 16px;border-radius:999px;font:14px/1.3 system-ui,sans-serif;' +
        'z-index:120;opacity:0;transition:opacity .18s ease,transform .18s ease;pointer-events:none;box-shadow:0 10px 24px rgba(18,71,56,.3);max-width:88vw;text-align:center';
      document.body.appendChild(t);
    }
    t.textContent = text;
    requestAnimationFrame(() => { t.style.opacity = '1'; t.style.transform = 'translateX(-50%) translateY(0)'; });
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.style.opacity = '0'; t.style.transform = 'translateX(-50%) translateY(8px)'; }, 1900);
  }

  function ensurePicker(){
    if (picker) return picker;
    picker = document.createElement('button');
    picker.id = 'favPicker';
    picker.type = 'button';
    picker.hidden = true;
    picker.textContent = '★ В избранное';
    picker.style.cssText = 'position:fixed;z-index:110;border:0;border-radius:999px;background:#124738;color:#f2f8f3;' +
      'padding:9px 15px;font:600 14px/1.1 system-ui,sans-serif;box-shadow:0 10px 24px rgba(18,71,56,.35);cursor:pointer;' +
      'white-space:nowrap;-webkit-tap-highlight-color:transparent';
    picker.addEventListener('mousedown', e => e.preventDefault());
    picker.addEventListener('touchstart', e => e.preventDefault(), { passive:false });
    picker.addEventListener('click', () => {
      if (!pickerRoot || !pickerMeta) { hidePicker(); return; }
      const sel = window.getSelection();
      const text = sel ? sel.toString().replace(/\s+/g, ' ').trim() : '';
      if (text.length < 3) { hidePicker(); return; }
      let chapter = '';
      try {
        const range = sel.getRangeAt(0);
        const startNode = range.startContainer;
        const heads = [...pickerRoot.querySelectorAll('h1,h2,h3')];
        for (const h of heads) {
          if (h.contains && h.contains(startNode)) { chapter = h.textContent.trim(); break; }
          const pos = h.compareDocumentPosition(startNode);
          if (pos & Node.DOCUMENT_POSITION_FOLLOWING) chapter = h.textContent.trim();
          else if (!(pos & Node.DOCUMENT_POSITION_CONTAINS)) break;
        }
      } catch(e){}
      const itemId = 'book-frag:' + pickerMeta.slug + ':' + Date.now();
      const title = pickerMeta.title + (chapter ? ' · ' + chapter : '');
      const raw = text.slice(0, 1500);
      if (window.Favorites && !window.Favorites.has(itemId)) {
        window.Favorites.toggle({ id: itemId, type: 'фрагмент книги', title, raw, source: 'Библиотека · ' + pickerMeta.title });
        showToast('★ Добавлено в избранное');
      }
      if (sel) { try { sel.removeAllRanges(); } catch(e){} }
      hidePicker();
    });
    document.body.appendChild(picker);
    return picker;
  }

  function placePicker(){
    if (!picker || !pickerRoot || !pickerMeta) return;
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) { hidePicker(); return; }
    const text = sel.toString().replace(/\s+/g, ' ').trim();
    if (text.length < 3) { hidePicker(); return; }
    let rect = null;
    try { const rects = sel.getRangeAt(0).getClientRects(); if (rects && rects.length) rect = rects[rects.length - 1]; } catch(e){}
    if (!rect || (!rect.width && !rect.height)) {
      try { rect = sel.getRangeAt(0).getBoundingClientRect(); } catch(e){}
    }
    if (!rect || (!rect.width && !rect.height)) { hidePicker(); return; }
    const w = picker.offsetWidth || 130, h = picker.offsetHeight || 34;
    let left = rect.left + rect.width / 2 - w / 2;
    left = Math.max(8, Math.min(window.innerWidth - w - 8, left));
    let top = rect.top - h - 10;
    if (top < 8) top = Math.min(window.innerHeight - h - 8, rect.bottom + 10);
    picker.style.left = left + 'px';
    picker.style.top = top + 'px';
    picker.hidden = false;
  }

  function mount(root, meta){
    pickerRoot = root || document.querySelector('main') || document.body;
    pickerMeta = meta || null;
    ensurePicker();
    if (!pickerMeta) picker.hidden = true;
    if (mount._bound) return;
    mount._bound = true;
    const schedule = () => setTimeout(placePicker, 30);
    document.addEventListener('selectionchange', schedule);
    document.addEventListener('mouseup', schedule);
    document.addEventListener('touchend', schedule);
    document.addEventListener('scroll', () => { if (picker && !picker.hidden) hidePicker(); }, { passive:true, capture:true });
  }

  window.FavPicker = { mount, hide: hidePicker };
})();

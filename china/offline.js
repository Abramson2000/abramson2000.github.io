/* Мой Китай · офлайн-загрузка.
   Кладёт в кэш браузера всё, что нужно для чтения в самолёте:
   страницы-оболочку, данные постов, картинки «Поездок» и «Мифологии».
   Видео не качаем: они тяжёлые, без сети всё равно не посмотреть нормально. */
(function () {
  const CACHE = 'my-china-offline-v1';
  const META = 'my-china-offline-v1-meta';

  function savedImages() {
    const out = new Set();
    const S = window.SAVED;
    if (!S) return out;
    Object.values(S.sections || {}).forEach(list => {
      (list || []).forEach(post => {
        (post.parts || []).forEach(part => {
          (part.media || []).forEach(m => {
            if (m.type === 'video') {
              out.add(m.src.replace('/videos/', '/videos/posters/').replace(/\.mp4$/, '.jpg'));
            } else {
              out.add(m.src);
            }
          });
        });
      });
    });
    return out;
  }

  function mythImages() {
    const out = new Set();
    const M = window.MYTH;
    if (!M) return out;
    (M.figures || []).forEach(f => { if (f.img) out.add(f.img); });
    return out;
  }

  function core() {
    const books = [
      'books/chinese-tea-culture.html','books/culture-outline.html','books/culture-course.html',
      'books/china-and-chinese.html','books/tan-picture.html','books/chinese-mythology.html',
      'books/chinese-culture.html','books/chinese-gardens.html','books/hanzi.html','books/houses.html',
      'books/tibet.html','books/yangtze.html','books/huanghe.html','books/great-wall.html',
      'books/chinese-food.html','books/tea-history.html','books/geography.html','books/history.html',
      'books/culture.html','books/caps.html','books/charms.html','books/cities.html','books/clay.html',
      'books/cloth.html','books/fest.html','books/med.html','books/paint.html','books/poet.html',
      'books/thea.html','books/wine.html'
    ];
    return [
      'index.html', 'favorite-routes.html', 'guide-places.html', 'visit-stats-data.js?v=2.83.1','visit-stats.js?v=2.83.1','guide-gallery.js?v=2.83.1', 'guide-places.css?v=2.83.1', 'guide-places.js?v=2.83.1','guide-catalog.js?v=2.83.1', 'styles.css', 'data.js', 'data.js?v=2.83.1', 'favorites.js', 'app.js',
      'books/reader.js', 'books/reader-theme.css',
      ...books,
      'cities.html', 'cities.css','cities.css?v=2.83.1', 'cities-data.js',
      'saved.html', 'saved.css','saved.css?v=2.83.1', 'saved-data.js',
      'myth.html', 'myth-data.js',
      'manifest.json'
    ];
  }

  async function urlsFromDataFiles() {
    const set = new Set();
    const grab = async (file, re) => {
      try {
        const txt = await (await fetch(file, { cache: 'reload' })).text();
        let m; while ((m = re.exec(txt))) set.add(m[1]);
      } catch (e) {}
    };
    await grab('saved-data.js', /"src"\s*:\s*"([^"]+\.(?:webp|jpg|jpeg|png|mp4))"/g);
    await grab('guide-catalog.js?v=2.83.1', /"src"\s*:\s*"([^"]+\.(?:webp|jpg|jpeg|png|mp4))"/g);
    await grab('myth-data.js', /"img"\s*:\s*"([^"]+\.(?:webp|jpg|jpeg|png))"/g);
    return [...set].map(u => u.endsWith('.mp4')
      ? u.replace('/videos/', '/videos/posters/').replace(/\.mp4$/, '.jpg') : u);
  }

  function allUrls() {
    const set = new Set(core());
    savedImages().forEach(u => set.add(u));
    mythImages().forEach(u => set.add(u));
    return [...set];
  }

  function meta() {
    try { return JSON.parse(localStorage.getItem(META) || 'null'); } catch (e) { return null; }
  }

  async function start(onProgress) {
    if (!('caches' in window)) throw new Error('браузер не поддерживает кэш');
    let urls = allUrls();
    urls = [...new Set([...urls, ...await urlsFromDataFiles()])];
    const cache = await caches.open(CACHE);
    let done = 0, failed = 0;
    const batch = 6;
    for (let i = 0; i < urls.length; i += batch) {
      await Promise.all(urls.slice(i, i + batch).map(async u => {
        try {
          const hit = await cache.match(u);
          if (!hit) {
            const r = await fetch(u, { cache: 'reload' });
            if (r.ok) await cache.put(u, r.clone()); else failed++;
          }
        } catch (e) { failed++; }
        done++;
        if (onProgress) onProgress(done, urls.length);
      }));
    }
    const info = { at: Date.now(), count: done - failed, failed: failed, total: urls.length };
    localStorage.setItem(META, JSON.stringify(info));
    return info;
  }

  async function clear() {
    await caches.delete(CACHE);
    localStorage.removeItem(META);
  }

  window.MyChinaOffline = { start, clear, meta, allUrls };

  function initUi() {
    const btn = document.getElementById('offlineBtn');
    const note = document.getElementById('offlineNote');
    if (!btn || !note) return;
    const paint = async () => {
      const m = meta();
      if (!m) return;
      // Кэш могли очистить обновлением — не показываем «скачано», если файлов нет
      if ('caches' in window) {
        try {
          const c = await caches.open(CACHE);
          const n = (await c.keys()).length;
          if (!n) {
            localStorage.removeItem(META);
            note.textContent = 'Чтение без интернета: посты, картинки, мифология';
            note.classList.remove('done');
            btn.textContent = '⤓ Скачать для офлайна';
            return;
          }
        } catch (e) {}
      }
      note.textContent = 'Офлайн: ' + m.count + ' файлов, ' + new Date(m.at).toLocaleDateString('ru-RU');
      note.classList.add('done');
      btn.textContent = '⤓ Обновить офлайн-копию';
    };
    paint();
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      try {
        const info = await start((done, all) => { btn.textContent = 'Скачиваю… ' + done + ' / ' + all; });
        note.textContent = 'Офлайн: ' + info.count + ' файлов, ' + new Date(info.at).toLocaleDateString('ru-RU') +
          (info.failed ? (' · не удалось: ' + info.failed) : '');
        note.classList.add('done');
        btn.textContent = '⤓ Обновить офлайн-копию';
      } catch (e) {
        note.textContent = 'Не получилось скачать: ' + e.message;
        btn.textContent = '⤓ Скачать для офлайна';
      }
      btn.disabled = false;
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initUi);
  else initUi();

})();

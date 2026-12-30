const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm'), nodeCrypto = require('node:crypto');
const root = __dirname + '/../..', base = 'https://crmuro.ru/tingli/';
const swSource = fs.readFileSync(root + '/tingli/sw.js', 'utf8');
const SW_VERSION = /const VERSION = '([^']+)'/.exec(swSource)[1];
const MANIFEST_NAME = /const MANIFEST = '\.\/([^']+)'/.exec(swSource)[1];
const workerSource = fs.readFileSync(root + '/tingli/sw.js', 'utf8');
const html = fs.readFileSync(root + '/tingli/index.html', 'utf8');
// Стенд отдаёт синтетические тела 'file:<path>'; ревизии и размеры в манифесте пересчитываем
// под эти тела, чтобы проверка целостности (SHA-1 содержимого) работала по-настоящему.
function fakeBody(p) { return p.endsWith('index.html') ? html : p.endsWith('sync-check.html') ? 'diagnostic' : 'file:' + p; }
const manifestRaw = JSON.parse(fs.readFileSync(root + '/tingli/' + MANIFEST_NAME));
const manifest = {...manifestRaw, media: manifestRaw.media.map(m => {
  const p = new URL(new URL(m.url, base).href).pathname;
  const buf = Buffer.from(fakeBody(p));
  const rev = nodeCrypto.createHash('sha1').update('blob ' + buf.length + '\0').update(buf).digest('hex');
  return {...m, bytes: buf.length, revision: rev};
})};
const TOTAL_FILES = manifest.shell.length + manifest.media.length;
// имена клиентских файлов берём из страницы: они не переименовываются с каждой версией
const OFFLINE_JS = /<script src="(offline\.[^"?]+\.js)/.exec(html)[1];
const WRITING_JS = /<script src="(writing\.[^"?]+\.js)/.exec(html)[1];
const WRITING_CSS = /<link rel="stylesheet" href="(writing\.[^"?]+\.css)/.exec(html)[1];
function worker(stores = new Map()) {
  const handlers = {}, requests = [], rejected = new Set(), tampered = new Map();
  let offline = false, hung = false, skipped = false, mediaQuota = false;
  const absolute = x => new URL(typeof x === 'string' ? x : x.url, base).href;
  const path = x => new URL(absolute(x)).pathname;
  function cache(name) {
    if (!stores.has(name)) {
      const rows = new Map();
      stores.set(name, { rows,
        async put(key, response) { if (mediaQuota && name === 'tingli-media-v1') throw Error('QuotaExceededError'); rows.set(absolute(key), response.clone()); },
        async match(key, opts = {}) { const k = absolute(key); let row = rows.get(k); if (!row && opts.ignoreSearch) row = [...rows].find(([u]) => path(u) === path(k))?.[1]; return row?.clone(); },
        async keys() { return [...rows.keys()].map(u => new Request(u)); },
        async delete(key) { return rows.delete(absolute(key)); }
      });
    }
    return stores.get(name);
  }
  const fetch = async (url, options = {}) => {
    requests.push(absolute(url));
    if (offline || rejected.has(path(url))) throw Error('offline');
    if (hung) return new Promise((_, reject) => options.signal?.addEventListener('abort', () => reject(Error('aborted'))));
    const p = path(url);
    const body = p.endsWith(MANIFEST_NAME) ? JSON.stringify(manifest) : tampered.has(p) ? tampered.get(p) : fakeBody(p);
    return new Response(body, { headers: { 'content-type': p.endsWith('.json') ? 'application/json' : 'text/plain', 'content-encoding': 'br', 'content-length': '9999' } });
  };
  class LocalRequest extends Request { constructor(url, options) { super(new URL(url, base), options); } }
  vm.runInNewContext(workerSource, { URL, Request: LocalRequest, Response, Headers, AbortController, setTimeout, clearTimeout, fetch,
    crypto: nodeCrypto.webcrypto, TextEncoder,
    caches: { open: async n => cache(n), keys: async () => [...stores.keys()], delete: async n => stores.delete(n) },
    self: { location: { origin: 'https://crmuro.ru', href: base + 'sw.js?v=offline-' + SW_VERSION }, addEventListener: (type, fn) => handlers[type] = fn,
      skipWaiting: async () => { skipped = true; }, clients: { claim: async () => {} } }
  });
  async function lifecycle(type) { let promise; handlers[type]({ waitUntil: p => promise = p }); await promise; }
  async function message(data) { const messages = []; let promise; handlers.message({ data, ports: [{ postMessage: x => messages.push(x) }], waitUntil: p => promise = p }); await promise; return messages[messages.length - 1]; }
  function fetchEvent(url) { let response; const tasks = []; handlers.fetch({ request: { url: absolute(url), method: 'GET', mode: 'navigate' }, respondWith: p => response = p, waitUntil: p => tasks.push(p) }); return { response, tasks }; }
  return { cache, stores, requests, rejected, tampered, lifecycle, message, fetchEvent, offline: () => { offline = true; }, hung: () => { hung = true; }, quota: () => { mediaQuota = true; }, skipped: () => skipped };
}
test('offline manifest includes every data-declared audio and image, including all Sounds illustrations', () => {
  const AUDIO_BASE = 'https://raw.githubusercontent.com/Abramson2000/tingli-media/main/audio/';
  // hsk23 аудио лежит рядом с приложением (media/), остальное — в репозитории tingli-media
  const expected = new Set([...html.matchAll(/"audio"\s*:\s*"([^"]+)"/g)].map(x => x[1].startsWith('hsk23/') ? './media/' + x[1] : AUDIO_BASE + x[1]));
  for (const m of html.matchAll(/"image"\s*:\s*"([^"]+)"/g)) expected.add('./' + m[1]);
  for (const m of html.matchAll(/"img"\s*:\s*"([^"]+)"/g)) expected.add('./' + m[1]);
  for (const m of html.matchAll(/img\s*:\s*'([^']+)'/g)) expected.add('./' + m[1]);
  assert.deepEqual(new Set(manifest.media.map(x => x.url)), expected);
  const audioCount = new Set([...html.matchAll(/"audio"\s*:\s*"([^"]+)"/g)].map(x => x[1])).size;
  assert.equal(manifest.media.length, expected.size);
  assert.equal(manifest.media.filter(x => x.url.startsWith('./img/')).length, expected.size - audioCount);
});
test('offline manifest shell matches the worker core assets and covers mandatory files', () => {
  const core = /const CORE_ASSETS = \[([\s\S]*?)\];/.exec(workerSource)[1];
  const shell = JSON.parse('[' + core.trim().replace(/,\s*$/, '') + ']');
  assert.deepEqual(manifest.shell, shell);
  const required = /const REQUIRED_ASSETS = \[([\s\S]*?)\];/.exec(workerSource)[1];
  const requiredNames = [...required.matchAll(/'\.\/([^']+)'/g)].map(x => './' + x[1]);
  for (const name of requiredNames) assert.ok(manifest.shell.includes(name), 'нет в shell: ' + name);
  assert.ok(manifest.shell.includes('./' + MANIFEST_NAME), 'манифест не входит в shell');
});
test('offline cold start returns the pinned shell without making a network request', async () => {
  const w = worker(); await w.lifecycle('install'); w.hung();
  const before = w.requests.length, response = await w.fetchEvent('./?tab=sched').response;
  assert.equal(await response.text(), html); assert.equal(w.requests.length, before);
});
test('an active worker without a saved shell gives an explicit offline page rather than an empty response', async () => {
  const w = worker(); w.offline(); const response = await w.fetchEvent('./').response;
  assert.equal(response.status, 503); assert.match(await response.text(), /Тингли не сохранён/);
});
test('offline status keeps the complete manifest and never shrinks to shell-only', async () => {
  const w = worker(); await w.lifecycle('install'); const online = await w.message({ type: 'status' }); w.offline();
  const offline = await w.message({ type: 'verify' });
  assert.equal(offline.total, online.total); assert.equal(offline.total, TOTAL_FILES); assert.equal(offline.have, manifest.shell.length); assert.equal(offline.ready, false);
});
test('new shell activation keeps listed media, prunes orphaned legacy audio and retains a previous shell', async () => {
  const w = worker(), old = w.cache('tingli-cache-v56911-full');
  const item = manifest.media.find(x => /\.mp3$/.test(x.url));
  await w.cache('tingli-media-v1').put(item.url, new Response('saved audio', { headers: { 'x-tingli-revision': item.revision } }));
  await old.put('./audio/1-1.mp3?v=5.69.11', new Response('orphan'));
  await old.put('./index.html', new Response('previous shell'));
  await w.lifecycle('install'); await w.lifecycle('activate');
  const hit = await w.cache('tingli-media-v1').match(item.url);
  assert.equal(await hit.text(), 'saved audio'); assert.ok(w.stores.has('tingli-cache-v56911-full'));
  // аудио, которого больше нет в списке материалов, не остаётся в медиа-кэше
  const orphans = (await w.cache('tingli-media-v1').keys()).filter(r => /\/audio\/1-1\.mp3$/.test(new URL(r.url).pathname));
  assert.equal(orphans.length, 0);
  w.offline(); const st = await w.message({ type: 'unit-status', urls: [item.url] });
  assert.equal(st.have, 1); assert.equal(st.outdated, 0);
});
test('a quota failure during migration retains and can serve original audio', async () => {
  const w = worker(); await w.cache('tingli-cache-old').put('./audio/1-1.mp3?v=old', new Response('original'));
  await w.lifecycle('install'); w.quota(); await w.lifecycle('activate'); w.offline();
  assert.ok(w.stores.has('tingli-cache-old')); const event = w.fetchEvent('./audio/1-1.mp3'); assert.equal(await (await event.response).text(), 'original'); await Promise.all(event.tasks);
});
test('a second shell update leaves durable media untouched', async () => {
  const w = worker(), item = manifest.media.find(x => /\.mp3$/.test(x.url));
  await w.cache('tingli-media-v1').put(item.url, new Response('persistent', { headers: { 'x-tingli-revision': item.revision } }));
  await w.cache('tingli-shell-5.70.0').put('./index.html', new Response('older shell'));
  await w.lifecycle('install'); await w.lifecycle('activate');
  assert.equal(await (await w.cache('tingli-media-v1').match(item.url)).text(), 'persistent');
  const st = await w.message({ type: 'unit-status', urls: [item.url] });
  assert.equal(st.have, 1); assert.equal(st.outdated, 0);
});
test('partial download resumes by exact missing files, not cached count', async () => {
  const w = worker(); await w.lifecycle('install'); const items = manifest.media.slice(0, 3);
  await w.cache('tingli-media-v1').put(items[1].url, new Response('already saved', { headers: { 'x-tingli-revision': items[1].revision } }));
  const start = w.requests.length, result = await w.message({ type: 'download-files', urls: items.map(x => x.url) });
  assert.equal(result.status.have, 3); assert.equal(result.failed.length, 0);
  const downloaded = w.requests.slice(start).map(x => new URL(x).pathname);
  assert.ok(downloaded.includes(new URL(items[0].url, base).pathname)); assert.ok(!downloaded.includes(new URL(items[1].url, base).pathname));
});
test('download errors preserve completed files and truthfully report missing files', async () => {
  const w = worker(); await w.lifecycle('install'); const items = manifest.media.slice(0, 3); w.rejected.add(new URL(items[1].url, base).pathname);
  const result = await w.message({ type: 'download-files', urls: items.map(x => x.url) });
  assert.equal(result.failed.length, 1); assert.equal(result.status.have, 2); assert.equal(result.status.ready, false);
  assert.ok(await w.cache('tingli-media-v1').match(items[0].url)); assert.ok(await w.cache('tingli-media-v1').match(items[2].url));
});
test('fresh worker execution recovers saved media and manifest from persistent caches', async () => {
  const w = worker(); await w.lifecycle('install'); await w.message({ type: 'download-files', urls: [manifest.media[0].url] });
  const restarted = worker(w.stores); restarted.offline();
  assert.equal((await restarted.message({ type: 'unit-status', urls: [manifest.media[0].url] })).have, 1);
  assert.equal(await (await restarted.fetchEvent('./').response).text(), html);
  assert.equal(restarted.requests.length, 0);
});
test('full download verifies all files, stays ready offline and retains all images after restart', async () => {
  const w = worker(); await w.lifecycle('install'); const result = await w.message({ type: 'precache' });
  assert.equal(result.status.ready, true); assert.equal(result.status.have, TOTAL_FILES); assert.equal(result.failed.length, 0);
  const restarted = worker(w.stores); restarted.offline(); const checked = await restarted.message({ type: 'verify' });
  assert.equal(checked.ready, true); assert.equal(checked.have, TOTAL_FILES);
  assert.equal((await restarted.fetchEvent('./img/yin-12.jpg').response).ok, true);
});
test('removing a lesson also removes old cached copies so a later update cannot resurrect them', async () => {
  const w = worker(); const file = manifest.media[0].url; await w.cache('tingli-cache-old').put(file + '?v=old', new Response('old'));
  await w.lifecycle('install'); await w.lifecycle('activate'); await w.message({ type: 'remove-files', urls: [file] }); await w.lifecycle('activate');
  assert.equal((await w.message({ type: 'unit-status', urls: [file] })).have, 0);
});
test('missing mandatory dependency prevents activation and does not remove previous shell', async () => {
  const w = worker(); await w.cache('tingli-cache-old').put('./index.html', new Response('working'));
  w.rejected.add('/tingli/' + OFFLINE_JS); await assert.rejects(w.lifecycle('install'), /shell missing/); assert.equal(w.skipped(), false); assert.ok(w.stores.has('tingli-cache-old'));
});
test('unknown deletion requests cannot touch dictionary files or data', async () => {
  const w = worker(); await w.lifecycle('install'); const result = await w.message({ type: 'remove-files', urls: ['../cidian/index.html'] });
  assert.match(result.error, /Неизвестный файл/);
});
test('cached HTML and media have no compression headers that could break offline decoding', async () => {
  const w = worker(); await w.lifecycle('install'); const hit = await w.cache('tingli-shell-' + SW_VERSION).match('./index.html');
  assert.equal(hit.headers.get('content-encoding'), null); assert.equal(hit.headers.get('content-length'), null);
});
test('downloader progress extends the inactivity deadline beyond 30 seconds', async () => {
  let now = 0, serial = 0; const timers = new Map(); let port;
  const setTimeout = (fn, delay) => { const id = ++serial; timers.set(id, { fn, at: now + delay }); return id; };
  const clearTimeout = id => timers.delete(id);
  class Channel { constructor() { this.port1 = { close() {} }; this.port2 = { receive: data => this.port1.onmessage({ data }) }; } }
  const context = { window: {}, navigator: { serviceWorker: { ready: Promise.resolve({ active: { postMessage(data, ports) { port = ports[0]; } } }) } }, MessageChannel: Channel, setTimeout, clearTimeout };
  vm.runInNewContext(fs.readFileSync(root + '/tingli/' + OFFLINE_JS, 'utf8'), context);
  const result = context.window.TingliOffline.message({ type: 'precache' }); await Promise.resolve(); await Promise.resolve();
  for (const time of [20000, 40000, 60000, 80000]) { now = time; for (const [id, t] of [...timers]) if (t.at <= now) { timers.delete(id); t.fn(); } port.receive({ type: 'progress', done: time / 20000, total: 10 }); }
  port.receive({ type: 'done', ok: 10 }); assert.equal((await result).ok, 10); assert.equal(timers.size, 0);
});
test('a legacy worker 42/42 report cannot mark the new application ready', async () => {
  const status = { textContent: '' }, button = { textContent: '', classList: { remove() {}, toggle() {} } };
  let version;
  class Channel { constructor() { this.port1 = { close() {} }; this.port2 = { receive: data => this.port1.onmessage({ data }) }; } }
  const callbacks = {};
  const context = { window: {}, document: { getElementById: id => id === 'sbOfflineSt' ? status : button }, navigator: { serviceWorker: {
    addEventListener: (type, callback) => callbacks[type] = callback,
    ready: Promise.resolve({ active: { postMessage(data, ports) { Promise.resolve().then(() => ports[0].receive({ type: 'status', version, ready: true, have: version ? TOTAL_FILES : 42, total: version ? TOTAL_FILES : 42 })); } } })
  } }, MessageChannel: Channel, setTimeout, clearTimeout };
  vm.runInNewContext(fs.readFileSync(root + '/tingli/' + OFFLINE_JS, 'utf8'), context);
  await context.window.TingliOffline.refresh(false); assert.match(status.textContent, /Подготавливаю/); assert.notEqual(button.textContent, '✓ Доступно без интернета');
  version = SW_VERSION; await callbacks.controllerchange(); await Promise.resolve(); await Promise.resolve();
  assert.equal(button.textContent, '✓ Доступно без интернета'); assert.match(status.textContent, new RegExp((TOTAL_FILES) + ' из ' + (TOTAL_FILES)));
});

for (const file of [WRITING_JS, WRITING_CSS]) test('writing screen dependency '+file+' is mandatory offline', async () => {
  const w = worker(); w.rejected.add('/tingli/'+file);
  await assert.rejects(w.lifecycle('install'), /shell missing/); assert.equal(w.skipped(), false);
  assert.ok(manifest.shell.includes('./'+file));
});

test('a tampered media file is rejected by the content check and never marks readiness', async () => {
  const w = worker(); await w.lifecycle('install');
  const item = manifest.media.find(x => /\.webp$|\.jpg$/.test(x.url) && x.url.startsWith('./img/'));
  w.tampered.set(new URL(item.url, base).pathname, 'tampered-bytes');
  const result = await w.message({ type: 'download-files', urls: [item.url] });
  assert.deepEqual(JSON.parse(JSON.stringify(result.failed)), [item.url]);
  assert.equal(result.status.have, 0);
  assert.equal(result.status.ready, false);
  assert.equal(await w.cache('tingli-media-v1').match(item.url), undefined);
});

test('HSK 2-3 unit audio resolves to ./media/hsk23/ paths that exist in the manifest', () => {
  const code = fs.readFileSync(root + '/tingli/' + OFFLINE_JS, 'utf8');
  const ctx = {window: {}, navigator: {}, document: {getElementById: () => ({}), querySelectorAll: () => []}};
  ctx.window = ctx; vm.createContext(ctx); vm.runInContext(code, ctx);
  const names = ['hsk23/hsk23-01_U01_Text.mp3', 'hsk23/hsk23-03_U01_Upr1.mp3'];
  const urls = ctx.TingliOffline.urls(names);
  assert.ok(urls.every((u) => u.startsWith('./media/hsk23/')), 'адрес локальный: ' + urls.join(', '));
  const have = new Set(manifest.media.map((x) => x.url));
  for (const u of urls) assert.ok(have.has(u), 'такой файл есть в манифесте: ' + u);
});

test('wrong content of the right length is rejected by the hash check (not just the size)', async () => {
  const w = worker(); await w.lifecycle('install');
  const item = manifest.media.find(x => x.url.startsWith('./img/') && /\.(jpg|webp)$/.test(x.url));
  const p = new URL(item.url, base).pathname;
  const good = Buffer.from(fakeBody(p));
  const bad = Buffer.concat([Buffer.from('X'), good.subarray(1)]);   // та же длина, другой байт
  assert.equal(bad.length, good.length);
  w.tampered.set(p, bad);
  const result = await w.message({ type: 'download-files', urls: [item.url] });
  assert.deepEqual(JSON.parse(JSON.stringify(result.failed)), [item.url]);
  assert.equal(result.status.ready, false);
});

test('a tampered image served by the network is not cached as available', async () => {
  const w = worker(); await w.lifecycle('install');
  const item = manifest.media.find(x => x.url.startsWith('./img/') && /\.(jpg|webp)$/.test(x.url));
  const p = new URL(item.url, base).pathname;
  const good = Buffer.from(fakeBody(p));
  w.tampered.set(p, Buffer.concat([Buffer.from('X'), good.subarray(1)]));
  const event = w.fetchEvent(item.url);
  await event.response; await Promise.all(event.tasks);
  const st = await w.message({ type: 'unit-status', urls: [item.url] });
  assert.equal(st.have, 0); assert.equal(st.ready, false);
});

test('a corrupted copy in an old cache is not counted as available', async () => {
  const w = worker(); await w.lifecycle('install');
  const item = manifest.media.find(x => x.url.startsWith('./img/') && /\.(jpg|webp)$/.test(x.url));
  await w.cache('tingli-cache-old').put(item.url + '?v=old', new Response('битая старая копия'));
  const st = await w.message({ type: 'unit-status', urls: [item.url] });
  assert.equal(st.have, 0);
});

test('explicit verify re-checks cached content, drops the damaged copy and allows a fresh download', async () => {
  const w = worker(); await w.lifecycle('install');
  const item = manifest.media.find(x => x.url.startsWith('./img/') && /\.(jpg|webp)$/.test(x.url));
  const first = await w.message({ type: 'download-files', urls: [item.url] });
  assert.deepEqual(JSON.parse(JSON.stringify(first.failed)), []);
  // порча на диске: тело подменено, заголовок с ревизией остался прежним
  const hit = await w.cache('tingli-media-v1').match(item.url);
  const good = Buffer.from(await hit.text());
  await w.cache('tingli-media-v1').put(item.url, new Response(Buffer.concat([Buffer.from('X'), good.subarray(1)]), {headers: hit.headers}));
  const shallow = await w.message({ type: 'unit-status', urls: [item.url] });
  assert.equal(shallow.have, 1, 'обычный статус смотрит только наличие и ревизию');
  const verified = await w.message({ type: 'verify' });
  assert.equal(verified.ready, false, 'явная проверка ловит порчу содержимого');
  const after = await w.message({ type: 'unit-status', urls: [item.url] });
  assert.equal(after.have, 0, 'повреждённая копия удалена');
  const again = await w.message({ type: 'download-files', urls: [item.url] });
  assert.deepEqual(JSON.parse(JSON.stringify(again.failed)), []);
  const restored = await w.message({ type: 'unit-status', urls: [item.url] });
  assert.equal(restored.have, 1, 'после возврата сети файл скачан заново');
});

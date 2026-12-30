// Этап 1 аудита: интеграционный тест НАСТОЯЩЕГО приложения целиком.
// index.html + его же sw.js (через importScripts в том же воркере) + настоящий IndexedDB.
// Сеть Supabase имитируется обёрткой над fetch внутри service worker (offline → TypeError,
// online → ответы REST). Сценарий: офлайн-сохранение заметки через интерфейс → закрытие
// страницы → повторное открытие (очередь жива) → восстановление связи → приложение САМО
// отправляет очередь (по событию online), тест не вызывает flush.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import http from 'node:http';
import {readFileSync, existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join, extname} from 'node:path';

const root = fileURLToPath(new URL('../../', import.meta.url));
const swSource = readFileSync(join(root, 'sw.js'), 'utf8');
const indexHtml = readFileSync(join(root, 'index.html'), 'utf8');

const wrapper = `
// Сеть «Supabase» имитируем здесь; режим сети храним в кэше, потому что воркер
// может перезапуститься между страницами (и тогда состояние в памяти сбрасывается).
let __net = null; const __seen = [];
async function __mode() {
  if (__net) return __net;
  try { const c = await caches.open('test-net'); const r = await c.match('/mode'); __net = r ? await r.text() : 'online'; } catch (e) { __net = 'online'; }
  return __net;
}
const __rf = self.fetch.bind(self);
const __json = (o, status) => new Response(JSON.stringify(o), {status: status || 200, headers: {'content-type': 'application/json'}});
self.fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : (input && input.url) || '';
  if (url.includes('mkehzkobjxnjobkqeiwt.supabase.co')) {
    if ((await __mode()) !== 'online') throw new TypeError('Failed to fetch');
    const method = ((input && input.method) || (init && init.method) || 'GET').toUpperCase();
    const body = (init && init.body) || null;
    const u = new URL(url);
    __seen.push({method, path: u.pathname, url, body: body == null ? null : String(body)});
    if (u.pathname.indexOf('/rest/v1/') === 0) {
      const table = u.pathname.split('/rest/v1/')[1].split('/')[0];
      if (method === 'GET') {
        if (table === 'clinics') return __json([{id: 7, name: 'ТестКлиника', city: 'Омск', kind: 'hospital', manager: 'Абрамов', type: 'hospital', region: 'Омская', tags: [], next_contact: null, situation: null}]);
        return __json([]);
      }
      if (method === 'POST') {
        let row = {};
        try { row = JSON.parse(body || '{}'); } catch (e) {}
        return __json([Object.assign({id: 101}, row)], 201);
      }
      return new Response(null, {status: 204});
    }
    return __json([]);
  }
  return __rf(input, init);
};
self.addEventListener('message', (e) => {
  const d = e.data || {};
  if (d.type === 'net') {
    __net = d.mode;
    e.waitUntil(caches.open('test-net').then((c) => c.put('/mode', new Response(d.mode))).catch(() => {}));
  }
  if (d.type === 'net-info' && e.source) e.source.postMessage({type: 'net-info', net: __net, online: navigator.onLine});
  if (d.type === 'seen' && e.source) e.source.postMessage({type: 'seen', list: __seen});
  if (d.type === 'queue-list') {
    e.waitUntil(qAll().then((items) => e.source.postMessage({type: 'queue-list',
      items: items.map((i) => ({method: i.method, table: i.table, url: i.url, body: i.body}))})).catch((err) => e.source.postMessage({type: 'queue-list', error: String(err)})));
  }
});
importScripts('/sw-real.js');
`;

const types = {'.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.css': 'text/css; charset=utf-8'};

function startServer() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (p === '/sw.js') { res.writeHead(200, {'content-type': 'application/javascript'}); res.end(wrapper); return; }
      if (p === '/sw-real.js') { res.writeHead(200, {'content-type': 'application/javascript'}); res.end(swSource); return; }
      if (p === '/blank.html') { res.writeHead(200, {'content-type': 'text/html'}); res.end('<!doctype html><meta charset="utf-8"><title>t</title><body>ok'); return; }
      const file = join(root, p === '/' ? 'index.html' : p.replace(/^\/+/, ''));
      if (file.startsWith(root) && existsSync(file)) {
        const buf = readFileSync(file);
        res.writeHead(200, {'content-type': types[extname(file)] || 'application/octet-stream'});
        res.end(p === '/' || p === '/index.html' ? indexHtml : buf);
        return;
      }
      res.writeHead(404, {'content-type': 'text/plain'}); res.end('not found');
    });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}
const qinfo = (pg) => pg.evaluate(() => new Promise((res) => {
  const ch = new MessageChannel();
  navigator.serviceWorker.controller.postMessage({type: 'queue-info'}, [ch.port1]);
  ch.port2.onmessage = (e) => res(e.data.n);
}));
const netMode = (pg, mode) => pg.evaluate((m) => navigator.serviceWorker.controller.postMessage({type: 'net', mode: m}), mode);
const queueList = (pg) => pg.evaluate(() => new Promise((res) => {
  navigator.serviceWorker.addEventListener('message', function once(e) {
    if (e.data && e.data.type === 'queue-list') { navigator.serviceWorker.removeEventListener('message', once); res(e.data.items || []); }
  });
  navigator.serviceWorker.controller.postMessage({type: 'queue-list'});
}));
const seenList = (pg) => pg.evaluate(() => new Promise((res) => {
  navigator.serviceWorker.addEventListener('message', function once(e) {
    if (e.data && e.data.type === 'seen') { navigator.serviceWorker.removeEventListener('message', once); res(e.data.list); }
  });
  navigator.serviceWorker.controller.postMessage({type: 'seen'});
}));

async function openNoteFixture(ctx,base,errors) {
    await ctx.addInitScript(() => {
      try {
        if (location.origin.indexOf('127.0.0.1') === -1) return;
        localStorage.setItem('crm-offline-user', JSON.stringify({email: 'owner@crm.ru', role: 'admin', at: Date.now()}));
        localStorage.setItem('crm-role', 'admin');
      } catch (e) {}
    });
    const page = await ctx.newPage();

    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(base + '/blank.html');
    // регистрируем ИМЕННО тот URL, что и приложение (sw.js?v=offline-safe-24):
    // иначе его регистрация = обновление воркера, activate перезагружает вкладку и стирает открытую карточку
    await page.evaluate(async () => { await navigator.serviceWorker.register('/sw.js?v=offline-safe-24', {updateViaCache: 'none'}); await navigator.serviceWorker.ready; });
    await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, {timeout: 15000});
    await netMode(page, 'online');
    await page.goto(base + '/index.html');
    await page.waitForFunction(() => typeof CURRENT_EMAIL !== 'undefined' && CURRENT_EMAIL === 'owner@crm.ru' && typeof openClinicCardModal === 'function', null, {timeout: 20000});
    // ждём, пока приложение получило список клиник из «сети» (иначе карточка не найдёт id 7)
    await page.waitForFunction(() => typeof rcHas === 'function' && rcHas('t:clinics'), null, {timeout: 15000});
    // карточка клиники (её заметки попадают в кэш приложения, пока сеть жива)
    await page.evaluate(() => openClinicCardModal(7));
    await page.waitForSelector('#noteNew', {timeout: 8000});
    return page;
}

test('настоящее приложение: офлайн-заметка через интерфейс переживает закрытие и уходит сама', {timeout: 60000}, async () => {
  const srv = await startServer();
  const base = 'http://127.0.0.1:' + srv.address().port;
  const browser = await chromium.launch({executablePath: process.env.CHROME});
  try {
    const ctx = await browser.newContext();
    const errors = [];
    const page = await openNoteFixture(ctx,base,errors);
    // --- сеть пропала: сохранение через настоящий интерфейс ---
    await netMode(page, 'offline');
    await page.click('#noteNew');
    await page.waitForSelector('#neModalTa', {timeout: 4000});
    await page.fill('#neModalTa', 'офлайн-заметка из приложения');
    await page.click('#neModalSave');
    await page.waitForFunction(() => document.getElementById('modal').classList.contains('hidden'), null, {timeout: 6000});
    const noteIn = (list) => list.find((x) => x.method === 'POST' && x.table === 'notes' && /офлайн-заметка из приложения/.test(String(x.body || '')));
    const q1 = await queueList(page);
    assert.ok(noteIn(q1), 'сохранение офлайн должно встать в очередь: ' + JSON.stringify(q1.map(x => x.method + ' ' + x.table)));
    assert.match(String(noteIn(q1).body), /"clinic_id":7/);
    // --- страницу закрыли и открыли заново ---
    await page.close();
    const page2 = await ctx.newPage();
    page2.on('pageerror', (e) => errors.push(e.message));
    await page2.goto(base + '/index.html');
    await page2.waitForFunction(() => typeof CURRENT_EMAIL !== 'undefined' && CURRENT_EMAIL === 'owner@crm.ru', null, {timeout: 20000});
    const q2 = await queueList(page2);
    assert.ok(noteIn(q2), 'очередь жива после закрытия и открытия страницы');
    // --- связь вернулась: приложение само отправляет очередь по событию online ---
    await netMode(page2, 'online');
    await page2.evaluate(() => window.dispatchEvent(new Event('online')));
    await page2.waitForFunction(() => true, null, {timeout: 100}); // дать обработчику start
    let left = await queueList(page2);
    for (let i = 0; i < 40 && noteIn(left); i++) { await page2.waitForTimeout(250); left = await queueList(page2); }
    assert.ok(!noteIn(left), 'заметка должна уйти из очереди сама, без ручного flush');
    const seen = await seenList(page2);
    const post = seen.find((x) => x.method === 'POST' && /\/rest\/v1\/notes/.test(x.path));
    assert.ok(post, 'приложение должно само отправить POST notes: ' + JSON.stringify(seen.map(x => x.method + ' ' + x.path)));
    assert.match(String(post.body), /офлайн-заметка из приложения/);
    assert.match(String(post.body), /"clinic_id":7/);
    assert.deepEqual(errors, []);   // страница не падала ни на одном шаге
    await ctx.close();
  } finally { await browser.close(); srv.close(); }
});

test('Обновление приложения сохраняет введённый текст в открытой заметке', {timeout:60000}, async()=>{
  const srv = await startServer();
  const base = 'http://127.0.0.1:' + srv.address().port;
  let browser;
  try {
    browser = await chromium.launch({executablePath:process.env.CHROME});
    const ctx = await browser.newContext();
    const errors = [];
    const page = await openNoteFixture(ctx,base,errors);
    await page.click('#noteNew');
    await page.fill('#neModalTa','Черновик встречи');
    await page.waitForFunction(async()=>!!await (await caches.open('crm-flags')).match('/busy'),null,{timeout:4000});
    const second = await ctx.newPage();
    await second.goto(base+'/blank.html');
    await second.evaluate(async()=>{ await navigator.serviceWorker.register('/sw.js?upgrade=1',{updateViaCache:'none'}); });
    await second.waitForFunction(()=>navigator.serviceWorker.controller?.scriptURL.includes('upgrade=1'),null,{timeout:10000});
    await page.waitForFunction(()=>document.querySelector('#swUpd') || sessionStorage.getItem('crm-sw-reloaded'),null,{timeout:6000});
    assert.equal(await page.evaluate(()=>sessionStorage.getItem('crm-sw-reloaded')),null);
    assert.ok(await page.locator('#neModalTa').isVisible());
    assert.equal(await page.locator('#neModalTa').inputValue(),'Черновик встречи');
    assert.deepEqual(errors,[]);
  } finally { srv.close(); await browser?.close(); }
});

test('Долгий ввод (>5 минут): отметка формы продлевается, обновление не перезагружает вкладку', {timeout:60000}, async()=>{
  const srv = await startServer();
  const base = 'http://127.0.0.1:' + srv.address().port;
  let browser;
  try {
    browser = await chromium.launch({executablePath:process.env.CHROME});
    const ctx = await browser.newContext();
    const errors = [];
    const page = await openNoteFixture(ctx,base,errors);
    await page.click('#noteNew');
    await page.fill('#neModalTa','Длинный черновик');
    // «время прошло»: отметка формы старше 5 минут
    await page.evaluate(async()=>{ const c=await caches.open('crm-flags'); await c.put('/busy', new Response(String(Date.now() - 6*60*1000))); });
    // продолжаем печатать — ввод должен продлить отметку
    await page.type('#neModalTa','!');
    await page.waitForTimeout(300);
    const busy = await page.evaluate(async()=>{ const c=await caches.open('crm-flags'); const r=await c.match('/busy'); return Number(await r.text()); });
    assert.ok(Date.now() - busy < 60*1000, 'отметка формы должна обновиться при вводе');
    const second = await ctx.newPage();
    await second.goto(base+'/blank.html');
    await second.evaluate(async()=>{ await navigator.serviceWorker.register('/sw.js?upgrade=2',{updateViaCache:'none'}); });
    await second.waitForFunction(()=>navigator.serviceWorker.controller?.scriptURL.includes('upgrade=2'),null,{timeout:10000});
    await page.waitForFunction(()=>document.querySelector('#swUpd') || sessionStorage.getItem('crm-sw-reloaded'),null,{timeout:6000});
    assert.equal(await page.evaluate(()=>sessionStorage.getItem('crm-sw-reloaded')),null);
    assert.equal(await page.locator('#neModalTa').inputValue(),'Длинный черновик!');
    assert.deepEqual(errors,[]);
  } finally { srv.close(); await browser?.close(); }
});

test('Две вкладки: закрытие карточки клиники во второй вкладке не снимает защиту черновика в первой', {timeout:90000}, async()=>{
  const srv = await startServer();
  const base = 'http://127.0.0.1:' + srv.address().port;
  let browser;
  try {
    browser = await chromium.launch({executablePath: process.env.CHROME});
    const ctx = await browser.newContext();
    const errors = [];
    const page = await openNoteFixture(ctx, base, errors);
    // первая вкладка: начали писать заметку — отметка формы своя у вкладки
    await page.click('#noteNew');
    await page.fill('#neModalTa','Черновик в первой вкладке');
    const keysOf = (pg) => pg.evaluate(async()=>{const c=await caches.open('crm-flags'); return (await c.keys()).map(r=>new URL(r.url).pathname);});
    const before = await keysOf(page);
    assert.ok(before.some(k => k.indexOf('/busy-') === 0), 'у вкладки должна быть своя отметка формы: ' + JSON.stringify(before));
    // вторая вкладка того же браузера: открыли и закрыли карточку клиники
    const tab2 = await ctx.newPage();
    tab2.on('pageerror', (e) => errors.push(e.message));
    await tab2.goto(base + '/index.html');
    await tab2.waitForFunction(() => typeof CURRENT_EMAIL !== 'undefined' && CURRENT_EMAIL === 'owner@crm.ru', null, {timeout: 20000});
    await tab2.waitForFunction(() => typeof rcHas === 'function' && rcHas('t:clinics'), null, {timeout: 15000});
    await tab2.evaluate(() => openClinicCardModal(7));
    await tab2.waitForSelector('#noteNew', {timeout: 8000});
    await tab2.evaluate(() => closeModal());
    await tab2.waitForTimeout(300);
    // отметка первой вкладки должна остаться (и быть свежей)
    const after = await keysOf(page);
    assert.ok(after.some(k => k.indexOf('/busy-') === 0), 'закрытие формы во второй вкладке не должно снимать отметку первой: ' + JSON.stringify(after));
    const fresh = await page.evaluate(async()=>{const c=await caches.open('crm-flags'); const ks=(await c.keys()).map(r=>new URL(r.url).pathname).filter(k=>k.indexOf('/busy-')===0); let ok=false; for(const k of ks){const r=await c.match(k); const t=Number(await r.text()); if (Date.now()-t < 5*60*1000) ok=true;} return ok;});
    assert.equal(fresh, true, 'отметка первой вкладки должна быть свежей');
    await tab2.close();
  } finally { srv.close(); await browser?.close(); }
});

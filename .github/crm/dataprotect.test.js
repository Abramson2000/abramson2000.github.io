// Этап 1 аудита: настоящий Service Worker + настоящий IndexedDB в Chromium.
// sw.js загружается в настоящий SW (importScripts), dbDo() не подменяется.
// Сеть Supabase имитирует обёртка fetch внутри SW: offline → TypeError, online → 204.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import http from 'node:http';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';

const root = fileURLToPath(new URL('../../', import.meta.url));
const swSource = readFileSync(join(root, 'sw.js'), 'utf8');
const wrapper = `
let __net = 'offline'; const __seen = [];
const __rf = self.fetch.bind(self);
self.fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : (input && input.url) || '';
  if (url.includes('mkehzkobjxnjobkqeiwt.supabase.co')) {
    if (__net !== 'online') throw new TypeError('Failed to fetch');
    const method = (init && init.method) || (input && input.method) || 'GET';
    __seen.push({method, url, body: (init && init.body) || null});
    return new Response(null, {status: 204});
  }
  return __rf(input, init);
};
self.addEventListener('message', (e) => {
  const d = e.data || {};
  if (d.type === 'net') __net = d.mode;
  if (d.type === 'seen' && e.source) e.source.postMessage({type: 'seen', list: __seen});
});
importScripts('/sw.js');
`;
const jwt = 'Bearer x.' + Buffer.from(JSON.stringify({sub: 'owner'})).toString('base64url') + '.x';

function startServer() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const p = new URL(req.url, 'http://x').pathname;
      if (p === '/sw.js') { res.writeHead(200, {'content-type': 'application/javascript'}); res.end(swSource); return; }
      if (p === '/sw-test.js') { res.writeHead(200, {'content-type': 'application/javascript'}); res.end(wrapper); return; }
      if (p === '/blank.html') { res.writeHead(200, {'content-type': 'text/html'}); res.end('<!doctype html><meta charset="utf-8"><title>t</title><body>ok'); return; }
      res.writeHead(200, {'content-type': 'text/plain'}); res.end('ok');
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

test('настоящий SW + IndexedDB: офлайн-правка переживает закрытие страницы и уходит при сети', {timeout: 30000}, async () => {
  const srv = await startServer();
  const base = 'http://127.0.0.1:' + srv.address().port;
  const browser = await chromium.launch({executablePath: process.env.CHROME});
  try {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.goto(base + '/blank.html');
    await page.evaluate(async () => { await navigator.serviceWorker.register('/sw-test.js'); await navigator.serviceWorker.ready; });
    await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, {timeout: 15000});
    await netMode(page, 'offline');
    // 1) сеть недоступна — правка уходит в настоящую очередь IndexedDB
    const st = await page.evaluate(async (t) => {
      const r = await fetch('https://mkehzkobjxnjobkqeiwt.supabase.co/rest/v1/clinics?select=*', {
        method: 'PATCH', headers: {'content-type': 'application/json', authorization: t},
        body: '{"name":"офлайн из браузера"}'});
      return r.status;
    }, jwt);
    assert.equal(st, 204);
    assert.equal(await qinfo(page), 1);
    // 2) страницу закрыли, открыли заново — запись жива (настоящий IndexedDB)
    await page.close();
    const page2 = await ctx.newPage();
    await page2.goto(base + '/blank.html');
    await page2.waitForFunction(() => !!navigator.serviceWorker.controller, null, {timeout: 15000});
    assert.equal(await qinfo(page2), 1);
    // 3) сеть вернулась — очередь уходит
    await netMode(page2, 'online');
    const res = await page2.evaluate((t) => new Promise((res) => {
      const ch = new MessageChannel();
      navigator.serviceWorker.controller.postMessage({type: 'flush', authorization: t}, [ch.port1]);
      ch.port2.onmessage = (e) => res(e.data);
      setTimeout(() => res({ok: 0, left: -1, timeout: true}), 8000);   // воркер молчит — тест не должен висеть
    }), jwt);
    assert.equal(res.timeout, undefined, 'воркер не ответил на flush за 8 с');
    assert.equal(res.ok, 1); assert.equal(res.left, 0);
    assert.equal(await qinfo(page2), 0);
    const seen = await page2.evaluate(() => new Promise((res) => {
      navigator.serviceWorker.addEventListener('message', (e) => { if (e.data && e.data.type === 'seen') res(e.data.list); });
      navigator.serviceWorker.controller.postMessage({type: 'seen'});
    }));
    assert.equal(seen.length, 1);
    assert.equal(seen[0].method, 'PATCH');
    assert.match(String(seen[0].body), /офлайн из браузера/);
    await ctx.close();
  } finally { await browser.close(); srv.close(); }
});

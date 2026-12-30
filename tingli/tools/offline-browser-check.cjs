/* Проверка офлайна Тингли в настоящем Chromium: precache всех 483 файлов, затем холодный старт без сети.
   Запуск: node tingli/tools/offline-browser-check.cjs (нужен локальный сервер на 8765 из корня репозитория). */
const path = require('node:path');
let chromium;
try { ({chromium} = require('playwright')); } catch (_) { ({chromium} = require(path.join(__dirname, '../../.github/crm/node_modules/playwright'))); }
(async () => {
  const browser = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});
  const context = await browser.newContext({serviceWorkers: 'allow'});
  // внешние запросы (аудио с GitHub) отдаём локально-заглушкой, остальное режем
  await context.route('**/*', async route => {
    const u = new URL(route.request().url());
    if (u.hostname === '127.0.0.1') return route.continue();
    if (u.hostname === 'raw.githubusercontent.com') return route.continue();  // настоящие файлы: проверяется SHA-1 содержимого
    return route.abort();
  });
  const page = await context.newPage();
  page.on('console', m => { if (m.type()==='error') console.log('PAGE ERR:', m.text().slice(0,200)); });
  await page.goto('http://127.0.0.1:8765/tingli/', {waitUntil: 'load'});
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.waitForFunction(() => !!navigator.serviceWorker.controller || navigator.serviceWorker.ready.then(r=>!!r.active));
  const st0 = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    return await new Promise(res => { const ch = new MessageChannel(); ch.port1.onmessage = e => { if (['status','error'].includes(e.data.type)) res(e.data); }; reg.active.postMessage({type:'status'}, [ch.port2]); });
  });
  console.log('до загрузки:', JSON.stringify({have:st0.have, total: st0.total, ready: st0.ready, missing: st0.missing && st0.missing.length}));
  const t0 = Date.now();
  const done = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    return await new Promise(res => { const ch = new MessageChannel(); ch.port1.onmessage = e => { if (e.data.type === 'done' || e.data.type === 'error') res(e.data); }; reg.active.postMessage({type:'precache'}, [ch.port2]); });
  });
  console.log('загрузка:', JSON.stringify({ok: done.ok, total: done.total, failed: done.failed && done.failed.length, sec: Math.round((Date.now()-t0)/1000)}), 'статус:', JSON.stringify({ready: done.status && done.status.ready, have: done.status && done.status.have}));
  // офлайн: новая страница, без сети
  await context.setOffline(true);
  const p2 = await context.newPage();
  await p2.goto('http://127.0.0.1:8765/tingli/?tab=lessons', {waitUntil: 'load'});
  const info = await p2.evaluate(async () => {
    const html = document.documentElement.outerHTML;
    const reg = await navigator.serviceWorker.ready;
    const st = await new Promise(res => { const ch = new MessageChannel(); ch.port1.onmessage = e => { if (['status','error','verify'].includes(e.data.type)) res(e.data); }; reg.active.postMessage({type:'verify'}, [ch.port2]); });
    const media = await caches.open('tingli-media-v1'); const keys = await media.keys();
    const audioHit = await media.match('https://raw.githubusercontent.com/Abramson2000/tingli-media/main/audio/1-4.mp3');
    const imgHit = await media.match('./img/yin-12.jpg');
    return {ver: /const APP_VER = '([^']+)'/.exec(html) && /const APP_VER = '([^']+)'/.exec(html)[1], mediaKeys: keys.length, audioHit: !!audioHit, imgHit: !!imgHit, verify: {have:st.have,total:st.total,ready:st.ready,outdated:st.outdated}};
  });
  console.log('офлайн-холодный старт:', JSON.stringify(info));
  const unit = await p2.evaluate(async () => { try { return await unitDlState(335); } catch (e) { return 'ERR ' + e.message; } });
  console.log('unitDlState(335):', JSON.stringify(unit));
  await browser.close();
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });

const path = require('node:path');
let chromium;
try { ({chromium} = require('playwright')); } catch (_) { ({chromium} = require(path.join(__dirname, '../../.github/crm/node_modules/playwright'))); }
(async () => {
  const profile=require('node:fs').mkdtempSync(path.join(require('node:os').tmpdir(),'tingli-check-')); const launch=()=>chromium.launchPersistentContext(profile,{executablePath:process.env.CHROME,serviceWorkers:'allow',headless:true,args:['--autoplay-policy=no-user-gesture-required']});
  const start=async()=>{const p=require('child_process').spawn('python',['-m','http.server','8777','--bind','127.0.0.1'],{stdio:'ignore'});for(let i=0;i<50;i++){try{await fetch('http://127.0.0.1:8777/tingli/');return p}catch{await new Promise(r=>setTimeout(r,100))}}throw Error('server unavailable')};
  let server=await start();
  const stop=async()=>{const exit=require('events').once(server,'exit');server.kill();await exit;};
  let context=await launch();
  // внешние запросы (аудио с GitHub) отдаём из локальных копий, остальное режем
  await context.route('**/*', async route => {
    const u = new URL(route.request().url());
    if (u.hostname === '127.0.0.1') return route.continue();
    if (u.hostname === 'raw.githubusercontent.com') return route.fulfill({path:path.resolve('tingli/remote',path.basename(u.pathname)),contentType:'audio/mpeg',headers:{'Access-Control-Allow-Origin':'*'}});  // настоящие файлы: проверяется SHA-1 содержимого
    return route.abort();
  });
  const page = await context.newPage();
  page.on('console', m => { if (m.type()==='error') console.log('PAGE ERR:', m.text().slice(0,200)); });
  await page.goto('http://127.0.0.1:8777/tingli/', {waitUntil: 'load'});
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
  await context.close();
  await stop(); context=await launch();
  await context.setOffline(true);
  const p2 = await context.newPage();
  await p2.goto('http://127.0.0.1:8777/tingli/?tab=lessons', {waitUntil: 'load'});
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
  const out=await p2.evaluate(async()=>{
    let result=[];
    for (const name of ['1-4.mp3','hsk23/hsk23-01_U01_Text.mp3','219-text.mp3']) {
      const url=await getAudioUrl(name), a=new Audio(url);
      await a.play();await new Promise(r=>setTimeout(r,1100));a.pause();
      result.push([name,a.duration,a.currentTime,a.error?.message]);
    }
    const c=await caches.open('tingli-media-v1'),key='./img/yin-12.jpg',r=await c.match(key),buf=new Uint8Array(await r.arrayBuffer());
    buf.fill(0);
    await c.put(key,new Response(buf,{headers:r.headers}));
    const st=await TingliOffline.message({type:'verify'});
    const img=new Image();img.src=key;
    let decoded=true;try{await img.decode()}catch{decoded=false}
    return {online:navigator.onLine,result,decoded,ready:st.ready,have:st.have};
  });
  console.log(out);
  server=await start(); await context.setOffline(false);
  const repaired=await p2.evaluate(async()=>{
    await TingliOffline.message({type:'precache'});
    const s=await TingliOffline.message({type:'verify'});
    return [s.ready,s.have,s.total];
  });
  await stop();await context.setOffline(true);
  await p2.evaluate(async()=>{const img=new Image();img.src='./img/yin-12.jpg?repair=1';await img.decode()});
  console.log('repaired and decoded offline',repaired);
  require('node:assert/strict').deepEqual(repaired,[true,484,484]);
  await context.close();
  require('node:fs').rmSync(profile,{recursive:true,force:true});
  const assert=require('node:assert/strict');
  assert.equal(info.verify.ready,true);
  assert.equal(out.online,false);
  assert.ok(out.result.every(a=>a[2]>0&&!a[3]));
  assert.equal(out.ready,false,'verify should reject a damaged cached image');
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });

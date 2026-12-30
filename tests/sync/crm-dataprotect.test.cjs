// Этап 1 (аудит CI «Базы»): защита данных — сценарии сохранения и очереди.
// Проверяем реальный код service worker (sw.js) в vm с общим хранилищем между
// «перезагрузками» приложения: очередь IndexedDB, метаданные idmap, кэши.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const root=__dirname+'/../..',html=fs.readFileSync(root+'/index.html','utf8'),source=fs.readFileSync(root+'/sw.js','utf8');
const release=html.match(/\bconst\s+APP_VER\s*=\s*['"](\d+\.\d+\.\d+)['"]/)[1];
const base='https://crmuro.ru/',host='https://mkehzkobjxnjobkqeiwt.supabase.co';
const api=host+'/rest/v1/clinics?select=*', sales=host+'/rest/v1/sales_monthly?select=*';
const jwt=(sub,iat=1)=>'Bearer x.'+Buffer.from(JSON.stringify({sub,iat})).toString('base64url')+'.x';
const edit=(qid=1,body='{"name":"edited offline"}')=>({qid,table:'clinics',method:'PATCH',url:api+'&id=eq.1',body,headers:{authorization:jwt('owner'),'content-type':'application/json'}});

function store(){return {queue:[],qid:0,meta:new Map(),caches:new Map()};}
function makeWorker(sh,opt={}){
  const calls=[]; let network=opt.network||(async()=>new Response('[]',{status:200})); let online=true,skipped=false;
  const events={};
  const key=x=>new URL(typeof x==='string'?x:x.url,base).href;
  function cache(n){if(!sh.caches.has(n)){const rows=new Map();sh.caches.set(n,{rows,match:async k=>{const v=rows.get(key(k));return v?v.clone():undefined;},put:async(k,r)=>{rows.set(key(k),r.clone());},keys:async()=>[...rows.keys()].map(k=>new Request(k))});}return sh.caches.get(n);}
  class BrowserRequest extends Request{constructor(input,o){super(typeof input==='string'?new URL(input,base).href:input,o);}}
  const ctx={URL,Request:BrowserRequest,Response,Headers,AbortController,atob,setTimeout:(f,ms)=>setTimeout(f,Math.min(ms,25)),clearTimeout,
    navigator:{get onLine(){return online;}},
    fetch:async(u,o={})=>{const uu=key(u);const meth=(o&&o.method)||(u&&u.method)||'GET';let body=(o&&o.body);if(body==null&&u&&typeof u!=='string'&&meth!=='GET'&&meth!=='HEAD'){try{body=await u.clone().text();}catch(e){}}const oo=Object.assign({},o,{method:meth,body});calls.push({url:uu,options:oo});return network(uu,oo);},
    self:{location:{origin:'https://crmuro.ru'},addEventListener:(t,f)=>{events[t]=f;},skipWaiting:async()=>{skipped=true;},
      clients:{claim:async()=>{},matchAll:async()=>[],navigate:async()=>{}}},
    caches:{open:async n=>cache(n),keys:async()=>[...sh.caches.keys()],match:async k=>{for(const c of sh.caches.values()){const hit=await c.match(k);if(hit)return hit;}return undefined;}}};
  vm.createContext(ctx);vm.runInContext(source,ctx);
  ctx.dbDo=async(storeName,mode,fn)=>{
    if(storeName==='queue'){
      const q=sh.queue;
      const out=fn({getAll:()=>({result:q.map(x=>({...x}))}),get:()=>({result:null}),count:()=>({result:q.length}),
        delete:id=>{const i=q.findIndex(x=>x.qid===id);if(i>=0)q.splice(i,1);return{};},
        add:item=>{sh.qid=(sh.qid||0)+1;q.push({...item,qid:sh.qid});return{};},
        put:()=>({}),clear:()=>{q.length=0;return{};}});
      return out&&out.result!==undefined?out.result:out;
    }
    const m=sh.meta;
    const out=fn({get:k=>({result:m.get(k)}),put:o=>{m.set(o.k,o.v);return{};},delete:k=>{m.delete(k);return{};},
      getAll:()=>({result:[...m.keys()].map(k=>({k,v:m.get(k)}))}),count:()=>({result:m.size}),clear:()=>{m.clear();return{};}});
    return out&&out.result!==undefined?out.result:out;
  };
  return {ctx,calls,events,skipped:()=>skipped,offline:()=>{online=false;},online:()=>{online=true;},network:f=>{network=f;},
    async install(){let p;events.install({waitUntil:x=>{p=x;}});await p;},async activate(){let p;events.activate({waitUntil:x=>{p=x;}});await p;}};
}
// ответ-заглушка сервера: помнит последний PATCH body для таблицы
function fakeServer(){const st={last:{},requests:[]};st.network=async(url,opt={})=>{st.requests.push({url,method:(opt&&opt.method)||'GET',body:opt&&opt.body});if(url.includes('sales_monthly'))return new Response(JSON.stringify([{clinic_id:7,month:'2026-01',sum:1000}]),{status:200});if((opt&&opt.method)==='PATCH'){st.last[url.split('/rest/v1/')[1].split('?')[0]]=opt.body;return new Response(null,{status:204});}return new Response('[]',{status:200});};return st;}

test('потеря связи во время сохранения: правка остаётся в очереди и уходит позже',async()=>{
  const sh=store(),w=makeWorker(sh);
  w.network(async()=>{throw Object.assign(new Error('ECONNRESET'),{code:'ECONNRESET'});});
  const req=new Request(api,{method:'PATCH',headers:{'content-type':'application/json',authorization:jwt('owner')},body:'{"name":"после обрыва"}'});
  const r=await w.ctx.handleRest(req);
  assert.equal(r.status,204);
  assert.equal(sh.queue.length,1);
  assert.equal(sh.queue[0].body,'{"name":"после обрыва"}');
});

test('ошибка 500 от сервера не теряет правку: она в очереди',async()=>{
  const sh=store(),w=makeWorker(sh);
  w.network(async()=>new Response('{}',{status:500}));
  await w.ctx.handleRest(new Request(api,{method:'POST',headers:{'content-type':'application/json',authorization:jwt('owner')},body:'{"name":"x"}'}));
  assert.equal(sh.queue.length,1);assert.equal(sh.queue[0].body,'{"name":"x"}');
});

test('закрытие приложения до синхронизации: очередь переживает перезапуск воркера',async()=>{
  const sh=store(),w1=makeWorker(sh);
  w1.offline();w1.network(async()=>{throw new Error('offline');});
  await w1.ctx.handleRest(new Request(api,{method:'PATCH',headers:{'content-type':'application/json',authorization:jwt('owner')},body:'{"name":"из старой сессии"}'}));
  assert.equal(sh.queue.length,1);
  // приложение закрыли и открыли заново: новый воркер над тем же хранилищем
  const srv=fakeServer(),w2=makeWorker(sh,{network:srv.network});
  const res=await w2.ctx.flushQueue(jwt('owner'));
  assert.equal(res.ok,1);assert.equal(res.left,0);
  assert.equal(srv.last['clinics'],'{"name":"из старой сессии"}');
});

test('перезагрузка устройства с неотправленными правками: количество и тело сохраняются',async()=>{
  const sh=store(),w1=makeWorker(sh);w1.offline();w1.network(async()=>{throw new Error('offline');});
  for(const b of ['{"name":"a"}','{"name":"b"}']) await w1.ctx.handleRest(new Request(api,{method:'PATCH',headers:{'content-type':'application/json',authorization:jwt('owner')},body:b}));
  const w2=makeWorker(sh,{network:fakeServer().network});
  const res=await w2.ctx.flushQueue(jwt('owner'));
  assert.equal(res.ok,2);assert.equal(res.left,0);assert.deepEqual(w2.calls.filter(c=>c.options.method==='PATCH').map(c=>c.options.body),['{"name":"a"}','{"name":"b"}']);
});

test('офлайн POST с временным id: последующий PATCH по временному id уходит с настоящим',async()=>{
  const sh=store(),srv=fakeServer(),w=makeWorker(sh);
  w.offline();w.network(async()=>{throw new Error('offline');});
  const prefer={'content-type':'application/json',authorization:jwt('owner'),prefer:'return=representation'};
  const r1=await w.ctx.handleRest(new Request(host+'/rest/v1/notes',{method:'POST',headers:prefer,body:'{"clinic_id":7,"text":"моя заметка"}'}));
  assert.equal(r1.status,201); const j1=await r1.json(); const tmp=(Array.isArray(j1)?j1[0]:j1).id; assert.ok(tmp<0);
  await w.ctx.handleRest(new Request(host+'/rest/v1/notes?id=eq.'+tmp,{method:'PATCH',headers:prefer,body:'{"text":"исправленная"}'}));
  assert.equal(sh.queue.length,2);
  // сеть вернулась: сервер отвечает на POST созданной строкой
  let posted=false;
  w.network(async(url,o={})=>{if(o.method==='POST'){posted=true;return new Response(JSON.stringify([{id:999}]),{status:201});}return new Response(null,{status:204});});
  w.online();
  const res=await w.ctx.flushQueue(jwt('owner'));
  assert.equal(res.ok,2);assert.equal(res.left,0);assert.equal(posted,true);
  const patch=w.calls.find(c=>c.options.method==='PATCH');
  assert.match(patch.url,/notes\?id=eq\.999$/,'PATCH должен использовать назначенный сервером id');
});

test('обновление версии приложения с неотправленными правками: активация не чистит очередь и старые кэши',async()=>{
  const sh=store(),w1=makeWorker(sh);w1.offline();w1.network(async()=>{throw new Error('offline');});
  await w1.ctx.handleRest(new Request(api,{method:'PATCH',headers:{'content-type':'application/json',authorization:jwt('owner')},body:'{"name":"до обновления"}'}));
  // был старый кэш прошлой версии
  await sh.caches.set('crm-app-old',{rows:new Map(),match:async()=>undefined,put:async()=>{}});
  const srv=fakeServer();
  const net=async(url,o={})=>{if(url.includes('/rest/v1/clinics'))throw new Error('offline');return srv.network(url,o);};
  const w2=makeWorker(sh,{network:net});
  await w2.install();await w2.activate();
  assert.equal(sh.queue.length,1,'очередь должна пережить обновление воркера');
  assert.ok(sh.caches.has('crm-app-old'),'старый кэш не удаляем — офлайн-резерв');
  w2.network(srv.network);
  const res=await w2.ctx.flushQueue(jwt('owner'));
  assert.equal(res.ok,1);assert.equal(res.left,0);
});

test('истечение сессии в офлайне: очередь ждёт входа и не уходит с просроченным/чужим токеном',async()=>{
  const sh=store(),w=makeWorker(sh);w.offline();w.network(async()=>{throw new Error('offline');});
  await w.ctx.handleRest(new Request(api,{method:'PATCH',headers:{'content-type':'application/json',authorization:jwt('owner',1)},body:'{"name":"офлайн"}'}));
  // сеть вернулась, но сессия истекла → 401
  const net=async(url,o={})=>{if(o.method==='PATCH')return new Response('{}',{status:401});return new Response('[]',{status:200});};
  w.network(net);w.online();
  const r1=await w.ctx.flushQueue(jwt('owner',1));
  assert.equal(r1.blocked,401);assert.equal(sh.queue.length,1);
  // повторный вход под другим пользователем не должен отправлять чужую правку
  const r2=await w.ctx.flushQueue(jwt('another',2));
  assert.equal(sh.queue.length,1);
  // вход восстановлен — уходит
  let sent=0;w.network(async(url,o={})=>{if(o.method==='PATCH'){sent++;return new Response(null,{status:204});}return new Response('[]',{status:200});});
  const r3=await w.ctx.flushQueue(jwt('owner',9));
  assert.equal(r3.ok,1);assert.equal(sent,1);assert.equal(sh.queue.length,0);
});

test('два устройства (iPhone и Mac): правки обоих уходят в базу',async()=>{
  const shA=store(),shB=store();
  const srv=fakeServer();
  const A=makeWorker(shA),B=makeWorker(shB,{network:srv.network});
  A.offline();A.network(async()=>{throw new Error('offline');});
  // iPhone в офлайне
  await A.ctx.handleRest(new Request(api,{method:'PATCH',headers:{'content-type':'application/json',authorization:jwt('owner')},body:'{"name":"с iPhone"}'}));
  // Mac онлайн — его правка сразу в базе
  await B.ctx.handleRest(new Request(api,{method:'PATCH',headers:{'content-type':'application/json',authorization:jwt('owner')},body:'{"name":"с Mac"}'}));
  assert.equal(srv.last['clinics'],'{"name":"с Mac"}');
  // iPhone вернулся в сеть — его правка тоже уходит
  const net=srv.network;A.network(net);A.online();
  const r=await A.ctx.flushQueue(jwt('owner'));
  assert.equal(r.ok,1);assert.equal(shA.queue.length,0);
  assert.equal(srv.last['clinics'],'{"name":"с iPhone"}');
});

test('одна клиника, два менеджера: сейчас побеждает последняя отправленная правка (риск конфликтов не решён)',async()=>{
  const srv=fakeServer(),A=makeWorker(store(),{network:srv.network}),B=makeWorker(store(),{network:srv.network});
  await A.ctx.handleRest(new Request(api,{method:'PATCH',headers:{'content-type':'application/json',authorization:jwt('mgr1')},body:'{"manager":"Осечкина"}'}));
  await B.ctx.handleRest(new Request(api,{method:'PATCH',headers:{'content-type':'application/json',authorization:jwt('mgr2')},body:'{"manager":"Скокова"}'}));
  assert.equal(srv.last['clinics'],'{"manager":"Скокова"}');
});

test('финансовая история: правка клиники не портит кэш sales_monthly',async()=>{
  const sh=store(),srv=fakeServer(),w=makeWorker(sh,{network:srv.network});
  // прогрели кэш финансов
  const r0=await w.ctx.handleRest(new Request(sales,{method:'GET',headers:{authorization:jwt('owner')}}));
  assert.deepEqual((await r0.json())[0].sum,1000);
  // офлайн-правка карточки клиники
  w.offline();w.network(async()=>{throw new Error('offline');});
  await w.ctx.handleRest(new Request(api,{method:'PATCH',headers:{'content-type':'application/json',authorization:jwt('owner')},body:'{"name":"новое имя"}'}));
  // без сети финансы читаются из кэша без изменений
  const r1=await w.ctx.handleRest(new Request(sales,{method:'GET',headers:{authorization:jwt('owner')}}));
  assert.equal(r1.headers.get('x-crm-offline'),'1');
  assert.deepEqual(await r1.json(),[{clinic_id:7,month:'2026-01',sum:1000}]);
});

test('частичная отправка очереди: уже отправленное не дублируется, остаток сохраняется',async()=>{
  const sh=store(),w=makeWorker(sh);w.offline();w.network(async()=>{throw new Error('offline');});
  for(const b of ['{"name":"1"}','{"name":"2"}']) await w.ctx.handleRest(new Request(api,{method:'PATCH',headers:{'content-type':'application/json',authorization:jwt('owner')},body:b}));
  assert.equal(sh.queue.length,2);
  // первая правка ушла, вторая оборвалась
  let n=0;
  w.network(async(url,o={})=>{if(o.method==='PATCH'){if(++n===1)return new Response(null,{status:204});throw new Error('reset');}return new Response('[]',{status:200});});
  w.online();
  const r1=await w.ctx.flushQueue(jwt('owner'));
  assert.equal(r1.ok,1);assert.equal(sh.queue.length,1);assert.equal(sh.queue[0].body,'{"name":"2"}');
  // повтор: уходит только остаток
  w.network(async(url,o={})=>o.method==='PATCH'?new Response(null,{status:204}):new Response('[]',{status:200}));
  const r2=await w.ctx.flushQueue(jwt('owner'));
  assert.equal(r2.ok,1);assert.equal(sh.queue.length,0);
});

// ---- S1: исторические дефекты кэша и обновления воркера ----
test('D-038 (4.68.0): новая версия воркера перезагружает открытые вкладки на свежий код', async () => {
  const sh = store(), w = makeWorker(sh);
  const nav = [];
  w.ctx.self.clients = {claim: async () => {}, matchAll: async () => [{url: base + 'index.html', postMessage() {}, navigate: async (u) => nav.push(u)}]};
  await w.activate();
  assert.deepEqual(nav, [base + 'index.html'], 'активация должна перезагрузить вкладку с приложением');
});

test('D-039 (4.72.0): пока открыта форма, активация нового воркера не перезагружает вкладку', async () => {
  const sh = store(), w = makeWorker(sh);
  const fl = await w.ctx.caches.open('crm-flags');
  await fl.put('/busy', new Response(String(Date.now())));
  const nav = [];
  w.ctx.self.clients = {claim: async () => {}, matchAll: async () => [{url: base + 'index.html', postMessage() {}, navigate: async (u) => nav.push(u)}]};
  await w.activate();
  assert.deepEqual(nav, [], 'при открытой форме вкладку перезагружать нельзя — ввод потеряется');
  // старая отметка (больше 5 минут) вкладку уже не держит
  const w2 = makeWorker(sh);
  const nav2 = [];
  w2.ctx.self.clients = {claim: async () => {}, matchAll: async () => [{url: base + 'index.html', postMessage() {}, navigate: async (u) => nav2.push(u)}]};
  const fl2 = await w2.ctx.caches.open('crm-flags');
  await fl2.put('/busy', new Response(String(Date.now() - 6 * 60 * 1000)));
  await w2.activate();
  assert.deepEqual(nav2, [base + 'index.html'], 'просроченная отметка формы не должна блокировать перезагрузку');
});

test('6.29.2: отметка формы живёт на вкладку — свежая чужая держит перезагрузку', async () => {
  const sh = store(), w = makeWorker(sh);
  const fl = await w.ctx.caches.open('crm-flags');
  await fl.put('/busy', new Response(String(Date.now() - 6 * 60 * 1000)));  // общая — просрочена
  await fl.put('/busy-tab1', new Response(String(Date.now())));            // первая вкладка ещё пишет
  const nav = [];
  w.ctx.self.clients = {claim: async () => {}, matchAll: async () => [{url: base + 'index.html', postMessage() {}, navigate: async (u) => nav.push(u)}]};
  await w.activate();
  assert.deepEqual(nav, [], 'свежая отметка вкладки блокирует перезагрузку');
});

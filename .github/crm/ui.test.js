import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';

let browser;
before(async () => { browser = await chromium.launch({executablePath:process.env.CHROME}); });
after(async () => { await browser?.close(); });

const current = new URL('../../index.html', import.meta.url);
function scenario(id, name, exercise, width=390) {
  if (process.env.REPLAY && !process.env.REPLAY.split(',').includes(String(id))) return;
  test(name, {timeout:15000}, async t => {
    const page = await browser.newPage({timezoneId:id===93?'UTC':'Europe/Moscow',viewport:{width,height:844},serviceWorkers:'block'});
    t.after(()=>page.close());
    const errors=[];
    page.on('pageerror', e=>errors.push(e.message));
    const file = process.env.HISTORY ? process.env.HISTORY+'/'+id+process.env.SIDE+'.html' : current;
    const html = readFileSync(file,'utf8');
    // Keep actual markup, CSS and event listeners. Replace only startup and network I/O.
    assert.match(html,/^init\(\);/m);
    await page.route('**/*', route=>route.request().isNavigationRequest()
      ? route.fulfill({contentType:'text/html',body:html.replace(/^init\(\);/m,'')})
      : route.abort());
    await page.addInitScript(()=>{
      window.mockDb={auth:{onAuthStateChange(){}},from(t){if(window.__dbOverride)return window.__dbOverride(t);throw Error('Unexpected database access')}};
      window.supabase={createClient:()=>window.mockDb};
    });
    await page.goto('https://crm.invalid/');assert.deepEqual(errors,[]);
    await page.evaluate(`
      CURRENT_ROLE='admin';
      document.body.classList.remove('logged-out');
      window.c={id:7,name:'ТестЛПУ',city:'Омск',kind:'hospital',manager:'Абрамов',tags:['Клей','ЦНС'],nextContact:'2020-03-05'};
      window.v={noteId:42,clinic_id:7,date:'2031-03-04',city:'Томск',title:'Презентация',participants:['Абрамов']};
      window.rows=[c]; window.plans=[v]; window.ideas=[];
      listAllClinics=listClinics=async()=>rows;
      window.readClinic=getClinic;getClinic=async id=>rows.find(x=>x.id===Number(id));
      listPeople=allPeopleList=async()=>[];
      loadVisitMeta=async()=>({});
      loadVisitPlans=async()=>plans;
      loadVisitIdeas=async()=>ideas;
      if(typeof VISITS_UI!=='undefined') Object.assign(VISITS_UI,{mode:'list',month:'2031-03',gran:'month'});
      state.view='visits';
    `);
    const run=body=>page.evaluate('(async()=>{'+body+'})()');
    await exercise(run,page);
    assert.deepEqual(errors,[]);
  });
}
scenario(22,'Note writers see the feed without getting private sales',async run=>{
  assert.deepEqual(await run(`
    CURRENT_ROLE='manager'; window.CURRENT_MANAGER='Другой';
    const feed=edit=>{const el=document.createElement('div'); el.innerHTML=notesBlock(c,edit);return !!el.querySelector('#notesList')};
    return [feed(true),canSeePrivate(c),feed(false)]`),[true,false,false]);
});
const cardSetup=`
  linkedPairInfo=async()=>null;
  listMonthly=peopleByClinic=async()=>[];
  hydrateCard=()=>{};
  state.view='myday';`;
scenario(1,'Clinic name appears once in dialog',async run=>{
  assert.equal(await run(cardSetup+`
    await openClinicCardModal(7);
    return document.querySelector('#modal').textContent.split(c.name).length-1`),1);
});
scenario(2,'Visit opens the correct clinic from My Day',async(run,page)=>{
  await run(cardSetup+`await openVisitCard(v);document.querySelector('#vcClinic').click();`);
  await page.waitForFunction(()=>document.querySelector('#modalTitle').textContent==='ТестЛПУ' &&
    document.querySelector('#modal').getClientRects().length,null,{timeout:1500});
});
scenario(9,'Product list includes references once and excludes linked copies',async run=>{
  assert.deepEqual(await run(`
    rows.push({...c,id:8,kind:'ref_priv'},{...c,id:9,kind:'ref_gos',linkedClinicId:7});
    await renderCns();
    return [...document.querySelectorAll('#view .list-row')].map(e=>+e.dataset.id).sort()`),[7,8]);
});
scenario(38,'Product counts include glue',async run=>{
  assert.equal(await run('await refreshCounts();return tabCounts.klei'),1);
});
scenario(39,'Product opens full detail panel',async run=>{
  assert.equal(await run("state.view='klei';await render();return document.body.classList.contains('detail-mode')"),true);
});
scenario(24,'Unclassified past contacts are missed calls, visits excluded',async run=>{
  assert.deepEqual(await run(`
    rows.push({...c,id:8,actionType:'visit'});
    await renderActionList('call','Звонки');
    return [...document.querySelectorAll('#view .nd-over')].map(e=>e.closest('[data-id]').dataset.id)`),['7']);
});
scenario(24,'Planned idea stays on calendar without a matching visit',async run=>{
  assert.equal(await run(`
    VISITS_UI.mode='cal';
    window.i={noteId:80,clinic_id:7,from:'2031-03-12',status:'planned',title:'Доклад'};
    if(typeof visitIdeasAllCache!=='undefined')visitIdeasAllCache=[i];
    await renderVisits();return !!document.querySelector('#view [data-idea="80"]')`),true);
});
scenario(37,'City already in trip title is not repeated',async run=>{
  assert.equal(await run(`
    VISITS_UI.mode='cal';v.clinic_id=null;v.title='Томск. Доклад';
    await renderVisits();return document.querySelector('.cal-bar').textContent.split('Томск').length-1`),1);
});
scenario(49,'Visit absorbs matching idea but leaves unrelated ideas',async run=>{
  assert.deepEqual(await run(`
    VISITS_UI.mode='cal';ideas=[{noteId:80,clinic_id:7,from:v.date},{noteId:81,clinic_id:7,from:'2031-03-12'}];
    await renderVisits();return [...document.querySelectorAll('.cal-bar[data-idea]')].map(e=>e.dataset.idea)`),['81']);
});
scenario(55,'Same trip merges clinics and keeps separate dates',async run=>{
  assert.equal(await run(`
    rows.push({...c,id:8,name:'Вторая'});plans.push({...v,noteId:43,clinic_id:8},{...v,noteId:44,date:'2031-03-20'});
    await renderVisits();return document.querySelectorAll('#view .card[data-visit]').length`),2);
});
scenario(72,'Invalid stored manager cannot hide scheduled visits',async run=>{
  assert.equal(await run("localStorage.setItem('visitsMgr','obsolete-filter');await renderVisits();return !!document.querySelector('#view [data-visit]')"),true);
});
scenario(64,'Participant shown once',async run=>{
    assert.equal((await run("await renderVisits();return document.querySelector('#view [data-visit]').textContent")).split('Абрамов').length-1,1);
  });
scenario(75,'New visit starts with an empty date',async run=>{
  assert.equal(await run(`
    clinicDoctors=async()=>[];visitPlanOf=()=>v;
    await openVisitModal({clinicId:7});return document.querySelector('#modal input[type=date]').value`),'');
});
scenario(79,'Plan reachable in mobile drawer',async run=>{
  assert.ok(await run(`return !!document.querySelector('.drawer [data-view="plan"]')`));
});
scenario(88,'Changing section clears selected card',async run=>{
  assert.deepEqual(await run(`
    renderVisits=renderPeople=async()=>{};await render();
    state.selId=7;document.body.classList.add('card-open');state.view='people';await render();
    return [state.selId,document.body.classList.contains('card-open')]`),[null,false]);
});
scenario(90,'Cached clinics preserve linked ID and deletion flag',async run=>{
  assert.deepEqual(await run(`
    rcSet('t:clinics',[{id:7,linked_clinic_id:8,marked_del:true}]);
    mergeClinicPrivate=async list=>list; const item=await readClinic(7);return [item.linkedClinicId,item.markedDel]`),[8,true]);
});
scenario(68,'Retry after load failure actually renders again',async run=>{
  assert.equal(await run('let calls=0;render=async()=>calls++;refreshCounts=async()=>{};await retryLoad();return calls'),1);
});
const mobilePlan=`
  state.view='plan';loadPlans=async()=>({7:100});
  loadMonthlyAll=async()=>({7:[{year:new Date().getFullYear(),month:1,sale:20}]});
  await renderPlan();`;
scenario(94,'Mobile plan renders with filters',async run=>{
  assert.ok(await run(mobilePlan+"return !!document.querySelector('#planFiltersBtn') && !!document.querySelector('.pl-card')"));
});
scenario(99,'Mobile plan explains calculation period',async run=>{
  assert.ok(await run(mobilePlan+"return document.querySelector('.plan-note')?.textContent.includes(new Date().getFullYear())"));
});
scenario(78,'Clicking plan card background opens its sales',async run=>{
  assert.equal(await run(mobilePlan+`
    let opened;openSalesPopup=async id=>{opened=id};document.querySelector('.pl-card').click();return opened`),7);
});
scenario(60,'Dismissed visit cannot reopen on immediate redraw',async run=>{
  assert.equal(await run(`
    let opens=0;openVisitCard=()=>opens++;visitPlanOf=()=>v;
    openModal('Visit','');closeModal();
    await showHoverCard({dataset:{visitOpen:'42',id:'7'}},true);return opens`),0);
});
scenario(69,'Participant checkbox does not consume the form width',async run=>{
  assert.ok(await run(`
    openModal('Visit','<div class="field"><label class="vm-chk"><input type="checkbox">Test</label></div>');
    const box=document.querySelector('#modal .vm-chk input');
    return box.offsetWidth>0 && box.offsetWidth<box.parentNode.offsetWidth/2`));
});
scenario(84,'Visit details keep side padding',async run=>{
  assert.ok(await run(`await openVisitCard(v);
    return parseFloat(getComputedStyle(document.querySelector('#modal .detail-block')).paddingLeft)>0`));
});
scenario(67,'Restore action leaves space for clinic name',async run=>{
  assert.ok(await run(`
    loadControlExclusions=async()=>[7];await openCtrlExcluded();
    const button=document.querySelector('[data-ctrl-back]');
    return button.offsetWidth<button.closest('.list-row').offsetWidth*0.5 && document.querySelector('#modal .list-row-name').offsetWidth>0`));
});
scenario(95,'Plan grid retains vertical borders on desktop',async run=>{
  assert.ok(await run(mobilePlan+`
    const cell=document.querySelector('.plan-tbl tbody td');
    return parseFloat(getComputedStyle(cell).borderRightWidth)>0`));
},1440);
for(const id of [93,102]) scenario(id,'Month statistics count overlapping days once in '+(id===93?'UTC':'Moscow'),async run=>{
  assert.equal(await run(`
    VISITS_UI.mode='cal';v.date='2031-02-28';v.dateTo='2031-03-03';
    plans.push({...v,noteId:43,date:'2031-03-02',dateTo:'2031-03-04'});
    await renderVisits();return [...document.querySelectorAll('.month-stat b')].at(-1)?.textContent`),'4');
});
scenario(87,'Settings hide global search controls',async run=>{
  assert.ok(await run(`state.view='settings';renderSettings=()=>{};await render();
    return document.body.classList.contains('myday-mode')`));
});
scenario(71,'My Day does not duplicate the ideas prompt',async run=>{
  assert.ok(await run(`
    state.view='myday';loadPlans=loadMonthlyAll=async()=>({});loadControlExclusions=async()=>[];
    ideas=[{clinic_id:7,noteId:77,goal:'Доклад'}];await renderMyDay();
    return !document.querySelector('#view').textContent.includes('Пора выбрать дату визита')`));
});
scenario(82,'Upcoming idea is visible before reminder',async run=>{
  assert.ok(await run(`ideas=[{clinic_id:7,noteId:77,goal:'Доклад',title:'Доклад',remind:'2099-12-01'}];
    await renderVisits();return document.querySelector('#view').textContent.includes('Доклад')`));
});
scenario(80,'Desktop plan opens reference clinic',async run=>{
  assert.ok(await run(`c.kind='ref_gos';`+mobilePlan+`
    let target;render=async()=>{if(state.view==='refgos')target=state.selId};
    window.openClinicCardModal=async id=>{target=id};
    document.querySelector('[data-plan-clinic]').click();await Promise.resolve();return target===7`));
},1440);
scenario(76,'Trip city is the primary location',async run=>{
  assert.equal(await run("await renderVisits();return document.querySelector('#view [data-visit] .row-why b').textContent"),'Томск');
});
scenario(90,'Switching users clears the previous clinic cache',async run=>{
  assert.equal(await run(`
    if(typeof ensureCacheOwner==='function')ensureCacheOwner('first@example.invalid');rcSet('t:clinics',[c]);
    if(typeof ensureCacheOwner==='function')ensureCacheOwner('second@example.invalid');return rcHas('t:clinics')`),false);
});
scenario(68,'A failed clinic link read is retried and pagination keeps row 1001',async run=>{
  assert.deepEqual(await run(`
    let failed=false;
    mockDb.from=()=>({
      select(){return this},order(){return this},
      async range(start){
        if(!failed){failed=true;return {error:{message:'unavailable'}}}
        return {data:start?[{person_id:1001}]:Array.from({length:1000},(_,i)=>({person_id:i+1}))};
      }
    });
    await listClinicLinks();const cached=rcHas('cpl');
    const links=await listClinicLinks();return [cached,links.length,links.at(-1)?.person_id]`),[false,1001,1001]);
});
scenario(68,'Note feed recovers after temporary failure',async run=>{
  assert.deepEqual(await run(`
    let reads=0;
    mockDb.from=()=>({
      select(){return this},order(){return this},
      async range(){
        return ++reads===1?{error:{message:'unavailable'}}:{data:[{id:12,clinic_id:7,text:'Запись'}]};
      }
    });
    await allNotesByClinic();
    const cached=rcHas('nt:all');
    const notes=await allNotesByClinic();
    return [cached,notes[7]?.[0]?.id]`),[false,12]);
});

// ---- Этап 1 аудита: сохранение заметок (сценарии 201–204) ----
// Имитатор БД строгий: только таблица notes, только select/insert/update/delete;
// любые другие таблицы или операции — исключение, тест падает.
const fakeNotes = `
  window.__notes = []; window.__notesId = 0; window.__dbLog = []; window.__lastInsert = null; window.__insertFail = false;
  window.__fakeNotesDb = (table) => {
    if (table !== 'notes') throw new Error('unexpected table: ' + table);
    const done = (v) => ({ then(ok){ ok(v); } });
    return {
      select(){ __dbLog.push('notes.select'); let f=null;
        const o={ eq(c,v){ f=[c,v]; return o; }, order(){ return o; },
          then(ok){ let rows=__notes.slice(); if(f) rows=rows.filter(r=>String(r[f[0]])===String(f[1])); ok({data:rows, error:null}); } };
        return o; },
      insert(row){ __dbLog.push('notes.insert'); __lastInsert=row;
        if (__insertFail) return done({error:{message:'boom'}});
        __notes.push(Object.assign({id:++__notesId}, row, {created_at:'2026-01-01T00:00:00Z'}));
        return done({error:null}); },
      update(row){ __dbLog.push('notes.update');
        return { eq(c,v){ const t=__notes.find(r=>String(r[c])===String(v)); if(t) Object.assign(t,row); return done({error:null}); } }; },
      delete(){ __dbLog.push('notes.delete');
        return { eq(c,v){ __notes=__notes.filter(r=>String(r[c])!==String(v)); return done({error:null}); } }; }
    };
  };
  window.__mountNotes = () => { const d=document.createElement('div'); d.innerHTML=notesBlock(c,true); document.body.appendChild(d); };
  window.__mountNotesFor = (cl) => { const d=document.createElement('div'); d.innerHTML=notesBlock(cl,true); document.body.appendChild(d); };
  mockDb.auth.getUser=async()=>({data:{user:{email:'owner@crm.ru'}}});
  window.__dbOverride=__fakeNotesDb;
`;

scenario(201,'Note: кнопка «＋ Добавить запись» открывает редактор, сохраняет и показывает запись в ленте',async(run,page)=>{
  await run(fakeNotes+`
    __notes=[{id:1,clinic_id:7,text:'старая запись',created_at:'2026-01-01T00:00:00Z'}]; __notesId=1; CURRENT_EMAIL='osechkina@crm.ru'; mockDb.auth.getUser=async()=>({data:{user:{email:'osechkina@crm.ru'}}});
    __mountNotes(); await fillNotesBlock(7);
  `);
  await page.click('#noteNew');
  await page.waitForSelector('#neModalTa',{timeout:2000});
  await page.fill('#neModalTa','Новая запись');
  await page.click('#neModalSave');
  await page.waitForFunction(()=>/Новая запись/.test((document.querySelector('#notesList')||{}).textContent||''),null,{timeout:3000});
  const out=await page.evaluate(()=>({rows:__notes.map(n=>n.text), ins:__lastInsert, ops:__dbLog.slice()}));
  assert.deepEqual(out.rows,['старая запись','Новая запись']);
  assert.equal(out.ins.clinic_id,7); assert.equal(out.ins.text,'Новая запись');
  assert.equal(out.ins.author_email,'osechkina@crm.ru');
  assert.equal(out.ins.author_name,'Осечкина');
  assert.ok(out.ops.includes('notes.insert'));
});

scenario(202,'Note: правка и удаление адресуют именно выбранную заметку своей клиники',async(run,page)=>{
  // Несколько заметок с разными id и две клиники: мутация «id=1 всегда» больше не выживает.
  await run(fakeNotes+`
    __notes=[{id:1,clinic_id:7,text:'первая',created_at:'2026-01-01T00:00:00Z'},
             {id:2,clinic_id:7,text:'вторая',created_at:'2026-01-02T00:00:00Z'},
             {id:3,clinic_id:8,text:'чужая',created_at:'2026-01-03T00:00:00Z'}];
    __notesId=3; window.c8=Object.assign({},c,{id:8,name:'Вторая'});
    __mountNotes(); __mountNotesFor(c8);
    await fillNotesBlock(7); await fillNotesBlock(8);
  `);
  // 1) правим ВТОРУЮ заметку клиники 7 — первая и чужая не должны измениться
  await page.click('#notesList[data-cid="7"] [data-note-edit="2"]');
  await page.waitForSelector('#neModalTa',{timeout:2000});
  await page.fill('#neModalTa','вторая после правки');
  await page.click('#neModalSave');
  await page.waitForFunction(()=>/вторая после правки/.test(document.querySelector('#notesList[data-cid="7"]').textContent||''),null,{timeout:3000});
  let st=await page.evaluate(()=>({rows:__notes.map(n=>[n.id,n.clinic_id,n.text]), feed7:document.querySelector('#notesList[data-cid="7"]').textContent, feed8:document.querySelector('#notesList[data-cid="8"]').textContent}));
  assert.deepEqual(st.rows,[[1,7,'первая'],[2,7,'вторая после правки'],[3,8,'чужая']]);
  assert.ok(/первая/.test(st.feed7) && /вторая после правки/.test(st.feed7));
  assert.ok(/чужая/.test(st.feed8) && !/после правки/.test(st.feed8));
  // 2) правим заметку 3 (клиника 8) — она своя, клиника не меняется
  await page.click('#notesList[data-cid="8"] [data-note-edit="3"]');
  await page.waitForSelector('#neModalTa',{timeout:2000});
  await page.fill('#neModalTa','чужая после правки');
  await page.click('#neModalSave');
  await page.waitForFunction(()=>/чужая после правки/.test(document.querySelector('#notesList[data-cid="8"]').textContent||''),null,{timeout:3000});
  st=await page.evaluate(()=>__notes.map(n=>[n.id,n.clinic_id,n.text]));
  assert.deepEqual(st,[[1,7,'первая'],[2,7,'вторая после правки'],[3,8,'чужая после правки']]);
  // 3) удаляем ПЕРВУЮ заметку клиники 7 — вторая и чужая остаются
  await page.click('#notesList[data-cid="7"] [data-note-del="1"]');
  await page.waitForSelector('#ndYes',{timeout:2000});
  await page.click('#ndYes');
  await page.waitForFunction(()=>!/первая/.test(document.querySelector('#notesList[data-cid="7"]').textContent||''),null,{timeout:3000});
  st=await page.evaluate(()=>({rows:__notes.map(n=>n.id), feed7:document.querySelector('#notesList[data-cid="7"]').textContent, feed8:document.querySelector('#notesList[data-cid="8"]').textContent}));
  assert.deepEqual(st.rows,[2,3]);
  assert.ok(/вторая после правки/.test(st.feed7) && /чужая после правки/.test(st.feed8));
  // 4) удаляем ВТОРУЮ (не первую) — оставшаяся заметка 3 на месте
  await page.click('#notesList[data-cid="7"] [data-note-del="2"]');
  await page.waitForSelector('#ndYes',{timeout:2000});
  await page.click('#ndYes');
  await page.waitForFunction(()=>!/вторая после правки/.test(document.querySelector('#notesList[data-cid="7"]').textContent||''),null,{timeout:3000});
  st=await page.evaluate(()=>({rows:__notes.map(n=>n.id), feed8:document.querySelector('#notesList[data-cid="8"]').textContent}));
  assert.deepEqual(st.rows,[3]);
  assert.ok(/чужая после правки/.test(st.feed8));
});

scenario(203,'Note: отказ сервера не теряет текст, редактор виден, повтор сохранения проходит',async(run,page)=>{
  await run(fakeNotes+`__notes=[]; __insertFail=true; __mountNotes(); await fillNotesBlock(7);`);
  await page.click('#noteNew');
  await page.waitForSelector('#neModalTa',{timeout:2000});
  await page.fill('#neModalTa','важный текст');
  await page.click('#neModalSave');
  await page.waitForFunction(()=>!!document.getElementById('neModalTa') && !document.getElementById('neModalSave').disabled,null,{timeout:3000});
  let out=await page.evaluate(()=>{const ta=document.getElementById('neModalTa'); const b=document.getElementById('neModalSave');
    return {txt:ta.value, visible:ta.getClientRects().length>0, btnDisabled:b.disabled, btnVisible:b.getClientRects().length>0, n:__notes.length, log:__dbLog.slice()};});
  assert.equal(out.txt,'важный текст');          // текст на месте
  assert.equal(out.visible,true);                   // редактор не скрыт после ошибки
  assert.equal(out.btnVisible,true);
  assert.equal(out.btnDisabled,false);              // можно повторить сохранение
  assert.equal(out.n,0); assert.ok(out.log.includes('notes.insert'));
  // сеть вернулась — то же окно с тем же текстом сохраняется повторным нажатием
  await page.evaluate(()=>{__insertFail=false;});
  await page.click('#neModalSave');
  await page.waitForFunction(()=>/важный текст/.test((document.querySelector('#notesList')||{}).textContent||'') && document.getElementById('modal').classList.contains('hidden'),null,{timeout:3000});
  out=await page.evaluate(()=>({rows:__notes.map(n=>n.text), inserts:__dbLog.filter(x=>x==='notes.insert').length, modalClosed:document.getElementById('modal').classList.contains('hidden')}));
  assert.deepEqual(out.rows,['важный текст']);
  assert.equal(out.inserts,2);                      // первая попытка + успешный повтор
  assert.equal(out.modalClosed,true);
});

scenario(204,'Note: двойное нажатие «Сохранить» пишет одну запись',async(run,page)=>{
  await run(fakeNotes+`__notes=[]; __mountNotes(); await fillNotesBlock(7);`);
  await page.click('#noteNew');
  await page.waitForSelector('#neModalTa',{timeout:2000});
  await page.fill('#neModalTa','одна запись');
  await page.evaluate(()=>{ const b=document.getElementById('neModalSave'); b.click(); b.click(); });
  await page.waitForFunction(()=>document.getElementById('modal').classList.contains('hidden') && /одна запись/.test((document.querySelector('#notesList')||{}).textContent||''),null,{timeout:3000});
  const out=await page.evaluate(()=>({n:__notes.length, inserts:__dbLog.filter(x=>x==='notes.insert').length}));
  assert.equal(out.n,1); assert.equal(out.inserts,1);
});



// Универсальный фейк БД для UI-сценариев сохранения: таблицы в localStorage
// (переживают перезагрузку страницы), цепочки select/eq/like/order/range/limit/
// maybeSingle/single/insert/update/upsert/delete. Проверяет реальный путь записи.
const fakeAny = `
  window.__DB = JSON.parse(localStorage.getItem('fakeAnyDB') || 'null') || {notes: [], clinic_private: [], people: [], clinics: [], clinic_people: [], sales_monthly: [], dicts: []};
  window.__dbLog = [];
  window.__resetDB = (extra) => { window.__DB = Object.assign({notes: [], clinic_private: [], people: [], clinics: [], clinic_people: [], sales_monthly: [], dicts: []}, extra || {}); window.__notes = window.__DB.notes; window.__priv = window.__DB.clinic_private; localStorage.setItem('fakeAnyDB', JSON.stringify(window.__DB)); };
  window.__persistDB = () => { try { localStorage.setItem('fakeAnyDB', JSON.stringify(window.__DB)); } catch (e) {} };
  window.__fakeDbAny = (table) => {
    const st = {f: [], single: false, mode: 'select', payload: null};
    const rows = () => (__DB[table] = __DB[table] || []);
    const arr_includes = (arr, val) => (Array.isArray(arr) ? arr : []).some(x => String(x) === String(val));
    const match = (r) => st.f.every(([c, op, v]) => {
      if (op === 'eq') return String(r[c]) === String(v);
      if (op === 'in') return arr_includes(v, r[c]);
      if (op === 'like') return String(r[c] == null ? '' : r[c]).toLowerCase().indexOf(String(v).replace(/%/g, '').toLowerCase()) === 0;
      return true;
    });
    const b = {
      select(){ __dbLog.push(table + '.select'); return b; },
      eq(c, v){ st.f.push([c, 'eq', v]); return b; },
      in(c, arr){ st.f.push([c, 'in', arr]); return b; },
      like(c, v){ st.f.push([c, 'like', v]); return b; },
      order(){ return b; }, range(){ return b; }, limit(){ return b; },
      maybeSingle(){ st.single = true; return b; }, single(){ st.single = true; return b; },
      insert(row){ st.mode = 'insert'; st.payload = row; __dbLog.push(table + '.insert'); return b; },
      update(row){ st.mode = 'update'; st.payload = row; __dbLog.push(table + '.update'); return b; },
      upsert(row){ st.mode = 'upsert'; st.payload = row; __dbLog.push(table + '.upsert'); return b; },
      delete(){ st.mode = 'delete'; __dbLog.push(table + '.delete'); return b; },
      then(ok){
        let data = null;
        const arr = rows();
        if (st.mode === 'insert') {
          const list = Array.isArray(st.payload) ? st.payload : [st.payload];
          const ins = list.map((r) => { const id = (arr.reduce((m, x) => Math.max(m, x.id || 0), 0)) + 1; const row = Object.assign({id: id, created_at: '2026-01-01T00:00:00Z'}, r); arr.push(row); return row; });
          data = st.single ? ins[0] : ins;
        } else if (st.mode === 'update') {
          arr.filter(match).forEach((r) => Object.assign(r, st.payload)); data = null;
        } else if (st.mode === 'upsert') {
          const list = Array.isArray(st.payload) ? st.payload : [st.payload];
          list.forEach((p) => { const i = arr.findIndex((r) => r.clinic_id === p.clinic_id && p.clinic_id != null && table === 'clinic_private'); if (i >= 0) Object.assign(arr[i], p); else arr.push(Object.assign({}, p)); });
          data = null;
        } else if (st.mode === 'delete') {
          for (let i = arr.length - 1; i >= 0; i--) if (match(arr[i])) arr.splice(i, 1);
          data = null;
        } else {
          const list = arr.filter(match); data = st.single ? (list[0] || null) : list;
        }
        __persistDB();
        ok({data: data, error: null, count: arr.length});
      }
    };
    return b;
  };
  window.__dbOverride = window.__fakeDbAny;
  window.__notes = window.__DB.notes; window.__priv = window.__DB.clinic_private;
`;

// ---- Этап 1 аудита: S1 — исторические дефекты (проверяются и на версии до исправления) ----
// id 501 = D-035 (4.19.0): после сохранения визита на телефоне оставался card-open → белый экран.
scenario(501,'Визит (S1): после сохранения на телефоне не остаётся card-open',async(run,page)=>{
  await run(fakeAny+`
    __resetDB();
    state.view='visits';
    document.body.classList.add('card-open');
    state.selId=7;
    await openVisitModal({clinicId:7});
  `);
  await page.waitForSelector('#vmSave',{timeout:3000});
  await page.fill('#vmDate','2031-03-04');
  await page.click('#vmSave');
  await page.waitForFunction(()=>document.getElementById('modal').classList.contains('hidden'),null,{timeout:4000});
  await page.waitForTimeout(200);
  const out=await page.evaluate(()=>({cardOpen:document.body.classList.contains('card-open'),visits:__notes.filter(n=>String(n.text||'').startsWith('[[V]]')).length}));
  assert.equal(out.cardOpen,false);                       // белого экрана больше нет
  assert.equal(out.visits,1,'визит должен сохраниться одной записью [[V]]');
});

// id 545 = D-045a (5.52.0): двойное нажатие «Сохранить» в форме идеи писало дубль.
scenario(545,'Идея (S1): двойное нажатие «Сохранить» пишет одну запись',async(run,page)=>{
  await run(fakeAny+`__resetDB(); state.view='visits'; await openIdeaMonthModal(null,null);`);
  await page.waitForSelector('#imSave',{timeout:3000});
  await page.fill('#imCity','Иваново');
  await page.fill('#imMonth','2031-05');
  await page.evaluate(()=>{ const b=document.getElementById('imSave'); b.click(); b.click(); });
  await page.waitForFunction(()=>document.getElementById('modal').classList.contains('hidden'),null,{timeout:4000});
  await page.waitForTimeout(200);
  const out=await page.evaluate(()=>__notes.filter(n=>String(n.text||'').startsWith('[[I]]')).length);
  assert.equal(out,1);
});


// ---- Этап 1 аудита (п.7): сохранение через интерфейс + перезагрузка страницы ----
// Фейк БД живёт в localStorage, поэтому после reload видно, дошло ли сохранение до базы.
scenario(205,'Визит: сохранение через форму переживает перезагрузку',async(run,page)=>{
  await run(fakeAny+`__resetDB(); state.view='visits'; await openVisitModal({clinicId:7});`);
  await page.waitForSelector('#vmSave',{timeout:3000});
  await page.fill('#vmDate','2031-03-04');
  await page.click('#vmSave');
  await page.waitForFunction(()=>document.getElementById('modal').classList.contains('hidden'),null,{timeout:4000});
  await page.reload();
  const dates=await run(fakeAny+`const list=await loadVisitPlans(); return list.map(p=>String(p.date).slice(0,10)).sort();`);
  assert.deepEqual(dates,['2031-03-04']);
});

scenario(206,'Звонок: дата следующего контакта из карточки переживает перезагрузку',async(run,page)=>{
  const now=new Date();
  const iso=now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0')+'-'+String(now.getDate()).padStart(2,'0');
  await run(fakeAny+`__resetDB({clinics:[{id:7,name:'ТестЛПУ',city:'Омск',kind:'hospital',manager:'Абрамов',tags:['Клей'],next_contact:null,situation:null,type:'ЛПУ'}]});
    state.view='clinics'; document.body.classList.add('detail-mode');
    const rowEl=document.createElement('div'); rowEl.dataset.id='7'; rowEl.dataset.kind='clinic';
    await showHoverCard(rowEl,true);
    await new Promise(r=>setTimeout(r,300));
  `);
  await page.waitForSelector('#hoverCard #cpNext',{state:'attached',timeout:3000});
  await page.evaluate(()=>document.getElementById('cpNext').click());
  await page.waitForSelector('.cal-pop [data-today]',{state:'attached',timeout:3000});
  await page.evaluate(()=>document.querySelector('.cal-pop [data-today]').click());
  await page.waitForTimeout(400);
  await page.reload();
  const v=await run(fakeAny+`const r=await sb.from('clinic_private').select('*').eq('clinic_id',7); return (r.data[0]||{}).next_contact||null;`);
  assert.equal(v,iso);
},1440);

scenario(207,'Контакт: новый человек из карточки переживает перезагрузку',async(run,page)=>{
  await run(fakeAny+`__resetDB(); state.view='clinics'; await openPersonForm(null,7);`);
  await page.waitForSelector('#f_fullName',{timeout:3000});
  await page.fill('#f_fullName','Иванов Иван Иванович');
  await page.fill('#f_position','Врач-эндоскопист');
  await page.click('#f_save');
  await page.waitForFunction(()=>document.getElementById('modal').classList.contains('hidden'),null,{timeout:4000});
  await page.reload();
  const names=await run(fakeAny+`const r=await sb.from('people').select('*'); return r.data.filter(p=>Number(p.clinic_id)===7 && p.position==='Врач-эндоскопист').map(p=>p.full_name);`);
  assert.ok(names.includes('Иванов Иван Иванович'),'сохранённый человек должен остаться в базе после перезагрузки: '+JSON.stringify(names));
});

scenario(208,'Финансы: продажи из формы клиники переживают перезагрузку',async(run,page)=>{
  await run(fakeAny+`__resetDB(); state.view='clinics';
    c.type='ЛПУ'; c.region='Омская';
    await openClinicForm(7);`);
  await page.waitForSelector('#f_sales2026',{timeout:3000});
  await page.fill('#f_sales2026','1234567');
  await page.click('#f_save');
  await page.waitForFunction(()=>document.getElementById('modal').classList.contains('hidden'),null,{timeout:4000});
  await page.reload();
  const v=await run(fakeAny+`const r=await sb.from('clinic_private').select('*').eq('clinic_id',7); return Number((r.data[0]||{}).sales_2026);`);
  assert.equal(v,1234567);
});

// ---- Этап 1 аудита: оставшиеся дефекты реестра (601–612) ----

// id 601 = D-034 (4.14.1): служебные записи визитов/идей не попадают в ленту комментариев.
scenario(601,'Лента заметок: служебная запись визита не попадает в комментарии',async(run)=>{
  await run(fakeNotes+`
    __notes=[{id:1,clinic_id:7,text:'[[V]]{"date":"2031-03-04"}',created_at:'2026-01-01T00:00:00Z'},
             {id:2,clinic_id:7,text:'Обычная запись',created_at:'2026-01-02T00:00:00Z'}];
    __notesId=2; __mountNotes(); await fillNotesBlock(7);
  `);
  const txt=await run(`return document.querySelector('#notesList[data-cid="7"]').textContent`);
  assert.ok(txt.includes('Обычная запись'));
  assert.ok(!txt.includes('[[V]]'));
});

// id 602 = D-036 (4.63.0): фильтр визитов только в памяти, чужой сохранённый не прячет визиты.
scenario(602,'Фильтр визитов не сохраняется между входами — чужой фильтр не прячет визиты',async(run)=>{
  assert.equal(await run(`
    localStorage.setItem('visitsMgr','Мазаева');
    await renderVisits();
    return document.querySelectorAll('#view [data-visit]').length`),1);
  assert.equal(await run(`return localStorage.getItem('visitsMgr')`),null);
});

// id 603 = D-040 (5.14.0): при правке визита без клиники прежняя привязка сохраняется.
scenario(603,'Визит: правка без названия клиники не теряет прежнюю привязку',async(run,page)=>{
  await run(fakeAny+`__resetDB({notes:[{id:42, clinic_id:7, text:'[[V]]{}'}]});
    clinicDoctors=async()=>[];
    state.view='visits';
    v.kind='Конференция';
    await openVisitModal({clinicId:7, plan:v});`);
  await page.fill('#vmClinicName','');
  await page.click('#vmSave');
  await page.waitForFunction(()=>document.getElementById('modal').classList.contains('hidden'),null,{timeout:4000});
  const cid=await page.evaluate(()=>__DB.notes.find(n=>n.id===42).clinic_id);
  assert.equal(cid,7);
});

// id 605 = D-043 (5.36.0): дубль клиники по названию и городу не создаётся.
scenario(605,'Новая клиника: дубль по названию и городу не создаётся',async(run,page)=>{
  await run(fakeAny+`
    __resetDB({clinics:[{id:7,name:'ТестЛПУ',city:'Омск',region:'Омская',manager:'Абрамов',kind:'hospital'}]});
    datalistOptions=async()=>''; mgrOptionsHtml=async()=>''; myManager=()=>'';
    render=async()=>{}; updateFiltersUI=()=>{}; refreshCounts=async()=>{};
    window.__opened=null; openClinicCardModal=async id=>{__opened=id};
    await openNewClinicForm();
  `);
  await page.fill('#nc_name','ТестЛПУ');
  await page.fill('#nc_region','Омская');
  await page.fill('#nc_city','Омск');
  await page.click('#nc_save');
  await page.waitForTimeout(300);
  const out=await page.evaluate(()=>({count:__DB.clinics.length, opened:__opened}));
  assert.equal(out.count,1);
  assert.equal(out.opened,7);
});

// id 606 = D-044 (5.38.0): закрытие окна не оставляет card-open при пустой панели.
scenario(606,'После закрытия окна визита не остаётся белого экрана (card-open снимается)',async(run)=>{
  assert.equal(await run(`
    document.body.classList.add('card-open');
    state.selId=7;
    const pan=document.getElementById('hoverCard');
    pan.classList.add('hidden'); pan.innerHTML='';
    closeModal();
    await new Promise(r=>setTimeout(r,80));
    return document.body.classList.contains('card-open')`),false);
});

// id 607 = D-045b (5.52.0): ошибка загрузки продаж не выглядит пустым списком.
scenario(607,'Ошибка загрузки продаж клиник показывается сообщением, а не пустым списком',async(run)=>{
  assert.equal(await run(`
    const err={data:null,error:{message:'unavailable'}};
    const q={select(){return q},order(){return q},range(){return Promise.resolve(err)},
      then(ok){ok(err)}};
    mockDb.from=()=>q;
    await mergeClinicPrivate([c]);
    await new Promise(r=>setTimeout(r,80));
    const el=document.getElementById('loadAlert');
    return !!(el && !el.classList.contains('hidden') && /Не удалось загрузить/.test(el.textContent));
  `),true);
});

// id 608 = D-045c (5.52.0): clinic_private читается постранично, строка 1001 не теряется.
scenario(608,'Продажи клиник загружаются постранично — строка 1001 не теряется',async(run)=>{
  assert.equal(await run(`
    const page0=Array.from({length:1000},(_,i)=>({clinic_id:i+1,sales_2026:1}));
    const q={select(){return q},order(){return q},
      range(a){return Promise.resolve({data:a?[{clinic_id:1001,sales_2026:777}]:page0,error:null})},
      then(ok){ok({data:page0,error:null})}};
    mockDb.from=()=>q;
    const merged=await mergeClinicPrivate([{id:1001,name:'Далеко'}]);
    return merged[0].sales_2026;
  `),777);
});

// id 609 = D-049 (4.55.0): визит сегодня в «Сегодня», закончившийся уходит.
scenario(609,'Визит сегодня стоит в «Сегодня», закончившийся уходит из «Моего дня»',async(run)=>{
  const out=await run(`
    const fmt=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
    const now=new Date(); const today=fmt(now); const y=new Date(now); y.setDate(y.getDate()-1); const yest=fmt(y);
    const c1=Object.assign({},c,{id:7,name:'Сегодняшняя',actionType:'visit',next_contact:yest});
    const c2=Object.assign({},c,{id:8,name:'Прошедшая',actionType:'visit',next_contact:today});
    rows=[c1,c2];
    visitPlansMap={7:{date:today,dateTo:today},8:{date:yest,dateTo:yest}};
    state.view='myday';
    loadVisitMeta=async()=>({}); loadVisitIdeas=async()=>[];
    loadMonthlyAll=async()=>({}); loadControlExclusions=async()=>[]; loadPlans=async()=>({});
    await renderMyDay();
    const card=document.querySelector('#view [data-id="7"]');
    let n=card?.closest('.list'), sec='';
    while(n){ if(n.classList&&n.classList.contains('md-sec')){sec=n.textContent;break;} n=n.previousElementSibling; }
    return [/Сегодня|Визиты сегодня/.test(sec),document.getElementById('view').textContent.includes('Прошедшая')];
  `);
  assert.deepEqual(out,[true,false]);
});

// id 610 = D-050a (5.40.0): в «Деньгах» при «Все» видна разбивка Boston/HugeMed.
scenario(610,'В «Деньгах» при «Все» видна разбивка Boston/HugeMed',async(run)=>{
  assert.equal(await run(`
    state.view='money'; state.moneySource='both'; state.moneyYear=null;
    listClinics=async()=>[c];
    moneyVal=()=>100; curYearSales=()=>60; curYearHM=()=>40;
    await renderMoney();
    const t=document.querySelector('#view .money-split').textContent;
    return t.includes('Boston') && t.includes('HugeMed');
  `),true);
});

// id 611 = D-050b (5.40.0): результат визита находится, даже если записан в клинику врача.
scenario(611,'Результат визита находится, даже если записан в клинику врача',async(run)=>{
  const out=await run(`
    let rows=[{id:5,clinic_id:8,text:'[[R]]'+JSON.stringify({v:42,d:101,t:'Найдено',at:'2026-01-01'})}];
    const q={select(){return q},eq(c,v){rows=rows.filter(r=>String(r[c])===String(v));return q},
      like(){return q},limit(){return q},then(ok){ok({data:rows,error:null})}};
    mockDb.from=()=>q;
    const m=await loadVisitResults(7,42);
    return [Object.keys(m),m['42:101']?.text||''];
  `);
  assert.deepEqual(out,[['42:101'],'Найдено']);
});

// id 612 = D-051 (4.71.0): в карточке визита у врача его собственная клиника.
scenario(612,'В карточке визита у врача показана его собственная клиника',async(run,page)=>{
  await run(`
    v.people=[101];
    allPeopleList=async()=>[{id:101,full_name:'Врач Чужой',position:'Уролог',phone:''}];
    getClinic=async()=>rows[0];
    mockDb.from=(t)=>{
      if(t==='clinic_people') return {select(){return this},in(){return Promise.resolve({data:[{person_id:101,clinic_id:8}],error:null})}};
      if(t==='clinics') return {select(){return this},in(){return Promise.resolve({data:[{id:8,name:'Своя Клиника',city:'Казань'}],error:null})}};
      throw new Error('unexpected '+t);
    };
    await openVisitCard(v);
  `);
  const text=await page.evaluate(()=>document.querySelector('#modal .vm-doc-clinics')?.textContent||'');
  assert.ok(text.includes('Своя Клиника'));
  assert.ok(!text.includes('ТестЛПУ'));
});

// id 613 = D-037 (4.67.0): строка визита не открывает карточку клиники по битому id.
scenario(613,'Строка визита не открывает карточку клиники (битый id не уходит в запрос)',async(run)=>{
  assert.equal(await run(`
    const pan=document.getElementById('hoverCard');
    pan.innerHTML='<div id="sentinel">x</div>'; pan.classList.add('hidden');
    const row=document.createElement('div'); row.setAttribute('data-visit',''); row.dataset.kind='clinic';
    await showHoverCard(row,true);
    return pan.innerHTML.includes('sentinel') && pan.classList.contains('hidden');
  `),true);
});


// ---- Остаток этапа 1: D-041, D-042, D-046, D-047, D-048 ----
// id 546 = D-046 (5.54.0): результат встречи — в общей ленте с меткой «встреча», отдельного блока-дубля нет; даты по местному времени.
scenario(546,'Результат встречи: отдельного блока «Результаты встреч» нет, дата записи — по местному времени',async run=>{
  assert.equal(await run(`return fmtDate('2026-11-06T22:30:00Z')`),'07.11.2026');   // 22:30 UTC = 01:30 МСК следующего дня
  assert.equal(await run(`return typeof clinicResultsBlockHtml`),'undefined');      // отдельный блок убран
});

// id 548 = D-048 (5.57.0): результат встречи не пропадает из ленты карточки при холодном кэше.
scenario(548,'Результат встречи виден в ленте карточки при холодном кэше (метка «встреча»)',async(run,page)=>{
  await run(fakeAny+`
    __resetDB({notes:[{id:1,clinic_id:7,text:'[[R]]{"v":42,"t":"Обсудили поставку","at":"2026-11-07T09:00:00.000Z","docs":[5]}',created_at:'2026-11-07T09:00:00Z'}]});
    __notesId=1;
    const d=document.createElement('div'); d.innerHTML=notesBlock(c,true); document.body.appendChild(d);
    await fillNotesBlock(7);
  `);
  const txt=await page.evaluate(()=>document.querySelector('#notesList[data-cid="7"]').textContent);
  assert.match(txt,/Обсудили поставку/);
  assert.match(txt,/встреча/);
});


// id 542 = D-042 (5.29.0): напоминание о звонке из результата не перетирает отметку визита.
scenario(542,'Напоминание о звонке из результата не перетирает отметку визита',async(run,page)=>{
  await run(fakeAny+`__resetDB({clinic_private:[{clinic_id:7, manager:'Абрамов', action_type:'visit', next_contact:'2031-03-04'}]});
    allPeopleList=async()=>[{id:5,full_name:'Иванов Иван'}];
    doctorClinicFor=async()=>7;
    window.__plan={noteId:42, date:'2031-03-04', clinic_id:7, city:'Томск'};
    window.__clinic={id:7,name:'ТестЛПУ', manager:'Абрамов'};
    if (openResultEditor.length>=5) await openResultEditor(__plan,{id:5,fullName:'Иванов Иван'},__clinic,null,[]);
    else await openResultEditor(__plan,null,__clinic,[]);
  `);
  if (await page.$('#vrSearch')) {
    await page.fill('#vrSearch','Иван');
    await page.waitForSelector('.cp-item[data-pid="5"]',{timeout:3000});
    await page.click('.cp-item[data-pid="5"]');
  }
  const taSel = (await page.$('#vrt')) ? '#vrt' : '#vmResText';
  const btnSel = (await page.$('#vrSave')) ? '#vrSave' : '#vmResSave';
  await page.fill(taSel,'Позвонить завтра, обсудить поставку');
  await page.click(btnSel);
  await page.waitForTimeout(600);
  const pr=await page.evaluate(()=>(__DB.clinic_private||[]).find(x=>Number(x.clinic_id)===7)||{});
  assert.equal(pr.action_type,'visit');
  assert.equal(pr.next_contact,'2031-03-04');
});




scenario(209,'Годовой план создаётся для выбранной клиники и обновляется без дубликата',async(run,page)=>{
  await run(fakeAny+`__resetDB(); openPlanEditor(7,0);`);
  for (const amount of [120000,135000]) {
    await page.fill('#planInput',String(amount));
    await page.click('#planSave');
    await page.waitForFunction(()=>document.querySelector('#toast').textContent.includes('сохранён')||document.querySelector('#toast').textContent.includes('Не сохранилось'),null,{timeout:3500});
    assert.match(await page.locator('#toast').textContent(),/План сохранён/);
    await page.reload();
    const rows=await run(fakeAny+`return __DB.notes.map(n=>[n.clinic_id,JSON.parse(n.text.slice(5)).plan]);`);
    assert.deepEqual(rows,[[7,amount]]);
    if(amount===120000)await run('openPlanEditor(7,120000);');
  }
});

scenario(210,'Копия JSON: выгружаются все страницы, сбой не выдаёт неполный файл',async(run,page)=>{
  await page.addScriptTag({content:readFileSync(new URL('../../js/backup.js',import.meta.url),'utf8')});
  await page.evaluate(()=>{
    localStorage.setItem('sb-test-auth-token',JSON.stringify({access_token:'dummy'}));
    window.fetch=async input=>{
      const url=new URL(input);
      const offset=Number(url.searchParams.get('offset'));
      const total=url.pathname.endsWith('/notes')?1001:0;
      if(offset && window.failPage)return new Response('error',{status:503});
      const rows=Array.from({length:Math.min(500,total-offset)},(_,i)=>({id:offset+i+1}));
      return new Response(JSON.stringify(rows),{headers:{'content-range':total?offset+'-'+(offset+rows.length-1)+'/'+total:'*/0'}});
    };
  });
  const downloads=[];
  page.on('download',d=>downloads.push(d));
  const pending=page.waitForEvent('download',{timeout:5000});
  await page.evaluate(()=>window.exportAllData());
  const file=await pending;
  const {tables}=JSON.parse(readFileSync(await file.path(),'utf8'));
  assert.equal(Object.keys(tables).length,8);
  assert.deepEqual(tables.notes.map(r=>r.id),Array.from({length:1001},(_,i)=>i+1));
  await assert.rejects(page.evaluate(()=>{window.failPage=true;return window.exportAllData();}),/503/);
  assert.equal(downloads.length,1);
});

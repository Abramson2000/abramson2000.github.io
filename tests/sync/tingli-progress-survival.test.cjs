// Сохранность учебного прогресса Тингли: сессия → перезапуск приложения → данные на месте.
const test = require('node:test'), assert = require('node:assert/strict'), vm = require('node:vm');
const {surface} = require('./app-smoke.cjs');
const fresh = () => surface('tingli', {quiet: true, exercise: false});
const reload = s => surface('tingli', {quiet: true, exercise: false, seed: Object.fromEntries(s.map)});
const run = (s, js) => vm.runInContext(js, s.ctx);

test('schedule: a lesson, its move and its cancel survive an app restart', () => {
  const s = fresh();
  run(s, "crsFormSave(null,{program:'mine',teacher:'',dur:60,tz:CRS_TZ_DEF,link:'',place:'',pass:'',note:'проба',unit:'',part:'',remOn:false,remOffsets:[],repeatOn:false,days:[],every:1,date:'2027-01-10',time:'10:00'})");
  const id = run(s, "Object.keys(crsStore().lessons)[0]");
  assert.ok(id, 'занятие создано');
  let r = reload(s);
  let list = JSON.parse(run(r, "JSON.stringify(crsLessonList('2027-01-01','2027-01-31').map(function(e){return {evId:e.evId,date:e.date,time:e.time};}))"));
  assert.equal(list.length, 1); assert.equal(list[0].date, '2027-01-10'); assert.equal(list[0].time, '10:00');
  run(r, "crsMoveDo(crsFindEv(" + JSON.stringify('l:' + id) + "),'2027-01-11','12:00','one')");
  r = reload(r);
  list = JSON.parse(run(r, "JSON.stringify(crsLessonList('2027-01-01','2027-01-31').map(function(e){return {evId:e.evId,date:e.date,time:e.time};}))"));
  assert.equal(list.length, 1); assert.equal(list[0].date, '2027-01-11'); assert.equal(list[0].time, '12:00');
  // подтверждаем отмену кнопкой диалога, как это делает пользователь
  run(r, "(function(){var orig=document.createElement;document.createElement=function(t){var e=orig(t);if(t==='div'&&!e.__patched){e.__patched=true;var btn={onclick:null};e.querySelector=function(sel){return sel==='#crsCancelOk'?btn:null;};window.__cancelBtn=btn;}return e;};})();" +
    "crsCancel(" + JSON.stringify('l:' + id) + ");if(window.__cancelBtn&&window.__cancelBtn.onclick)window.__cancelBtn.onclick();");
  r = reload(r);
  const st = JSON.parse(run(r, "JSON.stringify(crsStore().lessons[" + JSON.stringify(id) + "]||null)"));
  assert.ok(st && st.status === 'canceled', 'отмена пережила перезапуск');
});

test('homework answers, due dates and completion marks survive an app restart', () => {
  const s = fresh();
  run(s, "saveLocal(hwKey(109,6,0),'第一');saveLocal(dueKey(109,6),'2027-01-20');crsHwSetState(crsHwKey(109,6),'done');saveLocal(hwKey(109,6,1),'второй');");
  const r = reload(s);
  assert.equal(run(r, 'hwLoad(109,6,0)'), '第一');
  assert.equal(run(r, 'hwLoad(109,6,1)'), 'второй');
  assert.equal(run(r, 'dueGet(109,6)'), '2027-01-20');
  assert.equal(run(r, "crsHwState(crsHwKey(109,6))"), 'done');
});

test('exercise marks and the daily grammar progress survive an app restart', () => {
  const s = fresh();
  run(s, "var u=ALL_UNITS[0];prog[u.unit]=prog[u.unit]||{};prog[u.unit][u.parts[0].id]={0:true};save(prog);rikSave(1,true,false);");
  const r = reload(s);
  assert.equal(run(r, "(function(){var u=ALL_UNITS[0];return !!(load()[u.unit]&&load()[u.unit][u.parts[0].id]&&load()[u.unit][u.parts[0].id][0]);})()"), true);
  assert.equal(run(r, "rikProgress()[1].ok"), true);
  // повтор: дата первого зачёта не теряется
  run(r, "rikSave(1,true,true)");
  const r2 = reload(r);
  assert.equal(run(r2, "!!rikProgress()[1].last && rikProgress()[1].ok===true"), true);
});

test('mistakes journal, personal dictionary and favourites survive an app restart', () => {
  const s = fresh();
  run(s, "riksaveHelper=1;rikMisSave({[rikMisKey(1,'Вопрос')]:{u:1,n:2,last:Date.now()}});dictAdd([{zh:'词',py:'ci',ru:'слово'}]);saveFavs(['109:6:0']);");
  const r = reload(s);
  assert.equal(run(r, "Object.keys(rikMisLoad()).length"), 1);
  assert.equal(run(r, "dictLoad().length"), 1);
  assert.equal(run(r, "dictLoad()[0].zh"), '词');
  assert.equal(run(r, "loadFavs().length"), 1);
  // удаление тоже сохраняется
  run(r, "dictRemove(0);saveFavs([]);");
  const r2 = reload(r);
  assert.equal(run(r2, "dictLoad().length"), 0);
  assert.equal(run(r2, "loadFavs().length"), 0);
});

test('user settings (collapsed favourites section) survive an app restart', () => {
  const s = fresh();
  run(s, "favSectionToggle('idiom1',{stopPropagation:function(){}});");
  assert.equal(run(s, "favSectionCollapsed('idiom1')"), true);
  const r = reload(s);
  assert.equal(run(r, "favSectionCollapsed('idiom1')"), true);
});

function cloud() {
  const rows = new Map(), revisions = new Map();
  const fetch = async (url, opts = {}) => {
    const u = new URL(String(url));
    let out, status = 200;
    if (u.searchParams.has('list')) out = {ok: true, revisions: Object.fromEntries(revisions)};
    else if (u.searchParams.has('keys')) out = {ok: true, records: Object.fromEntries(u.searchParams.get('keys').split(',').map(k => [k, {value: rows.get(k) ?? null, rev: revisions.get(k) || 0}]))};
    else if (opts.method === 'POST' && u.pathname === '/api/sync') {
      const {key, base, value} = JSON.parse(opts.body), remote = rows.get(key) ?? null;
      if (base !== remote) {status = 409; out = {ok: false, value: remote, rev: revisions.get(key) || 0};}
      else {rows.set(key, value); revisions.set(key, (revisions.get(key) || 0) + 1); out = {ok: true, value, rev: revisions.get(key)};}
    } else out = {ok: false};
    return new Response(JSON.stringify(out), {status});
  };
  return {rows, fetch};
}

test('an offline lesson and homework edit reaches the cloud and a second device after reconnect', async () => {
  const c = cloud();
  const offlineFetch = async () => { throw Error('offline'); };
  let a = surface('tingli', {quiet: true, exercise: false, fetch: offlineFetch});
  run(a, "crsFormSave(null,{program:'mine',teacher:'',dur:60,tz:CRS_TZ_DEF,link:'',place:'',pass:'',note:'офлайн',unit:'',part:'',remOn:false,remOffsets:[],repeatOn:false,days:[],every:1,date:'2027-02-01',time:'09:00'})");
  run(a, "saveLocal(hwKey(109,6,0),'офлайн-ответ')");
  assert.equal(await run(a, 'tingliSync.run()'), false, 'без сети синка нет');
  // приложение закрыли и открыли, сеть вернулась
  a = surface('tingli', {quiet: true, exercise: false, seed: Object.fromEntries(a.map), fetch: c.fetch});
  assert.equal(await run(a, 'tingliSync.run()'), true);
  assert.equal(run(a, 'hwLoad(109,6,0)'), 'офлайн-ответ');
  const b = surface('tingli', {quiet: true, exercise: false, fetch: c.fetch});
  assert.equal(await run(b, 'tingliSync.run()'), true);
  assert.equal(run(b, 'hwLoad(109,6,0)'), 'офлайн-ответ');
  assert.equal(run(b, "!!crsStore().lessons && Object.keys(crsStore().lessons).length"), 1);
});

test('a server failure during saving keeps the edit on the device and syncs later', async () => {
  const c = cloud();
  let broken = true;
  const fetch = async (url, opts = {}) => {
    if (broken && opts && opts.method === 'POST') return new Response(JSON.stringify({ok: false}), {status: 500});
    return c.fetch(url, opts);
  };
  const a = surface('tingli', {quiet: true, exercise: false, fetch});
  run(a, "saveLocal(hwKey(109,6,1),'не потерять')");
  assert.equal(await run(a, 'tingliSync.run()'), false);
  assert.equal(run(a, 'hwLoad(109,6,1)'), 'не потерять', 'ответ остался на устройстве');
  assert.equal(c.rows.has('tingli-hw-109-6-1'), false, 'в облако пока не ушло');
  broken = false;
  const a2 = surface('tingli', {quiet: true, exercise: false, seed: Object.fromEntries(a.map), fetch});
  assert.equal(await run(a2, 'tingliSync.run()'), true);
  assert.equal(c.rows.get('tingli-hw-109-6-1'), 'не потерять');
});

test('double taps do not duplicate dictionary words or overwrite the answer', () => {
  const s = fresh();
  run(s, "dictAdd([{zh:'词',py:'ci',ru:'слово'}]);dictAdd([{zh:'词',py:'ci',ru:'слово'}]);");
  assert.equal(run(s, 'dictLoad().length'), 1);
  run(s, "saveLocal(hwKey(109,6,0),'раз');saveLocal(hwKey(109,6,0),'раз');");
  assert.equal(run(s, 'hwLoad(109,6,0)'), 'раз');
  const r = reload(s);
  assert.equal(run(r, 'dictLoad().length'), 1);
});

test('voice homework marks and meta survive an app restart', () => {
  const s = fresh();
  run(s, "voiceHwSetFlag(109,9,0,true,2);");
  assert.deepEqual(Array.from(run(s, 'voiceHwFlags(109,9,2)')), [true, false]);
  const r = reload(s);
  assert.deepEqual(Array.from(run(r, 'voiceHwFlags(109,9,2)')), [true, false]);
  const meta = JSON.parse(run(r, "localStorage.getItem('tingli-hwmeta-109-9')"));
  assert.equal(meta.answered, 1); assert.equal(meta.n, 2);
});

test('lesson payments and the finance balance survive an app restart', () => {
  const s = fresh();
  run(s, "var p={program:'mine',date:'2026-12-01',amount:24000,lessons:8,usedAtEntry:2,created:Date.now(),upd:Date.now()};var st=crsStore();st.payments['p20270105-mine']=p;crsSave(st);");
  const r = reload(s);
  const pays = JSON.parse(run(r, "JSON.stringify(crsPayList('mine').map(function(p){return {id:p.id,amount:p.amount,lessons:p.lessons,usedAtEntry:p.usedAtEntry};}))"));
  assert.equal(pays.length, 1); assert.equal(pays[0].amount, 24000); assert.equal(pays[0].usedAtEntry, 2);
  assert.equal(run(r, "crsPayLedger('mine').packs.length"), 1);
});

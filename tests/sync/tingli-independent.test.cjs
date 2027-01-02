const test = require('node:test');
const assert = require('node:assert/strict');
const {DatabaseSync} = require('node:sqlite');
const {pathToFileURL} = require('node:url');
const path = require('node:path');
const root = path.resolve(__dirname,'../..');
const Core = require(path.join(root,'tingli/sync-core.js'));
let worker;
const ready = import(pathToFileURL(path.join(root,'backend/tingli-worker/worker.js'))).then(m=>worker=m.default);

function dbEnv() {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE kv(key TEXT PRIMARY KEY,value TEXT,updated_at INTEGER)');
  const DB = { prepare(sql) {
    let args=[];
    const stmt={bind(...v){args=v;return stmt;},async first(){return db.prepare(sql).get(...args)||null;},async all(){return {results:db.prepare(sql).all(...args)};},async run(){return {meta:db.prepare(sql).run(...args)};}};
    return stmt;
  }};
  return {DB,db};
}
const {surface}=require('./app-smoke.cjs'),vm=require('node:vm');
const schedule='tingli-schedule-v1',hw='tingli-hw-4-12-0';
const run=s=>vm.runInContext('tingliSync.run()',s.ctx);
async function lab(t) {
  await ready;
  const env=dbEnv(); env.SYNC_KEY='test-sync-key';  // 2027-01-02: API работает только с ключом синхронизации
  t.after(()=>env.db.close());
  const fetch=async(url,o)=>{
    const u=new URL(url);
    return worker.fetch(new Request('https://api.crmuro.ru'+u.pathname+u.search,Object.assign({},o,{headers:Object.assign({},(o&&o.headers)||{},{'X-Sync-Key':'test-sync-key'})})),env);
  };
  return {
    client:seed=>surface('tingli',{quiet:true,exercise:false,seed,fetch}),
    row:key=>env.db.prepare('select value from kv where key=?').get(key)?.value
  };
}
test('Повреждение после первой синхронизации не уничтожает расписание на сервере',async t=>{
  const {client,row}=await lab(t);
  const a=client({[schedule]:JSON.stringify({lessons:{a:{time:'10:00',upd:1}}})});
  assert.equal(await run(a),true);
  const good=row(schedule);
  assert.equal(JSON.parse(good).lessons.a.time,'10:00');
  a.map.set(schedule,'{broken');
  await run(a);
  assert.equal(row(schedule),good);
});
test('Первое подключение без базового снимка не перетирает ответ в облаке молча',async t=>{
  const {client,row}=await lab(t);
  assert.equal(await run(client({[hw]:'новый'})),true);
  assert.equal(row(hw),'новый');
  const b=client({[hw]:'старый'});
  await run(b);
  const log=JSON.parse(b.map.get('tingli-conflicts-v2')||'[]');
  assert.ok(row(hw)==='новый'||log.some(r=>r.key===hw&&r.remote==='новый'&&r.local==='старый'),
    'Серверный ответ заменён и отсутствует в журнале');
});
test('При двух переносах сохраняется независимая правка материала',()=>{
  const base={date:'2027-01-10',time:'10:00',upd:1,material:{unit:4,part:12}};
  const pack=lesson=>JSON.stringify({lessons:{one:lesson}});
  const a={...base,date:'2027-01-11',upd:3};
  const b={...base,time:'12:00',material:{unit:5,part:12},upd:2};
  for(const [x,y] of [[a,b],[b,a]]) {
    const z=JSON.parse(Core.reconcile(schedule,pack(base),pack(x),pack(y))).lessons.one;
    assert.deepEqual([z.date,z.time],['2027-01-11','10:00']);
    assert.deepEqual(z.material,b.material);
  }
});
test('Повреждённое облако не перезаписывает чистое устройство с базовым снимком',()=>{
  const value=JSON.stringify({lessons:{a:{time:'10:00',upd:1}}});
  assert.equal(Core.reconcile(schedule,value,value,'{broken'),value);
});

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
test('Ввод иероглифов в пропуск не прерывает синхронизацию следующих ответов',async t=>{
 const {client,row}=await lab(t);
 const key='tingli-fill-1-5-3', a=client({[key]:'学习',[hw]:'мой ответ'});
 assert.deepEqual([await run(a),row(key),row(hw)],[true,'学习','мой ответ']);
});
test('Чистое устройство не должно получить повреждённое расписание',()=>{
 assert.notEqual(Core.reconcile(schedule,undefined,null,'{bad'),'{bad');
});
test('Если обе копии повреждены, но валидный снимок есть, он используется',()=>{
 const base='{"lessons":{}}';
 assert.equal(Core.reconcile(schedule,base,'{l','{r'),base);
});

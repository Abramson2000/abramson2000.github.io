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
async function simulate(){
await ready;const env=dbEnv();env.SYNC_KEY='test-sync-key';const k='tingli-fill-1-5-3',hw='tingli-hw-4-12-0';
let reject=true,n=0;
const fetch=async(url,o={})=>{
 if(o.method==='POST'&&JSON.parse(o.body).key===k){n++;if(reject)return new Response('{"ok":false,"error":"bad value json"}',{status:400});}
 return worker.fetch(new Request('https://api.crmuro.ru'+new URL(url).pathname+new URL(url).search,Object.assign({},o,{headers:Object.assign({},(o&&o.headers)||{},{'X-Sync-Key':'test-sync-key'})})),env)
};
const make=seed=>surface('tingli',{quiet:true,exercise:false,seed,fetch});
const row=key=>env.db.prepare('select value from kv where key=?').get(key)?.value;

const run=async s=>vm.runInContext('tingliSync.run()',s.ctx);
const a=make({[k]:'学习',[hw]:'мой ответ'});
await run(a);
assert.equal(row(hw),'мой ответ');
assert.equal(row(k),undefined);
const status=vm.runInContext("document.getElementById('crsSave').textContent",a.ctx);
reject=false;
const b=make(Object.fromEntries(a.map));
const attempts=n;
await run(b);
assert.equal(n,attempts);
const c=make({[k]:'北京'});
await run(c);
assert.equal(row(k),'北京');
await run(b);
return {status, local:b.map.get(k), journal:b.map.get('tingli-conflicts-v2')||''};
}
test('400 must not show full success',async()=>{
  const {status}=await simulate();
  assert.ok(status && status!=='сохранено','status = '+status);
});
test('new remote value after 400 must be applied or visible as conflict',async()=>{
  const {local,journal}=await simulate();
  assert.ok(local==='北京'||journal.includes('北京'),JSON.stringify({local,journal}));
});

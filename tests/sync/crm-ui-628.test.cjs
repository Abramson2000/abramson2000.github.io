const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.join(__dirname,'../..'),src=fs.readFileSync(path.join(root,'index.html'),'utf8'),sw=fs.readFileSync(path.join(root,'sw.js'),'utf8');
const helper=src.slice(src.indexOf('function crmSearchNorm'),src.indexOf('async function renderOrgList(kind)'));
const escape=s=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
function fixture(){const ctx=vm.createContext({esc:escape,state:{view:'clinics'},CURRENT_EMAIL:'test',crmListSeq:0});vm.runInContext(helper,ctx);return {ctx,run:s=>vm.runInContext(s,ctx)};}
test('clinic search combines words across fields and handles ё, INN and tags',()=>{const f=fixture();f.run("const c={name:'Городская больница № 4',city:'Орёл',manager:'Иванов',inn:'1234567890',tags:['ЦНС']};");for(const q of ['орел больница','Иванов ЦНС','1234567890','№ 4'])assert.equal(f.run('crmClinicSearch(c,'+JSON.stringify(q)+')'),true);assert.equal(f.run("crmClinicSearch(c,'другая больница')"),false);});
test('preview escapes data and edit action follows role check',()=>{const f=fixture();const p="({id:42,name:'A',region:'<script>',situation:'<img onerror=x>',manager:'Менеджер'})";const view=f.run('crmPeekBody('+p+',false)');assert.match(view,/&lt;script&gt;/);assert.match(view,/&lt;img/);assert.doesNotMatch(view,/data-peek-edit/);assert.match(f.run('crmPeekBody('+p+',true)'),/data-peek-edit/);assert.match(f.run('crmPeekButton('+p+')'),/aria-expanded="false"/);});
test('stale requests cannot overwrite results after a new render, navigation or account change',()=>{const f=fixture();assert.equal(f.run('var a=crmListRequest(); crmListCurrent(a)'),true);assert.equal(f.run('crmListRequest(); crmListCurrent(a)'),false);assert.equal(f.run("var b=crmListRequest(); state.view='people'; crmListCurrent(b)"),false);assert.equal(f.run("var c=crmListRequest(); CURRENT_EMAIL='other'; crmListCurrent(c)"),false);});
test('channel filter is counted and cleared with other filters',()=>{const f=fixture();vm.runInContext(src.slice(src.indexOf('function filterActiveCount()'),src.indexOf('function updateFilterChips()')),f.ctx);assert.equal(f.run("state.filters={region:'X',chans:['A','B']};filterActiveCount()"),3);assert.match(src,/region: '', city: '', manager: '', type: '', tag: '', tags: \[\], prods: \[\], srcs: \[\], chans: \[\]/);assert.match(src,/Канал: ' \+ p/);});
test('CRM shell version matches',()=>{
  const version=src.match(/\bconst\s+APP_VER\s*=\s*['"](\d+\.\d+\.\d+)['"]/);
  assert.ok(version,'missing semantic APP_VER');
  assert.equal(sw.match(/\bconst\s+APP_CACHE\s*=\s*['"]([^'"]+)['"]/)?.[1], 'crm-app-'+version[1]);
});
test('offline storage stays compatible',()=>{
  assert.match(sw,/DB_NAME\s*=\s*['"]crm-offline['"]/);
  assert.match(sw,/DATA_CACHE\s*=\s*['"]crm-data-v1['"]/);
  assert.match(sw,/STORE\s*=\s*['"]queue['"]/);
  const sdk=src.match(/src=['"](supabase[^'"]+\.js[^'"]*)['"]/);
  assert.ok(sdk && sw.includes(sdk[1]),'SDK missing from offline shell');
  for(const app of ['china','taichi']) assert.ok(sw.includes('/'+app));
});

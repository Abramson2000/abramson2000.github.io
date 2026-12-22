const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const dir=path.join(__dirname,'../../cidian'),src=fs.readFileSync(path.join(dir,'app.2.24.1.js'),'utf8');
function fixture(rows=new Map()){
 const ctx=vm.createContext({localStorage:{getItem:k=>rows.get(k)||null,setItem:(k,v)=>rows.set(k,v)},query:'',esc:s=>String(s).replace(/</g,'&lt;').replace(/"/g,'&quot;')});
 vm.runInContext(src.slice(src.indexOf('function norm(s)'),src.indexOf('function pl(n,f)')),ctx);
 return s=>vm.runInContext(s,ctx);
}
test('search Hanzi, Russian, tags and pinyin including digits and spacing',()=>{
 const run=fixture();run("var w={hanzi:'女朋友',pinyin:'nǚ péngyou',translation:'девушка',tags:['семья'],comment:'разговорное'}");
 for(const q of ['女','nǚ péngyou','nv3pengyou','nu:3 pengyou','nupengyou','девушка','семья','девушка разговорное'])assert.equal(run('matchesSearch(w,'+JSON.stringify(q)+')'),true,q);
 assert.equal(run("matchesSearch(w,'яблоко')"),false);
});
test('recent queries bounded, deduplicated and independent of data',()=>{
 const rows=new Map([['cidian-data-v4','preserve']]),run=fixture(rows);
 run("rememberSearch('  Nǚ  ');rememberSearch('nu');");
 assert.equal(run('searchHistory().length'),1);
 for(let i=0;i<20;i++)run('rememberSearch("word'+i+'")');
 assert.equal(run('searchHistory().length'),8);
 assert.equal(fixture(rows)('searchHistory()[0]'),'word19');
 assert.equal(rows.get('cidian-data-v4'),'preserve');
 rows.set('cidian-search-history-v1','broken');assert.equal(run('searchHistory().length'),0);
});
test('release shell and pinned dependencies are coherent',()=>{
 const sw=fs.readFileSync(path.join(dir,'sw.js'),'utf8');
 const html=fs.readFileSync(path.join(dir,'index.html'),'utf8');
 assert.equal(html,fs.readFileSync(path.join(dir,'index.2.24.1.html'),'utf8'));
 assert.match(sw,/const V = '2\.24\.1'/);
 assert.match(src,/VERSION='2\.24\.1'/);
 for(const name of ['styles.css','app.js','pinyin-pro.js','offline.js','sync-core.js','sync-transport.js','word-sync.js','data-bkrs.js','manifest.json']){
 const file=name.replace(/\.(js|json|css)$/,'.2.24.1.$1');assert.ok(fs.existsSync(path.join(dir,file)),file);}
 assert.match(fs.readFileSync(path.join(dir,'offline.2.24.1.js'),'utf8'),/data.version!=='2\.24\.1'/);
 assert.match(JSON.parse(fs.readFileSync(path.join(dir,'manifest.2.24.1.json'),'utf8')).start_url,/2\.24\.1/);
});

test('word detail binds every copy button and preserves existing actions',()=>{assert.ok(src.includes("$$('[data-copy]').forEach"));assert.ok(src.includes("$('#laoshiBtn').onclick"));});

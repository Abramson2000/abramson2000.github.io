import {readFileSync, mkdtempSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {Linter} from 'eslint';
import ts from 'typescript';

const read = file=>readFileSync(new URL('../../'+file,import.meta.url),'utf8');
const scripts=[...read('index.html').matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(m=>m[1]).join('\n');
const lint = new Linter();
const ast=ts.createSourceFile('crm.js',scripts,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
// Historical disabled pair summary. Only the two existing unreachable ranges
// inside this particular function are allowed, independent of line numbers.
const pair=ast.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='pairBlockHtml');
const legacy=pair?.body.statements.filter(n=>ts.isIfStatement(n)||ts.isReturnStatement(n)).slice(1)??[];
const exempt=new Set(legacy.filter(n=>/^if \(!pair \|\||^return `<div class="detail-block pair-block"/.test(n.getText(ast)))
  .map(n=>ast.getLineAndCharacterOfPosition(n.getStart(ast)).line+1));
for(const [file,code] of [['index.html',scripts],['sw.js',read('sw.js')],['ui.test.js',read('.github/crm/ui.test.js')]]){
  const messages=lint.verify(code,{
    languageOptions:{sourceType:file==='ui.test.js'?'module':'script'},
    rules:{'no-dupe-keys':'error','no-duplicate-case':'error','no-unreachable':'error',
      'no-unsafe-finally':'error','no-func-assign':'error','no-const-assign':'error',
      'no-self-assign':'error','no-cond-assign':'error','no-async-promise-executor':'error'}
  }).filter(m=>!(file==='index.html'&&m.ruleId==='no-unreachable'&&exempt.has(m.line)));
  for(const m of messages) console.error(file,m.line,m.ruleId,m.message);
  if(messages.length)process.exitCode=1;
}

// Type-check selected production functions, not copies of their implementations.
const contracts={
  crmSearchNorm:'(value:unknown):string',
  crmClinicSearch:'(c:Clinic,query:string):boolean',
  crmSuggestionRank:'(c:Clinic,query:string):number',
  crmListRequest:'():Ticket',
  crmListCurrent:'(t:Ticket):boolean',
  visitEnd:'(p:Visit|null):string',
  visitTitleOf:'(p:Visit|null):string',
  isRefLinkedToWorking:'(c:Clinic):boolean'
};
let code=`
type Clinic={id:number,name:string,city?:string,region?:string,manager?:string,inn?:string,
  situation?:string,tags?:string[],linkedClinicId?:number|null};
type Visit={date:string,dateTo?:string,title?:string,kind?:string};
type Ticket={seq:number,view:string,user:string|null};
declare let crmListSeq:number, state:{view:string}, CURRENT_EMAIL:string|null;
declare function isRefClinicCard(c:Clinic):boolean;
`;
for(const [name,signature] of Object.entries(contracts)){
  const nodes=ast.statements.filter(n=>ts.isFunctionDeclaration(n)&&n.name?.text===name);
  if(nodes.length!==1)throw Error('Expected one definition of '+name);
  const fn=nodes[0];
  const params=fn.parameters.map(p=>p.getText(ast));
  const expected=signature.split(')')[0].slice(1).split(',').filter(Boolean).map(s=>s.split(':')[0]);
  if(params.join()!==expected.join())throw Error('Update parameter contract for '+name);
  code+='\nfunction '+name+signature+fn.body.getText(ast)+'\n';
}
const dir=mkdtempSync(join(tmpdir(),'crm-types-'));
try{
  const path=join(dir,'contracts.ts');
  writeFileSync(path,code);
  execFileSync(process.execPath,['node_modules/typescript/bin/tsc','--strict','--noEmit','--target','ES2022','--lib','ES2022',path],{stdio:'inherit'});
}finally{rmSync(dir,{recursive:true,force:true});}

// Статический анализ Тингли: ESLint по реальным скриптам + проверка типов нескольких чистых функций.
// Запуск: cd .github/crm && node tingli-static.mjs
import {readFileSync, mkdtempSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Linter} from 'eslint';
import ts from 'typescript';

const root = join(import.meta.dirname, '../..');
const read = (f) => readFileSync(join(root, f), 'utf8');
const html = read('tingli/index.html');
const inline = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]).join('\n');

const RULES = {'no-dupe-keys': 'error', 'no-duplicate-case': 'error', 'no-unreachable': 'error',
  'no-unsafe-finally': 'error', 'no-func-assign': 'error', 'no-const-assign': 'error',
  'no-self-assign': 'error', 'no-cond-assign': 'error', 'no-async-promise-executor': 'error'};

// Известные на сегодня нарушения (зафиксировано 30.12.2026): новых быть не должно.
//   no-dupe-keys (35) — дублирующиеся ключи RIK_HINTS (подсказки к вопросам 日课), требуют правки содержания;
//   no-func-assign (1) — намеренная обёртка openPart для shadowing-enhance (строка около 71722).
const KNOWN = {'no-dupe-keys': 35, 'no-func-assign': 1};

const lint = new Linter();
const OFFLINE_JS = /<script src="(offline\.[^"?]+\.js)/.exec(html)[1];
const files = [['tingli/index.html (inline)', inline, 'script'], ['tingli/sw.js', read('tingli/sw.js'), 'script'],
  ['tingli/sync-core.js', read('tingli/sync-core.js'), 'script'], ['tingli/sync-check.js', read('tingli/sync-check.js'), 'script'],
  ['tingli/conflicts-restore.js', read('tingli/conflicts-restore.js'), 'script'], ['tingli/' + OFFLINE_JS, read('tingli/' + OFFLINE_JS), 'script']];
const counts = {};
let failed = false;
for (const [name, code, sourceType] of files) {
  const msgs = lint.verify(code, {languageOptions: {sourceType}, rules: RULES});
  for (const m of msgs) {
    const key = name + ':' + m.ruleId;
    counts[key] = (counts[key] || 0) + 1;
    console.error(`[lint] ${name}:${m.line} ${m.ruleId} ${m.message}`);
  }
}
for (const [key, n] of Object.entries(counts)) {
  const rule = key.split(':').pop();
  const allowed = key.startsWith('tingli/index.html') ? (KNOWN[rule] || 0) : 0;
  if (n > allowed) { console.error(`[lint] новых нарушений ${key}: ${n} (разрешено ${allowed})`); failed = true; }
}

// Типы: тонкие контракты для чистых функций (реальные тела функций, не копии)
const ast = ts.createSourceFile('tingli-index.js', inline, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
const contract = `
type Word={zh?:string,py?:string,ru?:string};
declare const curUnit:{unit:number}, curPart:{id:number};
`;
const wanted = {
  hwKey: '(unitN:number, partId:number, i:number):string',
  dueKey: '(unitN:number, partId:number):string',
  voiceHwFlagKey: '(unitN:number, partId:number):string',
  crsHwKey: '(unit:number, partId:number):string'
};
let code = contract;
for (const [name, sig] of Object.entries(wanted)) {
  const nodes = ast.statements.filter((n) => ts.isFunctionDeclaration(n) && n.name?.text === name);
  if (nodes.length !== 1) throw Error('Ожидалось одно определение функции ' + name + ', найдено ' + nodes.length);
  const fn = nodes[0];
  code += 'function ' + name + sig + fn.body.getText(ast) + '\n';
}
const dir = mkdtempSync(join(tmpdir(), 'tingli-types-'));
try {
  writeFileSync(join(dir, 'contracts.ts'), code);
  const program = ts.createProgram([join(dir, 'contracts.ts')], {strict: false, noEmit: true, skipLibCheck: true, target: ts.ScriptTarget.ES2020});
  const diags = ts.getPreEmitDiagnostics(program).filter((d) => d.file && d.file.fileName.includes('contracts.ts'));
  for (const d of diags) {
    console.error('[type]', ts.flattenDiagnosticMessageText(d.messageText, ' '));
    failed = true;
  }
} finally { rmSync(dir, {recursive: true, force: true}); }

if (failed) process.exit(1);
console.log('Статический анализ Тингли: новых нарушений нет' + (Object.keys(counts).length ? ' (известные: ' + JSON.stringify(counts) + ')' : ''));

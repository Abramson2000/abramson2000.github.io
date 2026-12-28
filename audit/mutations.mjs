#!/usr/bin/env node
// Этап 1: автоматические мутационные проверки (аудит CI «Базы»).
// Для каждой мутации правит файл, гоняет тесты и ждёт падения; файл восстанавливает.
// Запуск:  node audit/mutations.mjs [--ui]   (--ui: гонять и браузерные сценарии)
// Код выхода 1 — если хоть одна мутация выжила (тесты её не заметили).
import {readFileSync, writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const withUi = process.argv.includes('--ui');
const CHROME = process.env.CHROME || '';

const MUTATIONS = [
  {id: 'note-insert-off', file: 'index.html', ui: true, name: 'не сохранять новую заметку',
   find: "const { error } = await sb.from('notes').insert({ clinic_id: cid, text: txt, author_email: (u && u.email) || null, author_name: myManagerName() || (u && u.email) || null });",
   repl: "const error = null;"},
  {id: 'note-author-blank', file: 'index.html', ui: true, name: 'не передавать автора заметки',
   find: "author_email: (u && u.email) || null,", repl: "author_email: null,"},
  {id: 'note-update-off', file: 'index.html', ui: true, name: 'не применять правку заметки',
   find: "const { error } = await sb.from('notes').update({ text: txt }).eq('id', noteId);",
   repl: "const error = null;"},
  {id: 'note-del-off', file: 'index.html', ui: true, name: 'не удалять заметку',
   find: "const { error } = await sb.from('notes').delete().eq('id', id);",
   repl: "const error = null;"},
  {id: 'double-save-guard-off', file: 'index.html', ui: true, name: 'снять защиту от двойного нажатия (все 3: busy, disabled в onSaveClick, disabled в fn)',
   find: "    if (btn.dataset.busy === '1') return;\n    btn.dataset.busy = '1';\n    btn.disabled = true;\n",
   repl: "    /* mutant: no double-save guard */\n",
   find2: "    btn.disabled = true;\n    try {\n      if (noteId) {\n        const { error } = await sb.from('notes').update({ text: txt }).eq('id', noteId);",
   repl2: "    try {\n      if (noteId) {\n        const { error } = await sb.from('notes').update({ text: txt }).eq('id', noteId);"},
  {id: 'invalidate-notes-off', file: 'index.html', ui: true, name: 'не сбрасывать кэш заметок после записи',
   find: "if (t === 'notes') {\n    dropKeys(k => k === 'nt:all' || k.indexOf('nt:') === 0);",
   repl: "if (t === 'notes') {\n    return;"},
  {id: 'queue-add-off', file: 'sw.js', name: 'не ставить офлайн-правку в очередь',
   find: "  await qAdd(item);\n", repl: "  /* mutant */\n"},
  {id: 'temp-id-map-off', file: 'sw.js', name: 'не подставлять настоящий id вместо временного',
   find: "      const url = mapIds(it.url, map);", repl: "      const url = it.url;"},
  {id: 'cache-clear-on-activate', file: 'sw.js', name: 'очищать очередь при активации нового воркера',
   find: "    await flushQueue();\n  })());\n});\n\nself.addEventListener('message'",
   repl: "    await qClear();\n  })());\n});\n\nself.addEventListener('message'"},
  {id: 'queue-4xx-continue', file: 'sw.js', name: 'продолжать отправку очереди после 4xx',
   find: "          blocked = r.status; failed++;\n          break;", repl: "          blocked = r.status; failed++; continue;"},
  {id: 'flush-foreign-token', file: 'sw.js', name: 'отправлять чужую правку с новым токеном',
   find: "if (owner && owner === authSubject(authorization)) headers.authorization = authorization;",
   repl: "if (authorization) headers.authorization = authorization;"},
  {id: 'rest-500-ok', file: 'sw.js', name: 'считать 500 успехом (не ставить в очередь)',
   find: "    if (r.status < 500) return r;", repl: "    return r;"}
];

function run(cmd, args, opts = {}) {
  return spawnSync(cmd, args, Object.assign({encoding: 'utf8', timeout: 300000}, opts));
}
function nodeTests() {
  const files = ['tests/sync/crm-offline.test.cjs', 'tests/sync/crm-ui-628.test.cjs', 'tests/sync/crm-dataprotect.test.cjs'];
  const r = run(process.execPath, ['--test', ...files], {cwd: root});
  const out = (r.stdout || '') + (r.stderr || '');
  const m = out.match(/# fail (\d+)/);
  return {fail: m ? Number(m[1]) : -1};
}
function uiTests() {
  const r = run(process.execPath, ['--test', 'ui.test.js'], {
    cwd: join(root, '.github/crm'),
    env: Object.assign({}, process.env, CHROME ? {CHROME} : {})
  });
  const out = (r.stdout || '') + (r.stderr || '');
  const m = out.match(/# fail (\d+)/);
  const total = out.match(/# tests (\d+)/);
  return {fail: m ? Number(m[1]) : -1, total: total ? Number(total[1]) : 0};
}

const results = [];
let survived = 0;
for (const m of MUTATIONS) {
  const path = join(root, m.file);
  const orig = readFileSync(path, 'utf8');
  if (!orig.includes(m.find)) { results.push({id: m.id, status: 'SKIP: pattern not found'}); continue; }
  let mut = orig.replace(m.find, m.repl);
  if (m.find2) mut = mut.replace(m.find2, m.repl2);
  writeFileSync(path, mut);
  try {
    const n = nodeTests();
    let u = null;
    if (withUi || m.ui) u = uiTests();
    const caught = (n.fail > 0) || (u && u.fail > 0);
    if (!caught) survived++;
    results.push({id: m.id, name: m.name, caught, nodeFail: n.fail, uiFail: u ? u.fail : null});
  } finally {
    writeFileSync(path, orig);
  }
}
console.log('\n=== Мутационные проверки ===');
for (const r of results) console.log((r.caught === undefined ? '—' : r.caught ? 'ПОЙМАН ' : 'ВЫЖИЛ  ') + r.id + (r.name ? ' — ' + r.name : '') + (r.id && r.status ? ' [' + r.status + ']' : ''));
console.log('выжило: ' + survived);
process.exitCode = survived ? 1 : 0;

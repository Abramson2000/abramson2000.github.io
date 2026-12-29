#!/usr/bin/env node
// Этап 1: автоматические мутационные проверки (аудит CI «Базы»).
// Что делает: снимает контрольный зелёный прогон, затем по очереди ломает код
// (шаблон обязан примениться ровно так, как задумано), гоняет тесты с ЯВНЫМ TAP
// и проверяет коды выхода, число выполненных тестов и таймауты. Файл восстанавливается.
// Код выхода 1 — если baseline не зелёный, шаблон не применился (SKIP), тесты
// не досчитались, процесс упал/завис или мутация выжила.
// Запуск: node audit/mutations.mjs [--ui] [--only=id,id]
import {readFileSync, writeFileSync, readdirSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const crmDir = join(root, '.github/crm');
const CHROME = process.env.CHROME || '';
const withUi = process.argv.includes('--ui');
const onlyArg = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7);
const only = onlyArg ? new Set(onlyArg.split(',')) : null;
const TIMEOUT_MS = 300000;

// --- файлы тестов -----------------------------------------------------------
const nodeFiles = readdirSync(join(root, 'tests/sync')).filter((f) => /^crm-.*\.test\.cjs$/.test(f)).sort()
  .map((f) => join('tests/sync', f));
const uiFiles = readdirSync(crmDir).filter((f) => /\.test\.js$/i.test(f)).sort();

// --- мутации ----------------------------------------------------------------
// Обязательные: каждая должна примениться и быть ПОЙМАНА. Ни одна не может быть пропущена.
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
  // --- адресность: правка/удаление чужой или неверной записи (независимый аудит) ---
  {id: 'note-update-id1', file: 'index.html', ui: true, name: 'правка заметки всегда пишет id=1',
   find: "await sb.from('notes').update({ text: txt }).eq('id', noteId);",
   repl: "await sb.from('notes').update({ text: txt }).eq('id', 1);"},
  {id: 'note-delete-id1', file: 'index.html', ui: true, name: 'удаление заметки всегда по id=1',
   find: "const { error } = await sb.from('notes').delete().eq('id', id);",
   repl: "const { error } = await sb.from('notes').delete().eq('id', 1);"},
  {id: 'note-error-closes-modal', file: 'index.html', ui: true, name: 'при ошибке сохранения заметки окно закрывается (текст теряется)',
   find: "      toast('⚠️ Не сохранилось: ' + ((e && e.message) || e));\n      btn.disabled = false;\n    }\n  });\n}\nfunction hydrateCard",
   repl: "      toast('⚠️ Не сохранилось: ' + ((e && e.message) || e));\n      closeModal();\n      btn.disabled = false;\n    }\n  });\n}\nfunction hydrateCard"},
  // --- sw.js ---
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
   find: "    if (r.status < 500) return r;", repl: "    return r;"},
  // --- автосинхронизация в приложении (независимый аудит: проходило все 74 теста) ---
  {id: 'offflush-off', file: 'index.html', ui: true, name: 'offFlush ничего не делает — очередь не уходит',
   find: "async function offFlush() {\n", repl: "async function offFlush() {\n  return; // mutant\n"},
  {id: 'flush-command-renamed', file: 'sw.js', ui: true, name: 'команда flush переименована — приложение не может запустить синхронизацию',
   find: "  if (d.type === 'flush') {", repl: "  if (d.type === 'flush-renamed') {"},
  {id: 'online-handler-off', file: 'index.html', ui: true, name: 'возврат сети не запускает синхронизацию (нет offFlush на online)',
   find: "window.addEventListener('online', () => { offRender(); offFlush(); });",
   repl: "window.addEventListener('online', () => { offRender(); });"}
];

// --- прогон тестов ----------------------------------------------------------
function runSuite(kind) {
  const args = kind === 'node'
    ? ['--test', '--test-reporter=tap', ...nodeFiles]
    : ['--test', '--test-reporter=tap', ...uiFiles];
  const cwd = kind === 'node' ? root : crmDir;
  const r = spawnSync(process.execPath, args, {
    cwd, encoding: 'utf8', timeout: TIMEOUT_MS, maxBuffer: 64 * 1024 * 1024,
    env: Object.assign({}, process.env, CHROME ? {CHROME} : {})
  });
  const out = (r.stdout || '') + (r.stderr || '');
  const num = (re) => { const m = out.match(re); return m ? Number(m[1]) : null; };
  return {
    exitCode: r.status === null ? -1 : r.status,
    signal: r.signal || null,
    timedOut: !!(r.error && r.error.code === 'ETIMEDOUT') || (r.signal === 'SIGTERM' && r.status === null),
    tests: num(/^# tests (\d+)$/m), pass: num(/^# pass (\d+)$/m), fail: num(/^# fail (\d+)$/m),
    skipped: num(/^# skipped (\d+)$/m), cancelled: num(/^# cancelled (\d+)$/m),
    tail: out.split('\n').filter((l) => /^not ok |^# (tests|pass|fail|skipped|cancelled) /.test(l)).slice(0, 40)
  };
}
const isGreen = (r) => r.exitCode === 0 && r.fail === 0 && r.tests > 0 && !r.timedOut;
const digest = (s) => createHash('sha256').update(s).digest('hex').slice(0, 12);

let problems = 0;
const log = (s) => process.stdout.write(s + '\n');

// 1) контрольный зелёный прогон
log('=== Контрольный прогон (baseline) ===');
const baseNode = runSuite('node');
const baseUi = withUi || true ? runSuite('ui') : null;
log(`node: exit=${baseNode.exitCode} tests=${baseNode.tests} pass=${baseNode.pass} fail=${baseNode.fail}`);
log(`ui:   exit=${baseUi.exitCode} tests=${baseUi.tests} pass=${baseUi.pass} fail=${baseUi.fail} files=${uiFiles.join(',')}`);
if (!isGreen(baseNode)) { log('!! baseline node НЕ зелёный'); problems++; }
if (!isGreen(baseUi)) { log('!! baseline ui НЕ зелёный'); problems++; }
if (problems) { log('Baseline не зелёный — мутации не запускаю.'); process.exit(1); }

// 2) мутации
const results = [];
let survived = 0;
for (const m of MUTATIONS) {
  if (only && !only.has(m.id)) continue;
  const path = join(root, m.file);
  const orig = readFileSync(path, 'utf8');
  const h0 = digest(orig);
  const res = {id: m.id, name: m.name, status: 'unknown'};
  // применение шаблона
  const cnt = orig.split(m.find).length - 1;
  if (cnt === 0) { res.status = 'SKIP: шаблон не найден'; }
  else {
    // заменяем ВСЕ вхождения шаблона (например, две точки вставки заметки),
    // чтобы мутация снимала слой целиком
    let mut = orig.split(m.find).join(m.repl);
    if (m.find2) {
      const c2 = mut.split(m.find2).length - 1;
      if (c2 === 0) { res.status = 'SKIP: второй шаблон не найден'; mut = null; }
      else mut = mut.split(m.find2).join(m.repl2);
    }
    if (mut !== null && mut === orig) { res.status = 'SKIP: замена ничего не изменила'; mut = null; }
    if (mut !== null) {
      writeFileSync(path, mut);
      try {
        const n = runSuite('node');
        const u = runSuite('ui');
        res.node = {exit: n.exitCode, tests: n.tests, fail: n.fail, timedOut: n.timedOut};
        res.ui = {exit: u.exitCode, tests: u.tests, fail: u.fail, timedOut: u.timedOut};
        res.nodeFail = n.fail; res.uiFail = u.fail;
        const nodeFullyRan = n.tests === baseNode.tests;
        const uiFullyRan = u.tests === baseUi.tests;
        if (n.timedOut || u.timedOut) res.status = 'TIMEOUT';
        else if (!nodeFullyRan || !uiFullyRan) res.status = 'НЕДОСЧЁТ ТЕСТОВ (запуск прерван?)';
        else if (n.exitCode === 0 && u.exitCode === 0) res.status = 'ВЫЖИЛА';
        else if (u.fail > 0) res.status = 'ПОЙМАНА (ui)';
        else if (n.fail > 0) res.status = 'ПОЙМАНА (node)';
        else res.status = 'КРАСНЫЙ БЕЗ FAIL (проверить вывод)';
      } finally {
        writeFileSync(path, orig);
        const back = digest(readFileSync(path, 'utf8'));
        if (back !== h0) { throw new Error('файл не восстановлен: ' + m.file); }
      }
    }
  }
  if (!/^ПОЙМАНА/.test(res.status)) { survived++; }
  results.push(res);
  log(`${res.status.startsWith('ПОЙМАНА') ? 'ok ' : 'NOT'} ${res.id} — ${res.name || ''} [${res.status}]` +
      (res.nodeFail != null ? ` node:${res.nodeFail} ui:${res.uiFail}` : ''));
}

log('\n=== Итог ===');
log('мутаций: ' + results.length + ', поймано: ' + results.filter((r) => r.status.startsWith('ПОЙМАНА')).length + ', не поймано: ' + survived);
const skips = results.filter((r) => /^SKIP/.test(r.status));
if (skips.length) log('!! пропущены обязательные мутации: ' + skips.map((r) => r.id).join(', '));
process.exitCode = (survived || skips.length) ? 1 : 0;

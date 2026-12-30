#!/usr/bin/env node
// Мутационные проверки тестов Тингли: каждая поломка обязана быть поймана тестами.
// Для каждой мутации: шаблон применяется ровно один раз, гоняется нужный тест
// (node --test с явным TAP), снимается код выхода; файл восстанавливается.
// Код выхода 1 — если baseline не зелёный, шаблон не применился или мутация выжила.
// Запуск: node audit/tingli/mutations.mjs [--only=id,id]
import {readFileSync, writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const onlyArg = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7);
const only = onlyArg ? new Set(onlyArg.split(',')) : null;
const TIMEOUT_MS = 240000;

const MUTATIONS = [
  {id: 'schedule-field-merge', file: 'tingli/sync-core.js', name: 'расписание сливается по полям (фантом 11.01 12:00)',
   find: "      if (key === 'tingli-schedule-v1') return JSON.stringify(mergeScheduleConflict(b, l, r));\n",
   repl: "",
   test: 'tests/sync/sync.test.cjs', pattern: 'conflicting move'},
  {id: 'hw-remote-wins-off', file: 'tingli/sync-core.js', name: 'устаревший ответ ДЗ снова затирает новый',
   find: "    if (/^tingli-(hw|fill)-\\d+-\\d+-\\d+$/.test(key)) return remoteRaw;\n",
   repl: "",
   test: 'tests/sync/sync.test.cjs', pattern: 'stale homework answer'},
  {id: 'conflict-journal-off', file: 'tingli/sync-core.js', name: 'движок не сообщает о конфликте двух версий',
   find: "        const conflicted = local !== null && remote !== null && local !== remote && base !== undefined && local !== base && remote !== base;",
   repl: "        const conflicted = false;",
   test: 'tests/sync/sync.test.cjs', pattern: 'both versions of a conflicting'},
  {id: 'manifest-drop-media', file: 'tingli/offline-manifest.6.144.0.json', name: 'из манифеста пропадает один файл',
   find: '{\n   "url": "https://raw.githubusercontent.com/Abramson2000/tingli-media/main/audio/1-4.mp3",',
   repl: '{\n   "url": "https://raw.githubusercontent.com/Abramson2000/tingli-media/main/audio/1-4.mp3", "x": 1,\n   "y": 2},\n  {\n   "url": "https://raw.githubusercontent.com/Abramson2000/tingli-media/main/audio/1-4.mp3",',
   test: 'tests/sync/tingli-offline.test.cjs', pattern: 'offline manifest includes every'},
  {id: 'status-ready-always', file: 'tingli/sw.js', name: 'готовность офлайна всегда true',
   find: 'ready: have === total && !outdated',
   repl: 'ready: true',
   test: 'tests/sync/tingli-offline.test.cjs', pattern: 'offline status keeps the complete manifest'},
  {id: 'rik-open-guard-off', file: 'tingli/index.html', name: 'синк снова выкидывает из открытого урока 日课',
   find: '    if (window.RIK_OPEN) return;\n',
   repl: '',
   test: 'tests/sync/tingli-history-regressions.test.cjs', pattern: 'D-T-08'},
  {id: 'ghost-marks-unconditional', file: 'tingli/index.html', name: 'чистка снова стирает свежие отметки 日课',
   find: '        if (t && t < LIMIT) { delete raw[pair.n]; changed = true; }',
   repl: '        if (t) { delete raw[pair.n]; changed = true; }',
   test: 'tests/sync/tingli-history-regressions.test.cjs', pattern: 'ghost grammar marks'},
  {id: 'rik-key-no-prefix', file: 'tingli/index.html', name: 'ключ прогресса 日课 без префикса tingli-',
   find: "const RIK_SKEY = 'tingli-rik-v2';",
   repl: "const RIK_SKEY = 'rik_progress_v2';",
   test: 'tests/sync/tingli-history-regressions.test.cjs', pattern: 'D-T-11'},
  {id: 'journal-write-off', file: 'tingli/index.html', name: 'журнал конфликтов не пишется',
   find: "function keepSyncConflict(k, local, remote) {\n  if (!/^tingli-(hw-|fill-|due-|record|schedule-v1)/.test(k) || local===remote) return;",
   repl: "function keepSyncConflict(k, local, remote) {\n  return;\n  if (!/^tingli-(hw-|fill-|due-|record|schedule-v1)/.test(k) || local===remote) return;",
   test: 'tests/sync/tingli-backup-restore.test.cjs', pattern: 'written to the conflict journal'},
  {id: 'restore-lesson-off', file: 'tingli/conflicts-restore.js', name: 'возврат версии занятия ничего не меняет',
   find: "  function restoreLesson(currentJSON, adoptedJSON, id) {\n    var cur = parse(currentJSON) || {}, ad = parse(adoptedJSON) || {};",
   repl: "  function restoreLesson(currentJSON, adoptedJSON, id) {\n    if (currentJSON) return currentJSON;\n    var cur = parse(currentJSON) || {}, ad = parse(adoptedJSON) || {};",
   test: 'tests/sync/tingli-conflicts-restore.test.cjs', pattern: 'restoring one lesson'},
  {id: 'integrity-off', file: 'tingli/sw.js', name: 'целостность скачанных файлов не проверяется',
   find: "async function verifyAsset(response, revision, bytes) {\n  if (!revision) return;",
   repl: "async function verifyAsset(response, revision, bytes) {\n  return;\n  if (!revision) return;",
   test: 'tests/sync/tingli-offline.test.cjs', pattern: 'tampered media file'},
  {id: 'hex-compare-off', file: 'tingli/sw.js', name: 'сравнение SHA-1 с ревизией отключено (ловится только размер)',
   find: "  if (hex !== revision) throw Error('Файл повреждён: ревизия не совпала');\n",
   repl: "  /* mutant: hash compare off */\n",
   test: 'tests/sync/tingli-offline.test.cjs', pattern: 'wrong content of the right length'},
  {id: 'restore-setitem-off', file: 'tingli/conflicts-restore.js', name: 'возврат занятия не записывает расписание',
   find: "    storage.setItem(item.key, next);\n",
   repl: "    /* mutant: no write */\n",
   test: 'tests/sync/tingli-conflicts-restore.test.cjs', pattern: 'restoring one lesson keeps'},
  {id: 'fill-not-plain', file: 'backend/tingli-worker/worker.js', name: 'воркер не принимает текстовые пропуски tingli-fill',
   find: "const plainKey = /^tingli-(hw-\\d+-\\d+-\\d+|fill-\\d+-\\d+-\\d+|due-\\d+-\\d+)$/.test(input.key);",
   repl: "const plainKey = /^tingli-(hw-\\d+-\\d+-\\d+|due-\\d+-\\d+)$/.test(input.key);",
   test: 'tests/sync/tingli-review-6598.test.cjs', pattern: 'Ввод иероглифов'},
  {id: 'one-key-blocks-all', file: 'tingli/sync-core.js', name: 'отвергнутый ключ снова блокирует остальные',
   find: "        if (rejection(msg)) { rejectKey(msg); return; }",
   repl: "        if (false) { rejectKey(msg); return; }",
   test: 'tests/sync/sync.test.cjs', pattern: 'rejected by the server'},
  {id: 'status-saved-ignores-bad', file: 'tingli/sync-core.js', name: 'общий статус «сохранено» при неотправленных изменениях',
   find: "      if (badKeys.length) status('offline', 'не отправлено: ' + badKeys.length + (state.bad[badKeys[0]].error ? ' — ' + state.bad[badKeys[0]].error : ''));\n      else status('saved');",
   repl: "      status('saved');",
   test: 'tests/sync/tingli-review-df9e949.test.cjs', pattern: '400 must not show full success'},
  {id: 'bad-skip-forever', file: 'tingli/sync-core.js', name: 'отвергнутый ключ не перечитывается при новой ревизии облака',
   find: "      const badSkip = key => state.bad && state.bad[key] && state.bad[key].local === config.get(key) &&\n        (+state.bad[key].rev || 0) === (+catalog.revisions[key] || 0);",
   repl: "      const badSkip = key => state.bad && state.bad[key] && state.bad[key].local === config.get(key);",
   test: 'tests/sync/tingli-review-df9e949.test.cjs', pattern: 'new remote value after 400'},
  {id: 'verify-deep-off', file: 'tingli/sw.js', name: 'явная проверка не пересчитывает содержимое кэша',
   find: "      if (deep) { try { await verifyAsset(hit.clone(), item.revision, item.bytes); } catch (_) { damaged = true; } }",
   repl: "      if (false) { try { await verifyAsset(hit.clone(), item.revision, item.bytes); } catch (_) { damaged = true; } }",
   test: 'tests/sync/tingli-offline.test.cjs', pattern: 'explicit verify re-checks'},
];

function runTests(file, pattern) {
  const args = ['--test', '--test-reporter=tap'];
  if (pattern) args.push('--test-name-pattern', pattern);
  args.push(file);
  const r = spawnSync('node', args, {cwd: root, timeout: TIMEOUT_MS, encoding: 'utf8'});
  const out = (r.stdout || '') + (r.stderr || '');
  const tests = +( /# tests (\d+)/.exec(out) || [])[1] || 0;
  const pass = +( /# pass (\d+)/.exec(out) || [])[1] || 0;
  const fail = +( /# fail (\d+)/.exec(out) || [])[1] || 0;
  return {status: r.status, tests, pass, fail, out, timedOut: !!(r.error && r.error.code === 'ETIMEDOUT')};
}

let bad = 0;
for (const m of MUTATIONS) {
  if (only && !only.has(m.id)) continue;
  const path = join(root, m.file);
  const orig = readFileSync(path, 'utf8');
  const n = orig.split(m.find).length - 1;
  if (n !== 1) { console.log(`[SKIP] ${m.id}: шаблон найден ${n} раз`); bad++; continue; }
  const base = runTests(m.test, m.pattern);
  if (base.status !== 0 || base.fail !== 0 || base.tests === 0) { console.log(`[BAD BASELINE] ${m.id}: ${JSON.stringify(base).slice(0, 200)}`); bad++; continue; }
  writeFileSync(path, orig.replace(m.find, m.repl));
  let r;
  try { r = runTests(m.test, m.pattern); } finally { writeFileSync(path, orig); }
  if (r.timedOut) { console.log(`[TIMEOUT] ${m.id}: ${m.name} — тест завис после поломки, это не «поймано»`); bad++; }
  else if (r.fail > 0) console.log(`[CAUGHT] ${m.id}: ${m.name} — упало ${r.fail} из ${r.tests}`);
  else { console.log(`[SURVIVED] ${m.id}: ${m.name}`); bad++; }
}
console.log(bad ? `ПРОВАЛ: проблемных мутаций ${bad}` : 'Все мутации пойманы');
process.exit(bad ? 1 : 0);

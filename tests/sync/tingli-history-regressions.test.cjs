// Регрессионные тесты на исторические дефекты Тингли (audit/tingli/defects-registry.csv).
const test = require('node:test'), assert = require('node:assert/strict'), vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const {execFileSync} = require('node:child_process');
const {surface} = require('./app-smoke.cjs');
const root = path.resolve(__dirname, '../..');
const html = fs.readFileSync(path.join(root, 'tingli/index.html'), 'utf8');
const fresh = () => surface('tingli', {quiet: true, exercise: false});
const run = (s, js) => vm.runInContext(js, s.ctx);

test('D-T-08: a background sync does not throw the user out of an open daily-grammar lesson', () => {
  const s = fresh();
  run(s, "window.__ref=0;window.__tm=null;refreshAfterMan=function(){window.__ref++;};setTimeout=function(f){window.__tm=f;return 1;};window.RIK_OPEN=true;tingliSyncChanged('tingli-progress-v1');if(window.__tm)window.__tm();");
  assert.equal(run(s, 'window.__ref'), 0, 'при открытом уроке 日课 перерисовки нет');
  run(s, "window.RIK_OPEN=false;tingliSyncChanged('tingli-progress-v1');if(window.__tm)window.__tm();");
  assert.equal(run(s, 'window.__ref'), 1, 'вне урока перерисовка происходит');
});

test('D-T-09/D-T-13: ghost grammar marks — old false marks removed, recently passed lessons kept', () => {
  const s0 = fresh();
  const bad = JSON.parse(run(s0, "JSON.stringify(RIK_UNITS.filter(function(u){return /С тех пор|Всё-таки/.test(u.ru);}).map(function(u){return u.n;}))"));
  assert.ok(bad.length >= 2, 'в списке есть темы «С тех пор…» и «Всё-таки…»');
  const OLD = Date.parse('2026-11-01T10:00:00+03:00'), NOW = Date.now();
  const seed = {'tingli-rik-v2': JSON.stringify({[bad[0]]: {ok: true, last: OLD, at: OLD, tried: OLD}, [bad[1]]: {ok: true, last: NOW, at: NOW, tried: NOW}}), 'tingli-rik-migr-v2': '1'};
  const s = surface('tingli', {quiet: true, exercise: false, seed});
  const prog = JSON.parse(run(s, "localStorage.getItem('tingli-rik-v2')"));
  assert.equal(prog[bad[0]], undefined, 'старая ложная отметка убрана');
  assert.ok(prog[bad[1]], 'свежая честная отметка сохранена');
});

test('D-T-10: offline audio is found in the durable media cache, not only in the old audio cache', async () => {
  const s = fresh();
  run(s, "globalThis.caches={keys:async function(){return ['tingli-media-v1'];},open:async function(name){return {match:async function(){return name==='tingli-media-v1'?new Response('audio-bytes'):null;}};}};");
  const url = 'https://raw.githubusercontent.com/Abramson2000/tingli-media/main/audio/1-4.mp3?v=6.144.0';
  const got = await run(s, "audioFromCaches(" + JSON.stringify(url) + ").then(function(r){return r?true:false;});");
  assert.equal(got, true);
});

test('D-T-11: daily-grammar progress lives in a key the cloud accepts (tingli- prefix)', () => {
  const s = fresh();
  assert.match(run(s, 'RIK_PKEY'), /^tingli-/);
  assert.equal(run(s, 'tingliSyncKey(RIK_PKEY)'), true);
});

test('D-T-14: start-up undo removes failed attempts inside the window and never mutates the source', () => {
  const s = fresh();
  const t0 = Date.parse('2026-11-29T10:00:00+03:00'), out0 = Date.parse('2026-12-29T10:00:00+03:00');
  run(s, "window.__src={'1':{ok:false,last:" + t0 + "},'2':{ok:true,last:" + t0 + "},'3':{ok:false,last:" + out0 + "}};window.__out=rikStripTodayProg(window.__src);");
  assert.equal(run(s, 'Object.keys(window.__src).length'), 3, 'исходные записи не изменены');
  assert.equal(run(s, "JSON.stringify(Object.keys(window.__out))"), JSON.stringify(['2', '3']));
});

test('D-T-15: body fonts cover the rare course glyphs (绊, 饽)', (t) => {
  const py = "from fontTools.ttLib import TTFont\nfor f in ['tingli/fonts/kai-cn.woff2','tingli/fonts/simsun-subset.woff2']:\n    c=TTFont(f).getBestCmap()\n    assert all(ord(ch) in c for ch in '绊饽'), f\nprint('ok')";
  let out;
  try { out = execFileSync('python3', ['-c', py], {cwd: root, stdio: ['ignore', 'pipe', 'pipe']}); }
  catch (e) { if (/ModuleNotFoundError/.test(String(e.stderr))) { t.skip('fontTools недоступен'); return; } throw e; }
  assert.equal(out.toString().trim(), 'ok');
});

test('D-T-18: every @font-face of the app points to an existing font file', () => {
  const faces = [...html.matchAll(/@font-face\s*\{[^}]*?src:\s*url\(['"]?([^'")?]+)/g)].map(m => m[1]);
  assert.ok(faces.length >= 4, 'найдены правила @font-face');
  for (const f of faces) assert.ok(fs.existsSync(path.join(root, 'tingli', f)), 'нет файла шрифта: ' + f);
});

test('D-T-12: hints do not reveal the answer before the check', () => {
  const s = fresh();
  run(s, "rikAvailable=function(){return true;};openRik(1,false);");
  const markup = s.el('app').innerHTML;
  assert.ok(markup.includes('rik-q'), 'экран урока 日课 отрисован');
  assert.ok(!markup.includes('rik-q-why-hint') && !markup.includes('Почему:'), 'подсказки до проверки не видны');
});

test('D-T-17: a broken audio cache entry is recovered from the network', async () => {
  const s = fresh();
  run(s, "globalThis.caches={keys:async function(){return ['tingli-audio-v1'];},open:async function(){return {match:async function(){return new Response('broken',{status:404});}};}};globalThis.fetch=async function(){return new Response('good-audio');};");
  const url = await run(s, "getAudioUrl('1-4.mp3')");
  assert.match(String(url), /^blob:/);
});

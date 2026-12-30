// Восстановление прогресса Тингли: переустановка, повреждённое хранилище, сбой синхронизации, суточные бэкапы воркера.
const test = require('node:test'), assert = require('node:assert/strict'), vm = require('node:vm');
const {DatabaseSync} = require('node:sqlite');
const {pathToFileURL} = require('node:url');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const Core = require(path.join(root, 'tingli/sync-core.js'));
const {surface} = require('./app-smoke.cjs');
const run = (s, js) => vm.runInContext(js, s.ctx);
let worker;
const ready = import(pathToFileURL(path.join(root, 'backend/tingli-worker/worker.js'))).then((m) => worker = m.default);

function cloud() {
  const rows = new Map(), revisions = new Map();
  const fetch = async (url, opts = {}) => {
    const u = new URL(String(url));
    let out, status = 200;
    if (u.searchParams.has('list')) out = {ok: true, revisions: Object.fromEntries(revisions)};
    else if (u.searchParams.has('keys')) out = {ok: true, records: Object.fromEntries(u.searchParams.get('keys').split(',').map((k) => [k, {value: rows.get(k) ?? null, rev: revisions.get(k) || 0}]))};
    else if (opts.method === 'POST' && u.pathname === '/api/sync') {
      const {key, base, value} = JSON.parse(opts.body), remote = rows.get(key) ?? null;
      if (base !== remote) {status = 409; out = {ok: false, value: remote, rev: revisions.get(key) || 0};}
      else {rows.set(key, value); revisions.set(key, (revisions.get(key) || 0) + 1); out = {ok: true, value, rev: revisions.get(key)};}
    } else out = {ok: false};
    return new Response(JSON.stringify(out), {status});
  };
  return {rows, fetch};
}

test('reinstall: a fresh device restores all progress from the cloud', async () => {
  const c = cloud();
  const a = surface('tingli', {quiet: true, exercise: false, fetch: c.fetch});
  run(a, "crsFormSave(null,{program:'mine',teacher:'',dur:60,tz:CRS_TZ_DEF,link:'',place:'',pass:'',note:'бэкап',unit:'',part:'',remOn:false,remOffsets:[],repeatOn:false,days:[],every:1,date:'2027-03-01',time:'09:00'});" +
    "saveLocal(hwKey(109,6,0),'ответ из облака');dictAdd([{zh:'词',py:'ci',ru:'слово'}]);saveFavs(['109:6:0']);rikSave(1,true,false);");
  assert.equal(await run(a, 'tingliSync.run()'), true);
  // «переустановка»: пустое хранилище, тот же аккаунт
  const fresh = surface('tingli', {quiet: true, exercise: false, fetch: c.fetch});
  assert.equal(await run(fresh, 'tingliSync.run()'), true);
  assert.equal(run(fresh, 'hwLoad(109,6,0)'), 'ответ из облака');
  assert.equal(run(fresh, 'Object.keys(crsStore().lessons).length'), 1);
  assert.equal(run(fresh, 'dictLoad().length'), 1);
  assert.equal(run(fresh, 'loadFavs().length'), 1);
  assert.equal(run(fresh, 'rikProgress()[1].ok'), true);
});

test('a corrupted local value is healed from the cloud and never pushed back broken', async () => {
  const c = cloud();
  const good = JSON.stringify({upd:2, lessons: {l1: {date: '2027-01-10', time: '11:00', upd: 2}}});
  c.rows.set('tingli-schedule-v1', good); c.rows.set('tingli-sync-v2-rev1', 'x');
  const s = surface('tingli', {quiet: true, exercise: false, fetch: c.fetch, seed: {'tingli-schedule-v1': '{битый json'}});
  assert.equal(await run(s, 'tingliSync.run()'), true);
  assert.equal(s.map.get('tingli-schedule-v1'), good, 'устройство получило целую копию из облака');
  assert.equal(c.rows.get('tingli-schedule-v1'), good, 'в облаке осталась целая копия');
});

test('a corrupted cloud value does not overwrite a healthy local copy', () => {
  const base = JSON.stringify({upd:1, lessons: {l1: {date: '2027-01-10', time: '10:00', upd: 1}}});
  const healthy = JSON.stringify({upd:2, lessons: {l1: {date: '2027-01-10', time: '11:00', upd: 2}}});
  assert.equal(Core.reconcile('tingli-schedule-v1', base, healthy, '{битый'), healthy);
});

test('worker daily backup stores a snapshot of every synced key', async () => {
  await ready;
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE kv(key TEXT PRIMARY KEY,value TEXT,updated_at INTEGER)');
  const DB = {prepare(sql) { let args = []; const stmt = {bind(...v) {args = v; return stmt;}, async first() { return db.prepare(sql).get(...args) || null; }, async all() { return {results: db.prepare(sql).all(...args)}; }, async run() { return {meta: db.prepare(sql).run(...args)}; }}; return stmt; }};
  const snaps = [];
  const env = {DB, db, BACKUP_TOKEN: 't', BACKUP: {put: async (k, v) => { snaps.push([k, v]); }}};
  db.prepare('INSERT OR REPLACE INTO kv VALUES(?,?,?)').run('tingli-hw-109-6-0', 'ответ', 1);
  db.prepare('INSERT OR REPLACE INTO kv VALUES(?,?,?)').run('tingli-schedule-v1', '{"upd":1}', 1);
  const r = await worker.fetch(new Request('https://api.crmuro.ru/api/_backup-now?token=t'), env);
  const j = await r.json();
  assert.equal(j.ok, true); assert.equal(j.keys, 2);
  assert.ok(snaps.length === 1 && /^auto\/\d{4}-\d{2}-\d{2}\.json$/.test(snaps[0][0]));
  const payload = JSON.parse(snaps[0][1]);
  assert.equal(payload.rows.length, 2);
  assert.ok(payload.rows.some((x) => x.key === 'tingli-hw-109-6-0' && x.value === 'ответ'));
});

test('a conflicting homework answer is written to the conflict journal with both versions', async () => {
  const c = cloud();
  c.rows.set('tingli-hw-109-6-2', 'облачный ответ');
  const b = surface('tingli', {quiet: true, exercise: false, fetch: c.fetch, seed: {'tingli-hw-109-6-2': 'местный ответ'}});
  assert.equal(await run(b, 'tingliSync.run()'), true);
  const log = JSON.parse(b.map.get('tingli-conflicts-v2') || '[]');
  assert.ok(log.some((x) => x.key === 'tingli-hw-109-6-2' && x.local === 'местный ответ' && x.remote === 'облачный ответ'), 'обе версии в журнале');
});

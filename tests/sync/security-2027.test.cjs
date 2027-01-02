// 2027-01-02, ветка security/audit-2027
// Проверка замка API Тингли: без ключа синхронизации ручки закрыты.
const test = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
let worker;
const ready = import(pathToFileURL(path.join(root, 'backend/tingli-worker/worker.js'))).then(m => worker = m.default);

function dbEnv() {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE kv(key TEXT PRIMARY KEY,value TEXT,updated_at INTEGER)');
  const DB = {
    prepare(sql) {
      let args = [];
      const stmt = { bind(...v) { args = v; return stmt; }, async first() { return db.prepare(sql).get(...args) || null; }, async all() { return { results: db.prepare(sql).all(...args) }; }, async run() { return { meta: db.prepare(sql).run(...args) }; } };
      return stmt;
    }
  };
  return { DB, db };
}

async function call(pathname, opts = {}, key) {
  await ready;
  const env = dbEnv();
  env.SYNC_KEY = 'test-sync-key';
  const headers = Object.assign({}, opts.headers || {});
  if (key) headers['X-Sync-Key'] = key;
  const res = await worker.fetch(new Request('https://api.crmuro.ru' + pathname, { method: opts.method || 'GET', headers, body: opts.body }), env);
  env.db.close();
  return res;
}

test('без ключа синхронизации API закрыт (401)', async () => {
  for (const p of ['/api/sync?list=1', '/api/sync?keys=tingli-schedule-v1', '/api/_report', '/api/tingli-check', '/api/tingli-pron', '/api/china-beautify']) {
    const res = await call(p, { method: p.includes('tingli-check') || p.includes('tingli-pron') || p.includes('beautify') ? 'POST' : 'GET' });
    assert.equal(res.status, 401, p + ' должен быть закрыт');
  }
});

test('неверный ключ — тоже 401', async () => {
  const res = await call('/api/sync?list=1', {}, 'wrong-key-1234');
  assert.equal(res.status, 401);
});

test('правильный ключ пускает: список и чтение', async () => {
  const res = await call('/api/sync?list=1', {}, 'test-sync-key');
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
});

test('ключ можно передать параметром ?k=', async () => {
  const res = await call('/api/sync?list=1&k=test-sync-key');
  assert.equal(res.status, 200);
});

test('если секрет в воркере не задан — API закрыт (fail-closed)', async () => {
  await ready;
  const env = dbEnv();  // без SYNC_KEY
  const res = await worker.fetch(new Request('https://api.crmuro.ru/api/sync?list=1'), env);
  env.db.close();
  assert.equal(res.status, 401);
});

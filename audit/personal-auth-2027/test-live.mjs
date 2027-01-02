// Автоматический end-to-end тест прототипа персональной авторизации.
// Работает по живому mtls-test.crmuro.ru и тестовой D1 personal-auth-test.
// Запуск: node test-live.mjs
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const BASE = 'https://mtls-test.crmuro.ru';
let pass = 0, fail = 0;
const ok = (c, name) => { if (c) { pass++; console.log('  ok  ' + name); } else { fail++; console.log('  FAIL ' + name); } };

function makeLink(note = 'auto') {
  const code = crypto.randomBytes(24).toString('base64url');
  const hash = crypto.createHash('sha256').update(code).digest('hex');
  const now = Date.now();
  const sql = `insert into activations (id, code_hash, created_at, expires_at, device_note) values ('t${crypto.randomBytes(4).toString('hex')}','${hash}',${now},${now + 15 * 60000},'${note}');`;
  execFileSync('npx', ['--no-install', 'wrangler', 'd1', 'execute', 'personal-auth-test', '--remote', '--command', sql], { stdio: 'ignore' });
  return code;
}
function makeExpired() {
  const code = crypto.randomBytes(24).toString('base64url');
  const hash = crypto.createHash('sha256').update(code).digest('hex');
  const now = Date.now();
  const sql = `insert into activations (id, code_hash, created_at, expires_at) values ('e${crypto.randomBytes(4).toString('hex')}','${hash}',${now},${now - 1000});`;
  execFileSync('npx', ['--no-install', 'wrangler', 'd1', 'execute', 'personal-auth-test', '--remote', '--command', sql], { stdio: 'ignore' });
  return code;
}
const api = async (path, opts = {}, cookie = '') => {
  const args = ['-s','-m','40','-D','/tmp/_h.txt','-o','/tmp/_b.json','-w','%{http_code}','-X', opts.method || 'GET',
    '-H','Content-Type: application/json', BASE + path];
  if (cookie) args.push('-H','Cookie: ' + cookie);
  if (opts.body) args.push('-d', opts.body);
  const status = +execFileSync('curl', args).toString().trim();
  const body = JSON.parse(execFileSync('cat', ['/tmp/_b.json']).toString() || '{}');
  const hd = execFileSync('cat', ['/tmp/_h.txt']).toString();
  const m = /set-cookie:\s*([^;\r\n]+)/i.exec(hd);
  return { status, body, cookie: m ? m[1] : '' };
};

console.log('1. Без авторизации');
{
  const s = await api('/api/state');
  ok(s.body.authenticated === false, 'state: не авторизован');
  const p = await api('/api/private');
  ok(p.status === 401, 'private: 401 без cookie');
  const r = await api('/api/devices/revoke', { method: 'POST', body: JSON.stringify({ id: 'x' }) });
  ok(r.status === 401, 'revoke: 401 без cookie');
}

console.log('2. Активация одноразовой ссылкой');
const codeA = makeLink('auto-A');
let cookieA = '';
{
  const a = await api('/api/activate', { method: 'POST', body: JSON.stringify({ code: codeA, name: 'auto-A' }) });
  ok(a.status === 200 && a.body.ok, 'активация проходит');
  ok(a.cookie.startsWith('pa_sid='), 'выдана HttpOnly-cookie сессии');
  cookieA = a.cookie;
  const again = await api('/api/activate', { method: 'POST', body: JSON.stringify({ code: codeA }) });
  ok(again.status === 410, 'повторная активация той же ссылки отвергнута (410)');
  const bad = await api('/api/activate', { method: 'POST', body: JSON.stringify({ code: 'nonsense-code-1234567890' }) });
  ok(bad.status === 404, 'чужой код отвергнут (404)');
  const exp = await api('/api/activate', { method: 'POST', body: JSON.stringify({ code: makeExpired() }) });
  ok(exp.status === 410 && /истёк/i.test(exp.body.error || ''), 'просроченная ссылка отвергнута (410)');
  const st = await api('/api/state', {}, cookieA);
  ok(st.body.authenticated === true, 'сессия действует');
  const pr = await api('/api/private', {}, cookieA);
  ok(pr.status === 200 && pr.body.ok, 'закрытые данные доступны');
}

console.log('3. Второе устройство и отзыв');
let cookieB = '';
let deviceB = '';
{
  const codeB = makeLink('auto-B');
  const b = await api('/api/activate', { method: 'POST', body: JSON.stringify({ code: codeB, name: 'auto-B' }) });
  cookieB = b.cookie; deviceB = b.body.device.id;
  const st = await api('/api/state', {}, cookieA);
  ok((st.body.devices || []).length >= 2, 'список устройств показывает оба');
  const rev = await api('/api/devices/revoke', { method: 'POST', body: JSON.stringify({ id: deviceB }) }, cookieA);
  ok(rev.body.ok === true, 'отзыв второго устройства прошёл');
  const b2 = await api('/api/private', {}, cookieB);
  ok(b2.status === 401, 'отозванное устройство потеряло доступ');
  const a2 = await api('/api/private', {}, cookieA);
  ok(a2.status === 200, 'первое устройство по-прежнему работает');
  const st2 = await api('/api/state', {}, cookieA);
  ok(st2.body.devices.find(d => d.id === deviceB).revoked === true, 'в списке устройство помечено отозванным');
}

console.log('4. Выход');
{
  const out = await api('/api/logout', { method: 'POST', body: '{}' }, cookieA);
  ok(out.body.ok === true, 'выход прошёл');
  const p = await api('/api/private', {}, cookieA);
  ok(p.status === 401, 'после выхода cookie не действует');
}

console.log(`\nИтого: ${pass} ok, ${fail} FAIL`);
process.exit(fail ? 1 : 0);

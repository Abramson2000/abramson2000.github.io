// personal-auth-test — прототип персональной авторизации владельца.
// Одноразовая ссылка активации (#код, 15 минут) → длительная сессия (cookie, 180 дней, скользящее продление)
// → passkey (Face ID / Touch ID) для восстановления после очистки данных → список устройств и отзыв.
// Никаких постоянных ключей в URL, никаких секретов в клиенте.
import {
  generateRegistrationOptions, verifyRegistrationResponse,
  generateAuthenticationOptions, verifyAuthenticationResponse,
} from '@simplewebauthn/server';

const YEAR = 180 * 24 * 3600 * 1000;
const CAP = 60 * 1000;           // срок жизни челленджа: 1 минута
const SESSION_COOKIE = 'pa_sid';

const enc = new TextEncoder();

async function sha256hex(s) {
  const d = await crypto.subtle.digest('SHA-256', enc.encode(s));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}
function b64url(bytes) {
  let s = ''; for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function randToken(n = 32) { return b64url(crypto.getRandomValues(new Uint8Array(n))); }

function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body, null, 1), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extraHeaders },
  });
}
function cookieValue(request, name) {
  const h = request.headers.get('Cookie') || '';
  for (const part of h.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return '';
}
function sidCookie(token, maxAgeSec) {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAgeSec}`;
}
function clearCookie() { return `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`; }

const now = () => Date.now();

/* ---------- сессии ---------- */

async function findSession(env, request) {
  const token = cookieValue(request, SESSION_COOKIE);
  if (!token) return null;
  const hash = await sha256hex(token);
  const s = await env.DB.prepare('select * from sessions where token_hash = ?').bind(hash).first();
  if (!s) return null;
  const dev = await env.DB.prepare('select * from devices where id = ?').bind(s.device_id).first();
  if (!dev || dev.revoked_at) return null;
  if (s.expires_at < now()) return null;
  return { session: s, device: dev, token };
}

// скользящее продление: если до конца меньше 150 дней — продлеваем до 180 и обновляем cookie
async function slide(env, ctx, found) {
  const s = found.session;
  if (s.expires_at - now() > YEAR - 30 * 24 * 3600 * 1000) return null;
  const expires = now() + YEAR;
  ctx.waitUntil(env.DB.prepare('update sessions set expires_at = ?, last_used = ? where id = ?')
    .bind(expires, now(), s.id).run());
  ctx.waitUntil(env.DB.prepare('update devices set last_seen = ? where id = ?').bind(now(), found.device.id).run());
  return sidCookie(found.token, Math.floor(YEAR / 1000));
}

async function newSession(env, deviceId) {
  const token = randToken(32), hash = await sha256hex(token);
  const id = randToken(12);
  await env.DB.prepare('insert into sessions (id, device_id, token_hash, created_at, expires_at, last_used) values (?,?,?,?,?,?)')
    .bind(id, deviceId, hash, now(), now() + YEAR, now()).run();
  return token;
}

/* ---------- обработчики ---------- */

async function activate(request, env, ctx) {
  const { code, name } = await request.json().catch(() => ({}));
  if (!code || typeof code !== 'string' || code.length < 16) return json({ ok: false, error: 'Нет кода активации' }, 400);
  const hash = await sha256hex(code.trim());
  const a = await env.DB.prepare('select * from activations where code_hash = ?').bind(hash).first();
  if (!a) return json({ ok: false, error: 'Ссылка недействительна' }, 404);
  if (a.used_at) return json({ ok: false, error: 'Ссылка уже использована' }, 410);
  if (a.expires_at < now()) return json({ ok: false, error: 'Срок действия ссылки истёк (15 минут)' }, 410);
  const used = await env.DB.prepare('update activations set used_at = ? where id = ? and used_at is null').bind(now(), a.id).run();
  if (used.meta.changes !== 1) return json({ ok: false, error: 'Ссылка уже использована' }, 410);
  const deviceId = randToken(12);
  const devName = String(name || request.headers.get('User-Agent') || 'Устройство').slice(0, 80);
  await env.DB.prepare('insert into devices (id, user_id, name, created_at, last_seen) values (?,?,?,?,?)')
    .bind(deviceId, 'owner', devName, now(), now()).run();
  const token = await newSession(env, deviceId);
  return json({ ok: true, device: { id: deviceId, name: devName } }, 200, { 'Set-Cookie': sidCookie(token, Math.floor(YEAR / 1000)) });
}

async function state(request, env, ctx) {
  const found = await findSession(env, request);
  if (!found) return json({ ok: true, authenticated: false, reason: 'Нет действующей сессии: устройство не активировано или доступ отозван' });
  const renew = await slide(env, ctx, found);
  const devices = await env.DB.prepare('select id, name, created_at, last_seen, revoked_at from devices where user_id = ? order by created_at')
    .bind('owner').all();
  const creds = await env.DB.prepare('select id, device_id, created_at from credentials').all();
  const headers = renew ? { 'Set-Cookie': renew } : {};
  return json({
    ok: true, authenticated: true, device: { id: found.device.id, name: found.device.name },
    session: { expires_at: found.session.expires_at, sliding: 'продлевается автоматически' },
    devices: devices.results.map(d => ({ id: d.id, name: d.name, created: d.created_at, last_seen: d.last_seen, revoked: !!d.revoked_at, passkey: creds.results.some(c => c.device_id === d.id) })),
    passkeys: creds.results.length,
  }, 200, headers);
}

async function revokeDevice(request, env) {
  const found = await findSession(env, request); if (!found) return json({ ok: false, error: 'Нужна авторизация' }, 401);
  const { id } = await request.json().catch(() => ({}));
  if (!id) return json({ ok: false, error: 'Не указано устройство' }, 400);
  if (id === found.device.id) return json({ ok: false, error: 'Своё устройство отозвать нельзя — выйдите или используйте другое устройство' }, 400);
  await env.DB.prepare('update devices set revoked_at = ? where id = ?').bind(now(), id).run();
  await env.DB.prepare('delete from sessions where device_id = ?').bind(id).run();
  await env.DB.prepare('delete from credentials where device_id = ?').bind(id).run();
  return json({ ok: true });
}

async function privateData(request, env) {
  const found = await findSession(env, request);
  if (!found) return json({ ok: false, error: 'Закрытые данные: доступа нет' }, 401);
  return json({ ok: true, message: 'Это закрытые данные владельца', device: found.device.name, time: now() });
}

/* ---------- passkey ---------- */

async function rp(env) {
  return { rpID: env.RP_ID || 'mtls-test.crmuro.ru', rpName: env.RP_NAME || 'Личный кабинет', origin: env.ORIGIN || 'https://mtls-test.crmuro.ru' };
}

async function registerOptions(request, env, ctx) {
  const found = await findSession(env, request); if (!found) return json({ ok: false, error: 'Нужна авторизация' }, 401);
  const { rpID, rpName } = await rp(env);
  const opts = await generateRegistrationOptions({
    rpName, rpID, userName: 'owner@mtls-test', userDisplayName: 'Владелец',
    userID: enc.encode('owner'),
    attestationType: 'none',
    authenticatorSelection: { residentKey: 'preferred', userVerification: 'preferred' },
    timeout: 60000,
  });
  const id = randToken(12);
  await env.DB.prepare('insert into challenges (id, kind, challenge, device_id, created_at, expires_at) values (?,?,?,?,?,?)')
    .bind(id, 'reg', opts.challenge, found.device.id, now(), now() + CAP).run();
  return json({ ok: true, id, options: opts });
}

async function registerVerify(request, env) {
  const found = await findSession(env, request); if (!found) return json({ ok: false, error: 'Нужна авторизация' }, 401);
  const { id, response } = await request.json().catch(() => ({}));
  const ch = await env.DB.prepare('select * from challenges where id = ? and kind = ?').bind(id, 'reg').first();
  if (!ch || ch.expires_at < now() || ch.device_id !== found.device.id) return json({ ok: false, error: 'Челлендж устарел, повтори' }, 400);
  await env.DB.prepare('delete from challenges where id = ?').bind(id).run();
  const { rpID, origin } = await rp(env);
  let ver;
  try {
    ver = await verifyRegistrationResponse({ response, expectedChallenge: ch.challenge, expectedOrigin: origin, expectedRPID: rpID });
  } catch (e) { return json({ ok: false, error: 'Passkey не принят: ' + String(e.message || e).slice(0, 200) }, 400); }
  if (!ver.verified || !ver.registrationInfo) return json({ ok: false, error: 'Passkey не подтверждён' }, 400);
  const c = ver.registrationInfo.credential;
  await env.DB.prepare('insert or replace into credentials (id, device_id, public_key, counter, transports, created_at) values (?,?,?,?,?,?)')
    .bind(c.id, found.device.id, b64url(c.publicKey), c.counter || 0, JSON.stringify(c.transports || []), now()).run();
  return json({ ok: true, credential_id: c.id.slice(0, 12) + '…' });
}

async function loginOptions(request, env) {
  const { rpID } = await rp(env);
  const creds = await env.DB.prepare('select c.id from credentials c join devices d on d.id = c.device_id where d.revoked_at is null').all();
  const opts = await generateAuthenticationOptions({ rpID, userVerification: 'preferred', timeout: 60000,
    allowCredentials: creds.results.map(c => ({ id: c.id })) });
  const id = randToken(12);
  await env.DB.prepare('insert into challenges (id, kind, challenge, device_id, created_at, expires_at) values (?,?,?,?,?,?)')
    .bind(id, 'auth', opts.challenge, null, now(), now() + CAP).run();
  return json({ ok: true, id, options: opts });
}

async function loginVerify(request, env) {
  const { id, response } = await request.json().catch(() => ({}));
  const ch = await env.DB.prepare('select * from challenges where id = ? and kind = ?').bind(id, 'auth').first();
  if (!ch || ch.expires_at < now()) return json({ ok: false, error: 'Челлендж устарел, повтори' }, 400);
  await env.DB.prepare('delete from challenges where id = ?').bind(id).run();
  const cid = response && response.id;
  const cred = await env.DB.prepare('select * from credentials where id = ?').bind(cid).first();
  if (!cred) return json({ ok: false, error: 'Этот пропуск не зарегистрирован' }, 404);
  const dev = await env.DB.prepare('select * from devices where id = ?').bind(cred.device_id).first();
  if (!dev || dev.revoked_at) return json({ ok: false, error: 'Устройство отозвано' }, 403);
  const { rpID, origin } = await rp(env);
  let ver;
  try {
    ver = await verifyAuthenticationResponse({ response, expectedChallenge: ch.challenge, expectedOrigin: origin, expectedRPID: rpID,
      credential: { id: cred.id, publicKey: new Uint8Array(Buffer.from(cred.public_key, 'base64url')), counter: cred.counter } });
  } catch (e) { return json({ ok: false, error: 'Вход по passkey не принят: ' + String(e.message || e).slice(0, 200) }, 400); }
  if (!ver.verified) return json({ ok: false, error: 'Passkey не подтверждён' }, 400);
  await env.DB.prepare('update credentials set counter = ? where id = ?').bind(ver.authenticationInfo.newCounter, cred.id).run();
  const token = await newSession(env, cred.device_id);
  return json({ ok: true, device: { id: dev.id, name: dev.name } }, 200, { 'Set-Cookie': sidCookie(token, Math.floor(YEAR / 1000)) });
}

/* ---------- прочее ---------- */

async function logout(request, env) {
  const token = cookieValue(request, SESSION_COOKIE);
  if (token) await env.DB.prepare('delete from sessions where token_hash = ?').bind(await sha256hex(token)).run();
  return json({ ok: true }, 200, { 'Set-Cookie': clearCookie() });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const p = url.pathname, m = request.method.toUpperCase();

    try {
      if (p === '/api/activate' && m === 'POST') return await activate(request, env, ctx);
      if (p === '/api/state' && m === 'GET') return await state(request, env, ctx);
      if (p === '/api/private' && m === 'GET') return await privateData(request, env);
      if (p === '/api/devices/revoke' && m === 'POST') return await revokeDevice(request, env);
      if (p === '/api/passkey/register/options' && m === 'POST') return await registerOptions(request, env, ctx);
      if (p === '/api/passkey/register/verify' && m === 'POST') return await registerVerify(request, env);
      if (p === '/api/passkey/login/options' && m === 'POST') return await loginOptions(request, env);
      if (p === '/api/passkey/login/verify' && m === 'POST') return await loginVerify(request, env);
      if (p === '/api/logout' && m === 'POST') return await logout(request, env);
      if (p === '/' || p === '/index.html') return new Response(PAGE, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
      if (p === '/api/ping') return json({ ok: true, service: 'personal-auth-test', time: now() });
      return json({ ok: false, error: 'not found' }, 404);
    } catch (e) {
      return json({ ok: false, error: String(e && e.message || e).slice(0, 300) }, 500);
    }
  },
};

const PAGE = `<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Личный вход — тест</title>
<style>
body{font:15px/1.45 -apple-system,system-ui,sans-serif;margin:0;padding:16px;background:#f5f4f1;color:#1d1d21;max-width:640px}
.card{background:#fff;border:1px solid #e5e1da;border-radius:12px;padding:12px;margin:10px 0}
.ok{color:#2e7d32;font-weight:700}.bad{color:#b3261e;font-weight:700}
button{font:inherit;font-weight:600;background:#173B59;color:#fff;border:0;border-radius:10px;padding:10px 14px;margin:4px 8px 4px 0}
button.sec{background:#fff;color:#173B59;border:1px solid #cfd8e3}
small{color:#77746F}
code{background:#faf7f2;padding:1px 5px;border-radius:5px}
</style>
<h2>Личный вход — прототип</h2>
<div class="card"><b>Статус</b><div id="st">Проверяю…</div><small id="reason"></small></div>
<div class="card"><b>Действия</b><div id="acts"></div></div>
<div class="card"><b>Устройства</b><div id="dev">—</div></div>
<div class="card"><b>Закрытые данные</b><div id="priv">—</div></div>
<div class="card"><b>Локальный офлайн-прогресс (демо)</b>
<div>Счётчик: <b id="cnt">0</b> — хранится в localStorage и не зависит от авторизации.</div>
<button class="sec" onclick="bump()">+1</button></div>
<script>
const $=id=>document.getElementById(id);
function bump(){const n=(+localStorage.getItem('pa-demo-count')||0)+1;localStorage.setItem('pa-demo-count',n);$('cnt').textContent=n;}
$('cnt').textContent=+localStorage.getItem('pa-demo-count')||0;

async function api(u,opt){const r=await fetch(u,Object.assign({cache:'no-store',headers:{'Content-Type':'application/json'}},opt||{}));return [r.status, await r.json().catch(()=>({}))];}

async function boot(){
  // одноразовый код из # не уходит в URL и стирается сразу после активации
  const h=location.hash;
  if(h && h.length>3){
    history.replaceState(null,'',location.pathname+location.search);
    const [st,res]=await api('/api/activate',{method:'POST',body:JSON.stringify({code:decodeURIComponent(h.slice(1)),name:(navigator.userAgentData&&navigator.userAgentData.platform)||navigator.platform||'Устройство'})});
    if(!res.ok){ $('reason').textContent='Активация не удалась: '+res.error; }
  }
  refresh();
}
async function refresh(){
  const [st,s]=await api('/api/state');
  if(!navigator.onLine){ $('st').innerHTML='<span class="bad">Офлайн</span>'; return; }
  if(s.authenticated){
    $('st').innerHTML='<span class="ok">Вы вошли</span> — устройство «'+s.device.name+'»';
    $('reason').textContent='Сессия действует до '+new Date(s.session.expires_at).toLocaleDateString('ru-RU')+', продлевается автоматически.';
    $('acts').innerHTML=(s.passkeys?'<button class="sec" onclick="addPasskey()">Пересоздать Face ID</button>':'<button onclick="addPasskey()">Добавить Face ID / Touch ID</button>')+'<button class="sec" onclick="logout()">Выход</button>';
    $('dev').innerHTML=s.devices.map(d=>(d.revoked?'<s>':'')+d.name+' — '+(d.passkey?'passkey есть':'без passkey')+(d.revoked?'</s>':'')+(d.revoked||d.id===s.device.id?'':' <button class="sec" onclick="revoke(\\''+d.id+'\\')">Отозвать</button>')).join('<br>');
    const [ps,pv]=await api('/api/private');
    $('priv').innerHTML=pv.ok?'<span class="ok">'+pv.message+'</span>':'<span class="bad">'+pv.error+'</span>';
  } else {
    $('st').innerHTML='<span class="bad">Не авторизован</span>';
    $('reason').textContent=s.reason||'';
    $('acts').innerHTML='<button onclick="loginPasskey()">Войти по Face ID / Touch ID</button>';
    $('dev').textContent='—'; $('priv').innerHTML='<span class="bad">Закрыто</span>';
  }
}
function b64ToU8(s){const bin=atob(s.replace(/-/g,'+').replace(/_/g,'/'));return Uint8Array.from(bin,c=>c.charCodeAt(0));}
function u8ToB64(u){let s='';for(const b of new Uint8Array(u))s+=String.fromCharCode(b);return btoa(s).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'');}

async function addPasskey(){
  const [st,o]=await api('/api/passkey/register/options',{method:'POST',body:'{}'});
  if(!o.ok) return alert(o.error);
  const pk=o.options; pk.challenge=b64ToU8(pk.challenge);
  pk.user.id=b64ToU8(pk.user.id);
  (pk.excludeCredentials||[]).forEach(c=>c.id=b64ToU8(c.id));
  let cred;
  try{ cred=await navigator.credentials.create({publicKey:pk}); }catch(e){ return alert('Face ID отменён: '+e.message); }
  const res={id:cred.id, rawId:u8ToB64(cred.rawId), type:cred.type, response:{clientDataJSON:u8ToB64(cred.response.clientDataJSON), attestationObject:u8ToB64(cred.response.attestationObject)}, clientExtensionResults:cred.getClientExtensionResults()};
  const [st2,v]=await api('/api/passkey/register/verify',{method:'POST',body:JSON.stringify({id:o.id,response:res})});
  alert(v.ok?'Face ID сохранён':'Ошибка: '+v.error); refresh();
}

async function loginPasskey(){
  const [st,o]=await api('/api/passkey/login/options',{method:'POST',body:'{}'});
  if(!o.ok) return alert(o.error);
  const pk=o.options; pk.challenge=b64ToU8(pk.challenge);
  (pk.allowCredentials||[]).forEach(c=>c.id=b64ToU8(c.id));
  let cred;
  try{ cred=await navigator.credentials.get({publicKey:pk}); }catch(e){ return alert('Вход отменён: '+e.message); }
  const res={id:cred.id, rawId:u8ToB64(cred.rawId), type:cred.type, response:{clientDataJSON:u8ToB64(cred.response.clientDataJSON), authenticatorData:u8ToB64(cred.response.authenticatorData), signature:u8ToB64(cred.response.signature), userHandle:cred.response.userHandle?u8ToB64(cred.response.userHandle):null}, clientExtensionResults:cred.getClientExtensionResults()};
  const [st2,v]=await api('/api/passkey/login/verify',{method:'POST',body:JSON.stringify({id:o.id,response:res})});
  if(!v.ok) return alert('Вход не удался: '+v.error);
  refresh();
}
async function revoke(id){ if(!confirm('Отозвать доступ устройства?')) return; const [st,r]=await api('/api/devices/revoke',{method:'POST',body:JSON.stringify({id})}); if(!r.ok) alert(r.error); refresh(); }
async function logout(){ await api('/api/logout',{method:'POST',body:'{}'}); refresh(); }
window.addEventListener('online',refresh); window.addEventListener('offline',refresh);
boot();
</script>
</html>`;

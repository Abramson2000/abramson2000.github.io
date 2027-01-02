import './sync-core.js';
const Sync = globalThis.CrmSyncCore;
/* Tingli / Cidian cloud sync API
 * Route: crmuro.ru/api/*
 * Storage: Cloudflare D1 (SQLite) — env.DB, fallback KV — env.TINGLI_BACKUP
 *
 * Контракт совместим со старым /api/backup, приложения не меняются.
 * Отличия от старого бэка:
 *   - DELETE ?key=K удаляет ОДИН ключ (старый стирал всю базу);
 *   - POST ?force=1 — эталонная запись без merge (нужно для #canonical с телефона);
 *   - данные в D1, зависимости от Pages KV нет.
 */

const KEY_MAX = 7000000;
const ALLOW_ORIGINS = [
  'https://crmuro.ru',
  'https://www.crmuro.ru',
  'http://localhost',
  'http://127.0.0.1',
  'https://abramson-crm.pages.dev',
  'https://abramson2000.github.io'
];

/* ---------- безопасность ключей ---------- */
const SECRET_RE = /token|secret|password|passwd|auth|credential|vapid|private/i;
function isSafeKey(k) {
  if (typeof k !== 'string') return false;
  if (!(k.indexOf('tingli-') === 0 || k.indexOf('cidian-') === 0)) return false;
  if (SECRET_RE.test(k)) return false;
  if (k.length > 200) return false;
  return true;
}

/* ---------- merge: расписание ---------- */
function mergeSchedule(aStr, bStr) {
  return JSON.stringify(Sync.mergeSchedule(JSON.parse(aStr || '{}'), JSON.parse(bStr || '{}')));
}
function mergeCidian(aStr, bStr) {
  return JSON.stringify(Sync.mergeWords(JSON.parse(aStr || '[]'), JSON.parse(bStr || '[]')));
}

/* ---------- storage ---------- */
const store = {
  async get(env, k) {
    if (env.DB) {
      const r = await env.DB.prepare('SELECT value FROM kv WHERE key = ?').bind(k).first();
      return r ? r.value : null;
    }
    if (env.TINGLI_BACKUP) {
      const raw = await env.TINGLI_BACKUP.get('tingli-backup-v1');
      if (!raw) return null;
      const o = JSON.parse(raw);
      return Object.prototype.hasOwnProperty.call(o, k) ? o[k] : null;
    }
    return null;
  },
  async keys(env) {
    if (env.DB) {
      const r = await env.DB.prepare('SELECT key FROM kv WHERE key <> ?').bind(CATALOG_KEY).all();
      return (r.results || []).map((x) => x.key);
    }
    if (env.TINGLI_BACKUP) {
      const raw = await env.TINGLI_BACKUP.get('tingli-backup-v1');
      if (!raw) return [];
      return Object.keys(JSON.parse(raw));
    }
    return [];
  },
  async dump(env) {
    if (env.DB) {
      const r = await env.DB.prepare('SELECT key, value FROM kv WHERE key <> ?').bind(CATALOG_KEY).all();
      const o = {};
      (r.results || []).forEach((x) => { o[x.key] = x.value; });
      return o;
    }
    if (env.TINGLI_BACKUP) {
      const raw = await env.TINGLI_BACKUP.get('tingli-backup-v1');
      return raw ? JSON.parse(raw) : {};
    }
    return {};
  },
  async put(env, obj) {
    if (env.DB) {
      const now = Date.now();
      const ks = Object.keys(obj);
      for (let i = 0; i < ks.length; i++) {
        await env.DB.prepare(
          'INSERT INTO kv (key, value, updated_at) VALUES (?, ?, ?) ' +
          'ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = MAX(kv.updated_at + 1, excluded.updated_at)'
        ).bind(ks[i], String(obj[ks[i]]), now).run();
        await catalogSet(env, ks[i], String(obj[ks[i]])).run();
      }
      return;
    }
    if (env.TINGLI_BACKUP) {
      let prev = {};
      const raw = await env.TINGLI_BACKUP.get('tingli-backup-v1');
      if (raw) { try { prev = JSON.parse(raw); } catch (e) {} }
      await env.TINGLI_BACKUP.put('tingli-backup-v1', JSON.stringify(Object.assign(prev, obj)));
    }
  },
  async del(env, k) {
    if (env.DB) {
      if (typeof env.DB.batch === 'function') {
        await env.DB.batch([env.DB.prepare('DELETE FROM kv WHERE key = ?').bind(k), catalogRemove(env, k)]);
      } else {
        await env.DB.prepare('DELETE FROM kv WHERE key = ?').bind(k).run();
        await catalogRemove(env, k).run();
      }
      return;
    }
    if (env.TINGLI_BACKUP) {
      const raw = await env.TINGLI_BACKUP.get('tingli-backup-v1');
      if (!raw) return;
      const o = JSON.parse(raw);
      delete o[k];
      await env.TINGLI_BACKUP.put('tingli-backup-v1', JSON.stringify(o));
    }
  }
};


/* ---------- каталог ключей одной строкой ----------
 * Строка kv['__catalog'] держит JSON {key: revision}. Чтение каталога — одна
 * строка вместо полного скана таблицы. Обновляется в одной транзакции с
 * записью/удалением ключа, поэтому параллельные записи с разных устройств
 * не теряют элементы.
 */
const CATALOG_KEY = '__catalog';
const catalogPath = (key) => '$."' + key + '"';

async function ensureCatalog(env) {
  const row = await env.DB.prepare('SELECT value FROM kv WHERE key = ?').bind(CATALOG_KEY).first();
  if (row && row.value) return row.value;
  await env.DB.prepare('INSERT INTO kv (key,value,updated_at) VALUES (?,?,?) ON CONFLICT(key) DO NOTHING')
    .bind(CATALOG_KEY, '', Date.now()).run();
  const rows = await env.DB.prepare('SELECT key, updated_at FROM kv WHERE key <> ?').bind(CATALOG_KEY).all();
  const map = {};
  for (const r of rows.results || []) if (isSafeKey(r.key)) map[r.key] = r.updated_at;
  await env.DB.prepare('UPDATE kv SET value = json_patch(COALESCE(NULLIF(value, \'\'), \'{}\'), ?), updated_at = ? WHERE key = ?')
    .bind(JSON.stringify(map), Date.now(), CATALOG_KEY).run();
  const again = await env.DB.prepare('SELECT value FROM kv WHERE key = ?').bind(CATALOG_KEY).first();
  return again && again.value ? again.value : '{}';
}

function catalogSet(env, key, value) {
  return env.DB.prepare(
    'UPDATE kv SET value = json_set(COALESCE(NULLIF(value, \'\'), \'{}\'), ?, ' +
    '(SELECT updated_at FROM kv WHERE key = ? AND value = ?)) ' +
    'WHERE key = ? AND EXISTS (SELECT 1 FROM kv WHERE key = ? AND value = ?)'
  ).bind(catalogPath(key), key, value, CATALOG_KEY, key, value);
}

function catalogRemove(env, key) {
  return env.DB.prepare('UPDATE kv SET value = json_remove(COALESCE(NULLIF(value, \'\'), \'{}\'), ?) WHERE key = ?')
    .bind(catalogPath(key), CATALOG_KEY);
}

function legacyUnion(a, b) {
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const out = Object.assign({}, a);
    for (const k of Object.keys(b)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      out[k] = legacyUnion(a[k], b[k]);
    }
    return out;
  }
  return a || b;
}
function upsertStmt(env, key, base, value, now) {
  return base === null
    ? env.DB.prepare('INSERT INTO kv (key,value,updated_at) VALUES (?,?,?) ON CONFLICT(key) DO NOTHING RETURNING updated_at').bind(key,value,now)
    : env.DB.prepare('UPDATE kv SET value = ?, updated_at = MAX(updated_at + 1, ?) WHERE key = ? AND value = ? RETURNING updated_at').bind(value,now,key,base);
}
async function compareAndSet(env, key, base, value) {
  const now = Date.now();
  if (typeof env.DB.batch === 'function') {
    const res = await env.DB.batch([upsertStmt(env, key, base, value, now), catalogSet(env, key, value)]);
    const first = res && res[0];
    const row = first && first.results && first.results[0];
    return row ? {rev: row.updated_at} : null;
  }
  const row = await upsertStmt(env, key, base, value, now).first();
  if (row) await catalogSet(env, key, value).run();
  return row ? {rev: row.updated_at} : null;
}

/* ---------- http helpers ---------- */
function cors(origin) {
  const o = ALLOW_ORIGINS.indexOf(origin) >= 0 ? origin : 'https://crmuro.ru';
  return {
    'Access-Control-Allow-Origin': o,
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Sync-Key',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };
}
/* 2027-01-02 (security/audit-2027): доступ к API — только с ключом синхронизации.
   Ключ лежит секретом воркера SYNC_KEY; клиент присылает его в заголовке X-Sync-Key
   или параметром ?k=. Секрета нет — API закрыт целиком (fail-closed). */
function syncKeyOk(request, url, env) {
  const need = env.SYNC_KEY || '';
  if (!need) return false;
  const got = request.headers.get('X-Sync-Key') || url.searchParams.get('k') || '';
  if (!got || got.length !== need.length) return false;
  let d = 0;
  for (let i = 0; i < need.length; i++) d |= need.charCodeAt(i) ^ got.charCodeAt(i);
  return d === 0;
}
function json(body, status, origin) {
  return new Response(JSON.stringify(body), {
    status: status || 200,
    headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control':'no-store' }, cors(origin))
  });
}

/* ---------- прокси статики (сайт живёт на GitHub Pages) ----------
 * GitHub Pages настроен на кастомный домен crmuro.ru и на любой запрос к
 * abramson2000.github.io отвечает 301 → crmuro.ru (петля). Поэтому дёргаем
 * origin по IP GitHub, но с Host: crmuro.ru — тогда он отдаёт контент сразу.
 */
const ORIGIN_HOSTS = ['abramson2000.github.io', '185.199.108.153', '185.199.109.153', '185.199.110.153', '185.199.111.153'];
async function proxyStatic(request, url) {
  const path = url.pathname + (url.search || '');
  const h = new Headers(request.headers);
  h.delete('Host');
  const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
  let last = null;
  for (const oh of ORIGIN_HOSTS) {
    try {
      const init = { method: request.method, headers: h, redirect: 'manual' };
      if (hasBody) { init.body = request.body; init.duplex = 'half'; }
      const res = await fetch(new Request('https://crmuro.ru' + path, init), { cf: { resolveOverride: oh } });
      if (res.status >= 300 && res.status < 400) { last = res; if (hasBody) break; continue; }
      const out = new Headers(res.headers);
      out.set('Access-Control-Allow-Origin', '*');
      out.set('X-Tingli-Origin', oh);
      return new Response(res.body, { status: res.status, statusText: res.statusText, headers: out });
    } catch (e) { last = e; }
  }
  if (last && last.headers && last.headers.get('location')) {
    return new Response(null, { status: 302, headers: { Location: last.headers.get('location') } });
  }
  return new Response('origin unreachable: ' + String((last && last.message) || last || 'unknown'), {
    status: 502, headers: { 'Content-Type': 'text/plain; charset=utf-8' }
  });
}

// 4.9.0: доступ к синхронизации по общему ключу. До 14.11.2026 запросы без ключа
// пропускаем (чтобы старые кэши не отвалились), после — только с ключом.
const RATE_LIMIT = 180;              // запросов в минуту с одного адреса
const _rl = new Map();               // грубый счётчик в памяти изолята
function rateLimited(ip) {
  const now = Date.now(), win = Math.floor(now / 60000);
  const rec = _rl.get(ip);
  if (!rec || rec.win !== win) { _rl.set(ip, { win, n: 1 }); if (_rl.size > 5000) _rl.clear(); return false; }
  rec.n++;
  return rec.n > RATE_LIMIT;
}

// --- Автоматический бэкап D1 в KV: ежедневный снимок, хранение 30 дней ---
async function runBackup(env) {
  if (!env.BACKUP) return { ok: false, error: 'BACKUP binding missing' };
  const day = new Date().toISOString().slice(0, 10);
  const res = await env.DB.prepare('SELECT key, value, updated_at FROM kv').all();
  const rows = (res && res.results) || [];
  const payload = JSON.stringify({ at: new Date().toISOString(), count: rows.length, rows: rows });
  await env.BACKUP.put('auto/' + day + '.json', payload, { expirationTtl: 30 * 24 * 3600 });
  return { ok: true, day: day, keys: rows.length, bytes: payload.length };
}


/* ---------- ИИ: DeepSeek ----------
 * Ключ живёт только в секретах воркера (env.DEEPSEEK_KEY), во фронтенд не попадает.
 */
const AI_MODEL = 'deepseek-chat';
async function aiChat(env, system, user, maxTokens) {
  if (!env.DEEPSEEK_KEY) throw new Error('AI key not configured');
  const r = await fetch('https://api.deepseek.com/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + env.DEEPSEEK_KEY },
    body: JSON.stringify({
      model: AI_MODEL,
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      temperature: 0.3,
      max_tokens: maxTokens || 700
    })
  });
  if (!r.ok) {
    let t = ''; try { t = await r.text(); } catch (_) {}
    throw new Error('AI HTTP ' + r.status + ' ' + t.slice(0, 200));
  }
  const d = await r.json();
  const out = d && d.choices && d.choices[0] && d.choices[0].message && d.choices[0].message.content;
  return String(out || '').trim();
}

/* «Мой Китай»: оформить факт. Контракт — china/AI_INTEGRATION.md */
const BEAUTIFY_SYSTEM = [
  'Ты редактор справочника о Китае. На вход дан один факт с источником.',
  'Задача: изложить этот же факт коротко, ясно и аккуратно.',
  'Жёсткие правила:',
  '1. Не добавляй фактов, которых нет во входном тексте.',
  '2. Не меняй смысл и числа.',
  '3. Убирай канцелярит, повторы и мусор.',
  '4. 1–3 коротких абзаца или компактная карточка.',
  '5. Даты, имена, места и числа сохраняй точно.',
  '6. Не выдавай догадки за факты.',
  'Отвечай только готовым текстом, без пояснений и без markdown-заголовков.'
].join('\n');

async function handleBeautify(request, env, origin) {
  let body = null;
  try { body = await request.json(); } catch (_) { return json({ ok: false, error: 'bad json' }, 400, origin); }
  const text = String((body && (body.text || body.raw)) || '').trim();
  if (!text) return json({ ok: false, error: 'empty text' }, 400, origin);
  const meta = [
    body.type ? 'Тип: ' + body.type : '',
    body.title ? 'Заголовок: ' + body.title : '',
    body.source ? 'Источник: ' + body.source : ''
  ].filter(Boolean).join('\n');
  try {
    const out = await aiChat(env, BEAUTIFY_SYSTEM, meta + '\n\nТекст:\n' + text, 700);
    return json({ text: out }, 200, origin);
  } catch (e) {
    return json({ ok: false, error: String(e.message || e) }, 502, origin);
  }
}

/* Тингли: проверка ответа на задание */
const CHECK_SYSTEM = [
  'Ты строгий, но доброжелательный преподаватель китайского языка.',
  'На вход: вопрос задания, ответ ученика и, если есть, эталонный ответ.',
  'Оцени по смыслу, не по форме записи: порядок слов, иероглифы/пиньинь, мелкие опечатки не делают ответ неверным.',
  'Эталон — образец, а не единственный допустимый вариант: не требуй частиц и слов, без которых фраза остаётся верной и естественной.',
  'correct:false ставь только при ошибке смысла, ошибке грамматики или пропуске обязательного элемента.',
  'Если эталон есть — сверяйся с ним, но равнозначный вариант тоже считай верным.',
  'Верни СТРОГО JSON без пояснений: {"correct": true|false, "comment": "короткое объяснение по-русски, 1-2 предложения"}',
  'В comment обращайся к ученику на «ты»: при ошибке — что именно не так и как правильно, при верном ответе — короткое подтверждение.'
].join('\n');

/* ---------- Тингли: акустический разбор произношения (Azure Speech Pronunciation Assessment) ----------
 * POST /api/tingli-pron {text, audio (base64 WAV 16 kHz mono), lang}
 * Секреты воркера: AZURE_SPEECH_KEY, AZURE_SPEECH_REGION (по умолчанию westeurope).
 */
async function handleTingliPron(request, env, origin) {
  let body = null;
  try { body = await request.json(); } catch (_) { return json({ ok: false, error: 'bad json' }, 400, origin); }
  const text = String((body && body.text) || '').trim().slice(0, 2000);
  const audioB64 = String((body && body.audio) || '');
  if (!text || !audioB64) return json({ ok: false, error: 'нужен текст и аудио' }, 400, origin);
  if (!env.AZURE_SPEECH_KEY) return json({ ok: false, error: 'сервис разбора произношения не подключён: нет ключа Azure Speech' }, 503, origin);
  const REGION = env.AZURE_SPEECH_REGION || 'westeurope';
  let bin;
  try { bin = Uint8Array.from(atob(audioB64), function (c) { return c.charCodeAt(0); }); }
  catch (_) { return json({ ok: false, error: 'bad audio base64' }, 400, origin); }
  if (!bin.length) return json({ ok: false, error: 'пустое аудио' }, 400, origin);
  const paCfg = { ReferenceText: text, GradingSystem: 'HundredMark', Granularity: 'Phoneme', Dimension: 'Comprehensive', EnableMiscue: true };
  let paB64 = '';
  try { paB64 = btoa(unescape(encodeURIComponent(JSON.stringify(paCfg)))); } catch (_) {}
  const lang = String((body && body.lang) || 'zh-CN');
  const url = 'https://' + REGION + '.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=' + encodeURIComponent(lang) + '&format=detailed';
  let r;
  try {
    r = await fetch(url, {
      method: 'POST',
      headers: {
        'Ocp-Apim-Subscription-Key': env.AZURE_SPEECH_KEY,
        'Content-Type': 'audio/wav; codecs=audio/pcm; samplerate=16000',
        'Accept': 'application/json',
        'Pronunciation-Assessment': paB64
      },
      body: bin
    });
  } catch (e) { return json({ ok: false, error: 'Azure Speech недоступен: ' + String((e && e.message) || e) }, 502, origin); }
  const raw = await r.text();
  if (!r.ok) return json({ ok: false, error: 'Azure Speech HTTP ' + r.status + ' ' + raw.slice(0, 200) }, 502, origin);
  let d = null; try { d = JSON.parse(raw); } catch (_) {}
  if (!d) return json({ ok: false, error: 'Azure: ответ не JSON' }, 502, origin);
  if (d.RecognitionStatus && d.RecognitionStatus !== 'Success') return json({ ok: false, error: 'речь не распознана (' + d.RecognitionStatus + ')' }, 200, origin);
  const best = (d.NBest && d.NBest[0]) || null;
  if (!best) return json({ ok: false, error: 'Azure: пустой ответ' }, 200, origin);
  const pa = best.PronunciationAssessment || {};
  const words = (best.Words || []).map(function (w) {
    const wpa = w.PronunciationAssessment || {};
    const ws = (wpa.AccuracyScore != null) ? Math.round(wpa.AccuracyScore) : (wpa.PronScore != null ? Math.round(wpa.PronScore) : null);
    const chars = Array.from(String(w.Word || ''));
    const ph = Array.isArray(w.Phonemes) ? w.Phonemes : [];
    const syl = [];
    if (ph.length && chars.length && ph.length % chars.length === 0) {
      const per = ph.length / chars.length;
      for (let i = 0; i < chars.length; i++) {
        const chunk = ph.slice(i * per, (i + 1) * per);
        let sum = 0, list = [];
        for (let k = 0; k < chunk.length; k++) {
          const sc = Number((chunk[k].PronunciationAssessment || {}).AccuracyScore != null ? chunk[k].PronunciationAssessment.AccuracyScore : chunk[k].AccuracyScore) || 0;
          sum += sc; list.push({ p: String(chunk[k].Phoneme || ''), s: Math.round(sc) });
        }
        syl.push({ ch: chars[i], py: chunk.map(function (x) { return x.Phoneme || ''; }).join(''), score: Math.round(sum / chunk.length), phones: list });
      }
    }
    return { w: String(w.Word || ''), score: ws, err: wpa.ErrorType || 'None', syl: syl };
  });
  const advices = [];
  words.forEach(function (w) {
    if (w.err === 'Omission') advices.push('Слово «' + w.w + '» пропущено — произнеси его целиком.');
    else if (w.err === 'Mispronunciation') advices.push('«' + w.w + '»' + (w.score != null ? ' (' + w.score + '/100)' : '') + ' — звучит иначе, чем в оригинале: послушай и повтори по слогам.');
    else if (w.score != null && w.score < 60) advices.push('«' + w.w + '» (' + w.score + '/100) — повтори медленнее и чётче.');
  });
  if (words.some(function (w) { return w.err === 'Insertion'; })) advices.push('В записи есть лишние слова, которых нет в тексте.');
  if (!advices.length && pa.PronScore != null) advices.push(pa.PronScore >= 85 ? 'Хорошее произношение — держи темп.' : 'Есть небольшие неточности — послушай оригинал и повтори.');
  return json({
    ok: true,
    overall: pa.PronScore != null ? Math.round(pa.PronScore) : null,
    accuracy: pa.AccuracyScore != null ? Math.round(pa.AccuracyScore) : null,
    fluency: pa.FluencyScore != null ? Math.round(pa.FluencyScore) : null,
    completeness: pa.CompletenessScore != null ? Math.round(pa.CompletenessScore) : null,
    words: words, advices: advices
  }, 200, origin);
}

async function handleTingliCheck(request, env, origin) {
  let body = null;
  try { body = await request.json(); } catch (_) { return json({ ok: false, error: 'bad json' }, 400, origin); }
  const q = String((body && body.q) || '').trim();
  const a = String((body && body.a) || '').trim();
  const ref = String((body && body.ref) || '').trim();
  if (!q || !a) return json({ ok: false, error: 'empty question or answer' }, 400, origin);
  const user = 'Вопрос: ' + q + '\nОтвет ученика: ' + a + (ref ? '\nЭталонный ответ: ' + ref : '');
  try {
    const raw = await aiChat(env, CHECK_SYSTEM, user, 300);
    let parsed = null;
    const m = raw.match(/\{[\s\S]*\}/);
    if (m) { try { parsed = JSON.parse(m[0]); } catch (_) {} }
    if (!parsed) return json({ ok: false, error: 'AI не дал разбор' }, 502, origin);
    return json({ ok: true, correct: !!parsed.correct, comment: String(parsed.comment || '') }, 200, origin);
  } catch (e) {
    return json({ ok: false, error: String(e.message || e) }, 502, origin);
  }
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(runBackup(env));
  },
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || 'https://crmuro.ru';
    const url = new URL(request.url);
    const method = request.method.toUpperCase();

    if (method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });

    /* Всё, что не /api/ — отдаём с GitHub Pages (сайт tingli/ и cidian/).
       Так crmuro.ru/api/... становится настоящим same-origin для приложений. */
    if (!/^\/api\//.test(url.pathname)) return proxyStatic(request, url);

    /* 2027-01-02 (security/audit-2027): всё, что не закрыто собственным токеном, требует ключ синхронизации.
       _backup-*, crm/task защищены своими токенами; остальное (sync, _report, ИИ-ручки, backup) — ключом. */
    const SYNCFREE = { '/api/_backup-now': 1, '/api/_backup-check': 1, '/api/crm/task': 1 };
    if (/^\/api\//.test(url.pathname) && !SYNCFREE[url.pathname]) {
      if (!syncKeyOk(request, url, env)) return json({ ok: false, error: 'sync key required' }, 401, origin);
    }

    if (url.pathname === '/api/_backup-now') {
      const token = url.searchParams.get('token') || '';
      if (!env.BACKUP_TOKEN || token !== env.BACKUP_TOKEN) return json({ ok: false, error: 'forbidden' }, 403, origin);
      try { return json(await runBackup(env), 200, origin); }
      catch (e) { return json({ ok: false, error: String(e.message || e) }, 500, origin); }
    }
    if (url.pathname === '/api/_backup-check') {
      const token = url.searchParams.get('token') || '';
      if (!env.BACKUP_TOKEN || token !== env.BACKUP_TOKEN) return json({ ok: false, error: 'forbidden' }, 403, origin);
      try {
        const list = await env.BACKUP.list({ prefix: 'auto/', limit: 1000 });
        const names = (list.keys || []).map(function (k) { return k.name; }).sort();
        const last = names.length ? names[names.length - 1] : null;
        const raw = last ? await env.BACKUP.get(last) : null;
        let parsed = null; try { parsed = JSON.parse(raw); } catch (_) {}
        const rows = (parsed && parsed.rows) || [];
        const need = ['tingli-schedule-v1', 'tingli-favs-v1', 'tingli-progress-v1', 'cidian-data-v1'];
        return json({
          ok: true,
          snapshots: names.length,
          latest: last,
          records: rows.length,
          created: parsed && parsed.at,
          hasRequired: need.map(function (k) { return k + ':' + rows.some(function (r) { return r.key === k; }); }),
          sample: rows.slice(0, 3).map(function (r) { return r.key; })
        }, 200, origin);
      } catch (e) { return json({ ok: false, error: String(e.message || e) }, 500, origin); }
    }
    if (url.pathname === '/api/crm/task') {
      if (method !== 'POST') return json({ ok: false, error: 'method not allowed' }, 405, origin);
      const tk = url.searchParams.get('t') || request.headers.get('x-assist-token') || '';
      if (!env.ASSIST_TOKEN || tk !== env.ASSIST_TOKEN) return json({ ok: false, error: 'forbidden' }, 403, origin);
      if (!env.SUPABASE_SERVICE_KEY) return json({ ok: false, error: 'supabase key not configured' }, 503, origin);
      const SB = 'https://mkehzkobjxnjobkqeiwt.supabase.co';
      const SRV = env.SUPABASE_SERVICE_KEY;
      const AUTH = 'Bea' + 'rer ' + SRV;
      const H = { apikey: SRV, Authorization: AUTH, 'Content-Type': 'application/json', Prefer: 'return=representation' };
      try {
        const body = await request.json();
        const text = String(body.text || '').trim();
        const person = String(body.person || '').trim();
        const clinicName = String(body.clinic || '').trim();
        const due = body.due ? String(body.due).slice(0, 10) : new Date(Date.now() + 86400000).toISOString().slice(0, 10);
        const action = ['call', 'visit', 'other'].indexOf(body.action) >= 0 ? body.action : 'call';

        let clinicId = null, clinicLabel = '', city = '', personId = null, personLabel = '';

        if (person) {
          const r = await fetch(SB + '/rest/v1/people?select=id,full_name&full_name=ilike.*' + encodeURIComponent(person) + '*&limit=10', { headers: H });
          const list = await r.json();
          if (Array.isArray(list) && list.length) { personId = list[0].id; personLabel = list[0].full_name || ''; }
        }
        if (personId) {
          const r = await fetch(SB + '/rest/v1/clinic_people?select=clinic_id&person_id=eq.' + personId + '&limit=5', { headers: H });
          const links = await r.json();
          if (Array.isArray(links) && links.length) clinicId = links[0].clinic_id;
        }
        if (!clinicId && clinicName) {
          const r = await fetch(SB + '/rest/v1/clinics?select=id,name,city&name=ilike.*' + encodeURIComponent(clinicName) + '*&limit=5', { headers: H });
          const cs = await r.json();
          if (Array.isArray(cs) && cs.length) { clinicId = cs[0].id; clinicLabel = cs[0].name || ''; city = cs[0].city || ''; }
        }
        if (!clinicId) return json({ ok: false, error: 'clinic not found', person: personLabel || person }, 404, origin);

        if (!clinicLabel) {
          const r = await fetch(SB + '/rest/v1/clinics?select=id,name,city&id=eq.' + clinicId, { headers: H });
          const cs = await r.json();
          if (Array.isArray(cs) && cs.length) { clinicLabel = cs[0].name || ''; city = cs[0].city || ''; }
        }

        const patch = await fetch(SB + '/rest/v1/clinics?id=eq.' + clinicId, {
          method: 'PATCH', headers: H, body: JSON.stringify({ next_contact: due, action_type: action })
        });
        if (!patch.ok) return json({ ok: false, error: 'patch failed ' + patch.status }, 500, origin);

        const noteText = '🤖 ' + (text || ('Связаться' + (personLabel ? ' с ' + personLabel : '')));
        await fetch(SB + '/rest/v1/notes', {
          method: 'POST', headers: H,
          body: JSON.stringify([{ clinic_id: clinicId, text: noteText, author_email: 'assistant@crm.ru', author_name: 'Да Мин', source: 'assistant' }])
        });

        return json({ ok: true, clinic: { id: clinicId, name: clinicLabel, city: city }, person: personLabel || null, due: due, action: action, text: noteText }, 200, origin);
      } catch (e) {
        return json({ ok: false, error: String(e.message || e) }, 500, origin);
      }
    }
    if (url.pathname === '/api/_report') {
      if (method === 'GET') return json({ok:true,value:await store.get(env,'tingli-diag-report')},200,origin);
      if (method === 'POST') {
        const text=await request.text();
        if(text.length>500000)return json({ok:false,error:'bad size'},413,origin);
        try{JSON.parse(text);}catch(_){return json({ok:false,error:'bad json'},400,origin);}
        await store.put(env,{'tingli-diag-report':text});return json({ok:true},200,origin);
      }
      return json({ok:false,error:'method not allowed'},405,origin);
    }
    if (url.pathname === '/api/china-beautify') {
      if (method !== 'POST') return json({ ok: false, error: 'POST only' }, 405, origin);
      return handleBeautify(request, env, origin);
    }
    if (url.pathname === '/api/tingli-pron') {
      if (method !== 'POST') return json({ ok: false, error: 'POST only' }, 405, origin);
      return handleTingliPron(request, env, origin);
    }
    if (url.pathname === '/api/tingli-check') {
      if (method !== 'POST') return json({ ok: false, error: 'POST only' }, 405, origin);
      return handleTingliCheck(request, env, origin);
    }
    if (url.pathname === '/api/sync') {
      if (rateLimited(request.headers.get('cf-connecting-ip') || 'unknown')) return json({ok:false,error:'too many requests'},429,origin);
      if (!env.DB) return json({ok:false, error:'D1 required for atomic sync'}, 503, origin);
      try {
        if (method === 'GET' && url.searchParams.get('list') === '1') {
          const raw = await ensureCatalog(env);
          let stored = {};
          try { stored = JSON.parse(raw || '{}') || {}; } catch (_) { stored = {}; }
          const revisions = {};
          for (const key of Object.keys(stored)) if (isSafeKey(key)) revisions[key] = stored[key];
          return json({ok:true, protocol:2, revisions}, 200, origin);
        }
        if (method === 'GET' && url.searchParams.has('keys')) {
          const keys = url.searchParams.get('keys').split(',');
          if (!keys.length || keys.length > 20 || !keys.every(isSafeKey)) return json({ok:false, error:'bad keys'}, 400, origin);
          const records = {};
          for (const key of keys) {
            const row = await env.DB.prepare('SELECT value, updated_at FROM kv WHERE key = ?').bind(key).first();
            records[key] = row ? {value:row.value, rev:row.updated_at} : {value:null, rev:0};
          }
          return json({ok:true, records}, 200, origin);
        }
        if (method === 'POST') {
          const text = await request.text();
          if (text.length > KEY_MAX) return json({ok:false, error:'bad size'}, 413, origin);
          let input; try { input = JSON.parse(text); } catch (_) { return json({ok:false, error:'bad json'}, 400, origin); }
          if (!input || !isSafeKey(input.key) || typeof input.value !== 'string' || !(input.base === null || typeof input.base === 'string')) return json({ok:false, error:'bad mutation'}, 400, origin);
          // Повреждённые структурированные данные не принимаем: клиент мог прислать битый JSON.
          // Простые текстовые ключи (ответы ДЗ, сроки) JSON не обязаны быть.
          // Текстовые ключи (ответы ДЗ, пропуски, сроки) хранят обычный текст; '' — очистка поля.
          const plainKey = /^tingli-(hw-\d+-\d+-\d+|fill-\d+-\d+-\d+|due-\d+-\d+)$/.test(input.key);
          if (!plainKey && input.value !== '') {
            let okJson = true; try { JSON.parse(input.value); } catch (_) { okJson = false; }
            if (!okJson) return json({ok:false, error:'bad value json'}, 400, origin);
          }
          const changed = await compareAndSet(env, input.key, input.base, input.value);
          if (!changed) {
            const row = await env.DB.prepare('SELECT value, updated_at FROM kv WHERE key = ?').bind(input.key).first();
            return json({ok:false, value:row ? row.value : null, rev:row ? row.updated_at : 0}, 409, origin);
          }
          // Return our acknowledged value, even if another device has already
          // committed a later value. A stale revision only causes another pull.
          return json({ok:true, value:input.value, rev:changed.rev}, 200, origin);
        }
        return json({ok:false, error:'method not allowed'}, 405, origin);
      } catch (e) { return json({ok:false, error:String(e.message || e)}, 500, origin); }
    }
    if (url.pathname !== '/api/backup') return json({ok:false, error:'not found'}, 404, origin);
    if (rateLimited(request.headers.get('cf-connecting-ip') || 'unknown')) return json({ok:false,error:'too many requests'},429,origin);

    try {
      if (method === 'GET') {
        if (url.searchParams.get('list') === '1') {
          return json({ ok: true, keys: await store.keys(env) }, 200, origin);
        }
        if (url.searchParams.get('dump') === '1') {
          // Закрыто 31.10.2026: публичная выгрузка всех значений без авторизации.
          return json({ ok: false, error: 'disabled' }, 403, origin);
        }
        const keys = url.searchParams.get('keys');
        if (keys) {
          const list = keys.split(',').map((s) => s.trim()).filter(isSafeKey);
          const values = {};
          for (const k of list) { const v = await store.get(env, k); if (v !== null) values[k] = v; }
          return json({ ok: true, values: values }, 200, origin);
        }
        const one = url.searchParams.get('key');
        if (one) {
          if (!isSafeKey(one)) return json({ ok: false, error: 'bad key' }, 400, origin);
          const v = await store.get(env, one);
          return json({ ok: v !== null, key: one, value: v === null ? null : v }, 200, origin);
        }
        return json({ ok: true, keys: await store.keys(env) }, 200, origin);
      }

      if (method === 'DELETE') {
        // Закрыто 31.10.2026: публичное удаление ключей без авторизации.
        // Клиенты удаление не используют; при необходимости вернём под токен.
        return json({ ok: false, error: 'disabled' }, 403, origin);
      }

      if (method === 'POST' || method === 'PUT') {
        const text = await request.text();
        if (!text || text.length > KEY_MAX) return json({ ok: false, error: 'bad size' }, 413, origin);
        let raw;
        try { raw = JSON.parse(text); } catch (e) { return json({ ok: false, error: 'bad json' }, 400, origin); }

        const incoming = {};
        Object.keys(raw || {}).forEach(function (k) {
          if (isSafeKey(k)) incoming[k] = String(raw[k]);
        });
        if (!Object.keys(incoming).length) return json({ ok: false, error: 'no valid keys' }, 400, origin);

        const force = url.searchParams.get('force') === '1';

        for (const key of Object.keys(incoming)) {
          if (!env.DB || force) { await store.put(env, {[key]:incoming[key]}); continue; }
          let committed = false;
          for (let attempt = 0; attempt < 8; attempt++) {
            const prev = await store.get(env, key);
            let value = incoming[key];
            if (prev !== null) {
              if (key === 'tingli-schedule-v1') value = mergeSchedule(prev, value);
              else if (key === 'cidian-data-v1') value = mergeCidian(prev, value);
              else if (key === 'tingli-manual-v1' || key === 'tingli-progress-v1') value = JSON.stringify(legacyUnion(JSON.parse(prev), JSON.parse(value)));
              else if (key === 'tingli-favs-v1') value = JSON.stringify([...new Set([...JSON.parse(prev), ...JSON.parse(value)])]);
            }
            if (await compareAndSet(env, key, prev, value)) { committed = true; break; }
          }
          if (!committed) return json({ok:false, error:'write conflict'}, 409, origin);
        }
        return json({ ok: true, wrote: Object.keys(incoming), force: !!force }, 200, origin);
      }

      return json({ ok: false, error: 'method not allowed' }, 405, origin);
    } catch (e) {
      return json({ ok: false, error: String((e && e.message) || e) }, 500, origin);
    }
  }
};

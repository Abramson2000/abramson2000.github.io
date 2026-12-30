#!/usr/bin/env node
// Проверка офлайн-манифеста: размеры и ревизии (git blob SHA-1) каждого файла.
// Локальные файлы — с диска; внешние аудио — по GitHub API (sha/size).
// Запуск: node tingli/tools/verify-manifest.mjs
import {readFileSync, existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';
import https from 'node:https';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const sw = readFileSync(join(root, 'sw.js'), 'utf8');
const name = /const MANIFEST = '\.\/([^']+)'/.exec(sw)[1];
const manifest = JSON.parse(readFileSync(join(root, name), 'utf8'));
const gitBlobSha = buf => createHash('sha1').update('blob ' + buf.length + '\0').update(buf).digest('hex');
const ghList = path => new Promise((resolve, reject) => {
  https.get(`https://api.github.com/repos/Abramson2000/tingli-media/contents/${path}?per_page=1000`, {headers: {'User-Agent': 'tingli-verify'}}, res => {
    let data = ''; res.on('data', c => data += c); res.on('end', () => { try { resolve(JSON.parse(data)); } catch (e) { reject(e); } });
  }).on('error', reject);
});

let bad = 0, local = 0, remote = 0;
const remoteNames = manifest.media.filter(m => /^https/.test(m.url));
if (remoteNames.length) {
  const dir = await ghList('audio');
  if (!Array.isArray(dir)) { console.error('GitHub API:', JSON.stringify(dir).slice(0, 200)); process.exit(1); }
  const byName = new Map(dir.map(x => [x.name, x]));
  for (const m of remoteNames) {
    const n = decodeURIComponent(m.url.split('/').pop());
    const e = byName.get(n);
    remote++;
    if (!e || e.sha !== m.revision || e.size !== m.bytes) { bad++; console.error('[remote] не совпало:', n); }
  }
}
for (const m of manifest.media.filter(m => m.url.startsWith('./'))) {
  const p = join(root, m.url.slice(2));
  local++;
  if (!existsSync(p)) { bad++; console.error('[local] нет файла:', m.url); continue; }
  const buf = readFileSync(p);
  if (buf.length !== m.bytes || gitBlobSha(buf) !== m.revision) { bad++; console.error('[local] размер/ревизия не совпали:', m.url); }
}
console.log(JSON.stringify({manifest: name, media: manifest.media.length, remote, local, bad}));
process.exit(bad ? 1 : 0);

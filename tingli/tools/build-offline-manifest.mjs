#!/usr/bin/env node
// Сборка офлайн-манифеста Тингли из фактических данных:
//  - аудио: из index.html ("audio"), удалённые — по GitHub API (sha+size), локальные — с диска;
//  - картинки: "image" и "img" из index.html (jpg/png/webp), с диска;
//  - shell: из sw.js CORE_ASSETS.
// Запуск: node tingli/tools/build-offline-manifest.mjs [--ver 6.144.0] [--check]
import {readFileSync, writeFileSync, existsSync, statSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';
import https from 'node:https';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');                       // tingli/
const repoRoot = join(root, '..');
const args = process.argv.slice(2);
const verArg = args.includes('--ver') ? args[args.indexOf('--ver') + 1] : null;
const checkOnly = args.includes('--check');

const html = readFileSync(join(root, 'index.html'), 'utf8');
const sw = readFileSync(join(root, 'sw.js'), 'utf8');
const appVer = verArg || (/const APP_VER = '([^']+)'/.exec(html) || [])[1];
if (!appVer) throw Error('Не найден APP_VER');

const AUDIO_BASE = 'https://raw.githubusercontent.com/Abramson2000/tingli-media/main/audio/';
const uniq = (arr) => [...new Set(arr)];
const audio = uniq([...html.matchAll(/"audio"\s*:\s*"([^"]+)"/g)].map((m) => m[1]));
const images = uniq([...html.matchAll(/"image"\s*:\s*"([^"]+)"/g)].map((m) => m[1]));
const imgs = uniq([
  ...html.matchAll(/"img"\s*:\s*"([^"]+)"/g).map((m) => m[1] ? m[1] : ''),
  ...html.matchAll(/img\s*:\s*'([^']+)'/g).map((m) => m[1] || '')
].filter(Boolean));

function gitBlobSha(buf) {
  return createHash('sha1').update('blob ' + buf.length + '\0').update(buf).digest('hex');
}
function localEntry(rel) {
  const p = join(root, rel);
  if (!existsSync(p)) throw Error('Нет файла: ' + rel);
  const buf = readFileSync(p);
  return {bytes: buf.length, revision: gitBlobSha(buf)};
}
function ghList(path) {
  return new Promise((resolve, reject) => {
    const url = `https://api.github.com/repos/Abramson2000/tingli-media/contents/${path}?per_page=1000`;
    https.get(url, {headers: {'User-Agent': 'tingli-manifest'}}, (res) => {
      let data = '';
      res.on('data', (c) => data += c);
      res.on('end', () => {
        try { resolve(JSON.parse(data)); } catch (e) { reject(e); }
      });
    }).on('error', reject);
  });
}

const shell = (/const CORE_ASSETS = \[([\s\S]*?)\];/.exec(sw)[1].match(/"([^"]+)"/g) || []).map((s) => JSON.parse(s));

if (checkOnly) {
  const name = /const MANIFEST = '\.\/([^']+)'/.exec(sw)[1];
  const cur = JSON.parse(readFileSync(join(root, name), 'utf8'));
  const curSet = new Set(cur.media.map((x) => x.url));
  const need = [...audio.filter((a) => a.startsWith('hsk23/')).map((a) => './media/' + a), ...imgs.map((i) => './' + i), ...images.map((i) => './' + i), ...audio.filter((a) => !a.startsWith('hsk23/')).map((a) => AUDIO_BASE + a)];
  const missing = need.filter((u) => !curSet.has(u));
  console.log(JSON.stringify({manifest: name, manifestMedia: cur.media.length, expected: need.length, missing: missing.length}, null, 1));
  process.exit(missing.length ? 1 : 0);
}

const remoteAudio = audio.filter((a) => !a.startsWith('hsk23/'));
const localAudio = audio.filter((a) => a.startsWith('hsk23/'));

let gh = null;
if (remoteAudio.length) {
  const dir = await ghList('audio');
  if (!Array.isArray(dir)) throw Error('GitHub API: ' + JSON.stringify(dir).slice(0, 200));
  gh = new Map(dir.map((x) => [x.name, x]));
}

const media = [];
for (const name of remoteAudio) {
  const e = gh.get(name);
  if (!e) throw Error('Нет аудио в репозитории: ' + name);
  media.push({url: AUDIO_BASE + name, revision: e.sha, bytes: e.size});
}
for (const rel of localAudio) {
  const e = localEntry('media/' + rel);
  media.push({url: './media/' + rel, revision: e.revision, bytes: e.bytes});
}
for (const rel of [...images, ...imgs]) {
  const e = localEntry(rel);
  media.push({url: './' + rel, revision: e.revision, bytes: e.bytes});
}

const manifest = {version: appVer, shell, media};
const out = join(root, `offline-manifest.${appVer}.json`);
writeFileSync(out, JSON.stringify(manifest, null, 1));
const bytes = media.reduce((s, m) => s + m.bytes, 0);
console.log(JSON.stringify({
  file: 'offline-manifest.' + appVer + '.json',
  shell: shell.length, audio: audio.length, images: images.length, imgs: imgs.length,
  media: media.length, totalFiles: shell.length + media.length,
  mb: Math.round(bytes / 1048576)
}, null, 1));

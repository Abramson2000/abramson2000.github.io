// Выпуск одноразовой ссылки активации (15 минут). Код в базу не пишется — только его хэш.
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
const note = process.argv[2] || 'устройство';
const code = crypto.randomBytes(24).toString('base64url');
const hash = crypto.createHash('sha256').update(code).digest('hex');
const now = Date.now(), exp = now + 15*60*1000;
const id = crypto.randomBytes(8).toString('hex');
const sql = `insert into activations (id, code_hash, created_at, expires_at, device_note) values ('${id}','${hash}',${now},${exp},'${note.replace(/'/g,"''")}');`;
execFileSync('npx', ['--no-install','wrangler','d1','execute','personal-auth-test','--remote','--command', sql], {stdio:'inherit'});
console.log('\nСсылка (одноразовая, 15 минут):');
console.log('https://mtls-test.crmuro.ru/#'+code);

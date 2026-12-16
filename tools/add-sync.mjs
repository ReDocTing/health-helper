// 给现有的登录配置（auth.json）加上云同步令牌，其他内容（DeepSeek Key、个人资料、体测基线）保持不变。
// 由 tools/add-sync.ps1 调用；也可以直接：
//   HZ_USER=账号 HZ_PASS=密码 HZ_GH_TOKEN=令牌 node tools/add-sync.mjs
import { webcrypto as crypto } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const authPath = join(here, '..', 'auth.json');
const { HZ_USER: user, HZ_PASS: pass, HZ_GH_TOKEN: token } = process.env;
const repo = process.env.HZ_GH_REPO || 'ReDocTing/health-helper-data';
if (!user || !pass || !token) {
  console.error('缺少账号、密码或令牌');
  process.exit(1);
}

const enc = new TextEncoder();
const b64d = (s) => Uint8Array.from(Buffer.from(s, 'base64'));
const b64e = (u) => Buffer.from(u).toString('base64');

async function keyFor(salt, iter, usage) {
  const base = await crypto.subtle.importKey('raw', enc.encode(`${user.trim()}\n${pass}`), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, [usage]);
}

// 1. 用现有账号密码解开 auth.json
const auth = JSON.parse(readFileSync(authPath, 'utf8'));
let payload;
try {
  const k = await keyFor(b64d(auth.salt), auth.iter, 'decrypt');
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(auth.iv) }, k, b64d(auth.ct));
  payload = JSON.parse(new TextDecoder().decode(pt));
} catch {
  console.error('账号或密码不对，解不开现在的登录配置。');
  process.exit(2);
}

// 2. 加上同步令牌
payload.ghToken = token.trim();
payload.ghRepo = repo;
console.log('登录后自动填入：', Object.keys(payload).filter((k) => k !== 'ok').join(', '));

// 3. 重新加密（新的随机 salt/iv；已登录的手机会用记住的账号自动重新登录并拿到令牌）
const iter = 300000;
const salt = crypto.getRandomValues(new Uint8Array(16));
const iv = crypto.getRandomValues(new Uint8Array(12));
const k2 = await keyFor(salt, iter, 'encrypt');
const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k2, enc.encode(JSON.stringify(payload))));
writeFileSync(authPath, JSON.stringify({ v: 1, iter, salt: b64e(salt), iv: b64e(iv), ct: b64e(ct) }, null, 2) + '\n');
console.log('已更新', authPath);

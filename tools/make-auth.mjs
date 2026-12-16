// 生成 auth.json（登录用）。在电脑上运行：
//   node tools/make-auth.mjs --user 账号 --pass 密码
// 如果想让登录后自动填好 DeepSeek Key 和 GitHub 同步令牌，
// 在 tools/secrets.local.json 里写（此文件不会上传，已在 .gitignore 里）：
//   { "apiKey": "sk-...", "ghToken": "github_pat_...", "ghRepo": "用户名/仓库名" }
// 注意：auth.json 会公开在网上，里面的内容只靠密码保护。密码越简单，越容易被猜出。
import { webcrypto as crypto } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => {
  if (v.startsWith('--')) a.push([v.slice(2), arr[i + 1]]);
  return a;
}, []));

// 也可以用环境变量传入（tools/set-key.ps1 就是这么做的，避免 Key 落到磁盘上）
args.user ||= process.env.HZ_USER;
args.pass ||= process.env.HZ_PASS;

if (!args.user || !args.pass) {
  console.error('用法: node tools/make-auth.mjs --user 账号 --pass 密码');
  process.exit(1);
}

const secretsPath = join(here, 'secrets.local.json');
const payload = { ok: true };
if (existsSync(secretsPath)) {
  const s = JSON.parse(readFileSync(secretsPath, 'utf8'));
  for (const k of ['apiKey', 'ghToken', 'ghRepo']) if (s[k]) payload[k] = s[k];
}
// 老人资料和首次体测基线（tools/profile.local.json，不上传）
const profilePath = join(here, 'profile.local.json');
if (existsSync(profilePath)) {
  const pr = JSON.parse(readFileSync(profilePath, 'utf8'));
  if (pr.settings) payload.settings = pr.settings;
  if (Array.isArray(pr.body)) payload.body = pr.body;
}
if (process.env.HZ_API_KEY) payload.apiKey = process.env.HZ_API_KEY;
if (process.env.HZ_GH_TOKEN) payload.ghToken = process.env.HZ_GH_TOKEN;
if (process.env.HZ_GH_REPO) payload.ghRepo = process.env.HZ_GH_REPO;
console.log('登录后自动填入：', Object.keys(payload).filter((k) => k !== 'ok').join(', ') || '（无）');

const iter = 300000;
const salt = crypto.getRandomValues(new Uint8Array(16));
const iv = crypto.getRandomValues(new Uint8Array(12));
const enc = new TextEncoder();
const base = await crypto.subtle.importKey('raw', enc.encode(`${args.user.trim()}\n${args.pass}`), 'PBKDF2', false, ['deriveKey']);
const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' },
  base, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(payload))));

const b64 = (u) => Buffer.from(u).toString('base64');
const out = join(here, '..', 'auth.json');
writeFileSync(out, JSON.stringify({ v: 1, iter, salt: b64(salt), iv: b64(iv), ct: b64(ct) }, null, 2) + '\n');
console.log('已生成', out);

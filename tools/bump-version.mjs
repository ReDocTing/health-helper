// 发布新网页版本前运行：递增版本号，让手机上的“检查更新”能发现新版本。
//   node tools/bump-version.mjs            → 1.1.0 → 1.1.1
//   node tools/bump-version.mjs 1.2.0      → 指定版本
//   node tools/bump-version.mjs --apk 3    → 同时声明新的安装包版本（App 外壳换了才需要）
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const f = (p) => join(root, p);
const args = process.argv.slice(2);
const apkIdx = args.indexOf('--apk');
const apk = apkIdx >= 0 ? Number(args[apkIdx + 1]) : null;
const explicit = args.find((a, i) => /^\d+\.\d+\.\d+$/.test(a) && i !== apkIdx + 1);

const ver = JSON.parse(readFileSync(f('version.json'), 'utf8'));
const old = ver.web;
const next = explicit || old.replace(/(\d+)$/, (n) => String(+n + 1));
ver.web = next;
if (apk) ver.apk = apk;
writeFileSync(f('version.json'), JSON.stringify(ver, null, 2) + '\n');

const app = readFileSync(f('app.js'), 'utf8').replace(/const WEB_VERSION = '[^']+'/, `const WEB_VERSION = '${next}'`);
writeFileSync(f('app.js'), app);
const html = readFileSync(f('index.html'), 'utf8').replace(/\.(js|css)\?v=[\d.]+/g, `.$1?v=${next}`);
writeFileSync(f('index.html'), html);

console.log(`网页版本 ${old} → ${next}${apk ? `，安装包版本 → ${apk}` : ''}`);

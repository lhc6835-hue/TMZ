// 배포용 워커 만들기: 코드·데이터·그림(작은 파일)은 워커 스크립트 안에 바로 넣어 KV를 거치지 않게 하고,
// 큰 글꼴·소리만 KV에서 꺼내되 가장자리 캐시(cacheTtl)에 오래 둔다. 사용: node tools/cf/build-worker.mjs 출력경로
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createHash } from 'node:crypto';
const ROOT = new URL('../../', import.meta.url).pathname;
const list = (d) => readdirSync(join(ROOT, d)).flatMap((f) => { const p = join(d, f); return statSync(join(ROOT, p)).isDirectory() ? list(p) : [p]; });
const embed = ['index.html', 'manifest.webmanifest', ...list('css'), ...list('src').filter((f) => !f.endsWith('lab.js')), ...list('assets/zombies'), ...list('assets/necro'), ...list('assets/minions'), ...list('assets/bosses'), ...list('assets/backgrounds'), 'assets/audio/sfx.json', 'assets/fonts/galmuri.css'];
const files = {};
for (const f of embed) { const b = readFileSync(join(ROOT, f)); files[f] = [b.toString('base64'), createHash('sha1').update(b).digest('hex').slice(0, 16)]; }
const src = readFileSync(join(ROOT, 'tools/cf/worker.js'), 'utf8').replace('const EMBED = {};', 'const EMBED = ' + JSON.stringify(files) + ';');
writeFileSync(process.argv[2], src);
console.log('embedded', embed.length, 'files,', Math.round(src.length / 1024), 'KB script');

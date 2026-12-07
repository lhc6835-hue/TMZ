// index.html의 모듈 미리 받기 목록을 다시 만든다. 브라우저가 import를 하나씩 따라가며 받는 대신
// 처음부터 모든 모듈을 한꺼번에 받게 해서, 왕복 대기(폭포)를 없앤다. 사용: node tools/preload.mjs
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
const ROOT = new URL('../', import.meta.url).pathname;
const seen = new Set(), order = [];
(function walk(f) {
  if (seen.has(f)) return; seen.add(f);
  const src = readFileSync(join(ROOT, f), 'utf8');
  for (const m of src.matchAll(/(?:import|export)\s[^'"]*?from\s*['"](\.[^'"]+)['"]|import\s*['"](\.[^'"]+)['"]/g)) walk(relative(ROOT, join(dirname(join(ROOT, f)), m[1] || m[2])));
  order.push(f);
})('src/main.js');
const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
// 부팅 때 바로 쓰는 데이터·그림도 같이 미리 받는다(fetch는 crossorigin, 그림은 없이: 실제 요청과 모드가 같아야 재사용된다)
const data = [];
for (const d of ['assets/zombies', 'assets/necro', 'assets/minions', 'assets/bosses', 'assets/backgrounds']) for (const f of readdirSync(join(ROOT, d)).sort()) {
  if (f.endsWith('.json') && f !== 'bosses_pixel.json') data.push(`<link rel="preload" href="${d}/${f}" as="fetch" crossorigin>`);
  else if (f.endsWith('.png')) data.push(`<link rel="preload" href="${d}/${f}" as="image">`);
}
const block = '<!-- preload:start -->\n' + order.reverse().map((f) => `<link rel="modulepreload" href="${f}">`).concat(data).join('\n') + '\n<!-- preload:end -->';
const out = html.includes('<!-- preload:start -->') ? html.replace(/<!-- preload:start -->[\s\S]*?<!-- preload:end -->/, block) : html.replace('<link rel="stylesheet" href="css/ui.css">', '<link rel="stylesheet" href="css/ui.css">\n' + block);
writeFileSync(join(ROOT, 'index.html'), out);
console.log('modulepreload', order.length, 'data', data.length);

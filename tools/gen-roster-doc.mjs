// 기획서의 로스터 표를 src/data/roster.js와 에셋 카탈로그에서 다시 만든다.
// 사용: node tools/gen-roster-doc.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { ROSTER, GRADES, ROLES, ELEMENTS, IMPLEMENTED_UPTO } from '../src/data/roster.js';

const cat = JSON.parse(readFileSync(new URL('../assets/zombies/catalog.json', import.meta.url)));
const docPath = new URL('../docs/기획서.md', import.meta.url);
const count = {};
let out = '';
const groups = [[1, 40], [41, 80], [81, 120], [121, 160], [161, 200]];
for (const [a, b] of groups) {
  out += `\n### ${String(a).padStart(3, '0')}~${String(b).padStart(3, '0')}${b <= IMPLEMENTED_UPTO ? ' (구현 완료)' : ''}\n\n`;
  out += '| No | 이름 | 계열 | 등급 | 역할 | 속성 | 마나 | 쿨 | 기본 공격 | 스킬 |\n|---|---|---|---|---|---|---|---|---|---|\n';
  for (let n = a; n <= b; n++) {
    const z = cat[n - 1], r = ROSTER[n];
    count[r[0]] = (count[r[0]] || 0) + 1;
    out += `| ${String(n).padStart(3, '0')} | ${z.name} | ${z.category} | ${GRADES[r[0]].name} | ${ROLES[r[1]].name} | ${ELEMENTS[r[2]].name} | ${r[3]} | ${r[4]}s | **${r[5]}** ${r[6]} | **${r[7]}** ${r[8]} |\n`;
  }
}
const head = `\n등급 분포: ${Object.entries(count).map(([g, c]) => `${GRADES[g].name} ${c}`).join(' · ')}\n`;
const doc = readFileSync(docPath, 'utf8');
const next = doc.replace(/<!-- roster:start -->[\s\S]*<!-- roster:end -->/, `<!-- roster:start -->\n${head}${out}\n<!-- roster:end -->`);
writeFileSync(docPath, next);
console.log('roster table written', count);

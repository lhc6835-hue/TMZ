// 밸런스 표: 덱 수준별 지역 승률/평균 사망/평균 시간. 사용: node tools/balance.mjs [반복수]  (DIFF=난이도 0~4, REG=지역들, BAL='{"atk":6}' 로 손잡이 덮어쓰기, WHY=1 로 패배 원인)
import { readFileSync } from 'node:fs';
const ROOT = new URL('../', import.meta.url).href;
const { Battle } = await import(ROOT + 'src/game/battle.js');
const { KITS } = await import(ROOT + 'src/data/kits.js');
const { ROSTER } = await import(ROOT + 'src/data/roster.js');
const { REGIONS, BOSS_BAL } = await import(ROOT + 'src/data/bosses.js');
if (process.env.BAL) Object.assign(BOSS_BAL, JSON.parse(process.env.BAL));
const catalog = JSON.parse(readFileSync(new URL('assets/zombies/catalog.json', ROOT)));
const sprites = { byNo: Object.fromEntries(catalog.map((z) => [z.no, { ...z, frames: z.rects.map(() => ({})), ax: z.anchor.x, ay: z.anchor.y + 1 }])) };
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const N = +(process.argv[2] || 6), DIFF = +(process.env.DIFF || 0);
const byG = {}; for (let n = 1; n <= 200; n++) (byG[ROSTER[n][0]] ||= []).push(n);
// 수준: [이름, 덱 만드는 함수, 레벨, 묘지기 레벨]
const tiers = [
  ['시작덱 Lv1', () => [1, 4, 5, 9, 14, 22], 1, 1],
  ['N/R Lv5', () => pick(['N', 'N', 'N', 'R', 'R', 'R']), 5, 6],
  ['R/E Lv10', () => pick(['R', 'R', 'R', 'E', 'E', 'R']), 10, 12],
  ['E/L Lv15', () => pick(['E', 'E', 'E', 'L', 'R', 'E']), 15, 20],
  ['L/M Lv20', () => pick(['L', 'L', 'E', 'E', 'M', 'L']), 20, 30],
  ['L/M Lv30', () => pick(['L', 'L', 'M', 'L', 'M', 'L']), 30, 50],
];
function pick(gs) { const d = []; for (const g of gs) { let n; do n = byG[g][Math.floor(rnd() * byG[g].length)]; while (d.includes(n)); d.push(n); } return d; }
const regs = REGIONS.filter((r) => !r.locked && (!process.env.REG || process.env.REG.split(',').includes(r.id)));
const rows = [];
for (const [name, mk, lv, nlv] of tiers) {
  const row = [name.padEnd(11)];
  for (const reg of regs) {
    let w = 0, dth = 0, t = 0;
    for (let i = 0; i < N; i++) {
      const deck = mk().map((no) => ({ no, lv, star: Math.min(5, Math.max(1, Math.ceil((lv - 5) / 5))) }));
      const B = new Battle({ region: reg.id, diff: DIFF, deck, sprites, catalog, necroLv: nlv, onEnd() {} });
      let f = 0; while (!B.result && f < 60 * 200) { for (let k = 0; k < B.deck.length; k++) if (B.canSummon(k) && rnd() < 0.05) B.summon(k, 30 + rnd() * 40, 120 + rnd() * 45); B.update(1 / 60); f++; }
      if (B.result?.win) w++; else if (process.env.WHY) console.error(reg.id, name, B.necro.hp <= 0 ? "묘지기 사망" : "시간초과", "t=" + B.time.toFixed(0), "보스HP%=" + (B.boss.hp / B.boss.maxHp * 100).toFixed(0), "atk=" + B.boss.atk.toFixed(0), "묘지기최대=" + B.necro.maxHp); dth += B.stats.deaths; t += B.time;
    }
    row.push(`${String(Math.round((w / N) * 100)).padStart(3)}%/${(dth / N).toFixed(0).padStart(2)}/${(t / N).toFixed(0).padStart(3)}s`);
  }
  rows.push(row.join(' '));
}
console.log('수준'.padEnd(10), regs.map((r) => r.id.padEnd(7)).join(' '), ' (승률/평균사망)');
console.log(rows.join('\n'));

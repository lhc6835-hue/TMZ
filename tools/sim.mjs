// 전투 로직 시뮬레이션: 브라우저 없이 전투를 끝까지 돌려 런타임 에러와 밸런스를 본다.
// 사용: node tools/sim.mjs [반복수]
import { readFileSync } from 'node:fs';
import { Battle } from '../src/game/battle.js';
import { ROSTER } from '../src/data/roster.js';
import { KITS } from '../src/data/kits.js';
import { REGIONS } from '../src/data/bosses.js';

const catalog = JSON.parse(readFileSync(new URL('../assets/zombies/catalog.json', import.meta.url)));
const sprites = { byNo: Object.fromEntries(catalog.map((z) => [z.no, { ...z, frames: z.rects.map(() => ({})), ax: z.anchor.x, ay: z.anchor.y + 1 }])) };
const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (k === 'createRadialGradient' || k === 'createLinearGradient') ? () => ({ addColorStop() {} }) : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
const view = { S: 4, cx: 0, cy: 0 };
let seed = 1; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

const N = +(process.argv[2] || 6);
const used = {}, skillUsed = {};
const REGS = process.env.REG ? process.env.REG.split(',') : REGIONS.filter((r) => !r.locked).map((r) => r.id);
for (const reg of REGS) for (let run = 0; run < N; run++) {
  const pool = process.env.POOL ? (([a, b]) => Object.keys(KITS).map(Number).filter((n) => n >= a && n <= b))(process.env.POOL.split("-").map(Number)) : Object.keys(KITS).map(Number);
  const deck = process.env.DECK ? process.env.DECK.split(",").map((n) => ({ no: +n, lv: +(process.env.LV || 1), star: 1 })) : []; while (deck.length < 6) { const n = pool[Math.floor(rnd() * pool.length)]; if (!deck.find((d) => d.no === n)) deck.push({ no: n, lv: +(process.env.LV || 1), star: 1 }); }
  const B = new Battle({ region: reg, diff: +(process.env.DIFF || 0), stage: process.env.STAGE != null ? +process.env.STAGE : undefined, deck, sprites, catalog, onEnd() {} });
  const origSkill = {};
  let frames = 0;
  try {
    while (!B.result && frames < 60 * 200) {
      for (let i = 0; i < B.deck.length; i++) if (B.canSummon(i) && rnd() < 0.05) { B.summon(i, 30 + rnd() * 40, 120 + rnd() * 45); used[B.deck[i].no] = (used[B.deck[i].no] || 0) + 1; }
      B.update(1 / 60); frames++;
      if (frames % 7 === 0) B.render(ctx, view);
      for (const u of B.units) if (u.skillT < u.skillCd * 0.2 && u.state === "fight" && B.time > 5) skillUsed[u.no] = 1;
    }
  } catch (e) { console.log('ERROR', reg, deck.map((d) => d.no), e.stack.split('\n').slice(0, 4).join('\n')); process.exitCode = 1; break; }
  console.log(reg, 'deck', deck.map((d) => d.no).join(','), B.result ? (B.result.win ? 'WIN' : 'LOSE') : 'TIMEOUT', 't=' + B.time.toFixed(0), 'dmg=' + B.stats.damage.toFixed(0), 'boss%=' + ((B.boss.hp / B.boss.maxHp) * 100).toFixed(0), 'deaths=' + B.stats.deaths, 'groggy=' + B.stats.groggy, 'necro=' + B.necro.hp.toFixed(0));
}
const never = Object.keys(KITS).filter((n) => !skillUsed[n]);
console.log('skill never observed:', never.join(',') || 'none');

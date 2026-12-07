// 저장 데이터와 성장·경제 규칙(기획서 6장). 화면 코드는 여기 함수만 부르고, 숫자는 전부 이 파일에 모은다.
import { ROSTER, GRADES, IMPLEMENTED_UPTO } from '../data/roster.js';
import { REGIONS, diffScale } from '../data/bosses.js';
import { NECRO_MAX_LV, necroStage, necroXpNeed } from '../data/necro.js';
import { STAGES, stageReward } from '../data/stages.js';

const KEY = 'tmz_save_v1';
const START_TEAM = [1, 4, 5, 9, 14, 22]; // 처음 무덤에서 깨어나 있는 여섯
export const PLAYABLE = REGIONS.filter((r) => !r.locked);

function fresh() {
  const owned = {};
  for (const no of START_TEAM) owned[no] = { lv: 1, star: 1, shards: 0, xp: 0 };
  return {
    v: 1, gems: 1000, dust: 600,
    owned, deck: START_TEAM.slice(),
    necro: { lv: 1, xp: 0, up: { mana: 0, regen: 0, start: 0, hp: 0 } },
    stages: {}, // 'frost:0' → { stars: 0..3, best: 초, clears: n }
    pity: 0, pulls: 0, sun: 0,
    seen: {}, // 도감에서 이미 본 번호(NEW 표시용)
    opts: { vol: 0.5, music: 0.35, speed: 1 },
    lastRegion: 'frost', lastDiff: 0, lastStage: 0,
  };
}

export const save = load();
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s && s.v === 1) { const f = fresh(); return { ...f, ...s, necro: { ...f.necro, ...s.necro, up: { ...f.necro.up, ...(s.necro?.up || {}) } }, opts: { ...f.opts, ...s.opts } }; }
  } catch (e) { /* 깨진 저장은 새로 시작 */ }
  return fresh();
}
export function persist() { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* 저장소가 없으면 이번 세션만 */ } }
export function resetSave() { const f = fresh(); for (const k of Object.keys(save)) delete save[k]; Object.assign(save, f); persist(); }

// ── 좀비 성장 ──
export const LV_CAP = (star) => 5 + star * 5;          // 1성 10 … 5성 30
export const AWAKEN_COST = [0, 10, 20, 40, 80];        // star → 다음 별에 드는 혼백 조각
export const GRADE_COST = { N: 1, R: 1.5, E: 2.2, L: 3.2, M: 4.5 };
export const levelCost = (no, lv) => Math.round(40 * Math.pow(lv, 1.35) * GRADE_COST[ROSTER[no][0]]);
export const DUP_SHARDS = { N: 5, R: 8, E: 12, L: 20, M: 30 };

export function canLevel(no) {
  const o = save.owned[no]; if (!o) return { ok: false, why: '없음' };
  if (o.lv >= LV_CAP(o.star)) return { ok: false, why: o.star >= 5 ? '최대 레벨' : `${o.star}성 상한 — 각성이 필요해요` };
  const c = levelCost(no, o.lv);
  return { ok: save.dust >= c, cost: c, why: save.dust >= c ? '' : '뼛가루가 모자라요' };
}
export function doLevel(no) { const c = canLevel(no); if (!c.ok) return false; save.dust -= c.cost; save.owned[no].lv++; persist(); return true; }
export function canAwaken(no) {
  const o = save.owned[no]; if (!o) return { ok: false };
  if (o.star >= 5) return { ok: false, why: '최대 각성' };
  const c = AWAKEN_COST[o.star];
  return { ok: o.shards >= c, cost: c, why: o.shards >= c ? '' : `혼백 조각 ${o.shards}/${c}` };
}
export function doAwaken(no) { const c = canAwaken(no); if (!c.ok) return false; const o = save.owned[no]; o.shards -= c.cost; o.star++; persist(); return true; }

// ── 덱 ──
export const deckSlots = () => (cleared('mire', 0) ? 7 : 6) + (cleared('crater', 0) ? 1 : 0);
export function deckCards() { return save.deck.filter((no) => save.owned[no]).slice(0, deckSlots()).map((no) => ({ no, lv: save.owned[no].lv, star: save.owned[no].star })); }

// ── 스테이지 ──
// 지역마다 잡몹 구역 0~4 → 보스(s = STAGES). 보스 기록은 예전 키('frost:0')를 그대로 쓴다.
export const stageKey = (rid, d, s = STAGES) => (s >= STAGES ? `${rid}:${d}` : `${rid}:${d}:${s}`);
export const stageRec = (rid, d, s = STAGES) => save.stages[stageKey(rid, d, s)];
export const clearedStage = (rid, d, s = STAGES) => (stageRec(rid, d, s)?.stars || 0) > 0;
export const cleared = (rid, d) => clearedStage(rid, d, STAGES);
// 구역 0은 (앞 난이도 보스 | 앞 지역 Ⅰ 보스)를 깨면, 그다음 구역은 바로 앞 구역을 깨면 열린다.
// 보스를 이미 깬 기록이 있으면(예전 저장) 그 지역 구역은 전부 열려 있다.
export function unlockedStage(rid, d, s = 0) {
  const i = PLAYABLE.findIndex((r) => r.id === rid); if (i < 0) return false;
  if (cleared(rid, d)) return true;
  if (s > 0) return clearedStage(rid, d, s - 1);
  if (d > 0) return cleared(rid, d - 1);
  return i === 0 || cleared(PLAYABLE[i - 1].id, 0);
}
export const unlocked = (rid, d) => unlockedStage(rid, d, 0);
export const regionTier = (rid) => Math.max(0, REGIONS.findIndex((r) => r.id === rid));
export const firstClearGems = (d, rid = 'frost', s = STAGES) => stageReward(regionTier(rid), s, d).first;
export const STAR_GEMS = 30;

// 전투 결과를 반영하고, 화면에 보여줄 보상 내역을 돌려준다
export function applyResult(r) {
  const st = r.stage ?? STAGES, boss = st >= STAGES;
  const key = stageKey(r.region, r.diff, st), prev = save.stages[key] || { stars: 0, best: 0, clears: 0 };
  const rw = stageReward(regionTier(r.region), st, r.diff);
  const out = { gems: 0, dust: 0, xp: 0, first: false, newStars: 0, lvBefore: save.necro.lv, stageBefore: necroStage(save.necro.lv), sun: 0, firstGems: 0 };
  if (r.win) {
    out.first = prev.clears === 0;
    if (out.first) { out.gems += rw.first; out.firstGems = rw.first; if (boss) { out.sun = 1; save.sun++; } }
    else out.gems += rw.gems;
    out.newStars = Math.max(0, r.stars - prev.stars);
    out.gems += out.newStars * (boss ? STAR_GEMS : 10);
    out.dust = Math.round(rw.dust * (0.7 + 0.15 * r.stars));
    if (r.stats?.treasure) out.dust = Math.round(out.dust * (1 + 0.25 * Math.min(4, r.stats.treasure))); // 해적 좀비의 보물 지도
    out.xp = Math.round(rw.xp * (1 + 0.2 * r.stars));
    save.stages[key] = { stars: Math.max(prev.stars, r.stars), best: prev.best ? Math.min(prev.best, Math.round(r.time)) : Math.round(r.time), clears: prev.clears + 1 };
  } else {
    // 져도 빈손은 아니다: 넣은 피해만큼 조금
    const part = Math.min(1, r.stats.damage / Math.max(1, r.bossMax || 1));
    out.dust = Math.round(rw.dust * 0.3 * (0.3 + part));
    out.xp = Math.round(rw.xp * 0.4 * (0.3 + part));
  }
  save.gems += out.gems; save.dust += out.dust;
  // 묘지기 경험치와 5레벨마다 영혼석
  const n = save.necro; n.xp += out.xp;
  while (n.lv < NECRO_MAX_LV && n.xp >= necroXpNeed(n.lv)) { n.xp -= necroXpNeed(n.lv); n.lv++; if (n.lv % 5 === 0) { out.gems += 50; save.gems += 50; } }
  if (n.lv >= NECRO_MAX_LV) n.xp = 0;
  out.lvAfter = n.lv; out.stageAfter = necroStage(n.lv);
  save.lastRegion = r.region; save.lastDiff = r.diff; save.lastStage = st;
  persist();
  return out;
}

// ── 묘지기 강화(뼛가루) ──
// 레벨 하나당: 마나 최대치 +1, 마나 회복 +6%, 시작 마나 +1, 체력 +8%
export const NECRO_UP = {
  mana: { name: '마나 그릇', desc: '마나 최대치 +1', max: 5, base: 600, grow: 1.9, fmt: (l) => `최대 마나 ${10 + l}` },
  regen: { name: '혼불 흡수', desc: '마나 회복 속도 +6%', max: 10, base: 300, grow: 1.55, fmt: (l) => `회복 +${l * 6}%` },
  start: { name: '미리 모은 혼', desc: '전투 시작 마나 +1', max: 5, base: 400, grow: 1.8, fmt: (l) => `시작 마나 ${5 + l}` },
  hp: { name: '굳은 뼈', desc: '묘지기 체력 +8%', max: 10, base: 250, grow: 1.5, fmt: (l) => `체력 +${l * 8}%` },
};
export const upCost = (k, l) => Math.round(NECRO_UP[k].base * Math.pow(NECRO_UP[k].grow, l) / 10) * 10;
export function canUp(k) {
  const l = save.necro.up[k] || 0, d = NECRO_UP[k];
  if (l >= d.max) return { ok: false, why: '최대', cost: 0 };
  const c = upCost(k, l); return { ok: save.dust >= c, cost: c, why: save.dust >= c ? '' : '뼛가루가 모자라요' };
}
export function doUp(k) { const c = canUp(k); if (!c.ok) return false; save.dust -= c.cost; save.necro.up[k] = (save.necro.up[k] || 0) + 1; persist(); return true; }

// ── 뽑기 ──
export const PULL_COST = 100, PULL10_COST = 900, PITY = 60;
const POOL = {}; for (let no = 1; no <= IMPLEMENTED_UPTO; no++) (POOL[ROSTER[no][0]] ||= []).push(no);
export const POOL_INFO = POOL;
function rollGrade(minE, forceL) {
  if (forceL) return Math.random() < 0.2 ? 'M' : 'L';
  let r = Math.random(), acc = 0;
  for (const g of ['M', 'L', 'E', 'R', 'N']) { acc += GRADES[g].rate; if (r < acc) return minE && (g === 'R' || g === 'N') ? 'E' : g; }
  return minE ? 'E' : 'N';
}
// 결과: [{ no, grade, isNew, shards }]
export function pull(n) {
  const cost = n === 10 ? PULL10_COST : PULL_COST * n;
  if (save.gems < cost) return null;
  save.gems -= cost;
  const out = [];
  for (let i = 0; i < n; i++) {
    save.pity++; save.pulls++;
    const lastOf10 = n === 10 && i === n - 1 && !out.some((o) => 'ELM'.includes(o.grade));
    let g = rollGrade(lastOf10, save.pity >= PITY);
    if (!POOL[g]) g = 'L';
    if (g === 'L' || g === 'M') save.pity = 0;
    const list = POOL[g], no = list[(Math.random() * list.length) | 0];
    const had = !!save.owned[no] || out.some((o) => o.no === no);
    if (!save.owned[no]) save.owned[no] = { lv: 1, star: 1, shards: 0, xp: 0 };
    const shards = had ? DUP_SHARDS[g] : 0;
    save.owned[no].shards += shards;
    out.push({ no, grade: g, isNew: !had, shards });
  }
  persist();
  return out;
}
export const gradeRank = (g) => 'NRELM'.indexOf(g);

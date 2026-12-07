// 잡몹 무리: 보스 앞에 놓인 작은 구역들. 좀비 기술 200종은 전부 'B.boss' 하나만 바라보므로,
// 무리 전체를 보스와 똑같은 모양(x, y, frontX, contact, st, hp, stun, addStagger…)으로 감싼다.
// 위치는 '맨 앞 잡몹'을 따르고, 피해는 맞은 자리에서 가장 가까운 잡몹에게(주변에 조금 튐) 간다.
// 잡몹은 가까운 좀비와 싸우고, 막는 좀비가 없으면 묘지기까지 걸어와 직접 때린다 → 길목을 막는 게 전략.
import { Spring, R, clamp, TAU, lerp } from '../core/math.js';
import { sfx } from '../core/audio.js';
import * as D from '../core/draw.js';
import { BOSS_BAL, REGIONS } from '../data/bosses.js';
import { MINIONS, MINION_BY_ID } from '../data/minions.js';
import { STAGES, stagePower } from '../data/stages.js';
import { Body } from './body.js';

// 지역 색(투사체·파편)
const PAL = {
  frost: { o: '#1a2236', d: '#3f86b8', m: '#8ac8e8', l: '#eafcff', a: '#bfe8ff' },
  mire: { o: '#141e14', d: '#2e5010', m: '#6aa82a', l: '#b8e070', a: '#a064e0' },
  crater: { o: '#1a0e0e', d: '#5a2a1a', m: '#a2522a', l: '#ffae3a', a: '#fd550d' },
  keep: { o: '#0e0a14', d: '#2a2438', m: '#5a5070', l: '#a898c8', a: '#e04a4a' },
  altar: { o: '#1a0808', d: '#730e1f', m: '#c8283a', l: '#ff9a50', a: '#fd550d' },
  abyss: { o: '#080a14', d: '#1a2a4a', m: '#3a5a8a', l: '#8ad0e0', a: '#a064e0' },
  harbor: { o: '#0c1014', d: '#3a4a58', m: '#6a8296', l: '#b4c8d4', a: '#28ced9' },
  throne: { o: '#1a1208', d: '#7a5a1c', m: '#c8a040', l: '#fff0a0', a: '#ffe27a' },
};
// 역할별 성질: 체력 비중, 공격(보스 공격력 대비), 공격 간격, 속도, 사거리, 묘지기 피해(최대 체력 비율)
const KIND = {
  g: { hp: 1, atk: 0.13, rate: 1.1, spd: 15, range: 0, necro: 0.035, sc: 1 },
  r: { hp: 0.55, atk: 0.07, rate: 0.7, spd: 30, range: 0, necro: 0.025, sc: 1 },
  b: { hp: 2.5, atk: 0.3, rate: 1.9, spd: 9, range: 0, necro: 0.08, sc: 1.3 },
  s: { hp: 0.8, atk: 0.11, rate: 1.7, spd: 13, range: 66, necro: 0.03, sc: 1 },
  x: { hp: 0.5, atk: 0.45, rate: 1, spd: 26, range: 0, necro: 0.07, sc: 1 },   // 자폭: 닿으면 터진다
  h: { hp: 0.7, atk: 0, rate: 2.4, spd: 14, range: 50, necro: 0, sc: 1 },       // 수리: 다친 동료를 고친다
};
const POOL_OF = { g: ['g'], r: ['r', 'x'], b: ['b'], s: ['s', 'h'] };
const FAKE = { frames: [{}], animations: { idle: { frames: [0], ms: [400] }, walk: { frames: [0], ms: [120] }, hit: { frames: [0], ms: [70] } }, frameWidth: 16, frameHeight: 12, ax: 8, ay: 11 };
// 그 지역 잡몹 목록: 역할 글자 → [id...]
export function regionMinions(region) {
  const list = MINIONS.filter((m) => m[1] === region.boss), out = {};
  for (const L of 'grbs') out[L] = list.filter((m) => POOL_OF[L].includes(m[2])).map((m) => m[0]);
  return out;
}
// 구역 s의 파도 w, i번째 자리에 나올 잡몹 id (구역마다 얼굴이 조금씩 바뀌게)
export function pickMinion(pool, L, s, w, i) { const p = pool[L.toLowerCase()].length ? pool[L.toLowerCase()] : pool.g; return p[(s * 2 + w + i * 3) % p.length]; }
// 구역(0~4)마다 몰려오는 무리. 글자: g 졸병 r 날쌘이 b 덩치 s 술사, 대문자는 정예(크고 단단함)
export const WAVES = [
  ['gggg', 'rrggg', 'ggsgg'],
  ['ggggs', 'rrrgg', 'ggsbg', 'rrggs'],
  ['ggrrg', 'gsgsg', 'bggrr', 'ggssgb'],
  ['rrrrrr', 'ggssgg', 'bgsgbg', 'rrggsss', 'bbggr'],
  ['ggsrrg', 'bggssg', 'rrgggsr', 'bgsgsbg', 'GBsgsrB'],
];
// 잡몹 손잡이: 졸병 한 마리 체력 = mobHp × 필요 전력(아군 좀비와 비슷한 수준), 기본 공격 = atk × 필요 전력. 난이도 배율은 따로 곱한다.
// 잡몹은 하나하나 약하고, 대신 여럿이 몰려온다.
export const HORDE_BAL = { mobHp: 200, atk: 160, stageHp: 0.06, hpExp: 1.75, atkExp: 1.45 };
export { STAGES };

class Mob {
  constructor(H, id, elite, x, y, hp, atk) {
    const def = MINION_BY_ID[id], L = def[2], k = KIND[L];
    this.H = H; this.id = id; this.name = def[4]; this.role = L; this.k = k; this.elite = elite;
    this.floaty = def[3] === 'float' || def[3] === 'fly';
    const mn = H.B.o && H.B.o.minions, sp = (mn && mn.byId[id]) || FAKE;
    this.body = new Body(sp, x, y); this.body.facing = -1; this.body.scale = k.sc * (elite ? 1.45 : 1);
    this.body.ch.sy.set(0.3); this.body.ch.sx.set(1.4); this.body.pose({}, 160, 9); // 땅에서 튀어나오듯
    this.maxHp = hp; this.hp = hp; this.atk = atk;
    this.hw = 6 * this.body.scale; this.top = (sp.frameHeight || 12) * this.body.scale;
    this.atkT = R.range(0.3, 1); this.t = R.range(0, 5); this.dead = false; this.deathT = 0; this.stunT = 0;
  }
  get x() { return this.body.x; } set x(v) { this.body.x = v; }
  get y() { return this.body.y; } set y(v) { this.body.y = v; }
  get ch() { return this.body.ch; }
  get frontX() { return this.x - this.hw; }
  hit(power) {
    const b = this.body, w = 1 / this.body.scale;
    b.flash(); b.stop(0.02 + power * 0.04);
    b.kick('ox', -40 * power * w); b.kick('sx', -2 * power); b.kick('sy', 1.8 * power); b.kick('rot', 1.4 * power * w);
  }
}

export class Horde {
  constructor(region, stage, B) {
    this.horde = true; this.def = region; this.B = B; this.stage = stage;
    const sc = B.scale, tier = Math.max(0, REGIONS.indexOf(region)), P = this.power = stagePower(tier, stage);
    this.atk = HORDE_BAL.atk * Math.pow(P, HORDE_BAL.atkExp) * sc.atk;
    this.defense = (region.def || 0) * 0.5; this.diff = B.diff;
    // 무리 구성과 체력 배분
    this.waves = WAVES[Math.min(stage, WAVES.length - 1)].map((w) => [...w]);
    const weight = (c) => KIND[c.toLowerCase()].hp * (c === c.toUpperCase() ? 2.5 : 1);
    const totW = this.waves.flat().reduce((a, c) => a + weight(c), 0);
    this.unit = HORDE_BAL.mobHp * Math.pow(P, HORDE_BAL.hpExp) * sc.hp * (1 + HORDE_BAL.stageHp * stage);
    this.maxHp = Math.round(this.unit * totW); this.pending = this.maxHp;
    this.wave = -1; this.waveT = 0; this.mobs = []; this.weight = weight;
    this.st = {}; this.stagger = 0; this.staggerMax = BOSS_BAL.stagger * 0.6; this.groggyT = 0;
    this.shield = 0; this.shieldMax = 0; this.coreT = 0; this.phase = 1; this.keys = null; this.next = 0; this.heldUnit = null; this.stgMul = 1;
    this.dead = false; this.deathT = 0; this.t = 0; this.top = 14; this.hw = 5;
    this.last = { x: 300, y: 142 }; this.dummy = { ox: new Spring(0), oy: new Spring(0), sx: new Spring(1), sy: new Spring(1), rot: new Spring(0), lean: new Spring(0) };
    this.pool = regionMinions(region);
    this.spawnWave();
  }
  get name() { return `${this.def.name} ${this.stage + 1}구역`; }
  // ── 보스와 같은 얼굴 ──
  get alive() { return this.mobs.filter((m) => !m.dead); }
  get focus() { let f = null; for (const m of this.mobs) if (!m.dead && (!f || m.x < f.x)) f = m; return f; }
  get x() { const f = this.focus; return f ? f.x : this.last.x; }
  get y() { const f = this.focus; return f ? f.y : this.last.y; }
  get frontX() { const f = this.focus; return f ? f.frontX : this.last.x - 5; }
  get hp() { return this.pending + this.mobs.reduce((a, m) => a + (m.dead ? 0 : Math.max(0, m.hp)), 0); }
  set hp(v) { const d = this.hp - v; if (d > 0) this.hurt(d, {}); }
  get ch() { const f = this.focus; return f ? f.ch : this.dummy; }
  get frozen() { return !!(this.st.frozen && this.st.frozen.t > 0); }
  get speed() { let s = 1; if (this.st.chill) s *= 1 - 0.08 * this.st.chill.n; if (this.st.slow) s *= 1 - this.st.slow.v; if (this.B.time > 120) s *= 1.25; return Math.max(0.3, s); }
  get atkMult() { let m = this.B.time > 120 ? 2 : 1; if (this.st.fear) m *= 1 - this.st.fear.v; if (this.st.weak) m *= 1 - this.st.weak.v; return m; }
  contact(y) { const f = this.nearestTo(this.frontX, y) || this.focus; return f ? { x: f.frontX + 1, y: f.y - f.top * 0.55 } : { x: this.last.x, y: this.last.y - 8 }; }
  at() { const f = this.focus; return f ? [f.x, f.y - f.top * 0.6] : [this.last.x, this.last.y - 8]; }
  atSrc() { return this.at(); } hand() { return this.at(); } mouth() { return this.at(); }
  pose() {} rest() {} play() {} release() {}
  cancel() { this.B.cancelWarns(this); }
  hit(power) { const f = this.focus; if (f) f.hit(power); }
  stun(t) { for (const m of this.alive) m.stunT = Math.max(m.stunT, t); }
  addStagger(v) {
    if (this.groggyT > 0 || this.dead) return;
    this.stagger += v;
    if (this.stagger >= this.staggerMax) { this.stagger = 0; this.staggerMax *= BOSS_BAL.stagGrow; this.groggyT = 1.6; this.stun(1.6); this.B.onGroggy(); }
  }
  nearestTo(x, y, r = 22) {
    let best = null, bd = r;
    for (const m of this.mobs) { if (m.dead) continue; const d = Math.hypot(m.x - x, (m.y - m.top * 0.5 - y) * 1.2); if (d < bd) { bd = d; best = m; } }
    return best;
  }
  // 피해: 맞은 자리의 잡몹에게, 둘레에 30%가 튄다. 남는 피해는 버려진다.
  hurt(dmg, o = {}, x, y) {
    const tg = (x != null && this.nearestTo(x, y)) || this.focus; if (!tg) return 0;
    this.dmgTo(tg, dmg, o);
    if (!o.dot && dmg > 1) for (const m of this.alive) if (m !== tg && Math.hypot(m.x - tg.x, (m.y - tg.y) * 1.4) < 16) this.dmgTo(m, dmg * 0.3, { ...o, splash: true });
    return dmg;
  }
  dmgTo(m, dmg, o) {
    m.hp -= dmg;
    if (!o.dot && !o.splash) m.hit(clamp(o.power ?? 0.4, 0.1, 1.2)); else if (o.splash) { m.body.flash(0.06); m.body.kick('ox', -12); }
    if (m.hp <= 0 && !m.dead) this.kill(m);
  }
  kill(m) {
    m.dead = true; m.hp = 0; this.last = { x: m.x, y: m.y };
    const B = this.B, pal = PAL[this.def.id] || PAL.frost;
    B.fx.puff(m.x, m.y - m.top * 0.4, 6, { color: pal.d, hi: pal.l, rise: 12 });
    B.fx.sparks(m.x, m.y - m.top * 0.5, 6, { ramp: [pal.o, pal.d, pal.m, pal.l], fy: m.y });
    m.body.pose({ sy: 0.4, sx: 1.4, rot: 0.3 }, 90, 9);
    sfx('death', 0.5);
    // 잡몹이 쓰러지면 혼이 묘지기에게 → 마나 조금
    B.after(0.5, () => { B.mana = Math.min(B.manaMax, B.mana + (m.role === 'b' || m.elite ? 0.4 : 0.12)); });
    if (this.hp <= 0.5) return; // 마지막: Battle이 승리 처리
    if (this.alive.length <= 2 && this.wave < this.waves.length - 1) B.after(0.6, () => { if (this.alive.length <= 2 && this.wave < this.waves.length - 1) this.spawnWave(); });
  }
  spawnWave() {
    if (this.wave >= this.waves.length - 1) return;
    this.wave++; this.waveT = 0;
    const B = this.B, list = this.waves[this.wave];
    list.forEach((c, i) => {
      const id = pickMinion(this.pool, c, this.stage, this.wave, i), L = MINION_BY_ID[id][2], elite = c !== c.toLowerCase();
      const hp = this.unit * this.weight(c); this.pending -= hp;
      const y = clamp(lerp(122, 164, (i + 0.5) / list.length) + R.range(-5, 5), 118, 166);
      const m = new Mob(this, id, elite, 330 + i * 9 + R.range(0, 10) + (L === 'r' ? -6 : L === 'b' ? 10 : 0), y, hp, this.atk * KIND[L].atk * (elite ? 1.8 : 1));
      this.mobs.push(m);
    });
    this.pending = Math.max(0, this.pending);
    if (this.wave > 0) { B.fx.number(250, 112, `무리 ${this.wave + 1}/${this.waves.length}`, { color: '#ffb070', big: true }); sfx('warn'); }
  }

  update(dt) {
    const B = this.B;
    if (this.dead) { this.deathT += dt; return; }
    for (const k in this.st) { const s = this.st[k]; s.t -= dt; if (s.t <= 0) delete this.st[k]; }
    if (this.groggyT > 0) this.groggyT -= dt;
    this.t += dt; this.waveT += dt;
    // 오래 버티면 다음 무리가 먼저 밀려온다
    if (this.waveT > 20 && this.wave < this.waves.length - 1) this.spawnWave();
    const sdt = dt * this.speed;
    for (const m of this.mobs) {
      const b = m.body;
      if (m.floaty) b.z = 4 + Math.sin(m.t * 3) * 1.5;
      if (m.dead) { m.deathT += dt; b.alpha = clamp(1 - m.deathT / 0.5); b.update(dt); continue; }
      if (this.frozen) { b.update(0); continue; }
      if (m.stunT > 0) { m.stunT -= dt; b.update(dt); continue; }
      b.update(sdt); if (b.freezeT > 0) continue;
      m.t += sdt;
      this.think(m, sdt);
    }
    this.mobs = this.mobs.filter((m) => !(m.dead && m.deathT > 0.6));
    if (this.hp <= 0.5 && !this.dead) { B.bossDie(); return; }
    // 잡몹끼리 겹치지 않게
    const al = this.alive;
    for (let i = 0; i < al.length; i++) for (let j = i + 1; j < al.length; j++) {
      const a = al[i], b = al[j], dx = a.x - b.x, dy = a.y - b.y;
      if (Math.abs(dx) < 7 && Math.abs(dy) < 4) { const s = dy >= 0 ? 1 : -1; a.y = clamp(a.y + s * dt * 12, 116, 168); b.y = clamp(b.y - s * dt * 12, 116, 168); }
    }
  }
  think(m, dt) {
    const B = this.B, k = m.k, n = B.necro;
    // 가까운 좀비(앞쪽 40px 안)를 노리고, 없으면 묘지기에게 걸어간다
    let tgt = null, bd = 1e9;
    for (const u of B.units) {
      if (u.dead || u.state === 'spawn') continue;
      const dx = m.x - u.x, d = Math.hypot(dx, (m.y - u.y) * 1.5);
      const reach = m.role === 'h' ? 0 : k.range ? k.range + 6 : 40;
      if (dx > -10 && d < reach && d < bd) { bd = d; tgt = u; }
    }
    const tx = tgt ? tgt.x : n.x, ty = tgt ? tgt.y : n.y;
    const dist = Math.hypot(m.x - tx, (m.y - ty) * 1.5);
    // 수리 드론: 가장 다친 동료 곁에서 고친다
    if (m.role === 'h') {
      const hurt = this.alive.filter((o) => o !== m && o.hp < o.maxHp).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
      if (hurt) return this.repair(m, hurt, dt);
      const f = this.focus, gx = f && f !== m ? f.x + 18 : m.x, gy = f ? f.y - 6 : m.y; // 앞 동료 뒤에 따라붙는다
      if (Math.abs(gx - m.x) > 2) m.x += Math.sign(gx - m.x) * Math.min(Math.abs(gx - m.x), k.spd * dt);
      m.y = clamp(m.y + clamp(gy - m.y, -1, 1) * k.spd * 0.5 * dt, 116, 168);
      return;
    }
    const want = k.range ? k.range : (tgt ? 9 + m.hw : 12 + m.hw);
    if (dist > want) {
      const sp = k.spd * (m.elite ? 0.85 : 1), ang = Math.atan2((ty - m.y) * 1.5, tx - m.x);
      m.x += Math.cos(ang) * sp * dt; m.y = clamp(m.y + Math.sin(ang) * sp * 0.5 * dt, 116, 168);
      return;
    }
    m.atkT -= dt;
    if (m.atkT > 0) return;
    m.atkT = k.rate * R.range(0.9, 1.15);
    const dmg = m.atk * this.atkMult;
    if (k.range) {
      // 술사: 덩어리를 포물선으로 던진다
      const pal = PAL[this.def.id] || PAL.frost, sx = m.x - 4, sy = m.y - m.body.z - m.top * 0.6;
      m.body.act([[0, { sy: 1.15, sx: 0.9, lean: -0.15 }, 300, 12], [0.12, { sy: 0.9, sx: 1.12, lean: 0.15 }, 500, 14], [0.3, {}, 120, 10]]); sfx('shoot', 0.4);
      B.lob({ x: sx, y: sy, tx, ty: ty - 6, t: 0.6, h: 14, trail: { c: pal.l, w: 1, a: 0.5, len: 5 }, owner: this,
        draw: (ctx, v, p) => { D.disc(ctx, v, p.x, p.y, 1.8, pal.a); D.rect(ctx, v, p.x - 0.5, p.y - 0.5, 1, 1, pal.l); D.glow(ctx, v, p.x, p.y, 5, pal.l, 0.5); },
        onLand: () => {
          B.fx.sparks(tx, ty - 6, 4, { ramp: [pal.o, pal.d, pal.a, pal.l], fy: ty });
          if (tgt && !tgt.dead) tgt.takeHit(dmg, { knock: 0.4 }); else if (!tgt) this.hitNecro(m, 0.8);
        } });
      return;
    }
    // 자폭: 부풀었다가 터진다
    if (m.role === 'x') {
      m.body.act([[0, { sx: 1.35, sy: 1.3 }, 300, 8]]);
      B.after(0.35, () => {
        if (m.dead) return;
        const pal = PAL[this.def.id] || PAL.frost;
        B.fx.debris(m.x, m.y - 4, 10, { ramp: [pal.o, pal.d, '#ffae3a', '#fff0a0'] }); B.fx.ring(m.x, m.y, 14, '#ffae3a', 0.35, 2); B.fx.light(m.x, m.y - 4, 22, '#ffae3a', 0.9); sfx('boom'); B.shake(1.5);
        for (const u of B.units) if (!u.dead && Math.hypot(u.x - m.x, (u.y - m.y) * 1.6) < 16) u.takeHit(dmg, { knock: 1.5 });
        if (!tgt) this.hitNecro(m, 1);
        m.hp = 0; this.kill(m);
      });
      return;
    }
    // 근접: 몸을 뒤로 젖혔다가 앞으로 박는다
    const heavy = m.role === 'b';
    m.body.act([[0, { ox: -4, rot: 0.25, sy: 1.08, sx: 0.94 }, heavy ? 160 : 260, 12], [heavy ? 0.28 : 0.14, { ox: 6, rot: -0.3, sx: 1.15, sy: 0.9 }, 900, 22, () => {
      if (m.dead || m.stunT > 0) return;
      if (tgt) { if (!tgt.dead) tgt.takeHit(dmg, { knock: heavy ? 1.3 : 0.6 }); }
      else this.hitNecro(m, 1);
      if (heavy) B.shake(0.8);
    }], [heavy ? 0.5 : 0.3, {}, 140, 11]]);
  }
  repair(m, o, dt) {
    const dx = o.x + 10 - m.x, dy = o.y - m.y, d = Math.hypot(dx, dy);
    if (d > 14) { m.x += (dx / d) * m.k.spd * dt; m.y = clamp(m.y + (dy / d) * m.k.spd * 0.6 * dt, 116, 168); return; }
    m.atkT -= dt; if (m.atkT > 0) return; m.atkT = m.k.rate;
    const v = o.maxHp * 0.12; o.hp = Math.min(o.maxHp, o.hp + v);
    this.B.fx.number(o.x, o.y - o.top - 4, '+' + Math.round(v), { color: '#7ee07a' }); this.B.fx.sparks(o.x, o.y - o.top * 0.5, 4, { ramp: ['#1a4a2a', '#3ea84a', '#7ee07a', '#d8ffd0'], fy: o.y });
    m.body.act([[0, { rot: -0.4 }, 400, 12], [0.15, { rot: 0.3 }, 400, 12], [0.3, {}, 140, 11]]);
  }
  hitNecro(m, k) {
    const B = this.B, n = B.necro;
    B.hurtNecro(n.maxHp * m.k.necro * (m.elite ? 1.6 : 1) * k * (1 + 0.1 * this.diff) * (this.atkMult > 1.5 ? 1.5 : 1), 0.3);
    B.fx.number(m.x, m.y - m.top - 6, '!', { color: '#ff5a5a' });
  }

  // 그리기: 잡몹마다 따로(깊이 정렬은 Battle이 한다)
  ents() { return this.mobs.map((m) => ({ y: m.y, d: (ctx, v) => this.drawMob(ctx, v, m) })); }
  drawMob(ctx, v, m) {
    if (m.dead && m.deathT > 0.5) return;
    m.body.draw(ctx, v);
    const frozen = this.frozen || m.body.freezeT > 0.05, top = m.y - m.body.z - m.top;
    if (m.role === 's' && !m.dead) { const pal = PAL[this.def.id] || PAL.frost; D.glow(ctx, v, m.x - 5, m.y - m.body.z - m.top * 0.6, 4, pal.a, 0.35 + Math.sin(m.t * 6) * 0.12); }
    if (m.elite && !m.dead) D.ellipse(ctx, v, m.x, m.y, m.hw * 1.5, 2.4, '#ff5a5a', 0.35 + Math.sin(this.t * 5) * 0.15, 1);
    if (this.frozen && !m.dead) D.rect(ctx, v, m.x - m.hw - 1, top - 1, m.hw * 2 + 2, m.top + 1, '#b3e6f6', 0.4);
    if (m.stunT > 0 && !m.dead) { const t = this.t * 6; for (let i = 0; i < 2; i++) D.rect(ctx, v, m.x + Math.cos(t + i * 3.1) * 4, top - 3, 1, 1, '#fff27a'); }
    // 체력 바(닳았을 때만)
    if (!m.dead && m.hp < m.maxHp) {
      const w = Math.max(10, m.hw * 2), k = clamp(m.hp / m.maxHp), yy = top - 3;
      D.rect(ctx, v, m.x - w / 2, yy, w, 1.4, '#1a0c14', 0.85);
      D.rect(ctx, v, m.x - w / 2, yy, w * k, 1.4, m.elite ? '#ffb070' : '#ff5a5a');
    }
    void frozen;
  }
  draw(ctx, v) { for (const e of this.ents()) e.d(ctx, v); }
}

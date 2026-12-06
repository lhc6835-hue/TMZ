// 보스: 한 장짜리 정면 그림을 스키닝 리그(rig.js)로 움직인다.
// 방향 규칙: 좀비는 언제나 화면 왼쪽에서 온다. 그래서 공격은 왼팔(armL)·왼쪽 기울기가 기본이다.
//  - torso.r 음수 = 몸을 왼쪽(적 쪽)으로 숙인다, 양수 = 뒤(오른쪽)로 젖힌다
//  - head.r 음수 = 고개를 왼쪽으로 기울인다
//  - armL.r / armR.r 양수 = 팔을 바깥·위로 든다, 음수 = 몸 안쪽으로 감는다 (좌우 대칭)
// 모든 공격은 예고(바닥 장판) → 느린 윈드업 → 짧은 정점 → 빠른 스냅(살짝 넘침) → 무게 실린 회복.
// 머리·촉수는 몸보다 느린 스프링을 받아 한 박자 늦게 따라온다(겹침 동작).
import { Spring, R, clamp, TAU, lerp } from '../core/math.js';
import { RAMP } from '../core/color.js';
import { sfx } from '../core/audio.js';
import * as D from '../core/draw.js';
import { Rig } from './rig.js';
import { BOSS_BAL, REGIONS } from '../data/bosses.js';
import { IDLE2, DRAW2, PATTERNS2, PHASE2_2, PASSIVE2, PAT2 } from './boss2.js';

const GLOBAL = ['ox', 'oy', 'sx', 'sy', 'lean'];
const LAG = /^(head|tent|cape|wing)/;

export class Boss {
  constructor(def, diff, B, sp) {
    this.def = def; this.B = B; this.sp = sp; this.rig = new Rig(sp, def.rig);
    this.x = 252; this.y = 146; this.hw = def.hw; this.top = def.top;
    const sc = B.scale;
    const tier = Math.max(0, REGIONS.indexOf(def)); // 0 = 첫 지역
    this.maxHp = Math.round(def.hp * sc.hp * BOSS_BAL.hp * (1 + BOSS_BAL.tierHp * tier)); this.hp = this.maxHp;
    this.atk = def.atk * sc.atk * BOSS_BAL.atk * (1 + BOSS_BAL.tierAtk * tier); this.defense = def.def; this.diff = diff;
    this.st = {};
    this.stagger = 0; this.staggerMax = BOSS_BAL.stagger; this.groggyT = 0;
    this.flashT = 0; this.freezeT = 0; this.t = 0;
    this.ch = {};
    for (const n of GLOBAL) this.ch[n] = new Spring(n === 'sx' || n === 'sy' ? 1 : 0, 120, 14);
    for (const b of this.rig.names) for (const a of ['r', 'x', 'y']) this.ch[`${b}.${a}`] = new Spring(0, 120, 14);
    this.idleW = new Spring(1, 30, 11);
    this.keys = null; this.kt = 0; this.ki = 0; this.next = 2.8; this.last = null;
    this.phase = 1; this.shield = 0; this.shieldMax = 0; this.coreT = 0; this.heldUnit = null;
    this.dead = false; this.deathT = 0;
  }
  get frontX() { return this.x - this.hw; }
  contact(y) { return { x: this.frontX + 2, y: clamp(y, this.y - 26, this.y + 10) - 8 }; }
  get speed() {
    let s = 1;
    if (this.st.chill) s *= 1 - 0.08 * this.st.chill.n;
    if (this.st.slow) s *= 1 - this.st.slow.v;
    if (this.B.time > 120) s *= 1.25;
    return Math.max(0.3, s);
  }
  get frozen() { return !!(this.st.frozen && this.st.frozen.t > 0); }
  get atkMult() {
    let m = this.B.time > 120 ? 2 : 1;
    if (this.st.fear) m *= 1 - this.st.fear.v;
    if (this.st.weak) m *= 1 - this.st.weak.v;
    return m;
  }
  // 포즈에 없는 관절은 기본 자세(0)로 돌아간다. 그래야 이전 자세의 찌꺼기가 남지 않는다.
  pose(p, k = 120, d = 14, keep = false) {
    for (const n in this.ch) {
      const s = this.ch[n];
      if (n in p) s.t = p[n]; else if (!keep) s.t = n === 'sx' || n === 'sy' ? 1 : 0; else continue;
      const lag = LAG.test(n); s.k = lag ? k * 0.6 : k; s.d = lag ? d * 0.78 : d;
    }
  }
  rest(k = 45, d = 11) { this.pose({}, k, d); }
  hit(power) {
    this.flashT = 0.11;
    this.freezeT = Math.max(this.freezeT, 0.025 + power * 0.045);
    // 왼쪽에서 맞으므로 오른쪽으로 밀리고 뒤로 젖혀진다
    const c = this.ch;
    c.ox.kick(7 * power); c.sx.kick(-0.25 * power); c.sy.kick(0.2 * power);
    if (c['torso.r']) c['torso.r'].kick(0.9 * power);
    if (c['head.r']) c['head.r'].kick(1.6 * power);
    if (c['armL.r']) c['armL.r'].kick(-0.8 * power);
  }
  // 좀비 기술로 보스를 묶는다(단체 사진·알현·개구리). 경직과 달리 경직 게이지와 무관.
  stun(t, pose = true) {
    if (this.dead) return;
    this.cancel(); this.stunT = Math.max(this.stunT || 0, t); this.idleW.t = 0;
    if (pose) this.pose({ 'torso.y': 1.2, 'head.y': 1.8, 'head.r': 0.14, 'torso.r': 0.06, sy: 0.94, sx: 1.04 }, 200, 12);
  }
  play(keys) { this.keys = keys; this.kt = 0; this.ki = 0; this.idleW.t = 0; }
  cancel() { this.gaze = null; this.charge = null; this.stgMul = 1; this.keys = null; this.B.cancelWarns(this); if (this.heldUnit) this.release(); this.rest(); this.idleW.t = 1; }

  addStagger(v) {
    if (this.groggyT > 0 || this.dead) return;
    this.stagger += v * (this.stgMul || 1);
    if (this.stagger >= this.staggerMax) this.groggy();
  }
  groggy() {
    this.stagger = 0; this.staggerMax *= BOSS_BAL.stagGrow; this.groggyT = BOSS_BAL.groggy;
    this.cancel(); this.idleW.t = 0;
    this.pose({ 'torso.r': 0.12, 'torso.y': 1.5, 'head.r': 0.22, 'head.y': 2.5, 'armL.r': -0.2, 'armR.r': -0.15, sy: 0.9, sx: 1.05, oy: -1 }, 240, 10);
    this.B.onGroggy();
  }

  // 리그 뼈에 붙은 점의 월드 좌표 (손끝에서 투사체가 나가게 할 때)
  at(bone, x, y) {
    if (!this.rig.ax) return [this.x - 18, this.y - 22];
    this.solve();
    const [lx, ly] = this.rig.point(bone, x, y), c = this.ch;
    return [this.x + c.ox.v + lx * c.sx.v - ly * c.sy.v * c.lean.v, this.y - c.oy.v + ly * c.sy.v];
  }
  // 원본 그림 좌표로 지정한 점(뒤집힌 보스도 같은 숫자로 쓸 수 있게)
  atSrc(bone, x, y) { return this.at(bone, this.rig.src(x), y); }
  hand(side = 'armL') { const b = this.rig.idx[side] != null && this.rig.bone(side); return b ? this.at(side, ...b.cap[1]) : [this.x - 18, this.y - 22]; }
  mouth() { const b = this.rig.bone('head'); return this.at('head', (b.cap[0][0] + b.cap[1][0]) / 2 - 2, b.cap[1][1] + 3); }

  update(dt) {
    this.flashT = Math.max(0, this.flashT - dt);
    if (this.dead) { this.deathT += dt; for (const n in this.ch) this.ch[n].update(dt); return; }
    for (const k in this.st) { const s = this.st[k]; s.t -= dt; if (s.t <= 0) delete this.st[k]; }
    if (this.freezeT > 0) { this.freezeT -= dt; return; }
    this.t += dt;
    if (this.frozen) return;
    const sdt = dt * this.speed;
    for (const n in this.ch) this.ch[n].update(sdt);
    this.idleW.update(sdt);
    if (this.morphT > 0) this.morphT -= dt;
    if (this.stunT > 0) { this.stunT -= dt; if (this.stunT <= 0) { this.rest(40, 10); this.idleW.t = 1; this.next = Math.max(this.next, 1); } return; }
    if (this.groggyT > 0) { this.groggyT -= dt; if (this.groggyT <= 0) { this.groggyT = 0; this.rest(40, 10); this.idleW.t = 1; this.next = 1.2; } return; }
    if (this.coreT > 0) this.coreT -= dt;
    const PS = PASSIVE2[this.def.boss]; if (PS) PS.call(this, dt, this.B);
    if (this.phase === 1 && this.hp < this.maxHp * 0.5 && !this.keys) { this.phase = 2; this.play(this.phaseShift()); }
    if (this.keys) {
      this.kt += sdt;
      while (this.keys && this.ki < this.keys.length && this.kt >= this.keys[this.ki][0]) {
        const [, p, k, d, fn] = this.keys[this.ki++];
        if (p) this.pose(p, k, d);
        if (fn) fn.call(this);
      }
      if (this.keys && this.ki >= this.keys.length) { this.keys = null; this.rest(); this.idleW.t = 1; this.next = BOSS_BAL.rest[this.phase === 2 ? 1 : 0] + R.range(0, BOSS_BAL.restRand); }
    } else {
      this.next -= sdt;
      if (this.next <= 0) this.choose();
    }
    if (this.heldUnit) this.updateHold(dt);
  }

  choose() {
    const pats = PATTERNS[this.def.boss];
    const list = pats.filter((p) => p.name !== this.last && (!p.phase || p.phase <= this.phase));
    let tot = list.reduce((a, p) => a + p.w, 0), r = R.range(0, tot), pick = list[0];
    for (const p of list) { if ((r -= p.w) <= 0) { pick = p; break; } }
    this.last = pick.name;
    this.play(pick.fn.call(this, this.B));
  }
  phaseShift() { return PHASE2[this.def.boss].call(this, this.B); }

  updateHold(dt) {
    const h = this.held, u = this.heldUnit;
    h.t += dt;
    if (u.dead) { this.heldUnit = null; return; }
    const [hx, hy] = this.hand('armL'), k = Math.min(1, h.t / 2.5);
    u.x = lerp(h.x0, hx, k * k); u.y = lerp(h.y0, Math.max(hy + 6, this.y - 14), k);
    u.held = true;
    if (h.dmg >= h.need) { this.release(true); return; }
    if (h.t >= 2.5) {
      u.held = false; this.heldUnit = null;
      this.B.killUnit(u, true);
      this.hp = Math.min(this.maxHp, this.hp + this.maxHp * 0.03);
      this.B.fx.number(this.x, this.y - 40, '+' + Math.round(this.maxHp * 0.03), { color: '#7ee04a' });
      sfx(this.holdSfx || 'goo'); this.ch.sy.kick(1.6); this.ch.sx.kick(-1.2); this.ch['head.r'].kick(-2);
    }
  }
  release(broken) {
    const u = this.heldUnit; if (!u) return;
    u.held = false; this.heldUnit = null;
    if (broken) { this.addStagger(40); this.B.fx.number(this.x, this.y - 44, '놓쳤다!', { color: '#ffe14a', big: true }); this.hit(1); this.keys = null; this.rest(); this.idleW.t = 1; }
  }

  // 스프링 값 + 대기 미세 동작(가중치 idleW로 섞음)으로 뼈 행렬을 푼다
  solve() {
    const c = this.ch, w = this.idleW.v * (this.dead ? 0 : 1);
    const idle = w > 0.001 ? (IDLE[this.def.boss] || (() => ({})))(this.t) : {};
    if (this.groggyT > 0) { idle['torso.r'] = Math.sin(this.t * 2.4) * 0.06; idle['head.r'] = Math.sin(this.t * 2.4 - 0.8) * 0.12; }
    const gw = this.groggyT > 0 ? 1 : w;
    this.rig.solve((b, a) => { const n = `${b}.${a}`; return (c[n] ? c[n].v : 0) + (idle[n] || 0) * gw; });
  }

  draw(ctx, v) {
    const S = v.S, c = this.ch, sp = this.sp; if (!sp) return;
    let jx = 0; if (this.freezeT > 0) jx = (Math.random() - 0.5) * 0.9;
    let dAlpha = 1, sink = 0;
    if (this.dead) { const u = clamp(this.deathT / 2.2); dAlpha = 1 - clamp((u - 0.55) / 0.45); sink = u * u * 10; jx += (Math.random() - 0.5) * 1.6 * (1 - u); }
    D.ellipse(ctx, v, this.x + c.ox.v * 0.6, this.y + 1, this.hw * 1.2 * c.sx.v, 3.2, '#1a0e16', 0.38 * dAlpha);
    if (this.morphT > 0 && this.morph) { this.morph(ctx, v, this); return; }
    this.solve(); this.rig.skin();
    const root = { x: (this.x + c.ox.v + jx - v.cx) * S, y: (this.y - c.oy.v + sink - v.cy) * S, S, sx: c.sx.v, sy: c.sy.v, skew: c.lean.v };
    ctx.save();
    if (this.dead) { const gy = (this.y - v.cy + 1) * S; ctx.beginPath(); ctx.rect(-9999, -9999, 99999, gy + 9999); ctx.clip(); }
    ctx.globalAlpha = dAlpha;
    const fl = this.flashT > 0 ? (this.flashT > 0.075 ? 1 : this.flashT / 0.075) : 0;
    const frost = this.frozen ? 0.45 : 0;
    this.rig.draw(ctx, root, { mix: Math.max(fl, frost), tint: fl > 0 ? [255, 255, 255] : [223, 244, 255] });
    ctx.restore(); ctx.globalAlpha = 1;
    const DR = DRAW_EXTRA[this.def.boss]; if (DR && !this.dead) DR.call(this, ctx, v);
    if (this.groggyT > 0) {
      const [hx0, hy0] = this.at('head', ...this.rig.bone('head').cap[0]);
      for (let i = 0; i < 3; i++) {
        const a = this.t * 3 + (i * TAU) / 3, hx = this.x + Math.cos(a) * 10, hy = hy0 - 6 + Math.sin(a) * 3;
        D.disc(ctx, v, hx, hy, 1.6, '#a0ffe8'); D.glow(ctx, v, hx, hy, 6, '#4ac8b8', 0.6);
      }
    }
    if (this.shield > 0) {
      const a = 0.25 + Math.sin(this.t * 4) * 0.08;
      D.ellipse(ctx, v, this.x, this.y - this.top * 0.5, this.hw + 6, this.top * 0.62, '#bfe8ff', a + 0.3, 1);
      D.ellipse(ctx, v, this.x, this.y - this.top * 0.5, this.hw + 6, this.top * 0.62, '#9ad6ff', a * 0.5);
    }
  }
}

// ── 대기 미세 동작: 숨(몸통이 오르내림) → 머리와 팔이 한 박자 늦게 따라온다 ──
const IDLE = {
  ice_golem: (t) => {
    const b = Math.sin(t * 1.5);
    return { 'torso.y': -0.6 * b, 'head.y': -0.5 * Math.sin(t * 1.5 - 0.6), 'armL.r': 0.05 * Math.sin(t * 1.5 - 0.9), 'armR.r': 0.05 * Math.sin(t * 1.5 - 1.1), 'torso.r': 0.025 * Math.sin(t * 0.6), 'head.r': 0.03 * Math.sin(t * 0.6 - 0.7) };
  },
  slime_horror: (t) => ({
    'torso.r': 0.06 * Math.sin(t * 1.3), 'head.r': 0.1 * Math.sin(t * 1.3 - 0.8), 'torso.y': -0.5 * Math.sin(t * 2.6),
    'armL.r': 0.12 * Math.sin(t * 1.7 + 1), 'claw.r': 0.08 * Math.sin(t * 1.5 + 2), 'tentA.r': 0.22 * Math.sin(t * 2.1), 'tentB.r': 0.16 * Math.sin(t * 1.8 + 2), 'base.x': 0.4 * Math.sin(t * 1.3 + 0.5),
  }),
  rock_golem: (t) => {
    const b = Math.sin(t * 1.1);
    return { 'torso.y': -0.45 * b, 'head.y': -0.35 * Math.sin(t * 1.1 - 0.6), 'armL.r': 0.035 * Math.sin(t * 1.1 - 0.9), 'armR.r': 0.035 * Math.sin(t * 1.1 - 1.0), 'torso.r': 0.02 * Math.sin(t * 0.5) };
  },
};
const DRAW_EXTRA = {
  rock_golem(ctx, v) {
    const [cx, cy] = this.atSrc('torso', 23, 17);
    const k = 0.35 + Math.sin(this.t * 2.3) * 0.15 + (this.coreT > 0 ? 0.6 : 0) + (this.phase === 2 ? 0.2 : 0);
    D.glow(ctx, v, cx, cy, this.coreT > 0 ? 18 : 12, '#ff7a2a', k);
    if (this.coreT > 0) D.disc(ctx, v, cx, cy, 3 + Math.sin(this.t * 12), '#ffe48a');
  },
  slime_horror(ctx, v) {
    if (this.heldUnit) {
      const u = this.heldUnit, [sx, sy] = this.hand('armL');
      const pts = []; for (let i = 0; i <= 10; i++) { const k = i / 10; pts.push([lerp(sx, u.x, k), lerp(sy, u.y - 6, k) + Math.sin(k * Math.PI) * -4 + Math.sin(this.t * 9 + k * 6) * 1.2]); }
      D.poly(ctx, v, pts, '#3a1c48', 3.2); D.poly(ctx, v, pts, '#724384', 2); D.poly(ctx, v, pts, '#a46ab8', 0.7);
      const h = this.held, k = clamp(h.dmg / h.need);
      D.rect(ctx, v, u.x - 8, u.y - 22, 16, 2, '#1a0c14'); D.rect(ctx, v, u.x - 8, u.y - 22, 16 * k, 2, '#ffe14a');
    }
  },
};

// ── 패턴 ──
// 키: [시각, 포즈, 강성 k, 감쇠 d, 콜백]. 윈드업 k 30~60(무겁게), 스냅 k 500~850(감쇠는 임계보다 살짝 낮게 → 한 번 넘쳤다 돌아옴)
const PATTERNS = {
  ice_golem: [
    { name: 'slam', w: 3, fn: iceSlam }, { name: 'icicle', w: 2, fn: iceIcicle }, { name: 'breath', w: 2, fn: iceBreath },
    { name: 'stomp', w: 1.5, phase: 2, fn: iceSpikeLine },
  ],
  slime_horror: [
    { name: 'sweep', w: 3, fn: slimeSweep }, { name: 'acid', w: 2, fn: slimeAcid }, { name: 'devour', w: 1.6, fn: slimeDevour },
    { name: 'burst', w: 1.5, phase: 2, fn: slimeBurst },
  ],
  rock_golem: [
    { name: 'boulder', w: 2.5, fn: rockBoulder }, { name: 'quake', w: 1.6, fn: rockQuake }, { name: 'fissure', w: 2.2, fn: rockFissure },
    { name: 'core', w: 1.2, phase: 2, fn: rockCore },
  ],
};

function densest(B, minX = 0) {
  const us = B.units.filter((u) => !u.dead && u.x > minX);
  if (!us.length) return B.boss.y;
  let best = us[0].y, bn = -1;
  for (const a of us) { const n = us.filter((b) => Math.abs(b.y - a.y) < 14).length; if (n > bn) { bn = n; best = a.y; } }
  return best;
}
function taunter(B) { return B.units.find((u) => !u.dead && u.taunt > 0); }
// 착지 순간의 무게: 몸이 눌렸다 튀어 오른다
function land(bs, p = 1) { bs.ch.sy.kick(-0.9 * p); bs.ch.sx.kick(0.6 * p); bs.ch.oy.kick(-6 * p); }

function iceSlam(B) {
  const t = taunter(B), ty = t ? t.y : densest(B, this.x - 70), tx = t ? t.x : this.frontX - 14;
  return [
    // 왼팔을 바깥 위로 크게 들어 올리며 몸을 뒤로 젖힌다
    [0, { 'armL.r': 1.75, 'armL.y': -2.5, 'armR.r': 0.2, 'torso.r': 0.1, 'head.r': 0.1, 'head.y': -0.5, sy: 1.04, sx: 0.97 }, 36, 10, function () { sfx('warn'); B.warn(this, { shape: 'circle', x: tx, y: ty, r: 20, dur: 1.0 }); }],
    [0.78, { 'armL.r': 1.95, 'armL.y': -3, 'armR.r': 0.25, 'torso.r': 0.13, 'head.r': 0.14, 'head.y': -0.8, sy: 1.06, sx: 0.96 }, 50, 12],
    // 내려찍기: 몸 전체가 왼쪽으로 쏠리며 주먹이 바닥으로
    [1.0, { 'armL.r': 0.5, 'armL.y': 2, 'armR.r': -0.1, 'torso.r': -0.3, 'head.r': -0.14, 'head.y': 1, sy: 0.91, sx: 1.06, ox: -3 }, 780, 36],
    [1.07, null, 0, 0, function () {
      B.zoneHit({ shape: 'circle', x: tx, y: ty, r: 20 }, this.atk * 1.25, { knock: 1.2 });
      B.shake(3.2); B.freeze(0.07); sfx('heavy'); land(this, 0.6);
      B.fx.ring(tx, ty, 26, '#d8f6fe', 0.45, 2); B.fx.debris(tx, ty, 14, { ramp: RAMP.ice, max: 100 }); B.fx.puff(tx, ty, 9, { color: '#7a90a8', hi: '#e0f2fa', speed: 26 });
      B.fx.light(tx, ty - 4, 26, '#bfe8ff', 0.7);
    }],
    [1.3, { 'armL.r': 0.42, 'armL.y': 1.5, 'torso.r': -0.24, 'head.r': -0.06, sy: 0.95, sx: 1.03, ox: -2 }, 90, 16],
    [1.65, {}, 38, 10],
  ];
}
function iceIcicle(B) {
  const spots = [];
  const us = B.units.filter((u) => !u.dead);
  for (let i = 0; i < Math.min(4, us.length); i++) { const u = R.pick(us); spots.push([u.x + R.range(-4, 4), u.y + R.range(-3, 3)]); }
  while (spots.length < 5) spots.push([R.range(60, 210), R.range(118, 166)]);
  if (R.chance(0.5)) spots.push([B.necro.x + R.range(-6, 6), B.necro.y + R.range(-2, 2)]);
  return [
    // 웅크렸다가
    [0, { 'armL.r': -0.15, 'armR.r': -0.15, 'torso.y': 1.5, 'head.y': 1.5, sy: 0.93, sx: 1.04 }, 70, 12],
    // 두 팔을 펼치며 하늘로 포효
    [0.3, { 'armL.r': 1.3, 'armR.r': 1.3, 'armL.y': -2, 'armR.y': -2, 'torso.y': -1.5, 'head.y': -2.5, sy: 1.08, sx: 0.96 }, 260, 15, function () { sfx('roar'); B.shake(1.5); }],
    [0.55, null, 0, 0, function () {
      spots.forEach(([x, y], i) => B.warn(this, { shape: 'circle', x, y, r: 9, dur: 1.0 + i * 0.12, onFire: (z) => {
        B.effect({ dur: 0.18, draw(ctx, v, t) { const u = t / 0.18; D.line(ctx, v, x, y - 70 * (1 - u) - 14, x, y - 70 * (1 - u), '#eafcff', 2.4); D.line(ctx, v, x, y - 70 * (1 - u) - 14, x, y - 70 * (1 - u), '#71bde0', 1); } });
        B.after(0.18, () => { B.zoneHit(z, this.atk * 0.9, { necro: true }); sfx('ice'); B.fx.debris(x, y, 7, { ramp: RAMP.ice }); B.fx.ring(x, y, 12, '#eafcff', 0.3); B.shake(0.8); });
      } }));
    }],
    [1.1, { 'armL.r': 1.1, 'armR.r': 1.1, 'torso.y': -0.8, 'head.y': -1.5, sy: 1.04 }, 40, 10],
    [2.0, {}, 40, 10],
  ];
}
function iceBreath(B) {
  const y = clamp(densest(B, this.x - 120), this.y - 24, this.y + 14);
  const zone = { shape: 'rect', x0: this.frontX - 95, x1: this.frontX, y0: y - 13, y1: y + 13 };
  return [
    // 숨을 깊게 들이마신다: 가슴이 부풀고 고개가 뒤로
    [0, { 'torso.r': 0.12, 'torso.y': -1, 'head.r': 0.18, 'head.y': -1.5, 'armL.r': 0.3, 'armR.r': 0.3, sy: 1.05, sx: 0.98 }, 34, 10, function () { B.warn(this, { ...zone, dur: 1.1 }); sfx('warn'); }],
    // 왼쪽으로 고개를 내밀며 내뿜는다
    [1.1, { 'torso.r': -0.2, 'head.r': -0.22, 'head.x': -2.5, 'head.y': 1, 'armL.r': 0.15, 'armR.r': 0.4, sy: 0.96, sx: 1.04, ox: -2 }, 420, 26, function () {
      sfx('ice');
      const [hx, hy] = this.mouth();
      B.effect({ dur: 0.9, update: (e, dt) => { if (Math.random() < dt * 60) B.fx.puff(hx - R.range(0, 8), lerp(hy, y - 4, 0.4), 1, { color: '#9ad6ff', hi: '#eafcff', speed: 10, rise: -2, size: 2.5 }); },
        draw(ctx, v, t) {
          const u = Math.min(1, t / 0.15) * (1 - Math.max(0, (t - 0.7) / 0.2));
          for (let i = 0; i < 18; i++) {
            const k = ((i / 18 + t * 2.2) % 1), x = lerp(hx, zone.x0, k), yy = lerp(hy, y + Math.sin(i * 7.3) * 10 * k, Math.min(1, k * 2.5));
            D.disc(ctx, v, x, yy, (1.5 + k * 5) * u, i % 3 ? '#b3e6f6' : '#eafcff', 0.35 * (1 - k * 0.5));
          }
          D.glow(ctx, v, lerp(hx, zone.x0, 0.5), y - 4, 50, '#71bde0', 0.25 * u);
        } });
      B.zoneHit(zone, this.atk * 0.7, { freeze: 1.5 });
    }],
    // 내뿜는 동안 고개가 조금씩 떨린다
    [1.4, { 'torso.r': -0.17, 'head.r': -0.16, 'head.x': -2, 'head.y': 0.5, 'armR.r': 0.35, sy: 0.97, sx: 1.03, ox: -1.5 }, 160, 9],
    [2.0, {}, 38, 10],
  ];
}
function iceSpikeLine(B) {
  const y = densest(B, this.x - 150);
  return [
    [0, { 'armL.r': 1.6, 'armR.r': 1.6, 'armL.y': -2.5, 'armR.y': -2.5, 'torso.y': -1, 'head.y': -1.5, 'head.r': 0.05, sy: 1.09, sx: 0.96 }, 36, 10],
    [0.9, { 'armL.r': 0.1, 'armR.r': 0.1, 'armL.y': 2.5, 'armR.y': 2.5, 'torso.r': -0.08, 'torso.y': 1.5, 'head.y': 1.5, sy: 0.87, sx: 1.09, oy: -1 }, 820, 36, function () {
      B.shake(2); sfx('heavy'); land(this, 0.8);
      for (let i = 0; i < 7; i++) {
        const x = this.frontX - 12 - i * 18;
        B.after(i * 0.09, () => {
          B.zoneHit({ shape: 'circle', x, y, r: 10 }, this.atk * 0.8, { knock: 0.6 });
          sfx('ice'); B.fx.debris(x, y, 5, { ramp: RAMP.ice });
          B.effect({ dur: 0.9, draw(ctx, v, t) { const h = 16 * Math.min(1, t / 0.08) * (1 - Math.max(0, (t - 0.6) / 0.3)); ctx.globalAlpha = 1; D.line(ctx, v, x - 2, y, x, y - h, '#b3e6f6', 2.2); D.line(ctx, v, x + 3, y, x + 2, y - h * 0.6, '#71bde0', 1.6); D.line(ctx, v, x, y - h + 1, x, y - h, '#ffffff', 1); } });
        });
      }
    }],
    [1.8, {}, 38, 10],
  ];
}

function slimeSweep(B) {
  const y = densest(B, this.x - 90);
  const zone = { shape: 'rect', x0: this.frontX - 70, x1: this.frontX + 4, y0: y - 15, y1: y + 15 };
  return [
    // 왼팔을 몸 안쪽으로 감아 쥐고 몸을 오른쪽으로 비튼다
    [0, { 'armL.r': -0.6, 'armL.x': 3, 'torso.r': 0.2, 'head.r': 0.14, 'tentA.r': 0.3, 'tentB.r': 0.2, sx: 0.95, sy: 1.03 }, 42, 10, function () { B.warn(this, { ...zone, dur: 0.95 }); sfx('warn'); }],
    // 바깥으로 후려친다
    [0.95, { 'armL.r': 1.5, 'armL.x': -3, 'torso.r': -0.28, 'head.r': -0.16, 'tentA.r': -0.2, 'tentB.r': -0.15, sx: 1.08, sy: 0.95, ox: -3 }, 560, 24, function () {
      sfx('slash'); sfx('goo');
      B.fx.arc(this.frontX - 6, y - 10, 30, Math.PI * 0.55, Math.PI * 1.35, '#3fa04e', 0.25, 4);
      B.zoneHit(zone, this.atk * 1.0, { knock: 1.5 }); B.shake(1.6);
    }],
    [1.25, { 'armL.r': 1.2, 'torso.r': -0.18, 'head.r': -0.05, sx: 1.03, ox: -1.5 }, 70, 9],
    [1.55, {}, 40, 9],
  ];
}
function slimeAcid(B) {
  const us = B.units.filter((u) => !u.dead);
  const tg = [0, 1, 2].map(() => (us.length ? R.pick(us) : null)).map((u) => (u ? [u.x, u.y] : [R.range(70, 200), R.range(120, 164)]));
  return [
    // 꿀렁 웅크리며 삼킨 것을 끌어올린다
    [0, { 'torso.r': 0.18, 'torso.y': 1.5, 'head.r': 0.26, 'head.y': 1.5, 'armL.r': -0.2, sy: 0.88, sx: 1.08 }, 60, 9],
    // 고개를 쳐들며 토해 낸다
    [0.5, { 'torso.r': -0.2, 'torso.y': -1, 'head.r': -0.26, 'head.y': -2.5, 'armL.r': 0.4, 'tentA.r': 0.4, sy: 1.12, sx: 0.92 }, 420, 16, function () {
      sfx('goo');
      const [mx, my] = this.mouth();
      tg.forEach(([x, y], i) => {
        B.warn(this, { shape: 'circle', x, y, r: 12, dur: 0.8 + i * 0.15 });
        B.lob({ x: mx, y: my, tx: x, ty: y, t: 0.8 + i * 0.15, h: 50, draw: (ctx, v, p) => { D.disc(ctx, v, p.x, p.y, 2.6, '#20a44e'); D.disc(ctx, v, p.x - 0.6, p.y - 0.8, 1.2, '#66ef59'); },
          onLand: () => {
            sfx('splash'); B.fx.puff(x, y, 5, { color: '#2a6a2a', hi: '#66ef59', speed: 16 });
            B.zoneHit({ shape: 'circle', x, y, r: 12 }, this.atk * 0.5, {});
            B.hazard({ shape: 'circle', x, y, r: 13, dur: 5, color: '#3fa04e', tick: (u, dt) => u.takeDot(this.atk * 0.35 * dt, '#7ee04a') });
          } });
      });
    }],
    [0.9, { 'torso.r': -0.08, 'head.r': -0.1, 'head.y': -0.5, sy: 1.02 }, 50, 8],
    [1.6, {}, 40, 9],
  ];
}
function slimeDevour(B) {
  const us = B.units.filter((u) => !u.dead && !u.held && u.taunt <= 0);
  if (!us.length) return slimeSweep.call(this, B);
  const u = us.sort((a, b) => b.maxHp - a.maxHp)[0];
  return [
    [0, { 'armL.r': -0.45, 'torso.r': 0.16, 'head.r': 0.12, 'tentA.r': 0.35, sx: 0.96 }, 55, 10, function () { B.warn(this, { shape: 'circle', x: u.x, y: u.y, r: 7, dur: 0.7 }); }],
    // 팔을 길게 뻗어 낚아챈다
    [0.7, { 'armL.r': 1.6, 'armL.x': -5, 'torso.r': -0.32, 'head.r': -0.18, 'tentA.r': -0.3, sx: 1.06, ox: -4 }, 340, 17, function () {
      if (u.dead) return;
      sfx('goo'); this.heldUnit = u; this.held = { t: 0, x0: u.x, y0: u.y, dmg: 0, need: this.maxHp * 0.045 };
      u.cancelAct(); u.flash(); B.fx.number(u.x, u.y - 16, '붙잡힘!', { color: '#c494ff' });
    }],
    // 천천히 끌어당긴다
    [1.0, { 'armL.r': 0.7, 'armL.x': 1, 'torso.r': 0.06, 'head.r': -0.05, 'tentA.r': 0.2, sx: 0.98, sy: 1.03 }, 9, 5],
    [3.3, {}, 40, 9],
  ];
}
function slimeBurst(B) {
  return [
    [0, { sx: 1.14, sy: 0.87, 'torso.y': 2, 'armL.r': 0.25, 'tentA.r': 0.3, 'tentB.r': 0.3 }, 28, 6, function () { sfx('goo'); B.warn(this, { shape: 'circle', x: this.x - 20, y: this.y, r: 60, dur: 1.3 }); }],
    [1.3, { sx: 0.9, sy: 1.12, 'torso.y': -1.5, 'armL.r': 0.9, 'tentA.r': 0.7, 'tentB.r': 0.6, 'head.y': -1.5 }, 620, 14, function () {
      sfx('boom'); B.shake(3); B.freeze(0.06);
      B.zoneHit({ shape: 'circle', x: this.x - 20, y: this.y, r: 60 }, this.atk * 1.1, { knock: 2 });
      for (let i = 0; i < 3; i++) B.after(i * 0.08, () => B.fx.ring(this.x - 10, this.y, 50 + i * 15, i % 2 ? '#66ef59' : '#724384', 0.5, 2.5));
      B.fx.puff(this.x - 10, this.y - 10, 14, { color: '#20a44e', hi: '#66ef59', speed: 40 });
    }],
    [1.9, {}, 40, 9],
  ];
}

function rockBoulder(B) {
  const back = B.units.filter((u) => !u.dead).sort((a, b) => a.x - b.x)[0];
  const tgt = !back || R.chance(0.35) ? { x: B.necro.x, y: B.necro.y } : { x: back.x, y: back.y };
  return [
    // 땅에서 바위를 뜯어 왼팔로 머리 위까지 끌어올린다
    [0, { 'armL.r': 0.35, 'armL.y': 2, 'torso.r': -0.18, 'torso.y': 1.5, 'head.r': -0.1, sy: 0.94, sx: 1.04 }, 60, 11, function () { B.warn(this, { shape: 'circle', x: tgt.x, y: tgt.y, r: 15, dur: 1.5 }); sfx('dig'); }],
    [0.4, { 'armL.r': 1.9, 'armL.y': -3, 'armR.r': -0.1, 'torso.r': 0.14, 'torso.y': -0.5, 'head.r': 0.1, sy: 1.05, sx: 0.97 }, 70, 12],
    // 던진다
    [0.95, { 'armL.r': 0.75, 'armL.y': 0, 'armR.r': 0.2, 'torso.r': -0.26, 'head.r': -0.12, sx: 1.05, sy: 0.96, ox: -3 }, 540, 22, function () {
      sfx('throw');
      const [hx, hy] = this.hand('armL');
      B.lob({ x: hx, y: hy - 4, tx: tgt.x, ty: tgt.y, t: 0.75, h: 50, spin: 6,
        draw: (ctx, v, p) => { D.disc(ctx, v, p.x, p.y, 4.5, '#6c330e'); D.disc(ctx, v, p.x - 1, p.y - 1, 3.2, '#a84c08'); D.disc(ctx, v, p.x + 1.5, p.y + 1, 1.2, '#f87f12'); D.glow(ctx, v, p.x, p.y, 8, '#ff7a2a', 0.4); },
        onLand: () => {
          B.zoneHit({ shape: 'circle', x: tgt.x, y: tgt.y, r: 15 }, this.atk * 1.3, { knock: 1.4, necro: true });
          sfx('heavy'); B.shake(2.4); B.fx.debris(tgt.x, tgt.y, 16, { ramp: RAMP.lava, max: 110 }); B.fx.puff(tgt.x, tgt.y, 10, { color: '#4a3a34', hi: '#8a6a5a', speed: 28 });
          B.fx.light(tgt.x, tgt.y, 24, '#ff7a2a', 0.8); B.fx.sparks(tgt.x, tgt.y - 2, 10, { ramp: RAMP.lava, dir: -Math.PI / 2, spread: 1.2 });
          if (this.phase === 2) B.hazard({ shape: 'circle', x: tgt.x, y: tgt.y, r: 12, dur: 4, color: '#ff7a2a', tick: (u, dt) => u.takeDot(this.atk * 0.3 * dt, '#ff9a50'), fire: true });
        } });
    }],
    [1.25, { 'armL.r': 0.55, 'torso.r': -0.18, 'head.r': -0.06, sx: 1.02, ox: -1.5 }, 80, 14],
    [1.7, {}, 38, 10],
  ];
}
function rockQuake(B) {
  return [
    [0, { 'armL.r': 1.8, 'armR.r': 1.8, 'armL.y': -3.5, 'armR.y': -3.5, 'torso.y': -1.5, 'head.y': -1.5, sy: 1.11, sx: 0.95 }, 32, 9, function () { sfx('roar'); B.warn(this, { shape: 'rect', x0: 30, x1: this.frontX, y0: 112, y1: 170, dur: 1.4, faint: true }); }],
    [1.4, { 'armL.r': 0.12, 'armR.r': 0.12, 'armL.y': 3, 'armR.y': 3, 'torso.y': 2, 'head.y': 2, sy: 0.85, sx: 1.11, oy: -1 }, 850, 36, function () {
      sfx('boom'); B.shake(4.5); B.freeze(0.1); land(this, 1);
      B.zoneHit({ shape: 'rect', x0: 30, x1: this.frontX, y0: 112, y1: 170 }, this.atk * 0.55, { knock: 2.4 });
      for (let i = 0; i < 4; i++) B.after(i * 0.07, () => B.fx.ring(this.frontX, this.y, 40 + i * 30, '#ffb070', 0.5, 2));
      for (let i = 0; i < 8; i++) B.fx.debris(R.range(40, 220), R.range(120, 168), 2, { ramp: RAMP.earth });
    }],
    [1.75, { 'armL.r': 0.2, 'armR.r': 0.2, 'armL.y': 2, 'armR.y': 2, 'torso.y': 1, sy: 0.93, sx: 1.05 }, 70, 13],
    [2.1, {}, 36, 10],
  ];
}
function rockFissure(B) {
  const lanes = [R.range(118, 132), R.range(136, 150), R.range(154, 166)];
  return [
    [0, { 'armL.r': 1.6, 'armL.y': -1.5, 'torso.r': 0.12, 'head.r': 0.06, sy: 1.04 }, 50, 10, function () { lanes.forEach((y, i) => B.warn(this, { shape: 'rect', x0: 40, x1: this.frontX, y0: y - 5, y1: y + 5, dur: 1.2 + i * 0.25 })); }],
    [1.2, { 'armL.r': -0.05, 'armL.y': 3, 'torso.r': -0.24, 'head.r': -0.1, sy: 0.92, sx: 1.04, ox: -2 }, 540, 24, function () {
      land(this, 0.5);
      lanes.forEach((y, i) => B.after(i * 0.25, () => {
        sfx('fire'); B.shake(1.6);
        B.zoneHit({ shape: 'rect', x0: 40, x1: this.frontX, y0: y - 5, y1: y + 5 }, this.atk * 0.85, {});
        for (let x = 46; x < this.frontX; x += 9) { const xx = x; B.after(((this.frontX - x) / 200) * 0.3, () => { B.fx.sparks(xx, y, 3, { ramp: RAMP.lava, dir: -Math.PI / 2, spread: 0.5, min: 60, max: 140, fy: y }); B.fx.puff(xx, y - 2, 1, { color: '#a0260e', hi: '#ffa030', rise: 18, alpha: 0.6 }); }); }
        if (this.phase === 2) B.hazard({ shape: 'rect', x0: 40, x1: this.frontX, y0: y - 4, y1: y + 4, dur: 3.5, color: '#ff7a2a', tick: (u, dt) => u.takeDot(this.atk * 0.25 * dt, '#ff9a50'), fire: true });
      }));
    }],
    [2.3, {}, 38, 10],
  ];
}
function rockCore(B) {
  return [
    // 가슴을 활짝 열어 핵을 드러낸다
    [0, { sx: 1.08, sy: 0.95, 'armL.r': 0.75, 'armR.r': 0.75, 'torso.r': 0.04, 'torso.y': -0.5, 'head.y': -2, 'head.r': 0.05 }, 60, 9, function () { sfx('roar'); }],
    [0.6, null, 0, 0, function () { this.coreT = 3.2; B.fx.number(this.x, this.y - 46, '핵 노출!', { color: '#ffe14a', big: true }); const [cx, cy] = this.atSrc('torso', 23, 17); B.fx.light(cx, cy, 40, '#ff7a2a', 1); }],
    [3.6, {}, 38, 10],
  ];
}

const PHASE2 = {
  ice_golem(B) {
    return [[0, { sy: 1.12, 'armL.r': 1.4, 'armR.r': 1.4, 'head.y': -2.5, 'torso.y': -1 }, 50, 9, function () { sfx('roar'); B.shake(2); }],
      [0.8, null, 0, 0, function () { this.shieldMax = this.shield = this.maxHp * 0.15; sfx('ice'); B.fx.number(this.x, this.y - 48, '빙결 갑주', { color: '#bfe8ff', big: true }); B.fx.ring(this.x, this.y, 40, '#eafcff', 0.6, 2); }],
      [1.4, {}, 38, 10]];
  },
  slime_horror(B) {
    return [[0, { sx: 1.2, sy: 0.85, 'torso.y': 2 }, 36, 6, function () { sfx('goo'); }],
      [0.6, { sx: 0.9, sy: 1.15, 'torso.y': -1.5, 'tentA.r': 0.8, 'tentB.r': 0.8, 'armL.r': 0.8 }, 300, 10, function () { B.fx.number(this.x, this.y - 44, '분노', { color: '#7ee04a', big: true }); B.fx.puff(this.x, this.y - 20, 10, { color: '#20a44e', hi: '#66ef59', speed: 30 }); }],
      [1.2, {}, 40, 9]];
  },
  rock_golem(B) {
    return [[0, { sy: 1.1, 'armL.r': 1.9, 'armR.r': 1.9, 'head.y': -2 }, 45, 9, function () { sfx('roar'); B.shake(2.5); }],
      [0.9, null, 0, 0, function () { B.fx.number(this.x, this.y - 46, '과열', { color: '#ff9a50', big: true }); B.fx.sparks(this.x, this.y - 25, 24, { ramp: RAMP.lava }); }],
      [1.5, {}, 38, 10]];
  },
};

Object.assign(IDLE, IDLE2); Object.assign(DRAW_EXTRA, DRAW2); Object.assign(PATTERNS, PATTERNS2); Object.assign(PHASE2, PHASE2_2);

// 점검 도구(tools/rig-lab.html)용
export const __PAT = { ...PAT2, iceSlam, iceIcicle, iceBreath, iceSpikeLine, slimeSweep, slimeAcid, slimeDevour, slimeBurst, rockBoulder, rockQuake, rockFissure, rockCore };

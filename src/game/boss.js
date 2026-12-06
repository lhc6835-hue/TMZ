// 보스: 한 장짜리 그림을 파츠로 잘라 관절마다 스프링으로 움직인다.
// 모든 공격은 예고(바닥 장판) → 윈드업 → 스냅 → 회복. 경직(그로기)되면 하던 기술이 끊긴다.
import { Spring, R, clamp, TAU, lerp } from '../core/math.js';
import { RAMP } from '../core/color.js';
import { sfx } from '../core/audio.js';
import * as D from '../core/draw.js';

export function buildParts(sp, def) {
  const parts = {};
  if (!sp || typeof document === 'undefined') return parts;
  const { w, h, data } = sp;
  const names = Object.keys(def.pivots);
  for (const n of names) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const wc = document.createElement('canvas'); wc.width = w; wc.height = h;
    const id = c.getContext('2d').createImageData(w, h), wd = wc.getContext('2d').createImageData(w, h);
    let any = false;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (!data.data[i + 3] || def.part(x, y) !== n) continue;
      any = true;
      for (let k = 0; k < 4; k++) id.data[i + k] = data.data[i + k];
      wd.data[i] = wd.data[i + 1] = wd.data[i + 2] = wd.data[i + 3] = 255;
    }
    if (!any) continue;
    c.getContext('2d').putImageData(id, 0, 0); wc.getContext('2d').putImageData(wd, 0, 0);
    parts[n] = { img: c, white: wc, pivot: def.pivots[n] };
  }
  return parts;
}

const ORDER = ['legL', 'legR', 'base', 'armR', 'tent', 'body', 'head', 'armL'];

export class Boss {
  constructor(def, diff, B, sp) {
    this.def = def; this.B = B; this.sp = sp; this.parts = sp ? buildParts(sp, def) : {};
    this.x = 252; this.y = 146; this.hw = def.hw; this.top = def.top;
    const sc = B.scale;
    this.maxHp = Math.round(def.hp * sc.hp); this.hp = this.maxHp;
    this.atk = def.atk * sc.atk; this.defense = def.def; this.diff = diff;
    this.st = {}; // 상태 이상
    this.stagger = 0; this.staggerMax = 100; this.groggyT = 0;
    this.flashT = 0; this.freezeT = 0; this.t = 0;
    this.ch = {};
    for (const n of ['ox', 'oy', 'sx', 'sy', 'lean']) this.ch[n] = new Spring(n === 'sx' || n === 'sy' ? 1 : 0, 120, 12);
    for (const p of Object.keys(def.pivots)) for (const a of ['r', 'x', 'y']) this.ch[`${p}.${a}`] = new Spring(0, 120, 12);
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
  pose(p, k = 120, d = 12) { for (const n in p) { const s = this.ch[n]; if (s) { s.t = p[n]; s.k = k; s.d = d; } } }
  rest(k = 70, d = 10) { for (const n in this.ch) { const s = this.ch[n]; s.t = n === 'sx' || n === 'sy' ? 1 : 0; s.k = k; s.d = d; } }
  hit(power) {
    this.flashT = 0.11;
    this.freezeT = Math.max(this.freezeT, 0.025 + power * 0.045);
    this.ch.ox.kick(10 * power); this.ch.lean.kick(0.5 * power); this.ch.sx.kick(-0.35 * power); this.ch.sy.kick(0.35 * power);
    if (this.ch['head.r']) this.ch['head.r'].kick(-0.8 * power);
  }
  play(keys) { this.keys = keys; this.kt = 0; this.ki = 0; }
  cancel() { this.keys = null; this.B.cancelWarns(this); if (this.heldUnit) this.release(); this.rest(); }

  addStagger(v) {
    if (this.groggyT > 0 || this.dead) return;
    this.stagger += v;
    if (this.stagger >= this.staggerMax) this.groggy();
  }
  groggy() {
    this.stagger = 0; this.staggerMax *= 1.35; this.groggyT = 3;
    this.cancel();
    this.pose({ sy: 0.86, sx: 1.08, lean: 0.12, oy: -1, 'head.r': 0.35, 'head.y': 3, 'armL.r': -0.3, 'armR.r': 0.3 }, 260, 9);
    this.B.onGroggy();
  }

  update(dt) {
    this.flashT = Math.max(0, this.flashT - dt);
    if (this.dead) { this.deathT += dt; for (const n in this.ch) this.ch[n].update(dt); return; }
    for (const k in this.st) { const s = this.st[k]; s.t -= dt; if (s.t <= 0) delete this.st[k]; }
    if (this.freezeT > 0) { this.freezeT -= dt; return; }
    this.t += dt;
    if (this.frozen) return; // 빙결: 몸 전체가 멈춘다
    const sdt = dt * this.speed;
    for (const n in this.ch) this.ch[n].update(sdt);
    if (this.groggyT > 0) { this.groggyT -= dt; if (this.groggyT <= 0) { this.groggyT = 0; this.rest(60, 9); this.next = 1.2; } return; }
    if (this.coreT > 0) this.coreT -= dt;
    if (this.phase === 1 && this.hp < this.maxHp * 0.5 && !this.keys) { this.phase = 2; this.play(this.phaseShift()); }
    if (this.keys) {
      this.kt += sdt;
      while (this.keys && this.ki < this.keys.length && this.kt >= this.keys[this.ki][0]) {
        const [, p, k, d, fn] = this.keys[this.ki++];
        if (p) this.pose(p, k, d);
        if (fn) fn.call(this);
      }
      if (this.keys && this.ki >= this.keys.length) { this.keys = null; this.rest(); this.next = (this.phase === 2 ? 1.4 : 2.0) + R.range(0, 0.8); }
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

  // ── 점액 공포체 포식용 ──
  updateHold(dt) {
    const h = this.held, u = this.heldUnit;
    h.t += dt;
    if (u.dead) { this.heldUnit = null; return; }
    u.x = lerp(h.x0, this.frontX + 4, Math.min(1, h.t / 2.5) ** 2); u.y = lerp(h.y0, this.y - 4, Math.min(1, h.t / 2.5));
    u.held = true;
    if (h.dmg >= h.need) { this.release(true); return; }
    if (h.t >= 2.5) {
      u.held = false; this.heldUnit = null;
      this.B.killUnit(u, true);
      this.hp = Math.min(this.maxHp, this.hp + this.maxHp * 0.03);
      this.B.fx.number(this.x, this.y - 40, '+' + Math.round(this.maxHp * 0.03), { color: '#7ee04a' });
      sfx('goo'); this.pose({ sy: 1.12, sx: 0.92 }, 300, 8);
    }
  }
  release(broken) {
    const u = this.heldUnit; if (!u) return;
    u.held = false; this.heldUnit = null;
    if (broken) { this.addStagger(40); this.B.fx.number(this.x, this.y - 44, '놓쳤다!', { color: '#ffe14a', big: true }); this.hit(1); this.keys = null; this.rest(); }
  }

  draw(ctx, v) {
    const S = v.S, c = this.ch, sp = this.sp; if (!sp) return;
    const br = Math.sin(this.t * 1.8) * 0.014;
    let jx = 0; if (this.freezeT > 0) jx = (Math.random() - 0.5) * 1.1;
    let dAlpha = 1, sink = 0;
    if (this.dead) { const u = clamp(this.deathT / 2.2); dAlpha = 1 - clamp((u - 0.55) / 0.45); sink = u * u * 10; jx += (Math.random() - 0.5) * 2 * (1 - u); }
    // 그림자
    D.ellipse(ctx, v, this.x + c.ox.v, this.y + 1, this.hw * 1.25 * c.sx.v, 3.2, '#1a0e16', 0.38 * dAlpha);
    const px = (this.x + c.ox.v + jx - v.cx) * S, py = (this.y - c.oy.v + sink - v.cy) * S;
    ctx.save();
    ctx.translate(px, py); ctx.transform(1, 0, -c.lean.v, 1, 0, 0);
    ctx.scale(c.sx.v * (1 - br * 0.5) * S, c.sy.v * (1 + br) * S);
    if (this.dead) { ctx.beginPath(); ctx.rect(-sp.w, -sp.h - 2, sp.w * 2, sp.h + 2 - sink); ctx.clip(); }
    ctx.globalAlpha = dAlpha;
    const t = this.t, idle = IDLE[this.def.boss] || (() => ({}));
    const extra = this.keys || this.groggyT > 0 ? {} : idle(t);
    for (const n of ORDER) {
      const p = this.parts[n]; if (!p) continue;
      const r = (c[`${n}.r`] ? c[`${n}.r`].v : 0) + (extra[n + '.r'] || 0);
      const dx = (c[`${n}.x`] ? c[`${n}.x`].v : 0), dy = (c[`${n}.y`] ? c[`${n}.y`].v : 0) + (extra[n + '.y'] || 0);
      const ox = p.pivot[0] - sp.ax, oy = p.pivot[1] - sp.ay;
      ctx.save();
      ctx.translate(ox + dx, oy + dy); ctx.rotate(r); ctx.translate(-ox, -oy);
      ctx.drawImage(p.img, -sp.ax, -sp.ay);
      const fl = this.flashT > 0 ? (this.flashT > 0.075 ? 1 : this.flashT / 0.075) : 0;
      const frost = this.frozen ? 0.45 : 0;
      if (fl > 0 || frost > 0) { ctx.globalAlpha = dAlpha * Math.max(fl, frost); ctx.drawImage(p.white, -sp.ax, -sp.ay); ctx.globalAlpha = dAlpha; }
      ctx.restore();
    }
    ctx.restore(); ctx.globalAlpha = 1;
    const DR = DRAW_EXTRA[this.def.boss]; if (DR && !this.dead) DR.call(this, ctx, v);
    if (this.groggyT > 0) {
      // 경직: 머리 위로 혼불이 맴돈다
      for (let i = 0; i < 3; i++) {
        const a = this.t * 3 + (i * TAU) / 3, hx = this.x + Math.cos(a) * 10, hy = this.y - this.top - 4 + Math.sin(a) * 3;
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

// ── 대기 미세 동작 (공격 중이 아닐 때만 얹는다) ──
const IDLE = {
  ice_golem: (t) => ({ 'armL.r': Math.sin(t * 1.6) * 0.04, 'armR.r': -Math.sin(t * 1.6 + 0.6) * 0.04, 'head.y': Math.sin(t * 1.8) * 0.4 }),
  slime_horror: (t) => ({ 'tent.r': Math.sin(t * 2.2) * 0.09, 'armL.r': Math.sin(t * 1.7 + 1) * 0.08, 'head.r': Math.sin(t * 1.3) * 0.05, 'base.y': Math.sin(t * 3) * 0.4 }),
  rock_golem: (t) => ({ 'armL.r': Math.sin(t * 1.2) * 0.03, 'armR.r': -Math.sin(t * 1.2 + 0.4) * 0.03, 'head.y': Math.sin(t * 1.2) * 0.3 }),
};
const DRAW_EXTRA = {
  rock_golem(ctx, v) {
    const k = 0.35 + Math.sin(this.t * 2.3) * 0.15 + (this.coreT > 0 ? 0.6 : 0) + (this.phase === 2 ? 0.2 : 0);
    D.glow(ctx, v, this.x + this.ch.ox.v, this.y - 20, this.coreT > 0 ? 18 : 12, '#ff7a2a', k);
    if (this.coreT > 0) { D.disc(ctx, v, this.x + this.ch.ox.v, this.y - 20, 3 + Math.sin(this.t * 12), '#ffe48a'); }
  },
  slime_horror(ctx, v) {
    if (this.heldUnit) {
      const u = this.heldUnit, sx = this.x - 6, sy = this.y - 20;
      const pts = []; for (let i = 0; i <= 10; i++) { const k = i / 10; pts.push([lerp(sx, u.x, k), lerp(sy, u.y - 6, k) + Math.sin(k * Math.PI) * -6 + Math.sin(this.t * 9 + k * 6) * 1.2]); }
      D.poly(ctx, v, pts, '#3a1c48', 3.2); D.poly(ctx, v, pts, '#724384', 2); D.poly(ctx, v, pts, '#a46ab8', 0.7);
      // 붙잡힌 동안 깨뜨려야 할 피해 게이지
      const h = this.held, k = clamp(h.dmg / h.need);
      D.rect(ctx, v, u.x - 8, u.y - 22, 16, 2, '#1a0c14'); D.rect(ctx, v, u.x - 8, u.y - 22, 16 * k, 2, '#ffe14a');
    }
  },
};

// ── 패턴 ──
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
  // 근접 무리 중 가장 붐비는 곳의 y
  const us = B.units.filter((u) => !u.dead && u.x > minX);
  if (!us.length) return B.boss.y;
  let best = us[0].y, bn = -1;
  for (const a of us) { const n = us.filter((b) => Math.abs(b.y - a.y) < 14).length; if (n > bn) { bn = n; best = a.y; } }
  return best;
}
function taunter(B) { return B.units.find((u) => !u.dead && u.taunt > 0); }

function iceSlam(B) {
  const t = taunter(B), ty = t ? t.y : densest(B, this.x - 70), tx = t ? t.x : this.frontX - 14;
  return [
    [0, { 'armL.r': 2.3, 'armL.y': -3, lean: 0.12, sy: 1.06, 'head.r': 0.15 }, 45, 10, function () { sfx('warn'); B.warn(this, { shape: 'circle', x: tx, y: ty, r: 20, dur: 1.0 }); }],
    [1.0, { 'armL.r': 0.55, 'armL.y': 2, lean: -0.2, sy: 0.9, sx: 1.06, 'head.r': -0.1 }, 700, 30],
    [1.07, null, 0, 0, function () {
      B.zoneHit({ shape: 'circle', x: tx, y: ty, r: 20 }, this.atk * 1.25, { knock: 1.2 });
      B.shake(3.2); B.freeze(0.07); sfx('heavy');
      B.fx.ring(tx, ty, 26, '#d8f6fe', 0.45, 2); B.fx.debris(tx, ty, 14, { ramp: RAMP.ice, max: 100 }); B.fx.puff(tx, ty, 9, { color: '#7a90a8', hi: '#e0f2fa', speed: 26 });
      B.fx.light(tx, ty - 4, 26, '#bfe8ff', 0.7);
    }],
    [1.5, {}, 60, 10],
  ];
}
function iceIcicle(B) {
  const spots = [];
  const us = B.units.filter((u) => !u.dead);
  for (let i = 0; i < Math.min(4, us.length); i++) { const u = R.pick(us); spots.push([u.x + R.range(-4, 4), u.y + R.range(-3, 3)]); }
  while (spots.length < 5) spots.push([R.range(60, 210), R.range(118, 166)]);
  if (R.chance(0.5)) spots.push([B.necro.x + R.range(-6, 6), B.necro.y + R.range(-2, 2)]);
  return [
    [0, { 'head.r': -0.3, 'head.y': -2, 'armL.r': 0.9, 'armR.r': -0.9, sy: 1.08, lean: 0.06 }, 160, 9, function () { sfx('roar'); B.shake(1.5); }],
    [0.35, null, 0, 0, function () {
      spots.forEach(([x, y], i) => B.warn(this, { shape: 'circle', x, y, r: 9, dur: 1.0 + i * 0.12, onFire: (z) => {
        B.effect({ dur: 0.18, draw(ctx, v, t) { const u = t / 0.18; D.line(ctx, v, x, y - 70 * (1 - u) - 14, x, y - 70 * (1 - u), '#eafcff', 2.4); D.line(ctx, v, x, y - 70 * (1 - u) - 14, x, y - 70 * (1 - u), '#71bde0', 1); } });
        B.after(0.18, () => { B.zoneHit(z, this.atk * 0.9, { necro: true }); sfx('ice'); B.fx.debris(x, y, 7, { ramp: RAMP.ice }); B.fx.ring(x, y, 12, '#eafcff', 0.3); B.shake(0.8); });
      } }));
    }],
    [0.8, { 'head.r': 0, 'head.y': 0, 'armL.r': 0, 'armR.r': 0 }, 60, 10],
    [2.2, {}, 60, 10],
  ];
}
function iceBreath(B) {
  const y = clamp(densest(B, this.x - 120), this.y - 24, this.y + 14);
  const zone = { shape: 'rect', x0: this.frontX - 95, x1: this.frontX, y0: y - 13, y1: y + 13 };
  return [
    [0, { 'head.r': 0.35, 'head.x': 2, lean: 0.14, sy: 1.04 }, 60, 10, function () { B.warn(this, { ...zone, dur: 1.1 }); sfx('warn'); }],
    [1.1, { 'head.r': -0.25, 'head.x': -3, lean: -0.16, sy: 0.96 }, 400, 22, function () {
      sfx('ice');
      const hx = this.frontX + 2, hy = this.y - 34;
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
    [2.0, {}, 60, 10],
  ];
}
function iceSpikeLine(B) {
  const y = densest(B, this.x - 150);
  return [
    [0, { 'armL.r': 1.8, 'armR.r': -1.8, sy: 1.1, 'head.r': -0.2 }, 60, 10],
    [0.9, { 'armL.r': 0.3, 'armR.r': -0.3, sy: 0.88, sx: 1.08 }, 600, 28, function () {
      B.shake(2); sfx('heavy');
      for (let i = 0; i < 7; i++) {
        const x = this.frontX - 12 - i * 18;
        B.after(i * 0.09, () => {
          B.zoneHit({ shape: 'circle', x, y, r: 10 }, this.atk * 0.8, { knock: 0.6 });
          sfx('ice'); B.fx.debris(x, y, 5, { ramp: RAMP.ice });
          B.effect({ dur: 0.9, draw(ctx, v, t) { const h = 16 * Math.min(1, t / 0.08) * (1 - Math.max(0, (t - 0.6) / 0.3)); ctx.globalAlpha = 1; D.line(ctx, v, x - 2, y, x, y - h, '#b3e6f6', 2.2); D.line(ctx, v, x + 3, y, x + 2, y - h * 0.6, '#71bde0', 1.6); D.line(ctx, v, x, y - h + 1, x, y - h, '#ffffff', 1); } });
        });
      }
    }],
    [1.8, {}, 60, 10],
  ];
}

function slimeSweep(B) {
  const y = densest(B, this.x - 90);
  const zone = { shape: 'rect', x0: this.frontX - 70, x1: this.frontX + 4, y0: y - 15, y1: y + 15 };
  return [
    [0, { 'armL.r': -1.2, 'armL.x': 4, lean: 0.18, 'head.r': 0.15, sx: 0.94 }, 50, 9, function () { B.warn(this, { ...zone, dur: 0.95 }); sfx('warn'); }],
    [0.95, { 'armL.r': 1.5, 'armL.x': -6, lean: -0.22, sx: 1.08, 'head.r': -0.1 }, 520, 24, function () {
      sfx('slash'); sfx('goo');
      B.fx.arc(this.frontX - 6, y - 10, 30, Math.PI * 0.55, Math.PI * 1.35, '#3fa04e', 0.25, 4);
      B.zoneHit(zone, this.atk * 1.0, { knock: 1.5 }); B.shake(1.6);
    }],
    [1.5, {}, 60, 10],
  ];
}
function slimeAcid(B) {
  const us = B.units.filter((u) => !u.dead);
  const tg = [0, 1, 2].map(() => (us.length ? R.pick(us) : null)).map((u) => (u ? [u.x, u.y] : [R.range(70, 200), R.range(120, 164)]));
  return [
    [0, { 'head.r': 0.3, sy: 0.9, sx: 1.08, 'base.y': 1 }, 80, 10],
    [0.5, { 'head.r': -0.35, sy: 1.12, sx: 0.92 }, 400, 16, function () {
      sfx('goo');
      tg.forEach(([x, y], i) => {
        B.warn(this, { shape: 'circle', x, y, r: 12, dur: 0.8 + i * 0.15 });
        B.lob({ x: this.x - 4, y: this.y - 32, tx: x, ty: y, t: 0.8 + i * 0.15, h: 50, draw: (ctx, v, p) => { D.disc(ctx, v, p.x, p.y, 2.6, '#20a44e'); D.disc(ctx, v, p.x - 0.6, p.y - 0.8, 1.2, '#66ef59'); },
          onLand: () => {
            sfx('splash'); B.fx.puff(x, y, 5, { color: '#2a6a2a', hi: '#66ef59', speed: 16 });
            B.zoneHit({ shape: 'circle', x, y, r: 12 }, this.atk * 0.5, {});
            B.hazard({ shape: 'circle', x, y, r: 13, dur: 5, color: '#3fa04e', tick: (u, dt) => u.takeDot(this.atk * 0.35 * dt, '#7ee04a') });
          } });
      });
    }],
    [1.6, {}, 60, 10],
  ];
}
function slimeDevour(B) {
  const us = B.units.filter((u) => !u.dead && !u.held && u.taunt <= 0);
  if (!us.length) return slimeSweep.call(this, B);
  const u = us.sort((a, b) => b.maxHp - a.maxHp)[0];
  return [
    [0, { 'tent.r': -0.6, 'head.r': 0.2, lean: 0.1 }, 60, 10, function () { B.warn(this, { shape: 'circle', x: u.x, y: u.y, r: 7, dur: 0.7 }); }],
    [0.7, { 'tent.r': 0.5, 'armL.r': 1.2, lean: -0.18 }, 300, 16, function () {
      if (u.dead) return;
      sfx('goo'); this.heldUnit = u; this.held = { t: 0, x0: u.x, y0: u.y, dmg: 0, need: this.maxHp * 0.045 };
      u.cancelAct(); u.flash(); B.fx.number(u.x, u.y - 16, '붙잡힘!', { color: '#c494ff' });
    }],
    [3.3, {}, 60, 10],
  ];
}
function slimeBurst(B) {
  return [
    [0, { sx: 1.18, sy: 0.84, 'tent.r': -0.4, 'armL.r': 0.6 }, 30, 6, function () { sfx('goo'); B.warn(this, { shape: 'circle', x: this.x - 20, y: this.y, r: 60, dur: 1.3 }); }],
    [1.3, { sx: 0.82, sy: 1.25 }, 600, 14, function () {
      sfx('boom'); B.shake(3); B.freeze(0.06);
      B.zoneHit({ shape: 'circle', x: this.x - 20, y: this.y, r: 60 }, this.atk * 1.1, { knock: 2 });
      for (let i = 0; i < 3; i++) B.after(i * 0.08, () => B.fx.ring(this.x - 10, this.y, 50 + i * 15, i % 2 ? '#66ef59' : '#724384', 0.5, 2.5));
      B.fx.puff(this.x - 10, this.y - 10, 14, { color: '#20a44e', hi: '#66ef59', speed: 40 });
    }],
    [1.9, {}, 60, 10],
  ];
}

function rockBoulder(B) {
  const back = B.units.filter((u) => !u.dead).sort((a, b) => a.x - b.x)[0];
  const tgt = !back || R.chance(0.35) ? { x: B.necro.x, y: B.necro.y } : { x: back.x, y: back.y };
  return [
    [0, { 'armR.r': -2.6, 'armR.y': -4, lean: 0.2, sy: 1.05 }, 50, 10, function () { B.warn(this, { shape: 'circle', x: tgt.x, y: tgt.y, r: 15, dur: 1.5 }); sfx('dig'); }],
    [0.75, { 'armR.r': -0.6, 'armR.y': 0, lean: -0.22, sx: 1.06 }, 500, 22, function () {
      sfx('throw');
      B.lob({ x: this.x + 8, y: this.y - 40, tx: tgt.x, ty: tgt.y, t: 0.75, h: 60, spin: 6,
        draw: (ctx, v, p) => { D.disc(ctx, v, p.x, p.y, 4.5, '#6c330e'); D.disc(ctx, v, p.x - 1, p.y - 1, 3.2, '#a84c08'); D.disc(ctx, v, p.x + 1.5, p.y + 1, 1.2, '#f87f12'); D.glow(ctx, v, p.x, p.y, 8, '#ff7a2a', 0.4); },
        onLand: () => {
          B.zoneHit({ shape: 'circle', x: tgt.x, y: tgt.y, r: 15 }, this.atk * 1.3, { knock: 1.4, necro: true });
          sfx('heavy'); B.shake(2.4); B.fx.debris(tgt.x, tgt.y, 16, { ramp: RAMP.lava, max: 110 }); B.fx.puff(tgt.x, tgt.y, 10, { color: '#4a3a34', hi: '#8a6a5a', speed: 28 });
          B.fx.light(tgt.x, tgt.y, 24, '#ff7a2a', 0.8); B.fx.sparks(tgt.x, tgt.y - 2, 10, { ramp: RAMP.lava, dir: -Math.PI / 2, spread: 1.2 });
          if (this.phase === 2) B.hazard({ shape: 'circle', x: tgt.x, y: tgt.y, r: 12, dur: 4, color: '#ff7a2a', tick: (u, dt) => u.takeDot(this.atk * 0.3 * dt, '#ff9a50'), fire: true });
        } });
    }],
    [1.7, {}, 60, 10],
  ];
}
function rockQuake(B) {
  return [
    [0, { 'armL.r': 2.4, 'armR.r': -2.4, 'armL.y': -4, 'armR.y': -4, sy: 1.12, 'head.r': -0.15 }, 35, 9, function () { sfx('roar'); B.warn(this, { shape: 'rect', x0: 30, x1: this.frontX, y0: 112, y1: 170, dur: 1.4, faint: true }); }],
    [1.4, { 'armL.r': 0.2, 'armR.r': -0.2, 'armL.y': 4, 'armR.y': 4, sy: 0.84, sx: 1.12, oy: -1 }, 800, 30, function () {
      sfx('boom'); B.shake(4.5); B.freeze(0.1);
      B.zoneHit({ shape: 'rect', x0: 30, x1: this.frontX, y0: 112, y1: 170 }, this.atk * 0.55, { knock: 2.4 });
      for (let i = 0; i < 4; i++) B.after(i * 0.07, () => B.fx.ring(this.frontX, this.y, 40 + i * 30, '#ffb070', 0.5, 2));
      for (let i = 0; i < 8; i++) B.fx.debris(R.range(40, 220), R.range(120, 168), 2, { ramp: RAMP.earth });
    }],
    [2.1, {}, 60, 10],
  ];
}
function rockFissure(B) {
  const lanes = [R.range(118, 132), R.range(136, 150), R.range(154, 166)];
  return [
    [0, { 'armL.r': 1.4, 'armL.y': -2, lean: 0.12 }, 60, 10, function () { lanes.forEach((y, i) => B.warn(this, { shape: 'rect', x0: 40, x1: this.frontX, y0: y - 5, y1: y + 5, dur: 1.2 + i * 0.25 })); }],
    [1.2, { 'armL.r': -0.2, 'armL.y': 3, lean: -0.15, sy: 0.92 }, 500, 24, function () {
      lanes.forEach((y, i) => B.after(i * 0.25, () => {
        sfx('fire'); B.shake(1.6);
        B.zoneHit({ shape: 'rect', x0: 40, x1: this.frontX, y0: y - 5, y1: y + 5 }, this.atk * 0.85, {});
        for (let x = 46; x < this.frontX; x += 9) { const xx = x; B.after(((this.frontX - x) / 200) * 0.3, () => { B.fx.sparks(xx, y, 3, { ramp: RAMP.lava, dir: -Math.PI / 2, spread: 0.5, min: 60, max: 140, fy: y }); B.fx.puff(xx, y - 2, 1, { color: '#a0260e', hi: '#ffa030', rise: 18, alpha: 0.6 }); }); }
        if (this.phase === 2) B.hazard({ shape: 'rect', x0: 40, x1: this.frontX, y0: y - 4, y1: y + 4, dur: 3.5, color: '#ff7a2a', tick: (u, dt) => u.takeDot(this.atk * 0.25 * dt, '#ff9a50'), fire: true });
      }));
    }],
    [2.3, {}, 60, 10],
  ];
}
function rockCore(B) {
  return [
    [0, { sx: 1.1, sy: 0.92, 'armL.r': 1.0, 'armR.r': -1.0, 'head.r': -0.25 }, 80, 9, function () { sfx('roar'); }],
    [0.6, null, 0, 0, function () { this.coreT = 3.2; B.fx.number(this.x, this.y - 46, '핵 노출!', { color: '#ffe14a', big: true }); B.fx.light(this.x, this.y - 20, 40, '#ff7a2a', 1); }],
    [3.6, {}, 60, 10],
  ];
}

const PHASE2 = {
  ice_golem(B) {
    return [[0, { sy: 1.15, 'armL.r': 1.2, 'armR.r': -1.2, 'head.r': -0.3 }, 60, 8, function () { sfx('roar'); B.shake(2); }],
      [0.8, null, 0, 0, function () { this.shieldMax = this.shield = this.maxHp * 0.15; sfx('ice'); B.fx.number(this.x, this.y - 48, '빙결 갑주', { color: '#bfe8ff', big: true }); B.fx.ring(this.x, this.y, 40, '#eafcff', 0.6, 2); }],
      [1.4, {}, 60, 10]];
  },
  slime_horror(B) {
    return [[0, { sx: 1.2, sy: 0.85 }, 40, 6, function () { sfx('goo'); }],
      [0.6, { sx: 0.9, sy: 1.15 }, 300, 10, function () { B.fx.number(this.x, this.y - 44, '분노', { color: '#7ee04a', big: true }); B.fx.puff(this.x, this.y - 20, 10, { color: '#20a44e', hi: '#66ef59', speed: 30 }); }],
      [1.2, {}, 60, 10]];
  },
  rock_golem(B) {
    return [[0, { sy: 1.1, 'armL.r': 2, 'armR.r': -2 }, 50, 8, function () { sfx('roar'); B.shake(2.5); }],
      [0.9, null, 0, 0, function () { B.fx.number(this.x, this.y - 46, '과열', { color: '#ff9a50', big: true }); B.fx.sparks(this.x, this.y - 25, 24, { ramp: RAMP.lava }); }],
      [1.5, {}, 60, 10]];
  },
};

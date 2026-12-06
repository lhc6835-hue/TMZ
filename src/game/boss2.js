// 4~8지역 보스: 암흑 기사 · 화염 마신 · 심연의 눈알 괴수 · 청색 강철 거신 · 황금 마왕.
// boss.js와 같은 규칙: 예고(장판) → 무거운 윈드업 → 짧은 정점 → 스냅(살짝 넘침) → 무게 실린 회복.
// 패턴 함수 안의 this는 Boss. 콜백도 function으로 써서 this를 그대로 받는다.
import { R, clamp, TAU, lerp, noise1 } from '../core/math.js';
import { RAMP } from '../core/color.js';
import { sfx } from '../core/audio.js';
import * as D from '../core/draw.js';

// ── 공용 도구 ──
const alive = (B) => B.units.filter((u) => !u.dead);
function densest(B, minX = 0) {
  const us = alive(B).filter((u) => u.x > minX);
  if (!us.length) return B.boss.y;
  let best = us[0].y, bn = -1;
  for (const a of us) { const n = us.filter((b) => Math.abs(b.y - a.y) < 14).length; if (n > bn) { bn = n; best = a.y; } }
  return best;
}
const taunter = (B) => B.units.find((u) => !u.dead && u.taunt > 0);
function land(bs, p = 1) { bs.ch.sy.kick(-0.9 * p); bs.ch.sx.kick(0.6 * p); bs.ch.oy.kick(-6 * p); }
// 표적 n곳: 살아 있는 좀비 위주, 모자라면 빈 땅. necro면 묘지기 자리도 하나.
function spots(B, n, necro = 0) {
  const us = alive(B), out = [];
  const pool = us.slice().sort(() => R.range(-1, 1));
  for (let i = 0; i < n; i++) {
    const u = pool[i];
    out.push(u ? [u.x + R.range(-3, 3), u.y + R.range(-2, 2)] : [R.range(60, 210), R.range(118, 166)]);
  }
  if (necro && R.chance(necro)) out.push([B.necro.x + R.range(-5, 5), B.necro.y + R.range(-2, 2)]);
  return out;
}
// 겁에 질려 굳는다(공격·이동 멈춤). unit.js의 stunT를 쓴다.
function terrify(B, u, t, color = '#a65ae0') {
  if (u.dead) return;
  u.mem.stunT = Math.max(u.mem.stunT || 0, t); u.mem.stunC = color; u.cancelAct();
  B.fx.number(u.x, u.y - 18, '공포', { color });
}
// 보스와 똑같은 자세의 그림자(분신·잔상). 리그는 이미 이번 프레임에 풀려 있다.
function ghost(bs, ctx, v, wx, wy, a, tint, mix = 0.85) {
  const c = bs.ch, S = v.S;
  ctx.save(); ctx.globalAlpha = clamp(a);
  bs.rig.draw(ctx, { x: (wx - v.cx) * S, y: (wy - v.cy) * S, S, sx: c.sx.v, sy: c.sy.v, skew: c.lean.v }, { mix, tint });
  ctx.restore();
}
// 내리꽂는 기둥/광선
function column(ctx, v, x, y, w, h, core, edge, a) {
  D.rect(ctx, v, x - w / 2, y - h, w, h, edge, a * 0.6);
  D.rect(ctx, v, x - w / 4, y - h, w / 2, h, core, a);
  D.glow(ctx, v, x, y - 4, w * 2.2, edge, a * 0.5);
}

// ── 대기 미세 동작 ──
export const IDLE2 = {
  // 기사: 거의 움직이지 않는다. 숨은 얕고, 망토 그림자만 바람처럼 일렁인다.
  dark_knight: (t) => ({
    'torso.y': -0.35 * Math.sin(t * 1.2), 'head.y': -0.3 * Math.sin(t * 1.2 - 0.5), 'head.r': 0.02 * Math.sin(t * 0.5),
    'cape.r': 0.12 * Math.sin(t * 1.9) + 0.05 * Math.sin(t * 4.3), 'cape.x': 0.6 * Math.sin(t * 1.4),
    'armL.r': 0.03 * Math.sin(t * 1.2 - 1), 'sword.r': 0.02 * Math.sin(t * 1.2 - 1.4), 'armR.r': 0.04 * Math.sin(t * 1.2 - 0.9),
  }),
  // 마신: 불길처럼 들썩인다. 어깨가 번갈아 오르내리고 머리 불꽃이 흔들린다.
  fire_demon: (t) => ({
    'torso.y': -0.6 * Math.sin(t * 2.1), 'head.y': -0.5 * Math.sin(t * 2.1 - 0.6), 'head.r': 0.04 * Math.sin(t * 1.3),
    'armL.r': 0.06 * Math.sin(t * 2.1 - 0.8) + 0.02 * Math.sin(t * 7), 'armR.r': 0.06 * Math.sin(t * 2.1 + 0.4) + 0.02 * Math.sin(t * 6.3),
    'torso.r': 0.025 * Math.sin(t * 0.9),
  }),
  // 심연: 해파리처럼 맥동한다. 촉수는 물속처럼 느리게 휘청.
  abyss_spawn: (t) => ({
    'torso.y': -0.7 * Math.sin(t * 1.6), 'head.y': -0.6 * Math.sin(t * 1.6 - 0.7), 'torso.r': 0.04 * Math.sin(t * 0.8),
    'armL.r': 0.2 * Math.sin(t * 1.4 + 0.5), 'armR.r': 0.2 * Math.sin(t * 1.25 + 2), 'base.x': 0.5 * Math.sin(t * 1.6 + 1),
  }),
  // 거신: 기계라서 매끈하지 않다. 숨 대신 엔진 진동이 계단식으로 끊긴다.
  aqua_mech: (t) => {
    const step = Math.round(Math.sin(t * 1.8) * 2) / 2;
    return { 'torso.y': -0.5 * step, 'head.y': -0.4 * step, 'head.r': Math.round(Math.sin(t * 0.7) * 3) * 0.03, 'armL.r': 0.03 * step, 'armR.r': 0.03 * step };
  },
  // 마왕: 날개를 천천히 펄럭이며 살짝 떠 있다.
  gold_demon: (t) => {
    const f = Math.sin(t * 1.7);
    return { 'wingL.r': 0.1 * f, 'wingR.r': 0.1 * f, 'wingL.y': -0.5 * f, 'wingR.y': -0.5 * f, 'torso.y': -0.6 * Math.sin(t * 1.7 - 0.8), 'head.y': -0.4 * Math.sin(t * 1.7 - 1.2), 'sword.r': 0.03 * Math.sin(t * 1.1), 'head.r': 0.02 * Math.sin(t * 0.6) };
  },
};

// ── 덧그리기(눈빛·불꽃·핵) ──
export const DRAW2 = {
  dark_knight(ctx, v) {
    const [ex, ey] = this.atSrc('head', 29.5, 11.5), k = this.phase === 2 ? 1 : 0.6;
    D.glow(ctx, v, ex, ey, 2.5 + k * 1.5, '#fd0629', 0.22 * k + Math.sin(this.t * 5) * 0.05);
    // 망토에서 그림자 조각이 피어올라 흩어진다(시간으로 정해지는 입자라 상태가 필요 없다)
    for (let i = 0; i < 6; i++) {
      const life = (this.t * 0.6 + i / 6) % 1, sx = 44 + (i % 3) * 3;
      const [x, y] = this.atSrc('cape', sx, 18 + (i % 2) * 8);
      D.rect(ctx, v, x + life * 10 + Math.sin(this.t * 3 + i) * 1.5, y - life * 14, 1.5 - life, 1.5 - life, i % 2 ? '#37294c' : '#4f3e6a', (1 - life) * 0.8);
    }
    if (this.phase === 2) D.glow(ctx, v, this.x, this.y - 18, 30, '#4f3e6a', 0.18 + Math.sin(this.t * 2) * 0.05);
  },
  fire_demon(ctx, v) {
    const n = this.phase === 2 ? 10 : 6;
    for (let i = 0; i < n; i++) {
      const life = (this.t * 1.4 + i / n) % 1, bx = 14 + ((i * 7) % 17);
      const [x, y] = this.atSrc('head', bx, 6 + (i % 3) * 3);
      const c = life < 0.3 ? '#fefd83' : life < 0.6 ? '#fe9f30' : '#d23226';
      D.rect(ctx, v, x + noise1(this.t * 3, i) * 2, y - life * 12, 1.4 - life * 0.8, 1.4 - life * 0.8, c, 1 - life);
    }
    const [hx, hy] = this.atSrc('torso', 22, 22);
    D.glow(ctx, v, hx, hy, 16, '#fd550d', 0.1 + (this.phase === 2 ? 0.08 : 0) + Math.sin(this.t * 3) * 0.03);
  },
  abyss_spawn(ctx, v) {
    // 눈들이 따로 깜빡인다. 공포 시선을 고정한 동안은 큰 눈이 빛난다.
    const eyes = [[17, 11], [28, 11], [34, 13], [14, 14], [22, 7]];
    eyes.forEach(([sx, sy], i) => {
      const [x, y] = this.atSrc('head', sx, sy);
      const blink = Math.sin(this.t * (0.9 + i * 0.37) + i * 2) > 0.96;
      if (blink) D.rect(ctx, v, x - 1.5, y - 0.5, 3, 1, '#32074c');
      else D.glow(ctx, v, x, y, 3.5, '#fca9fd', 0.3 + (this.phase === 2 ? 0.25 : 0));
    });
    if (this.gaze) {
      const [x, y] = this.atSrc('head', 28, 11), g = this.gaze, u = g.u;
      if (!u.dead) {
        const a = 0.45 + Math.sin(this.t * 20) * 0.2;
        D.line(ctx, v, x, y, u.x, u.y - 8, '#eb58ce', 0.5, a); D.glow(ctx, v, u.x, u.y - 8, 8, '#eb58ce', a * 0.6);
        D.ellipse(ctx, v, u.x, u.y - 8, 6 - g.k * 4, 3 - g.k * 2, '#fca9fd', a, 0.6);
      }
      D.glow(ctx, v, x, y, 7, '#fff2fc', 0.7);
    }
  },
  aqua_mech(ctx, v) {
    const [ex, ey] = this.atSrc('head', 22.5, 4.5);
    const hot = this.coreT > 0;
    D.glow(ctx, v, ex, ey, hot ? 4 : 7, hot ? '#ff5a3a' : '#17e6f4', 0.5 + Math.sin(this.t * 6) * 0.15);
    if (hot) {
      const [cx, cy] = this.atSrc('torso', 22, 17);
      D.glow(ctx, v, cx, cy, 16, '#ff7a2a', 0.5 + Math.sin(this.t * 14) * 0.15); D.disc(ctx, v, cx, cy, 2.5, '#ffe48a');
    }
    if (this.charge) { const k = this.charge.k; const [hx, hy] = this.hand('armL'); D.glow(ctx, v, hx, hy, 4 + k * 12, '#92f6fa', 0.4 + k * 0.5); D.disc(ctx, v, hx, hy, 0.5 + k * 2.2, '#f4fefd'); }
    if (this.heldUnit) {
      const u = this.heldUnit, [sx, sy] = this.hand('armL');
      D.line(ctx, v, sx, sy, u.x, u.y - 6, '#024b6b', 2.2); D.line(ctx, v, sx, sy, u.x, u.y - 6, '#28ced9', 0.8);
      D.rect(ctx, v, u.x - 3, u.y - 9, 6, 2, '#1283a8'); D.rect(ctx, v, u.x - 3, u.y - 4, 6, 2, '#1283a8');
      const h = this.held, k = clamp(h.dmg / h.need);
      D.rect(ctx, v, u.x - 8, u.y - 22, 16, 2, '#1a0c14'); D.rect(ctx, v, u.x - 8, u.y - 22, 16 * k, 2, '#ffe14a');
    }
  },
  gold_demon(ctx, v) {
    const [cx, cy] = this.atSrc('torso', 27, 22), open = this.coreT > 0;
    D.glow(ctx, v, cx, cy, open ? 20 : 9, '#ffe27a', open ? 0.5 + Math.sin(this.t * 10) * 0.12 : 0.2 + Math.sin(this.t * 2) * 0.06);
    if (open) {
      D.disc(ctx, v, cx, cy, 3 + Math.sin(this.t * 12) * 0.8, '#fffbe0');
      for (let i = 0; i < 8; i++) { const a = this.t * 0.8 + (i * TAU) / 8; D.line(ctx, v, cx + Math.cos(a) * 6, cy + Math.sin(a) * 6, cx + Math.cos(a) * 16, cy + Math.sin(a) * 16, '#ffe27a', 0.6, 0.5); }
      // 해 심장 게이지: 이 안에 경직시키지 못하면 태양 폭발
      const k = clamp(this.coreT / this.coreMax);
      D.rect(ctx, v, this.x - 14, this.y - this.top - 10, 28, 2, '#2e1a06'); D.rect(ctx, v, this.x - 14, this.y - this.top - 10, 28 * k, 2, '#ffe27a');
    }
    const [sx, sy] = this.atSrc('sword', 4, 34);
    D.glow(ctx, v, sx, sy, 5, '#f0c960', 0.3 + Math.sin(this.t * 4) * 0.1);
  },
};

// ── 상시 효과(2페이즈 바닥 연소처럼 패턴과 따로 흐르는 것) ──
export const PASSIVE2 = {
  fire_demon(dt, B) {
    if (this.phase !== 2) return;
    this.burnT = (this.burnT ?? 2) - dt;
    if (this.burnT > 0) return;
    this.burnT = Math.max(1.6, 3.2 - B.time / 80);
    const x = R.range(50, this.frontX - 10), y = R.range(118, 166), r = R.range(10, 15);
    B.warn(this, { shape: 'circle', x, y, r, dur: 0.9, faint: true, onFire: () => {
      sfx('fire'); B.fx.puff(x, y, 5, { color: '#c2361a', hi: '#ffae3a', rise: 16 });
      B.hazard({ shape: 'circle', x, y, r, dur: 7, color: '#ff7a2a', fire: true, tick: (u, d) => u.takeDot(this.atk * 0.28 * d * this.atkMult, '#ff9a50') });
    } });
  },
};

// ══════════════ 암흑 기사 ══════════════
function knDash(B) {
  const t = taunter(B), y = clamp(t ? t.y : densest(B, 30), 118, 166), far = 150;
  const zone = { shape: 'rect', x0: this.frontX - far, x1: this.frontX, y0: y - 11, y1: y + 11 };
  const dy = y - this.y;
  return [
    // 칼을 등 뒤로 감아 올리고 낮게 웅크린다
    [0, { 'armL.r': 1.4, 'armL.y': -1.5, 'sword.r': 1.1, 'torso.r': 0.16, 'head.r': 0.08, 'cape.r': 0.3, sy: 0.92, sx: 1.05, oy: -1 }, 40, 10, function () { B.warn(this, { ...zone, dur: 1.1 }); sfx('warn'); sfx('metal'); }],
    [0.85, { 'armL.r': 1.55, 'armL.y': -2, 'sword.r': 1.2, 'torso.r': 0.2, 'head.r': 0.1, 'cape.r': 0.35, sy: 0.9, sx: 1.06, oy: -1.2 }, 60, 12],
    // 순식간에 전장을 가로지르며 벤다
    [1.1, { 'armL.r': -0.7, 'armL.y': 1, 'sword.r': -0.5, 'torso.r': -0.38, 'head.r': -0.12, 'cape.r': -0.6, 'cape.x': 4, ox: -far, oy: -dy, sx: 1.12, sy: 0.92, lean: 0.25 }, 900, 42, function () {
      sfx('slash'); sfx('heavy'); B.shake(3); B.freeze(0.06);
      B.zoneHit(zone, this.atk * 1.4, { knock: 1.6 });
      const x0 = this.x, y0 = this.y, bs = this;
      B.effect({ dur: 0.5, draw(ctx, v, tt) {
        const k = tt / 0.5;
        for (let i = 0; i < 5; i++) ghost(bs, ctx, v, x0 - (far * i) / 5, y0 + (dy * i) / 5, (1 - k) * (0.15 + i * 0.08), [55, 30, 90]);
        D.line(ctx, v, zone.x0, y - 8, zone.x1, y - 8, '#e2b8ff', 2.5 * (1 - k), 1 - k); D.line(ctx, v, zone.x0, y - 8, zone.x1, y - 8, '#ffffff', 1, 1 - k);
      } });
      for (let x = zone.x0; x < zone.x1; x += 10) B.fx.sparks(x, y - 6, 2, { ramp: RAMP.dark, dir: Math.PI, spread: 0.6, min: 30, max: 80, fy: y });
    }],
    [1.45, { 'armL.r': -0.6, 'sword.r': -0.45, 'torso.r': -0.25, 'head.r': -0.05, 'cape.r': -0.3, ox: -far, oy: -dy, sx: 1.03, sy: 0.98, lean: 0.08 }, 90, 14],
    // 천천히 뒷걸음질로 제자리로
    [1.8, { 'armL.r': 0.2, 'sword.r': 0.1, 'torso.r': 0.06, 'cape.r': 0.25, ox: 0, oy: 0 }, 22, 9],
    [2.8, {}, 40, 10],
  ];
}
function knClones(B) {
  const tg = spots(B, 3).map(([x, y]) => ({ x, y, gx: Math.min(x + 16, this.frontX - 4) }));
  const bs = this;
  return [
    // 칼끝을 땅에 긋자 그림자가 갈라져 나온다
    [0, { 'armL.r': 0.9, 'sword.r': -0.6, 'torso.r': 0.08, 'cape.r': 0.5, 'head.r': 0.06, sy: 1.02 }, 50, 10, function () {
      sfx('summon'); sfx('warn');
      tg.forEach((p) => {
        B.warn(this, { shape: 'circle', x: p.x, y: p.y, r: 15, dur: 1.3 });
        B.effect({ dur: 1.8, draw(ctx, v, tt) { const a = Math.min(1, tt / 0.3) * (1 - clamp((tt - 1.5) / 0.3)); ghost(bs, ctx, v, p.gx, p.y, a * 0.85, [30, 16, 48], 0.92); } });
        B.fx.puff(p.gx, p.y, 6, { color: '#100818', hi: '#4a2470', rise: 8 });
      });
    }],
    [0.6, { 'armL.r': 1.6, 'armL.y': -2, 'sword.r': 1.0, 'torso.r': 0.15, 'cape.r': 0.4, 'head.r': 0.1, sy: 1.05, sx: 0.97 }, 45, 11],
    // 본체와 분신이 한꺼번에 내려벤다
    [1.3, { 'armL.r': -0.4, 'armL.y': 1.5, 'sword.r': -0.6, 'torso.r': -0.3, 'head.r': -0.12, 'cape.r': -0.3, sy: 0.92, sx: 1.06, ox: -3 }, 820, 36, function () {
      sfx('slash'); B.shake(2.2);
      tg.forEach((p) => {
        B.zoneHit({ shape: 'circle', x: p.x, y: p.y, r: 15 }, this.atk * 0.95, { knock: 1 });
        B.fx.arc(p.x + 4, p.y - 8, 13, -0.4, 2.2, '#c8a8ff', 0.2, 2.4); B.fx.sparks(p.x, p.y - 4, 8, { ramp: RAMP.dark, fy: p.y });
      });
    }],
    [1.6, { 'armL.r': -0.3, 'sword.r': -0.5, 'torso.r': -0.2, sy: 0.96, ox: -2 }, 80, 13],
    [2.1, {}, 38, 10],
  ];
}
function knPillars(B) {
  const pts = spots(B, 5, 0.6);
  return [
    // 대검을 양손으로 거꾸로 쥐고 들어 올린다
    [0, { 'armL.r': 1.2, 'armL.y': -3, 'sword.r': -1.6, 'armR.r': 1.0, 'torso.r': 0.05, 'torso.y': -1, 'head.r': 0.1, 'head.y': -1, sy: 1.07, sx: 0.96 }, 36, 10, function () { sfx('roar'); }],
    // 땅에 꽂는다
    [0.75, { 'armL.r': 0.3, 'armL.y': 2, 'sword.r': -1.9, 'armR.r': 0.3, 'torso.r': -0.18, 'torso.y': 1.5, 'head.r': -0.06, 'head.y': 1, sy: 0.9, sx: 1.07, oy: -1 }, 800, 34, function () {
      sfx('metal'); sfx('heavy'); B.shake(2.5); land(this, 0.7);
      const [sx, sy] = this.atSrc('sword', 6, 36); B.fx.debris(sx, this.y, 8, { ramp: RAMP.stone }); B.fx.ring(sx, this.y, 20, '#a65ae0', 0.4, 2);
      pts.forEach(([x, y], i) => B.warn(this, { shape: 'circle', x, y, r: 10, dur: 0.8 + i * 0.13, onFire: (z) => {
        sfx('zap'); B.shake(1);
        B.zoneHit(z, this.atk * 0.9, { necro: true, knock: 0.5 });
        B.effect({ dur: 0.7, draw(ctx, v, tt) { const k = tt / 0.7, h = 150 * Math.min(1, tt / 0.06), a = 1 - k * k; column(ctx, v, x, y, 9 * (1 - k * 0.6), h, '#e2b8ff', '#4a2470', a); D.ellipse(ctx, v, x, y, 10, 4, '#1c0c2c', a * 0.8); } });
        B.fx.sparks(x, y - 4, 6, { ramp: RAMP.dark, dir: -Math.PI / 2, spread: 0.6, min: 40, max: 120, fy: y });
      } }));
    }],
    [1.6, { 'armL.r': 0.3, 'sword.r': -1.8, 'torso.r': -0.12, 'torso.y': 1, sy: 0.95 }, 60, 12],
    [2.3, {}, 36, 10],
  ];
}
function knStorm(B) {
  const z = { shape: 'circle', x: this.frontX - 14, y: this.y, r: 46 }, bs = this;
  return [
    [0, { 'armL.r': 0.9, 'sword.r': 0.6, 'torso.r': 0.3, 'head.r': 0.12, 'cape.r': 0.5, sx: 0.94, sy: 1.04 }, 40, 10, function () { sfx('warn'); B.warn(this, { ...z, dur: 1.0 }); }],
    [1.0, null, 0, 0, function () {
      sfx('roar');
      // 칼날 고리가 회오리처럼 돈다. 몸은 좌우로 휘청이며 칼을 휘두른다
      B.effect({ dur: 1.7, update(e, dt) {
        if (!bs.keys) { e.t = e.dur; return; }
        e.h = (e.h || 0) + dt; if (e.h >= 0.28) { e.h = 0; B.zoneHit(z, bs.atk * 0.42, { knock: 0.6 }); sfx('slash'); B.shake(0.8); }
        const s = Math.sin(e.t * 18); bs.ch['armL.r'].t = s * 1.1; bs.ch['sword.r'].t = s * 0.8; bs.ch['torso.r'].t = -s * 0.2; bs.ch['cape.r'].t = s * 0.6;
      }, draw(ctx, v, tt) {
        const a = Math.min(1, tt / 0.15) * (1 - clamp((tt - 1.5) / 0.2));
        for (let i = 0; i < 8; i++) {
          const ang = tt * 9 + (i * TAU) / 8, rr = z.r * (0.55 + 0.4 * Math.sin(tt * 3 + i)), x = z.x + Math.cos(ang) * rr, y = z.y - 8 + Math.sin(ang) * rr * 0.35;
          D.line(ctx, v, x, y, x - Math.sin(ang) * 6, y + Math.cos(ang) * 2, '#e2b8ff', 1.4, a); D.glow(ctx, v, x, y, 4, '#a65ae0', a * 0.4);
        }
        D.ellipse(ctx, v, z.x, z.y, z.r, z.r * 0.5, '#4a2470', a * 0.25);
      } });
    }],
    [2.7, { 'armL.r': -0.5, 'sword.r': -0.6, 'torso.r': -0.3, sy: 0.92, sx: 1.06, ox: -3 }, 600, 26, function () { B.zoneHit(z, this.atk * 0.8, { knock: 1.8 }); B.shake(3); sfx('heavy'); B.fx.ring(z.x, z.y, z.r, '#e2b8ff', 0.4, 2.5); }],
    [3.2, {}, 36, 10],
  ];
}

// ══════════════ 화염 마신 ══════════════
function fdCombo(B) {
  const t = taunter(B), y = clamp(t ? t.y : densest(B, this.x - 70), this.y - 22, this.y + 14), x = this.frontX - 14;
  const z = { shape: 'circle', x, y, r: 17 }, zb = { shape: 'circle', x: x - 4, y, r: 24 };
  const punch = (side, at) => {
    const o = side === 'armL' ? 'armR' : 'armL';
    return [
      [at, { [`${side}.r`]: 1.1, [`${side}.y`]: -2, [`${o}.r`]: -0.2, 'torso.r': 0.14, 'head.r': 0.08, sx: 0.96, sy: 1.03 }, 220, 14],
      [at + 0.28, { [`${side}.r`]: 0.2, [`${side}.x`]: -4, [`${side}.y`]: 2, [`${o}.r`]: 0.3, 'torso.r': -0.24, 'head.r': -0.1, sx: 1.06, sy: 0.95, ox: -4 }, 780, 32, function () {
        B.zoneHit(z, this.atk * 0.55, { knock: 0.8 }); sfx('fire'); sfx('hit'); B.shake(1.4);
        B.fx.puff(x, y - 6, 4, { color: '#c2361a', hi: '#fe9f30', rise: 14 }); B.fx.sparks(x, y - 6, 7, { ramp: RAMP.fire, fy: y });
      }],
    ];
  };
  return [
    [0, { 'torso.r': 0.08, sy: 1.03 }, 60, 10, function () { B.warn(this, { ...z, dur: 0.55 }); sfx('warn'); }],
    ...punch('armL', 0.27), ...punch('armR', 0.82),
    // 마무리: 두 주먹을 머리 위로 모아 내리찍는다
    [1.4, { 'armL.r': 2.0, 'armR.r': 2.0, 'armL.y': -3, 'armR.y': -3, 'torso.r': 0.12, 'torso.y': -1, 'head.y': -1.5, sy: 1.09, sx: 0.95 }, 70, 12, function () { B.warn(this, { ...zb, dur: 0.55 }); }],
    [1.95, { 'armL.r': 0.3, 'armR.r': 0.3, 'armL.y': 3, 'armR.y': 3, 'torso.r': -0.3, 'torso.y': 1.5, 'head.r': -0.12, sy: 0.88, sx: 1.1, ox: -4, oy: -1 }, 850, 36, function () {
      B.zoneHit(zb, this.atk * 0.95, { knock: 1.6 }); sfx('boom'); B.shake(3.2); B.freeze(0.07); land(this, 0.8);
      B.fx.ring(zb.x, y, 28, '#fe9f30', 0.4, 2.5); B.fx.debris(zb.x, y, 12, { ramp: RAMP.lava }); B.fx.light(zb.x, y - 4, 30, '#fd550d', 0.8);
      B.hazard({ shape: 'circle', x: zb.x, y, r: 14, dur: 3, color: '#ff7a2a', fire: true, tick: (u, d) => u.takeDot(this.atk * 0.25 * d * this.atkMult, '#ff9a50') });
    }],
    [2.25, { 'armL.r': 0.35, 'armR.r': 0.35, 'torso.r': -0.18, sy: 0.95, ox: -2 }, 70, 12],
    [2.6, {}, 38, 10],
  ];
}
function fdRing(B) {
  // 전장 전체가 타오른다. 불길이 닿지 않는 고리 두 곳만 안전하다.
  const safe = [{ x: R.range(this.frontX - 60, this.frontX - 20), y: R.range(122, 162), r: 24 }, { x: R.range(60, 120), y: R.range(122, 162), r: 24 }];
  const inSafe = (x, y) => safe.some((s) => { const dx = (x - s.x) / s.r, dy = (y - s.y) / (s.r * 0.5); return dx * dx + dy * dy <= 1; });
  return [
    [0, { 'armL.r': 1.3, 'armR.r': 1.3, 'armL.y': -2, 'armR.y': -2, 'torso.y': -1, 'head.y': -2, 'head.r': 0.05, sy: 1.08, sx: 0.96 }, 32, 9, function () {
      sfx('roar'); sfx('warn');
      B.warn(this, { shape: 'rect', x0: 20, x1: this.frontX, y0: 112, y1: 170, dur: 1.7, faint: true });
      B.effect({ dur: 2.2, layer: 'back', draw(ctx, v, tt) { const a = Math.min(1, tt / 0.3) * (1 - clamp((tt - 1.9) / 0.3)); for (const s of safe) { D.ellipse(ctx, v, s.x, s.y, s.r, s.r * 0.5, '#9ad6ff', a * 0.25); D.ellipse(ctx, v, s.x, s.y, s.r, s.r * 0.5, '#e6f8ff', a * (0.6 + Math.sin(tt * 10) * 0.2), 1); } } });
    }],
    [1.7, { 'armL.r': 0.1, 'armR.r': 0.1, 'armL.y': 2, 'armR.y': 2, 'torso.y': 1.5, 'head.y': 1, sy: 0.88, sx: 1.1, oy: -1 }, 760, 30, function () {
      sfx('fire'); sfx('boom'); B.shake(3.5); B.flashScreen('#ff7a2a', 0.15, 0.35); land(this, 0.8);
      const dmg = this.atk * 1.0 * this.atkMult;
      for (const u of alive(B)) if (!inSafe(u.x, u.y)) u.takeHit(dmg, { knock: 0.8 });
      for (let i = 0; i < 40; i++) { const x = R.range(25, this.frontX), y = R.range(114, 168); if (!inSafe(x, y)) B.fx.puff(x, y, 1, { color: '#c2361a', hi: '#fe9f30', rise: 30, size: 3, alpha: 0.8 }); }
    }],
    [2.2, { 'armL.r': 0.2, 'armR.r': 0.2, 'torso.y': 1, sy: 0.94 }, 60, 12],
    [2.6, {}, 38, 10],
  ];
}
function fdMeteor(B) {
  const pts = spots(B, 4, 0.5);
  return [
    // 하늘을 향해 한 팔을 쳐들고 해 조각을 부른다
    [0, { 'armL.r': 2.4, 'armL.y': -3, 'armR.r': 0.3, 'torso.r': 0.1, 'head.r': 0.15, 'head.y': -1.5, sy: 1.07 }, 40, 10, function () { sfx('roar'); }],
    [0.5, null, 0, 0, function () {
      pts.forEach(([x, y], i) => {
        const d = 1.3 + i * 0.22;
        B.warn(this, { shape: 'circle', x, y, r: 14, dur: d });
        B.after(d - 0.4, () => B.lob({ x: x + 70, y: -20, tx: x, ty: y, t: 0.4, h: 0, trail: { c: '#fe9f30', w: 2, a: 0.7, len: 8 },
          draw: (ctx, v, p) => { D.disc(ctx, v, p.x, p.y, 4, '#730e1f'); D.disc(ctx, v, p.x - 0.8, p.y - 0.8, 2.8, '#fd550d'); D.disc(ctx, v, p.x - 1, p.y - 1, 1.2, '#fefd83'); D.glow(ctx, v, p.x, p.y, 12, '#fd550d', 0.6); },
          onLand: () => {
            B.zoneHit({ shape: 'circle', x, y, r: 14 }, this.atk * 1.1, { necro: true, knock: 1.2 });
            sfx('boom'); B.shake(2.4); B.fx.debris(x, y, 12, { ramp: RAMP.lava, max: 110 }); B.fx.ring(x, y, 20, '#fe9f30', 0.4, 2); B.fx.light(x, y, 28, '#fd550d', 0.8);
            B.hazard({ shape: 'circle', x, y, r: 11, dur: 3.5, color: '#ff7a2a', fire: true, tick: (u, dd) => u.takeDot(this.atk * 0.25 * dd * this.atkMult, '#ff9a50') });
          } }));
      });
    }],
    [1.1, { 'armL.r': 2.2, 'armL.y': -2.5, 'torso.r': 0.05, 'head.r': 0.1, sy: 1.04 }, 30, 8],
    [2.6, {}, 38, 10],
  ];
}
function fdEruption(B) {
  const z = { shape: 'circle', x: this.frontX - 10, y: this.y, r: 52 };
  return [
    // 몸을 웅크려 불을 안으로 끌어모은다
    [0, { 'armL.r': -0.4, 'armR.r': -0.4, 'torso.y': 2, 'head.y': 2.5, 'head.r': 0.15, sy: 0.86, sx: 1.1 }, 30, 8, function () { sfx('warn'); B.warn(this, { ...z, dur: 1.4 }); B.fx.light(this.x, this.y - 20, 40, '#fd550d', 0.8, 1.4); }],
    [1.4, { 'armL.r': 1.8, 'armR.r': 1.8, 'armL.y': -2, 'armR.y': -2, 'torso.y': -2, 'head.y': -3, 'head.r': -0.05, sy: 1.14, sx: 0.92 }, 700, 14, function () {
      sfx('boom'); sfx('fire'); B.shake(4); B.freeze(0.08); B.flashScreen('#fefd83', 0.1, 0.5);
      B.zoneHit(z, this.atk * 1.2, { knock: 2.2 });
      for (let i = 0; i < 3; i++) B.after(i * 0.08, () => B.fx.ring(z.x, z.y, 30 + i * 18, i % 2 ? '#fefd83' : '#fd550d', 0.45, 2.5));
      B.fx.sparks(this.x, this.y - 22, 30, { ramp: RAMP.fire, min: 60, max: 160 });
    }],
    [2.0, {}, 40, 10],
  ];
}

// ══════════════ 심연의 눈알 괴수 ══════════════
const BEAMS = [
  { c: '#8fdcff', hi: '#eafcff', ramp: 'ice', eye: [17, 11], hit(B, z) { B.zoneHit(z, this.atk * 0.65, { freeze: 1.2, knock: 0.3 }); sfx('ice'); } },
  { c: '#7ee04a', hi: '#e8ffa0', ramp: 'poison', eye: [34, 13], hit(B, z) { B.zoneHit(z, this.atk * 0.5, { knock: 0.3 }); sfx('goo'); B.hazard({ ...z, dur: 3.5, color: '#3fa04e', tick: (u, d) => u.takeDot(this.atk * 0.3 * d * this.atkMult, '#7ee04a') }); } },
  { c: '#a65ae0', hi: '#fca9fd', ramp: 'dark', eye: [28, 11], hit(B, z) { B.zoneHit(z, this.atk * 0.6, { knock: 0.3 }); sfx('zap'); for (const u of alive(B)) if (B.inZone(z, u.x, u.y)) terrify(B, u, 1.6); } },
];
function abBeams(B) {
  const n = this.phase === 2 ? 5 : 3;
  const lanes = Array.from({ length: n }, (_, i) => (i === 0 ? densest(B) : R.range(118, 166)));
  const order = Array.from({ length: n }, (_, i) => BEAMS[i % 3]);
  return [
    // 몸을 뒤로 젖히며 눈들이 하나씩 뜬다
    [0, { 'torso.r': 0.14, 'head.r': 0.18, 'head.y': -1.5, 'armL.r': 0.5, 'armR.r': 0.5, sy: 1.06, sx: 0.96 }, 40, 9, function () {
      lanes.forEach((y, i) => B.warn(this, { shape: 'rect', x0: 20, x1: this.frontX, y0: y - 7, y1: y + 7, dur: 0.95 + i * 0.32 }));
    }],
    [0.95, null, 0, 0, function () {
      lanes.forEach((y, i) => B.after(i * 0.32, () => {
        const bm = order[i], z = { shape: 'rect', x0: 20, x1: this.frontX, y0: y - 7, y1: y + 7 }, bs = this;
        this.ch['head.r'].kick(-1.2); this.ch.ox.kick(6);
        bm.hit.call(this, B, z); B.shake(1.2);
        B.effect({ dur: 0.35, draw(ctx, v, tt) {
          const [ex, ey] = bs.atSrc('head', ...bm.eye), k = tt / 0.35, w = 3.5 * (1 - k);
          D.line(ctx, v, ex, ey, z.x0, y - 6, bm.c, w + 1.5, 1 - k); D.line(ctx, v, ex, ey, z.x0, y - 6, bm.hi, w * 0.5, 1 - k);
          D.glow(ctx, v, ex, ey, 8, bm.c, 1 - k); D.glow(ctx, v, z.x0 + 30, y - 6, 18, bm.c, 0.4 * (1 - k));
        } });
        for (let x = 30; x < this.frontX; x += 14) B.fx.sparks(x, y - 5, 1, { ramp: RAMP[bm.ramp], min: 10, max: 40, fy: y });
      }));
    }],
    [0.95 + n * 0.32 + 0.1, { 'torso.r': -0.06, 'head.r': -0.05, sy: 0.98 }, 60, 10],
    [1.4 + n * 0.32, {}, 38, 10],
  ];
}
function abTentacles(B) {
  const pts = spots(B, 5);
  return [
    // 촉수를 땅속으로 박아 넣는다
    [0, { 'armL.r': -0.9, 'armR.r': -0.9, 'armL.y': 3, 'armR.y': 3, 'torso.y': 1.5, 'head.y': 1, sy: 0.92, sx: 1.06 }, 50, 9, function () {
      sfx('dig');
      pts.forEach(([x, y], i) => B.warn(this, { shape: 'circle', x, y, r: 9, dur: 0.9 + i * 0.1, onFire: (z) => {
        B.zoneHit(z, this.atk * 0.85, { knock: 0.5 }); sfx('goo'); B.shake(0.9);
        B.fx.debris(x, y, 6, { ramp: RAMP.earth });
        B.effect({ dur: 0.8, draw(ctx, v, tt) {
          const k = tt / 0.8, h = 26 * Math.sin(Math.min(1, tt / 0.12) * Math.PI / 2) * (1 - clamp((k - 0.6) / 0.4));
          const pts2 = []; for (let j = 0; j <= 8; j++) { const q = j / 8; pts2.push([x + Math.sin(q * 3 + tt * 8) * 2.5 * q, y - h * q]); }
          D.poly(ctx, v, pts2, '#32074c', 4.4); D.poly(ctx, v, pts2, '#8133aa', 2.8); D.poly(ctx, v, pts2.slice(2), '#cb69e6', 0.8);
          if (h > 4) D.disc(ctx, v, pts2[8][0], pts2[8][1], 1, '#fca9fd');
        } });
      } }));
    }],
    [0.4, { 'armL.r': -1.1, 'armR.r': -1.1, 'armL.y': 4, 'armR.y': 4, 'torso.y': 2, sy: 0.9, sx: 1.08 }, 30, 6],
    [1.7, { 'armL.r': 0.6, 'armR.r': 0.6, 'torso.y': -1, sy: 1.05 }, 300, 12],
    [2.1, {}, 38, 10],
  ];
}
function abGaze(B) {
  const us = alive(B);
  const back = us.sort((a, b) => a.x - b.x)[0];
  if (!back) return abTentacles.call(this, B);
  const g = { u: back, k: 0 };
  return [
    // 큰 눈이 천천히 한 놈을 고른다
    [0, { 'head.r': -0.1, 'head.x': -1.5, 'torso.r': -0.08, 'armL.r': 0.3, 'armR.r': 0.3, sy: 1.03 }, 30, 9, function () { this.gaze = g; sfx('warn'); }],
    [0.1, null, 0, 0, function () { B.effect({ dur: 1.7, update(e) { g.k = clamp(e.t / 1.7); } }); }],
    [1.8, { 'head.r': -0.25, 'head.x': -3, 'torso.r': -0.2, 'armL.r': 0.9, 'armR.r': 0.9, sy: 0.94, sx: 1.06, ox: -2 }, 600, 20, function () {
      this.gaze = null;
      const u = g.u; if (u.dead) return;
      sfx('roar'); B.flashScreen('#32074c', 0.18, 0.4);
      u.takeHit(this.atk * 1.2 * this.atkMult, { knock: 1 }); terrify(B, u, 2.6, '#eb58ce');
      for (const o of alive(B)) if (o !== u && Math.hypot(o.x - u.x, (o.y - u.y) * 1.6) < 22) terrify(B, o, 1.2, '#eb58ce');
      B.fx.ring(u.x, u.y, 22, '#eb58ce', 0.5, 2);
    }],
    [2.3, {}, 38, 10],
  ];
}
function abMaw(B) {
  const z = { shape: 'circle', x: this.frontX - 12, y: this.y, r: 30 }, bs = this;
  return [
    // 아래쪽 입이 벌어지며 해안의 물을 빨아들인다
    [0, { 'torso.r': 0.1, 'head.y': -2, 'armL.r': 1.2, 'armR.r': 1.2, 'base.y': 1.5, sy: 1.1, sx: 0.94 }, 36, 9, function () {
      sfx('splash'); B.warn(this, { ...z, dur: 2.0 });
      B.effect({ dur: 1.9, update(e, dt) { for (const u of alive(B)) { if (u.x < bs.frontX - 6) u.x += Math.min(30, (bs.frontX - 8 - u.x)) * dt * 0.9; } if (Math.random() < dt * 30) { const x = R.range(30, bs.frontX - 20), y = R.range(116, 166); B.lob({ x, y, tx: z.x, ty: z.y - 6, t: 0.5, h: 0, draw: (ctx, v, p) => D.rect(ctx, v, p.x, p.y, 2, 1, '#cb69e6', 0.7) }); } },
        draw(ctx, v, tt) { for (let i = 0; i < 3; i++) { const k = ((tt * 1.2 + i / 3) % 1); D.ellipse(ctx, v, z.x, z.y, z.r * 2.4 * (1 - k), z.r * 1.2 * (1 - k), '#8133aa', k * 0.6, 1); } } });
    }],
    [2.0, { 'torso.r': -0.3, 'head.y': 2, 'armL.r': -0.3, 'armR.r': -0.3, 'base.y': -1, sy: 0.86, sx: 1.12, ox: -4 }, 850, 32, function () {
      B.zoneHit(z, this.atk * 1.3, { knock: 2.4 }); sfx('heavy'); sfx('goo'); B.shake(3.4); B.freeze(0.08);
      B.fx.ring(z.x, z.y, 34, '#eb58ce', 0.45, 2.5); B.fx.sparks(z.x, z.y - 8, 16, { ramp: RAMP.crystal, fy: z.y });
    }],
    [2.4, { 'torso.r': -0.15, sy: 0.95, ox: -2 }, 70, 12],
    [2.8, {}, 38, 10],
  ];
}

// ══════════════ 청색 강철 거신 ══════════════
function amGrab(B) {
  const us = alive(B).filter((u) => !u.held && u.taunt <= 0 && u.x > this.frontX - 90);
  if (!us.length) return amMissiles.call(this, B);
  const u = us.sort((a, b) => b.atk - a.atk)[0];
  return [
    [0, { 'armL.r': 1.0, 'armL.y': -1, 'torso.r': 0.12, 'head.r': 0.05, sx: 0.97 }, 60, 13, function () { sfx('metal'); B.warn(this, { shape: 'circle', x: u.x, y: u.y, r: 8, dur: 0.7 }); }],
    // 집게를 사슬째 발사해 낚아챈다
    [0.7, { 'armL.r': 1.65, 'armL.x': -6, 'torso.r': -0.3, 'head.r': -0.1, sx: 1.05, ox: -4 }, 700, 30, function () {
      if (u.dead) return;
      sfx('metal'); this.holdSfx = 'metal'; this.heldUnit = u; this.held = { t: 0, x0: u.x, y0: u.y, dmg: 0, need: this.maxHp * 0.04 };
      u.cancelAct(); u.flash(); B.fx.number(u.x, u.y - 16, '붙잡힘!', { color: '#92f6fa' }); B.fx.sparks(u.x, u.y - 6, 6, { ramp: RAMP.metal, fy: u.y });
    }],
    [1.0, { 'armL.r': 0.6, 'armL.x': 1, 'torso.r': 0.08, sx: 0.98, sy: 1.02 }, 10, 6],
    [3.3, {}, 40, 10],
  ];
}
function amMissiles(B) {
  const pts = spots(B, this.phase === 2 ? 9 : 6, 0.6);
  return [
    // 어깨 장갑이 열리고 발사관이 드러난다
    [0, { 'armL.r': 0.45, 'armR.r': 0.45, 'armL.y': -1, 'armR.y': -1, 'torso.r': 0.1, 'head.r': 0.06, sy: 0.96, sx: 1.03 }, 120, 16, function () { sfx('metal'); sfx('warn'); }],
    [0.45, null, 0, 0, function () {
      pts.forEach(([x, y], i) => {
        const dl = i * 0.12;
        B.warn(this, { shape: 'circle', x, y, r: 10, dur: 1.1 + dl });
        B.after(dl, () => {
          const side = i % 2 ? 36 : 9, [sx, sy] = this.atSrc(i % 2 ? 'armR' : 'armL', side, 2);
          sfx('shoot'); this.ch.sy.kick(-0.3); this.ch.oy.kick(-2);
          B.fx.puff(sx, sy, 2, { color: '#5e5464', hi: '#c4b4a8', rise: 6 });
          B.lob({ x: sx, y: sy, tx: x, ty: y, t: 1.1, h: 80, trail: { c: '#c4b4a8', w: 1, a: 0.45, len: 10 },
            draw: (ctx, v, p) => { D.rect(ctx, v, p.x - 1, p.y - 1, 2.4, 2, '#b4c0cc'); D.rect(ctx, v, p.x - 0.5, p.y - 0.5, 1, 1, '#c8283a'); D.glow(ctx, v, p.x, p.y + 1, 3, '#ffae3a', 0.6); },
            onLand: () => { B.zoneHit({ shape: 'circle', x, y, r: 10 }, this.atk * 0.55, { necro: true, knock: 0.7 }); sfx('boom'); B.shake(1); B.fx.puff(x, y, 4, { color: '#423a48', hi: '#ffae3a', speed: 18 }); B.fx.sparks(x, y - 2, 6, { ramp: RAMP.fire, fy: y }); B.fx.light(x, y, 14, '#ffae3a', 0.6); } });
        });
      });
    }],
    [0.45 + pts.length * 0.12, { 'armL.r': 0.4, 'armR.r': 0.4, 'torso.r': 0.06, sy: 0.98 }, 80, 14],
    [1.9 + pts.length * 0.12, {}, 50, 12],
  ];
}
function amVent(B) {
  const z = { shape: 'circle', x: this.frontX - 6, y: this.y, r: 32 }, bs = this;
  return [
    // 경고음과 함께 냉각판이 열린다
    [0, { 'armL.r': 0.7, 'armR.r': 0.7, 'torso.y': -1, 'head.y': -1, sy: 1.04 }, 140, 16, function () { sfx('warn'); B.warn(this, { ...z, dur: 0.8 }); }],
    [0.8, { 'armL.r': 0.9, 'armR.r': 0.9, 'torso.y': -1.5, 'head.r': 0.1, sy: 1.06, sx: 0.97 }, 600, 18, function () {
      sfx('fire'); B.shake(1.5); B.zoneHit(z, this.atk * 0.6, { knock: 1.4 });
      this.coreT = 3.4; B.fx.number(this.x, this.y - 44, '과열 냉각!', { color: '#ffae3a', big: true });
      B.effect({ dur: 3.4, update(e, dt) { if (Math.random() < dt * 25) { const [x, y] = bs.atSrc(R.chance(0.5) ? 'armL' : 'armR', R.chance(0.5) ? 9 : 36, 4); B.fx.puff(x, y, 1, { color: '#7e7484', hi: '#eef4f8', rise: 26, size: 3, alpha: 0.6 }); } } });
    }],
    // 김을 뿜는 동안 축 늘어진다(큰 빈틈)
    [1.2, { 'armL.r': -0.15, 'armR.r': -0.15, 'torso.r': 0.1, 'torso.y': 1.5, 'head.r': 0.2, 'head.y': 1.5, sy: 0.94, sx: 1.03 }, 40, 10],
    [4.2, {}, 60, 12],
  ];
}
function amRail(B) {
  const y = R.chance(0.4) ? B.necro.y : densest(B);
  const zone = { shape: 'rect', x0: 0, x1: this.frontX, y0: y - 8, y1: y + 8 }, ch = { k: 0 }, bs = this;
  return [
    // 왼팔을 포신처럼 겨눠 충전한다
    [0, { 'armL.r': 1.45, 'armL.y': -2, 'torso.r': -0.08, 'head.r': -0.05, sx: 1.02, oy: 0 }, 60, 13, function () {
      sfx('warn'); this.charge = ch; B.warn(this, { ...zone, dur: 2.2 });
      B.effect({ dur: 2.2, update(e, dt) { ch.k = clamp(e.t / 2.2); if (Math.random() < dt * 30 * ch.k) { const [hx, hy] = bs.hand('armL'); const a = R.range(0, TAU); B.lob({ x: hx + Math.cos(a) * 14, y: hy + Math.sin(a) * 9, tx: hx, ty: hy, t: 0.25, h: 0, draw: (ctx, v, p) => D.rect(ctx, v, p.x, p.y, 1, 1, '#92f6fa') }); } } });
    }],
    [2.2, { 'armL.r': 1.3, 'armL.x': 3, 'torso.r': 0.12, 'head.r': 0.05, sx: 0.96, ox: 6 }, 900, 28, function () {
      this.charge = null;
      sfx('thunder'); sfx('boom'); B.shake(4.5); B.freeze(0.1); B.flashScreen('#e6f8ff', 0.12, 0.6);
      B.zoneHit(zone, this.atk * 2.0, { necro: true, knock: 2.5 });
      const [hx, hy] = this.hand('armL');
      B.effect({ dur: 0.6, draw(ctx, v, tt) { const k = tt / 0.6, w = 7 * (1 - k); D.line(ctx, v, hx, hy, -10, y - 6, '#1283a8', w + 3, 1 - k); D.line(ctx, v, hx, hy, -10, y - 6, '#92f6fa', w, 1 - k); D.line(ctx, v, hx, hy, -10, y - 6, '#f4fefd', w * 0.35, 1 - k); } });
      for (let x = 10; x < this.frontX; x += 12) B.fx.sparks(x, y - 5, 2, { ramp: RAMP.shock, min: 20, max: 60, fy: y });
    }],
    [2.6, { 'armL.r': 0.9, 'torso.r': 0.06, ox: 3 }, 60, 12],
    [3.1, {}, 40, 10],
  ];
}

// ══════════════ 황금 마왕: 앞선 재앙들의 기술을 황금으로 ══════════════
function gdSlash(B) {
  // 암흑 기사의 돌진 베기 → 황금 초승달 세 줄
  const lanes = [densest(B), R.range(118, 140), R.range(146, 166)];
  return [
    [0, { 'armL.r': 1.5, 'armL.y': -2, 'sword.r': 1.2, 'torso.r': 0.2, 'wingL.r': 0.4, 'wingR.r': 0.4, 'head.r': 0.1, sy: 0.93, sx: 1.04 }, 40, 10, function () {
      sfx('warn'); sfx('metal'); lanes.forEach((y, i) => B.warn(this, { shape: 'rect', x0: 20, x1: this.frontX, y0: y - 8, y1: y + 8, dur: 1.0 + i * 0.25 }));
    }],
    [1.0, { 'armL.r': -0.3, 'armL.y': 1, 'sword.r': -0.25, 'torso.r': -0.35, 'wingL.r': -0.3, 'wingR.r': -0.3, 'head.r': -0.1, sx: 1.08, sy: 0.94, ox: -4 }, 850, 34, function () {
      lanes.forEach((y, i) => B.after(i * 0.25, () => {
        const z = { shape: 'rect', x0: 20, x1: this.frontX, y0: y - 8, y1: y + 8 };
        B.zoneHit(z, this.atk * 1.0, { knock: 1.2 }); sfx('slash'); B.shake(1.8);
        B.effect({ dur: 0.6, draw(ctx, v, tt) { const k = tt / 0.6, x = lerp(z.x1, z.x0 - 20, Math.min(1, k * 2)); D.arcPx(ctx, v, x, y - 6, 10, -1.2, 1.2, '#f0c960', 2.4, 1 - k); D.arcPx(ctx, v, x, y - 6, 9, -1, 1, '#fffbe0', 1, 1 - k); D.glow(ctx, v, x, y - 6, 12, '#e6b02d', 0.5 * (1 - k)); } });
        if (this.phase === 2) B.hazard({ ...z, y0: y - 3, y1: y + 3, dur: 3, color: '#e6b02d', fire: true, tick: (u, d) => u.takeDot(this.atk * 0.2 * d * this.atkMult, '#ffe27a') });
      }));
    }],
    [1.8, { 'armL.r': -0.15, 'sword.r': -0.1, 'torso.r': -0.12, ox: -2 }, 70, 12],
    [2.3, {}, 38, 10],
  ];
}
function gdSuns(B) {
  // 화염 마신의 운석 + 얼음 골렘의 고드름 → 하늘에서 해 조각이 쏟아진다
  const pts = spots(B, 6, 0.7);
  return [
    [0, { 'wingL.r': 0.9, 'wingR.r': 0.9, 'wingL.y': -2, 'wingR.y': -2, 'armR.r': 1.6, 'torso.y': -1.5, 'head.y': -2, 'head.r': 0.1, sy: 1.08, oy: 3 }, 36, 10, function () { sfx('roar'); }],
    [0.6, null, 0, 0, function () {
      pts.forEach(([x, y], i) => {
        const d = 1.0 + i * 0.16;
        B.warn(this, { shape: 'circle', x, y, r: 12, dur: d, onFire: (z) => {
          B.zoneHit(z, this.atk * 0.95, { necro: true, knock: 1 }); sfx('boom'); B.shake(1.6);
          B.fx.ring(x, y, 16, '#ffe27a', 0.4, 2); B.fx.sparks(x, y - 3, 10, { ramp: RAMP.gold, fy: y }); B.fx.light(x, y, 22, '#ffe27a', 0.9);
        } });
        B.after(d - 0.22, () => B.effect({ dur: 0.22, draw(ctx, v, tt) { const k = tt / 0.22; column(ctx, v, x, y, 5, 180 * k, '#fffbe0', '#e6b02d', 0.9); } }));
      });
    }],
    [1.2, { 'wingL.r': 0.7, 'wingR.r': 0.7, 'armR.r': 1.4, 'torso.y': -1, 'head.y': -1.5, sy: 1.05, oy: 2 }, 30, 8],
    [2.6, {}, 38, 10],
  ];
}
function gdGlare(B) {
  // 심연의 시선 → 황금 눈빛이 전장을 쓸고 지나간다
  const y0 = R.chance(0.5) ? 116 : 166, y1 = 282 - y0, bs = this;
  return [
    [0, { 'head.r': y0 < 140 ? 0.15 : -0.15, 'torso.r': 0.08, 'wingL.r': 0.5, 'wingR.r': 0.5, sy: 1.04 }, 40, 10, function () { sfx('warn'); B.warn(this, { shape: 'rect', x0: 20, x1: this.frontX, y0: 112, y1: 170, dur: 1.2, faint: true }); }],
    [1.2, null, 0, 0, function () {
      sfx('zap');
      const hitT = new Set();
      B.effect({ dur: 1.3, update(e) {
        const k = clamp(e.t / 1.1), y = lerp(y0, y1, k); bs.ch['head.r'].t = lerp(y0 < 140 ? 0.15 : -0.15, y0 < 140 ? -0.15 : 0.15, k);
        for (const u of alive(B)) if (!hitT.has(u) && Math.abs(u.y - y) < 6) { hitT.add(u); u.takeHit(bs.atk * 0.9 * bs.atkMult, { knock: 0.6 }); B.fx.sparks(u.x, u.y - 6, 6, { ramp: RAMP.gold, fy: u.y }); }
      }, draw(ctx, v, tt) {
        const k = clamp(tt / 1.1), y = lerp(y0, y1, k), [ex, ey] = bs.atSrc('head', 27, 13), a = 1 - clamp((tt - 1.1) / 0.2);
        D.line(ctx, v, ex, ey, 20, y - 6, '#b4800f', 4, a * 0.6); D.line(ctx, v, ex, ey, 20, y - 6, '#fffbe0', 1.4, a);
        D.rect(ctx, v, 20, y - 7, bs.frontX - 20, 2, '#ffe27a', a * 0.35); D.glow(ctx, v, ex, ey, 9, '#ffe27a', a);
      } });
    }],
    [2.7, {}, 38, 10],
  ];
}
function gdQuake(B) {
  // 바위 골렘의 지진 + 점액의 폭발 고리 → 날개로 땅을 내리쳐 황금 파문
  return [
    [0, { 'wingL.r': 1.2, 'wingR.r': 1.2, 'wingL.y': -3, 'wingR.y': -3, 'torso.y': -2, 'head.y': -2, sy: 1.1, oy: 8 }, 30, 9, function () { sfx('roar'); B.warn(this, { shape: 'rect', x0: 30, x1: this.frontX, y0: 112, y1: 170, dur: 1.3, faint: true }); }],
    [1.3, { 'wingL.r': -0.5, 'wingR.r': -0.5, 'wingL.y': 2, 'wingR.y': 2, 'torso.y': 2, 'head.y': 2, sy: 0.85, sx: 1.12, oy: -1 }, 850, 34, function () {
      sfx('boom'); B.shake(4.5); B.freeze(0.1); land(this, 1.2);
      B.zoneHit({ shape: 'rect', x0: 30, x1: this.frontX, y0: 112, y1: 170 }, this.atk * 0.5, { knock: 2.2 });
      for (let i = 0; i < 4; i++) B.after(i * 0.12, () => { B.fx.ring(this.frontX, this.y, 40 + i * 32, i % 2 ? '#fffbe0' : '#e6b02d', 0.5, 2.5); if (i === 3) B.zoneHit({ shape: 'circle', x: this.frontX - 60, y: this.y, r: 60 }, this.atk * 0.4, { knock: 1 }); });
      for (let i = 0; i < 10; i++) B.fx.debris(R.range(40, 220), R.range(120, 168), 2, { ramp: RAMP.gold });
    }],
    [1.8, { 'wingL.r': -0.2, 'wingR.r': -0.2, 'torso.y': 1, sy: 0.94 }, 60, 12],
    [2.3, {}, 38, 10],
  ];
}
function gdHeart(B) {
  // 해의 심장 개방: 받는 피해 +50%, 경직 두 배. 시간 안에 경직시키지 못하면 태양 폭발.
  const dur = 5.5;
  return [
    [0, { 'wingL.r': 1.4, 'wingR.r': 1.4, 'wingL.y': -2, 'wingR.y': -2, 'armL.r': 0.9, 'armR.r': 0.9, 'torso.r': 0.08, 'torso.y': -1.5, 'head.r': 0.2, 'head.y': -2, sx: 1.06, sy: 1.04 }, 40, 9, function () {
      sfx('bigreveal'); this.coreT = this.coreMax = dur; this.stgMul = 2;
      B.fx.number(this.x, this.y - 50, '해의 심장 개방!', { color: '#ffe27a', big: true }); B.flashScreen('#fffbe0', 0.12, 0.4);
    }],
    [dur - 1.0, { 'wingL.r': 1.6, 'wingR.r': 1.6, 'armL.r': 1.2, 'armR.r': 1.2, 'torso.y': -2.5, 'head.y': -3, sy: 1.1, sx: 0.95 }, 30, 7, function () { sfx('warn'); B.warn(this, { shape: 'rect', x0: 0, x1: this.frontX, y0: 112, y1: 170, dur: 1.0 }); }],
    [dur, { 'wingL.r': -0.3, 'wingR.r': -0.3, 'armL.r': -0.2, 'armR.r': -0.2, 'torso.y': 2, 'head.y': 1, sy: 0.88, sx: 1.1 }, 800, 26, function () {
      this.stgMul = 1;
      sfx('boom'); sfx('thunder'); B.shake(5); B.freeze(0.12); B.flashScreen('#fffbe0', 0.25, 0.85);
      B.fx.number(this.x, this.y - 50, '태양 폭발', { color: '#ffe27a', big: true });
      B.zoneHit({ shape: 'rect', x0: 0, x1: this.frontX, y0: 112, y1: 170 }, this.atk * 1.5, { knock: 2.5, necro: true });
      for (let i = 0; i < 4; i++) B.after(i * 0.1, () => B.fx.ring(this.x, this.y - 20, 40 + i * 40, '#ffe27a', 0.5, 3));
    }],
    [dur + 0.6, {}, 36, 10],
  ];
}

export const PATTERNS2 = {
  dark_knight: [{ name: 'dash', w: 2.6, fn: knDash }, { name: 'clones', w: 2, fn: knClones }, { name: 'pillars', w: 2, fn: knPillars }, { name: 'storm', w: 1.6, phase: 2, fn: knStorm }],
  fire_demon: [{ name: 'combo', w: 3, fn: fdCombo }, { name: 'ring', w: 1.4, fn: fdRing }, { name: 'meteor', w: 2, fn: fdMeteor }, { name: 'erupt', w: 1.5, phase: 2, fn: fdEruption }],
  abyss_spawn: [{ name: 'beams', w: 2.5, fn: abBeams }, { name: 'tent', w: 2.2, fn: abTentacles }, { name: 'gaze', w: 1.5, fn: abGaze }, { name: 'maw', w: 1.5, phase: 2, fn: abMaw }],
  aqua_mech: [{ name: 'grab', w: 1.6, fn: amGrab }, { name: 'missile', w: 2.6, fn: amMissiles }, { name: 'vent', w: 1.2, fn: amVent }, { name: 'rail', w: 1.8, phase: 2, fn: amRail }],
  gold_demon: [{ name: 'slash', w: 2.4, fn: gdSlash }, { name: 'suns', w: 2, fn: gdSuns }, { name: 'glare', w: 1.8, fn: gdGlare }, { name: 'quake', w: 1.6, fn: gdQuake }, { name: 'heart', w: 1.3, phase: 2, fn: gdHeart }],
};

export const PHASE2_2 = {
  dark_knight(B) {
    return [[0, { 'armL.r': 1.8, 'armL.y': -3, 'sword.r': 1.6, 'torso.y': -1, 'head.r': 0.15, 'head.y': -1.5, 'cape.r': 0.8, sy: 1.08 }, 40, 9, function () { sfx('roar'); B.shake(2); }],
      [0.9, { 'armL.r': 0.2, 'sword.r': -1.8, 'torso.y': 1, sy: 0.92 }, 700, 28, function () { sfx('metal'); B.fx.number(this.x, this.y - 50, '칠흑의 맹세', { color: '#e2b8ff', big: true }); B.fx.ring(this.x, this.y, 46, '#a65ae0', 0.6, 2.5); B.fx.puff(this.x, this.y - 10, 14, { color: '#100818', hi: '#4a2470', speed: 30 }); }],
      [1.6, {}, 38, 10]];
  },
  fire_demon(B) {
    return [[0, { 'armL.r': 1.9, 'armR.r': 1.9, 'head.y': -3, 'torso.y': -1.5, sy: 1.12 }, 40, 8, function () { sfx('roar'); sfx('fire'); B.shake(2.5); }],
      [0.9, null, 0, 0, function () { B.fx.number(this.x, this.y - 48, '제단 점화', { color: '#fe9f30', big: true }); B.fx.sparks(this.x, this.y - 25, 30, { ramp: RAMP.fire }); B.flashScreen('#fd550d', 0.15, 0.3); }],
      [1.5, {}, 38, 10]];
  },
  abyss_spawn(B) {
    return [[0, { sx: 1.15, sy: 0.88, 'armL.r': 1.2, 'armR.r': 1.2, 'head.y': -2 }, 30, 7, function () { sfx('roar'); }],
      [0.8, { sx: 0.92, sy: 1.12 }, 400, 10, function () { B.fx.number(this.x, this.y - 46, '모든 눈이 뜬다', { color: '#fca9fd', big: true }); B.flashScreen('#32074c', 0.2, 0.4); }],
      [1.4, {}, 38, 10]];
  },
  aqua_mech(B) {
    return [[0, { 'armL.r': 0.9, 'armR.r': 0.9, 'head.r': 0.2, sy: 0.95 }, 120, 16, function () { sfx('warn'); sfx('metal'); }],
      [0.6, { 'armL.r': 1.2, 'armR.r': 1.2, 'head.r': -0.1, sy: 1.06 }, 300, 18, function () { B.fx.number(this.x, this.y - 44, '전투 출력 최대', { color: '#92f6fa', big: true }); B.fx.sparks(this.x, this.y - 20, 20, { ramp: RAMP.shock }); this.defense += 0.06; }],
      [1.3, {}, 40, 10]];
  },
  gold_demon(B) {
    return [[0, { 'wingL.r': 1.6, 'wingR.r': 1.6, 'wingL.y': -3, 'wingR.y': -3, 'head.y': -2, sy: 1.1, oy: 8 }, 30, 8, function () { sfx('roar'); B.shake(2.5); }],
      [1.0, null, 0, 0, function () { B.fx.number(this.x, this.y - 52, '황금 강림', { color: '#ffe27a', big: true }); B.flashScreen('#fffbe0', 0.2, 0.5); for (let i = 0; i < 3; i++) B.after(i * 0.1, () => B.fx.ring(this.x, this.y - 20, 30 + i * 20, '#ffe27a', 0.5, 2)); }],
      [1.6, {}, 38, 10]];
  },
};

export const PAT2 = { knDash, knClones, knPillars, knStorm, fdCombo, fdRing, fdMeteor, fdEruption, abBeams, abTentacles, abGaze, abMaw, amGrab, amMissiles, amVent, amRail, gdSlash, gdSuns, gdGlare, gdQuake, gdHeart };

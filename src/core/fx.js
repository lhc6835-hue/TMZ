// 이펙트 층. pixelfx 가이드(두 층: 색 + 가산 빛, 램프 단계, 빠른 분출·느린 표류, 흰 히어로 프레임)를 따른다.
// 입자 위치는 연속값으로 흐르지만, 그릴 때는 전부 월드 1px 격자에 맞춘 픽셀(draw.js)로 찍는다.
import { Rng, TAU, clamp, lerp } from './math.js';
import { RAMP, toCss, at } from './color.js';
import * as D from './draw.js';

const css = (c) => (typeof c === 'string' ? c : toCss(c));
const G = 420; // 월드 px/s²

export class Fx {
  constructor(seed = 7) { this.r = new Rng(seed); this.ps = []; this.lights = []; this.texts = []; this.shapes = []; }

  // 속도만큼 늘어나는 불꽃. 떨어져 바닥(fy)에 튕긴다.
  sparks(x, y, n, o = {}) {
    const r = this.r, ramp = o.ramp || RAMP.fire;
    for (let i = 0; i < n; i++) {
      const a = (o.dir ?? 0) + r.range(-1, 1) * (o.spread ?? Math.PI);
      const sp = r.range(o.min ?? 40, o.max ?? 130);
      this.ps.push({ k: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (o.up ?? 30), fy: o.fy ?? y + 6, life: r.range(0.22, o.life ?? 0.5), t: 0, ramp, drag: 3.2 });
    }
  }
  // 반투명 먼지·연기 뭉치: 부풀며 옅어지고, 위쪽이 밝다
  puff(x, y, n, o = {}) {
    const r = this.r;
    for (let i = 0; i < n; i++) {
      const a = r.range(0, TAU), sp = r.range(4, o.speed ?? 22);
      this.ps.push({ k: 'puff', x: x + r.range(-2, 2), y: y + r.range(-1, 1), vx: Math.cos(a) * sp * 1.4, vy: Math.sin(a) * sp * 0.4 - (o.rise ?? 6), r0: r.range(1.2, o.size ?? 3), life: r.range(0.45, o.life ?? 0.9), t: 0, c: o.color || '#8a7a78', hi: o.hi || '#c4b4a8', a: o.alpha ?? 0.55, drag: 4 });
    }
  }
  // 굴러서 멈추는 파편
  debris(x, y, n, o = {}) {
    const r = this.r, ramp = o.ramp || RAMP.earth;
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + r.range(-1.2, 1.2), sp = r.range(30, o.max ?? 90);
      this.ps.push({ k: 'chunk', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, fy: (o.fy ?? y) + r.range(-3, 4), s: r.int(1, 2), life: r.range(0.7, 1.3), t: 0, c: ramp[r.int(1, ramp.length - 2)], bounce: 0 });
    }
  }
  light(x, y, rad, color, k = 0.8, life = 0.25) { this.lights.push({ x, y, rad, c: css(color), k, life, t: 0 }); }
  // 바닥에 납작한 고리로 퍼지는 충격파
  ring(x, y, r1, color, life = 0.35, w = 1.5) { this.shapes.push({ k: 'ring', x, y, r1, c: css(color), life, t: 0, w }); }
  // 무기 궤적(호). 빠르게 그려지고 끝에서부터 사라진다.
  arc(x, y, rad, a0, a1, color, life = 0.18, w = 2.5) { this.shapes.push({ k: 'arc', x, y, rad, a0, a1, c: css(color), life, t: 0, w }); }
  flashStar(x, y, size, color = '#fff', life = 0.12) { this.shapes.push({ k: 'star', x, y, size, c: css(color), life, t: 0 }); }
  number(x, y, val, o = {}) {
    this.texts.push({ x: x + this.r.range(-3, 3), y, vy: -46, txt: String(val), t: 0, life: o.life ?? 0.8, c: o.color || '#fff', big: !!o.big });
  }

  update(dt) {
    for (const p of this.ps) {
      p.t += dt;
      const dr = Math.exp(-p.drag * dt || 0);
      if (p.k === 'spark') {
        p.vx *= Math.exp(-1.2 * dt); p.vy += G * dt; p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.y > p.fy) { p.y = p.fy; p.vy *= -0.35; p.vx *= 0.6; }
      } else if (p.k === 'puff') {
        p.vx *= dr; p.vy *= dr; p.x += p.vx * dt; p.y += p.vy * dt;
      } else if (p.k === 'chunk') {
        p.vy += G * dt; p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.y > p.fy) { p.y = p.fy; if (p.bounce++ < 2) { p.vy *= -0.38; p.vx *= 0.55; } else { p.vy = 0; p.vx *= 0.8; } }
      }
    }
    this.ps = this.ps.filter((p) => p.t < p.life);
    for (const l of this.lights) l.t += dt;
    this.lights = this.lights.filter((l) => l.t < l.life);
    for (const s of this.shapes) s.t += dt;
    this.shapes = this.shapes.filter((s) => s.t < s.life);
    for (const t of this.texts) { t.t += dt; t.vy += 120 * dt; t.y += t.vy * dt; }
    this.texts = this.texts.filter((t) => t.t < t.life);
  }

  // 모두 월드 1px 격자에 맞춘 픽셀로 그린다(draw.js). 색은 램프 단계로만 바뀐다.
  draw(ctx, v) {
    // 반투명 볼륨(연기·먼지): 진짜 반투명 픽셀 원, 위쪽 밝은 단계
    for (const p of this.ps) if (p.k === 'puff') {
      const u = p.t / p.life, rr = p.r0 + u * 3, a = p.a * (1 - u) ** 1.5;
      D.disc(ctx, v, p.x, p.y, rr, p.c, a);
      D.disc(ctx, v, p.x - rr * 0.15, p.y - rr * 0.35, rr * 0.6, p.hi, a);
    }
    for (const p of this.ps) if (p.k === 'chunk') {
      const u = p.t / p.life;
      if (u > 0.8 && ((p.t * 30) | 0) % 2) continue; // 사라질 땐 깜빡이며
      D.rect(ctx, v, p.x - p.s / 2, p.y - p.s, p.s, p.s, p.c);
    }
    // 빛 층(가산, 계단식)
    for (const l of this.lights) { const u = l.t / l.life; D.glow(ctx, v, l.x, l.y, l.rad, l.c, l.k * (1 - u) ** 2); }
    // 불꽃: 속도 방향으로 늘어난 1px 선, 램프 색이 밝음→어두움으로 단계 이동
    for (const p of this.ps) if (p.k === 'spark') {
      const u = p.t / p.life, c = at(p.ramp, 1 - u * 0.85), n = Math.hypot(p.vx, p.vy) || 1;
      const len = clamp(n * 0.022, 0, 4);
      D.line(ctx, v, p.x, p.y, p.x - (p.vx / n) * len, p.y - (p.vy / n) * len, c, 1);
    }
    for (const s of this.shapes) {
      const u = s.t / s.life;
      if (s.k === 'ring') {
        const rr = lerp(2, s.r1, 1 - (1 - u) ** 3), w = u < 0.5 ? Math.max(1, Math.round(s.w)) : 1;
        if (u > 0.75 && ((s.t * 30) | 0) % 2) continue;
        D.ellipse(ctx, v, s.x, s.y, rr, Math.max(1, rr * 0.3), s.c, 1, w);
      } else if (s.k === 'arc') {
        const head = clamp(u * 2.2), tail = clamp((u - 0.25) * 1.6);
        const a0 = lerp(s.a0, s.a1, tail), a1 = lerp(s.a0, s.a1, head);
        if (a1 !== a0) {
          D.arcPx(ctx, v, s.x, s.y, s.rad, Math.min(a0, a1), Math.max(a0, a1), s.c, Math.max(1, Math.round(s.w * (1 - u * 0.5))));
          D.arcPx(ctx, v, s.x, s.y, s.rad - 0.5, Math.min(a0, a1), Math.max(a0, a1), '#ffffff', 1);
        }
      } else if (s.k === 'star') {
        // 십자 반짝임: 1px 팔이 줄어들고 가운데는 흰 칸
        const z = Math.round(s.size * (1 - u));
        if (z > 0) { D.line(ctx, v, s.x - z, s.y, s.x + z, s.y, s.c, 1); D.line(ctx, v, s.x, s.y - z, s.x, s.y + z, s.c, 1); if (z > 2) D.rect(ctx, v, s.x - 1, s.y - 1, 2, 2, '#ffffff'); }
      }
    }
    for (const t of this.texts) {
      const u = t.t / t.life, pop = t.t < 0.07 ? 2 : 1;
      D.text(ctx, v, t.txt, t.x, t.y, t.c, { big: t.big, scale: pop, a: u > 0.75 ? ((t.t * 30) | 0) % 2 ? 0 : 1 : 1 });
    }
  }
}

// 부드러운 이펙트 층. pixelfx 가이드(선과 빛, 반투명 볼륨, 빠른 분출·느린 표류, 흰 히어로 프레임)를 따르되
// 위치는 연속값으로 움직여 끊김 없이 흐른다. 입자 한 알은 월드 1px 크기의 선명한 사각형.
import { Rng, TAU, clamp, lerp } from './math.js';
import { RAMP, toCss, at } from './color.js';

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

  draw(ctx, v) {
    const S = v.S, X = (x) => (x - v.cx) * S, Y = (y) => (y - v.cy) * S;
    // 반투명 볼륨
    for (const p of this.ps) if (p.k === 'puff') {
      const u = p.t / p.life, rr = (p.r0 + u * 3) * S;
      ctx.globalAlpha = p.a * (1 - u) ** 1.5;
      ctx.fillStyle = p.c; ctx.beginPath(); ctx.arc(X(p.x), Y(p.y), rr, 0, TAU); ctx.fill();
      ctx.fillStyle = p.hi; ctx.beginPath(); ctx.arc(X(p.x), Y(p.y) - rr * 0.35, rr * 0.6, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (const p of this.ps) if (p.k === 'chunk') {
      const u = p.t / p.life; ctx.globalAlpha = u > 0.75 ? (1 - u) / 0.25 : 1;
      ctx.fillStyle = css(p.c); ctx.fillRect(X(p.x) - p.s * S / 2, Y(p.y) - p.s * S, p.s * S, p.s * S);
    }
    ctx.globalAlpha = 1;
    // 빛 층(가산)
    ctx.globalCompositeOperation = 'lighter';
    for (const l of this.lights) {
      const u = l.t / l.life, k = l.k * (1 - u) ** 2;
      const g = ctx.createRadialGradient(X(l.x), Y(l.y), 0, X(l.x), Y(l.y), l.rad * S);
      g.addColorStop(0, l.c); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = k; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(X(l.x), Y(l.y), l.rad * S, 0, TAU); ctx.fill();
    }
    for (const p of this.ps) if (p.k === 'spark') {
      const u = p.t / p.life, c = at(p.ramp, 1 - u * 0.8);
      const len = clamp(Math.hypot(p.vx, p.vy) * 0.025, 0.6, 4);
      const n = Math.hypot(p.vx, p.vy) || 1;
      ctx.globalAlpha = 1 - u * u; ctx.strokeStyle = toCss(c); ctx.lineWidth = S * 0.9; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(X(p.x), Y(p.y)); ctx.lineTo(X(p.x - (p.vx / n) * len), Y(p.y - (p.vy / n) * len)); ctx.stroke();
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    for (const s of this.shapes) {
      const u = s.t / s.life;
      if (s.k === 'ring') {
        const rr = lerp(2, s.r1, 1 - (1 - u) ** 3);
        ctx.globalAlpha = 1 - u; ctx.strokeStyle = s.c; ctx.lineWidth = s.w * S * (1 - u * 0.6);
        ctx.beginPath(); ctx.ellipse(X(s.x), Y(s.y), rr * S, rr * 0.3 * S, 0, 0, TAU); ctx.stroke();
      } else if (s.k === 'arc') {
        // 앞쪽 끝은 빠르게 뻗고, 꼬리는 뒤따라 사라진다
        const head = clamp(u * 2.2), tail = clamp((u - 0.25) * 1.6);
        const a0 = lerp(s.a0, s.a1, tail), a1 = lerp(s.a0, s.a1, head);
        if (a1 !== a0) {
          ctx.globalAlpha = 1; ctx.strokeStyle = s.c; ctx.lineWidth = s.w * S * (1 - u * 0.5); ctx.lineCap = 'round';
          ctx.beginPath(); ctx.arc(X(s.x), Y(s.y), s.rad * S, Math.min(a0, a1), Math.max(a0, a1)); ctx.stroke();
          ctx.strokeStyle = '#fff'; ctx.lineWidth = S * 0.8;
          ctx.beginPath(); ctx.arc(X(s.x), Y(s.y), s.rad * S, Math.min(a0, a1), Math.max(a0, a1)); ctx.stroke();
        }
      } else if (s.k === 'star') {
        const z = s.size * (1 - u) * S;
        ctx.globalAlpha = 1; ctx.fillStyle = s.c;
        ctx.beginPath(); ctx.moveTo(X(s.x) - z, Y(s.y)); ctx.lineTo(X(s.x), Y(s.y) - z * 0.25); ctx.lineTo(X(s.x) + z, Y(s.y)); ctx.lineTo(X(s.x), Y(s.y) + z * 0.25); ctx.fill();
        ctx.beginPath(); ctx.moveTo(X(s.x), Y(s.y) - z); ctx.lineTo(X(s.x) + z * 0.25, Y(s.y)); ctx.lineTo(X(s.x), Y(s.y) + z); ctx.lineTo(X(s.x) - z * 0.25, Y(s.y)); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    for (const t of this.texts) {
      const u = t.t / t.life, pop = t.t < 0.08 ? 1 + (1 - t.t / 0.08) * 0.6 : 1;
      const size = (t.big ? 9 : 6) * S * 0.5 * pop;
      ctx.font = `${Math.round(size)}px Galmuri11, 'Courier New', monospace`;
      ctx.textAlign = 'center'; ctx.globalAlpha = u > 0.7 ? (1 - u) / 0.3 : 1;
      ctx.lineWidth = Math.max(2, S * 0.6); ctx.strokeStyle = '#1a0c14'; ctx.strokeText(t.txt, X(t.x), Y(t.y));
      ctx.fillStyle = t.c; ctx.fillText(t.txt, X(t.x), Y(t.y));
    }
    ctx.globalAlpha = 1;
  }
}

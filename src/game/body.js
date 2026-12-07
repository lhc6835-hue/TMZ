// 좀비 몸 리그. 픽셀은 선명하게(최근접), 움직임은 연속으로(소수점 위치·회전·크기, 60fps 보간).
// 모든 자세 채널이 감쇠 스프링이라 어떤 동작에서 어떤 동작으로 넘어가도 끊기지 않고 관성이 이어진다.
import { Spring, TAU, clamp } from '../core/math.js';
import * as D from '../core/draw.js';

const CH = { ox: 0, oy: 0, rot: 0, sx: 1, sy: 1, lean: 0 };

export class Body {
  constructor(sprite, x = 0, y = 0) {
    this.s = sprite; this.x = x; this.y = y; this.z = 0; this.facing = 1;
    this.ch = {};
    for (const k in CH) this.ch[k] = new Spring(CH[k], 200, 17);
    this.time = Math.random() * 10; // 개체마다 숨쉬기 위상이 달라야 군중이 살아 보인다
    this.walkPhase = 0; this.walkAmt = 0; this.lastX = x; this.lastY = y;
    this.flashT = 0; this.freezeT = 0; this.alpha = 1;
    this.keys = null; this.kt = 0; this.ki = 0;
    this.breath = 1; this.scale = 1;
  }
  // 목표 자세를 정한다. k가 클수록 빠르게, d가 작을수록 많이 출렁인다.
  pose(p, k = 200, d = 17) {
    for (const n in CH) {
      const sp = this.ch[n];
      sp.t = p[n] !== undefined ? p[n] : CH[n];
      sp.k = k; sp.d = d;
    }
  }
  kick(n, v) { this.ch[n].kick(v); }
  // 키 타임라인: [[시간, 자세, k, d, 콜백?], ...] 끝나면 쉬는 자세로 부드럽게 돌아간다.
  act(keys, onEnd) { this.keys = keys; this.kt = 0; this.ki = 0; this.onEnd = onEnd; }
  get busy() { return !!this.keys; }
  flash(t = 0.13) { this.flashT = Math.max(this.flashT, t); }
  stop(t) { this.freezeT = Math.max(this.freezeT, t); }

  update(dt) {
    this.flashT = Math.max(0, this.flashT - dt);
    if (this.freezeT > 0) { this.freezeT -= dt; return; } // 히트스톱: 몸 전체가 그 자리에 멈춘다
    this.time += dt;
    if (this.keys) {
      this.kt += dt;
      while (this.ki < this.keys.length && this.kt >= this.keys[this.ki][0]) {
        const [, p, k, d, fn] = this.keys[this.ki++];
        if (p) this.pose(p, k, d);
        if (fn) fn(this);
        if (this.freezeT > 0) break;
      }
      if (this.ki >= this.keys.length) {
        this.keys = null; this.pose({}, 150, 13);
        const f = this.onEnd; this.onEnd = null; if (f) f(this);
      }
    }
    for (const n in this.ch) this.ch[n].update(dt);
    // 걷기: 이동 거리로 위상을 진행해 발이 미끄러지지 않게
    const mv = Math.hypot(this.x - this.lastX, this.y - this.lastY);
    this.lastX = this.x; this.lastY = this.y;
    const speed = dt > 0 ? mv / dt : 0;
    this.walkAmt += (clamp(speed / 20) - this.walkAmt) * Math.min(1, dt * 10);
    this.walkPhase += mv / 17;
  }

  frameIndex() {
    const a = this.s.animations;
    if (this.flashT > 0.09 && a.hit) return a.hit.frames[0];
    if (this.walkAmt > 0.3) { const f = a.walk.frames; return f[Math.floor((this.walkPhase % 1) * f.length)]; }
    const f = a.idle.frames, ms = a.idle.ms, tot = ms.reduce((p, c) => p + c, 0) / 1000;
    let t = (this.time % tot) * 1000, i = 0;
    while (t > ms[i]) { t -= ms[i]; i++; }
    return f[Math.min(i, f.length - 1)];
  }

  draw(ctx, v) {
    const S = v.S, c = this.ch, w = this.walkAmt, ph = this.walkPhase * TAU;
    // 숨쉬기와 걷기 흔들림은 연속 함수로 얹는다
    const br = Math.sin(this.time * 2.6) * 0.025 * this.breath * (1 - w);
    const lift = Math.abs(Math.sin(ph)) * 1.3 * w;           // 보폭 중간에 몸이 떠오르고
    const foot = (1 - Math.abs(Math.sin(ph))) * w;            // 발 디딜 때 살짝 눌린다
    const sway = Math.sin(ph) * 0.06 * w;
    const sx = c.sx.v * (1 - br * 0.6 + foot * 0.04);
    const sy = c.sy.v * (1 + br - foot * 0.05);
    const rot = c.rot.v + sway + Math.sin(this.time * 1.3) * 0.015 * (1 - w);
    const lean = (c.lean.v + w * 0.1) * this.facing;
    let jx = 0, jy = 0;
    if (this.freezeT > 0) { jx = (Math.random() - 0.5) * 0.8; jy = (Math.random() - 0.5) * 0.5; }
    const px = (this.x + c.ox.v * this.facing + jx - v.cx) * S;
    const gy = (this.y - v.cy) * S;
    const py = (this.y - this.z - c.oy.v - lift + jy - v.cy) * S;
    // 그림자: 몸이 뜨면 작고 옅어진다
    const hgt = this.z + c.oy.v + lift;
    D.ellipse(ctx, v, this.x + c.ox.v * this.facing, this.y, this.s.frameWidth * 0.32 * this.scale * clamp(1 - hgt * 0.03, 0.5, 1) * c.sx.v, 1.4, '#2a1c24', 0.32 * this.alpha * clamp(1 - hgt * 0.05, 0.3, 1));
    const fr = this.s.frames[this.frameIndex()];
    ctx.save();
    ctx.translate(px, py); ctx.rotate(rot * this.facing); ctx.transform(1, 0, -lean, 1, 0, 0);
    ctx.scale(sx * this.facing * S * this.scale, sy * S * this.scale);
    ctx.globalAlpha = this.alpha;
    if (this.filter) ctx.filter = this.filter;
    ctx.drawImage(fr.img, -this.s.ax, -this.s.ay);
    if (this.filter) ctx.filter = 'none';
    if (this.flashT > 0) {
      // 처음 두 프레임은 완전히 하얗게, 그다음 빠르게 빠진다
      ctx.globalAlpha = this.alpha * (this.flashT > 0.09 ? 1 : this.flashT / 0.09);
      ctx.drawImage(fr.white, -this.s.ax, -this.s.ay);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }
}

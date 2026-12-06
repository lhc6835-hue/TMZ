// 뽑기 연출 "무덤 깨우기"(기획서 6.3). 전부 320×180 월드 픽셀 위에 손으로 그리듯 칠한다.
// 한 장면을 연기하는 방식: 묘지 → 촛불 징조 → (전설 이상) 벼락 → 흙 분출 → 실루엣 등장 → 이름표.
// 10회는 무덤 열 기가 낮은 등급부터 빠르게 깨어나고, 가장 높은 하나만 마지막에 풀 연출을 받는다.
import * as D from '../core/draw.js';
import { Fx } from '../core/fx.js';
import { RAMP } from '../core/color.js';
import { Rng, clamp, lerp, ease, TAU } from '../core/math.js';
import { GRADES, ROLES, ELEMENTS, ROSTER } from '../data/roster.js';
import { sfx } from '../core/audio.js';

export const CANDLE = { N: '#9ab89a', R: '#5aa0ff', E: '#b77cf0', L: '#f2c14e', M: '#ff3a4a' };
const RANK = (g) => 'NRELM'.indexOf(g);
const W = 320, H = 180;

// 좀비 그림의 검은 실루엣(등장 직전용). 프레임마다 한 번만 만든다.
const silCache = new WeakMap();
function silhouette(fr) {
  let c = silCache.get(fr); if (c) return c;
  c = document.createElement('canvas'); c.width = fr.img.width; c.height = fr.img.height;
  const g = c.getContext('2d'); g.drawImage(fr.img, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = '#0c0610'; g.fillRect(0, 0, c.width, c.height);
  silCache.set(fr, c); return c;
}
// 월드 좌표 (x, 발끝 y)에 좀비를 그린다. sx/sy는 늘어남·눌림, mode는 'sil' | 'white' | 'color'
function drawZombie(ctx, v, sp, x, y, o = {}) {
  const fr = sp.frames[o.frame || 0], S = v.S;
  const img = o.mode === 'sil' ? silhouette(fr) : o.mode === 'white' ? fr.white : fr.img;
  ctx.save(); ctx.globalAlpha = o.a ?? 1; ctx.imageSmoothingEnabled = false;
  ctx.translate(Math.round((x - v.cx) * S), Math.round((y - v.cy) * S));
  ctx.scale((o.sx ?? 1) * S * (o.flip ? -1 : 1), (o.sy ?? 1) * S);
  if (o.clipY != null) { ctx.beginPath(); ctx.rect(-sp.ax - 2, -sp.ay - 40, sp.frameWidth + 4, sp.ay + 40 + o.clipY); ctx.clip(); }
  ctx.drawImage(img, -sp.ax, -sp.ay);
  if (o.flash > 0) { ctx.globalAlpha = (o.a ?? 1) * o.flash; ctx.drawImage(fr.white, -sp.ax, -sp.ay); }
  ctx.restore();
}

// 밤 묘지 배경을 한 번 칠해 둔다(달, 언덕, 먼 비석, 죽은 나무). 매 프레임 비와 촛불만 더한다.
export function paintNight(seed, red, hz = 128) {
  const o = hz - 128; // 지평선을 올리면 언덕·나무·땅이 함께 올라간다
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  const v = { S: 1, cx: 0, cy: 0 }, r = new Rng(seed);
  const sky = red ? ['#12060a', '#240a12', '#3a1018', '#561a20'] : ['#07060f', '#0e0c1c', '#171428', '#231c36'];
  [0, 34, 66, 92].forEach((y0, i) => D.rect(g, v, 0, Math.round(y0 * hz / 128), W, H, sky[i]));
  // 별: 몇 개만, 일부는 두 칸짜리
  for (let i = 0; i < 46; i++) { const x = r.int(0, W - 1), y = r.int(0, 80 + o); D.rect(g, v, x, y, 1, 1, r.chance(0.2) ? '#fff6e0' : '#6a6488'); }
  // 달과 달무리
  const mc = red ? '#ff6a5a' : '#f4ecd0', mx = 236, my = 40;
  D.disc(g, v, mx, my, 22, red ? '#3a0c14' : '#1c1a30', 0.6);
  D.disc(g, v, mx, my, 15, red ? '#5a1418' : '#2a2840', 0.7);
  D.disc(g, v, mx, my, 11, mc);
  D.disc(g, v, mx + 3, my - 2, 3, red ? '#e04a44' : '#d8ceb0'); D.disc(g, v, mx - 4, my + 3, 2, red ? '#e04a44' : '#d8ceb0');
  // 먼 언덕 두 겹
  for (let x = 0; x < W; x++) {
    const h1 = 104 + o + Math.sin(x * 0.021 + seed) * 6 + Math.sin(x * 0.057) * 3;
    const h2 = 116 + o + Math.sin(x * 0.033 + 2) * 4;
    D.rect(g, v, x, Math.round(h1), 1, H, red ? '#1e0a10' : '#120f1e');
    D.rect(g, v, x, Math.round(h2), 1, H, red ? '#2a0e14' : '#1a1626');
  }
  // 먼 비석 실루엣
  for (let i = 0; i < 9; i++) { const x = r.int(4, W - 10), y = r.int(108 + o, 118 + o), w = r.int(3, 5), h = r.int(5, 9); D.rect(g, v, x, y - h, w, h, red ? '#3a121a' : '#262038'); D.rect(g, v, x, y - h - 1, w - 2, 1, red ? '#3a121a' : '#262038'); }
  // 죽은 나무
  const tx = 34; D.rect(g, v, tx, 72 + o, 3, 52, '#0a0810');
  [[tx + 2, 84, tx + 18, 70], [tx + 1, 92, tx - 14, 80], [tx + 12, 76, tx + 20, 78], [tx - 8, 84, tx - 12, 74]].forEach(([a, b, c2, d]) => D.line(g, v, a, b + o, c2, d + o, '#0a0810', 1));
  // 앞 땅
  D.rect(g, v, 0, hz, W, H, '#1e1a24'); D.rect(g, v, 0, hz, W, 1, '#2e2836');
  // 땅이 넓으면 가까울수록 진해지는 띠를 깐다
  for (let y = hz + 8, k = 0; y < H; y += 10 + k * 4, k++) D.rect(g, v, 0, y, W, H, ['#1c1822', '#1a1620', '#17131c', '#14111a', '#120f17'][Math.min(4, k)]);
  for (let i = 0; i < 70; i++) D.rect(g, v, r.int(0, W), r.int(hz + 2, H), r.int(1, 3), 1, r.chance(0.5) ? '#2a2432' : '#16121c');
  return c;
}

// 흙무덤과 비석. lift는 들썩임, crack은 비석의 금(0~1), col은 금빛
export function drawGrave(ctx, v, x, y, sc, o = {}) {
  const k = sc;
  // 비석
  const sw = Math.round(14 * k), sh = Math.round(18 * k), sx = x - sw / 2, sy = y - Math.round(12 * k) - sh;
  D.rect(ctx, v, sx, sy + 2, sw, sh - 2, '#5a5468'); D.rect(ctx, v, sx + 1, sy + 1, sw - 2, 1, '#5a5468'); D.rect(ctx, v, sx + 2, sy, sw - 4, 1, '#5a5468');
  D.rect(ctx, v, sx + 1, sy + 2, 1, sh - 3, '#7a7488'); D.rect(ctx, v, sx + sw - 2, sy + 3, 1, sh - 3, '#3e3a4c');
  if (k > 0.7) { D.rect(ctx, v, x - 1, sy + 4, 2, 7, '#3e3a4c'); D.rect(ctx, v, x - 3, sy + 6, 6, 2, '#3e3a4c'); }
  if (o.crack > 0) {
    const pts = [[x - 1, sy + 1], [x + 1, sy + 5], [x - 2, sy + 9], [x + 2, sy + 13], [x, sy + sh - 1]];
    const n = Math.ceil(clamp(o.crack) * (pts.length - 1));
    for (let i = 0; i < n; i++) D.line(ctx, v, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], o.col || '#fff', 1);
    D.glow(ctx, v, x, sy + sh / 2, 10 * k, o.col, 0.5 * clamp(o.crack));
  }
  // 흙무덤: 들썩이면 위로 부풀고, 터지면 구멍이 남는다
  const lift = o.lift || 0, mw = Math.round(30 * k), mh = Math.round(7 * k + lift);
  D.ellipse(ctx, v, x, y, mw / 2, mh, '#3a2c2a'); D.ellipse(ctx, v, x, y - 1, mw / 2 - 2, mh - 1.5, '#4e3a34');
  D.ellipse(ctx, v, x - 3, y - mh * 0.6, mw / 4, 1.2, '#64503e');
  if (o.hole) D.ellipse(ctx, v, x, y - 1, mw / 4, 2, '#120c10');
}

// 촛불 하나: 몸통 + 일렁이는 불꽃 + 빛
export function drawCandle(ctx, v, x, y, col, lit, t, seed) {
  D.rect(ctx, v, x - 1, y - 4, 2, 4, '#d8ccb4'); D.rect(ctx, v, x - 1, y - 4, 1, 4, '#f0e6d0');
  if (lit <= 0) return;
  const fl = Math.sin(t * 13 + seed * 7) > 0.2 ? 1 : 0, s = clamp(lit * 3);
  D.glow(ctx, v, x, y - 6, 9 * s, col, 0.55);
  D.rect(ctx, v, x - 1, y - 6 - fl, 2, 2 + fl, col); D.rect(ctx, v, x, y - 7 - fl, 1, 1, '#fff');
}

// 줄 그은 비. 바람에 살짝 기울고 땅에 닿으면 튄다.
class Rain {
  constructor(n, seed) { const r = new Rng(seed); this.r = r; this.d = []; for (let i = 0; i < n; i++) this.d.push({ x: r.range(0, W + 40), y: r.range(-20, H), sp: r.range(150, 220) }); this.splash = []; }
  update(dt) {
    for (const d of this.d) { d.y += d.sp * dt; d.x -= d.sp * dt * 0.25; if (d.y > 128 + (d.x % 50)) { if (this.r.chance(0.3)) this.splash.push({ x: d.x, y: d.y, t: 0 }); d.y = -10; d.x = this.r.range(0, W + 40); } }
    this.splash = this.splash.filter((s) => (s.t += dt) < 0.12);
  }
  draw(ctx, v, a = 1) {
    for (const d of this.d) D.line(ctx, v, d.x, d.y, d.x + 1, d.y - 4, '#5a6888', 1, 0.45 * a);
    for (const s of this.splash) { D.rect(ctx, v, s.x - 1, s.y - 1, 1, 1, '#8a98b8', a); D.rect(ctx, v, s.x + 1, s.y - 1, 1, 1, '#8a98b8', a); }
  }
}

// ── 한 마리 풀 연출 ──
export class GraveScene {
  // res: { no, grade, isNew, shards }, Z: 좀비 스프라이트 묶음, necro: 지금 단계 묘지기 스프라이트
  constructor(res, Z, necro, o = {}) {
    this.res = res; this.Z = Z; this.sp = Z.byNo[res.no]; this.necro = necro;
    this.rank = RANK(res.grade); this.col = CANDLE[res.grade];
    this.red = res.grade === 'M';
    this.bg = paintNight(res.no, false); this.bgRed = this.red ? paintNight(res.no, true) : null;
    this.rain = new Rain(70, res.no * 13); this.fx = new Fx(res.no);
    this.t = o.start || 0; this.done = false; this.flashT = 0; this.shake = 0;
    // 시간표: 장면마다 시작 시각
    const nC = 2 + this.rank;
    this.T = { wisp: 0.7, land: 1.5, candles: 1.7 };
    this.T.candlesEnd = this.T.candles + nC * 0.32;
    this.T.bolt = this.rank >= 3 ? this.T.candlesEnd + 0.35 : null;
    this.T.shakeStart = (this.T.bolt ?? this.T.candlesEnd) + (this.rank >= 3 ? 1.0 : 0.35);
    this.T.burst = this.T.shakeStart + 0.7 + this.rank * 0.12;
    this.T.rise = this.T.burst + 0.45;
    this.T.land2 = this.T.rise + 0.5;
    this.T.color = this.T.land2 + 0.35;
    this.T.plate = this.T.color + 0.4;
    this.cands = []; const cx = 160;
    const SPOT = [[-22, 137], [22, 137], [-32, 141], [32, 141], [-41, 135], [41, 135]];
    for (let i = 0; i < nC; i++) this.cands.push({ x: cx + SPOT[i][0], y: SPOT[i][1], t0: this.T.candles + i * 0.32 });
    this.fired = {};
    this.zy = 0; this.zsy = 1; this.zsx = 1; this.zv = 0;
  }
  once(k, fn) { if (!this.fired[k]) { this.fired[k] = true; fn(); } }
  skip() { if (this.t < this.T.plate) { this.t = this.T.plate; this.fired = new Proxy({}, { get: () => true }); this.fx = new Fx(1); this.flashT = 0; this.shake = 0; } else this.done = true; }
  get atPlate() { return this.t >= this.T.plate; }
  update(dt) {
    const T = this.T; this.t += dt; const t = this.t;
    this.rain.update(dt); this.fx.update(dt);
    this.flashT = Math.max(0, this.flashT - dt); this.shake = Math.max(0, this.shake - dt * 3);
    if (t > T.wisp) this.once('wisp', () => sfx('summon'));
    if (t > T.land) this.once('land', () => { this.fx.sparks(160, 132, 10, { ramp: RAMP.poison, max: 60, up: 40 }); this.fx.light(160, 130, 18, '#9ae64a', 0.8, 0.4); });
    for (const [i, c] of this.cands.entries()) if (t > c.t0) this.once('c' + i, () => { sfx('candle'); this.fx.light(c.x, c.y - 6, 10, this.col, 0.7, 0.3); });
    if (T.bolt && t > T.bolt) this.once('bolt', () => { this.flashT = 0.09; this.shake = 1.4; sfx('thunder'); this.fx.sparks(160, 104, 18, { ramp: this.red ? RAMP.fire : RAMP.volt, max: 120 }); });
    if (t > T.shakeStart && t < T.burst) { if (Math.random() < dt * 14) this.fx.puff(160 + (Math.random() - 0.5) * 24, 130, 1, { color: '#3a2c2a', hi: '#5a463c', size: 2, alpha: 0.5 }); this.shake = Math.max(this.shake, 0.35); }
    if (t > T.shakeStart) this.once('rumble', () => sfx('dig'));
    if (t > T.burst) this.once('burst', () => { this.shake = 1.2; sfx('heavy', 1.4); this.fx.debris(160, 128, 16, { ramp: ['#1a1210', '#3a2c2a', '#4e3a34', '#64503e', '#7a6450'], max: 110, fy: 136 }); this.fx.puff(160, 128, 10, { color: '#4a3c38', hi: '#7a6a5e', size: 5, speed: 30, alpha: 0.5, life: 1.2 }); });
    // 등장: 쑥 솟았다가(늘어남) 착지하며 눌리고 스프링으로 제자리
    if (t > T.rise && t < T.land2) { const k = (t - T.rise) / (T.land2 - T.rise); this.zy = Math.sin(k * Math.PI) * -14; this.zsy = 1.25 - k * 0.15; this.zsx = 0.85; }
    if (t > T.land2) this.once('land2', () => { this.zy = 0; this.zsy = 0.75; this.zsx = 1.2; this.zv = 0; this.shake = 0.8; this.fx.puff(160, 132, 8, { color: '#4a3c38', size: 4, speed: 26, alpha: 0.45 }); sfx('heavy'); });
    if (t > T.land2) { const k = 300, d = 13; const a = -k * (this.zsy - 1) - d * this.zv; this.zv += a * dt; this.zsy += this.zv * dt; this.zsx = 1 - (this.zsy - 1) * 0.8; }
    if (t > T.color) this.once('color', () => { this.flashT = 0.06; sfx(this.rank >= 3 ? 'bigreveal' : 'reveal'); this.fx.light(160, 116, 34, this.col, 1, 0.6); this.fx.sparks(160, 118, 8 + this.rank * 6, { ramp: [this.col, '#fff'], max: 90, up: 40, spread: Math.PI }); });
    if (t > T.plate) this.once('plate', () => sfx('drum'));
  }
  draw(ctx, v0) {
    const T = this.T, t = this.t;
    const sh = this.shake > 0 ? { x: (Math.random() - 0.5) * this.shake * 2, y: (Math.random() - 0.5) * this.shake * 2 } : { x: 0, y: 0 };
    const v = { ...v0, cx: v0.cx - sh.x, cy: v0.cy - sh.y };
    const fade = clamp(t / 0.6);
    // 배경(신화는 벼락 이후 달이 붉게 물든다)
    ctx.save(); ctx.imageSmoothingEnabled = false; ctx.globalAlpha = fade;
    ctx.drawImage(this.bg, Math.round(-v.cx * v.S), Math.round(-v.cy * v.S), W * v.S, H * v.S);
    if (this.bgRed && T.bolt && t > T.bolt) { ctx.globalAlpha = fade * clamp((t - T.bolt) / 1.2); ctx.drawImage(this.bgRed, Math.round(-v.cx * v.S), Math.round(-v.cy * v.S), W * v.S, H * v.S); }
    ctx.restore();
    this.rain.draw(ctx, v, fade);
    // 묘지기: 왼쪽에서 혼불을 던진다
    const n = this.necro, nx = 96, ny = 142;
    if (n) {
      const cast = t > T.wisp - 0.25 && t < T.wisp + 0.3;
      const fr = n.frames[cast ? (n.animations.walk.frames[1] ?? 0) : n.animations.idle.frames[Math.floor(t * 4) % n.animations.idle.frames.length]];
      ctx.save(); ctx.imageSmoothingEnabled = false; ctx.globalAlpha = fade;
      ctx.translate(Math.round((nx - v.cx) * v.S), Math.round((ny - (n.stage.float ? 3 + Math.sin(t * 2.2) : 0) - v.cy) * v.S)); ctx.scale(v.S * 1.5, v.S * 1.5);
      ctx.drawImage(fr.img, -n.ax, -n.ay); ctx.restore();
      const tipX = nx + n.tip[0] * 1.5, tipY = ny + n.tip[1] * 1.5;
      D.glow(ctx, v, tipX, tipY, 5, n.stage.glow, 0.5 * fade);
      // 혼불이 포물선으로 무덤에 떨어진다
      if (t > T.wisp && t < T.land) {
        const k = (t - T.wisp) / (T.land - T.wisp), x = lerp(tipX, 160, k), y = lerp(tipY, 130, k) - Math.sin(k * Math.PI) * 26;
        D.glow(ctx, v, x, y, 8, '#9ae64a', 0.7); D.disc(ctx, v, x, y, 2, '#d8ffb0');
        for (let i = 1; i < 5; i++) { const kk = Math.max(0, k - i * 0.04), xx = lerp(tipX, 160, kk), yy = lerp(tipY, 130, kk) - Math.sin(kk * Math.PI) * 26; D.rect(ctx, v, xx, yy, 1, 1, '#9ae64a', 1 - i * 0.2); }
      }
    }
    // 무덤
    const burst = t > T.burst, lift = t > T.shakeStart && !burst ? Math.abs(Math.sin(t * 30)) * 1.5 + (t - T.shakeStart) * 2 : 0;
    drawGrave(ctx, v, 160, 132, 1, { lift, hole: burst, crack: T.bolt ? clamp((t - T.bolt) / 0.5) : 0, col: this.col });
    for (const [i, c] of this.cands.entries()) drawCandle(ctx, v, c.x, c.y, this.col, t - c.t0, t, i);
    // 벼락: 흰 프레임 1장 뒤 지그재그 번개가 비석에 꽂힌다
    if (T.bolt && t > T.bolt && t < T.bolt + 0.35) { const a = 1 - (t - T.bolt) / 0.35; D.bolt(ctx, v, 150 + (this.res.no % 20), -4, 160, 104, Math.floor(t * 30), '#fff', 2, 6); D.bolt(ctx, v, 150 + (this.res.no % 20), -4, 160, 104, Math.floor(t * 30) + 1, this.col, 1, 6); D.glow(ctx, v, 160, 104, 30 * a, this.col, 0.8 * a); }
    // 손이 먼저 땅을 뚫는다
    if (t > T.burst - 0.25 && t < T.rise + 0.1) {
      const k = clamp((t - (T.burst - 0.25)) / 0.25), hy = 132 - k * 9;
      D.rect(ctx, v, 155, hy, 3, 9, '#6a7a5a'); D.rect(ctx, v, 154, hy - 3, 1, 3, '#6a7a5a'); D.rect(ctx, v, 156, hy - 4, 1, 4, '#6a7a5a'); D.rect(ctx, v, 158, hy - 3, 1, 3, '#6a7a5a'); D.rect(ctx, v, 158, hy, 1, 9, '#4a5a3e');
    }
    // 좀비 등장: 실루엣 → 흰 플래시 → 색
    if (t > T.rise) {
      const mode = t < T.color ? 'sil' : 'color', flash = t >= T.color ? clamp(1 - (t - T.color) / 0.25) : 0;
      const k = clamp((t - T.rise) / 0.18);
      if (t > T.color) D.glow(ctx, v, 160, 122, 22 + this.rank * 4, this.col, 0.25 + 0.05 * Math.sin(t * 3));
      drawZombie(ctx, { ...v, S: v.S }, this.sp, 160, 132 + this.zy + (1 - k) * 10, { mode, flash, sx: this.zsx * 2, sy: this.zsy * 2, clipY: (1 - k) * -1 + 99 });
    }
    this.fx.draw(ctx, v);
    // 흰 프레임
    if (this.flashT > 0) { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#fff'; ctx.globalAlpha = 1; ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height); ctx.restore(); }
    if (t > T.plate) this.drawPlate(ctx, v0, t - T.plate);
  }
  // 비스듬한 띠가 가로지르고 이름·등급 도장이 찍힌다
  drawPlate(ctx, v, tt) {
    const r = ROSTER[this.res.no], g = GRADES[r[0]], k = ease.outCubic ? ease.outCubic(clamp(tt / 0.3)) : clamp(tt / 0.3);
    const y0 = 140, x1 = lerp(-W, 0, k);
    for (let i = 0; i < 26; i++) D.rect(ctx, v, x1 + i * 0.25 - 10, y0 + i, W + 20, 1, i < 2 || i > 23 ? g.color : '#140a10', i < 2 || i > 23 ? 1 : 0.86);
    if (tt > 0.2) {
      const a = clamp((tt - 0.2) / 0.1);
      D.text(ctx, v, this.sp.name, 160, y0 + 15, '#fff', { big: true, a });
      D.text(ctx, v, `${ROLES[r[1]].name} · ${ELEMENTS[r[2]].name} · No.${String(this.res.no).padStart(3, '0')}`, 160, y0 + 25, '#b8a49a', { a });
    }
    // 등급 도장: 크게 찍혔다 제자리로
    if (tt > 0.35) {
      const s = tt < 0.45 ? 3 : 2, x = 46, y = y0 + 12;
      D.frame(ctx, v, x - 16, y - 9, 32, 14, g.color); D.rect(ctx, v, x - 15, y - 8, 30, 12, '#140a10', 0.8);
      D.text(ctx, v, g.name, x, y + 3, g.color, { scale: s > 2 ? 2 : 1 });
    }
    if (this.res.isNew && tt > 0.5) { const x = 276, y = y0 + 12; D.frame(ctx, v, x - 14, y - 9, 28, 14, '#ff5a5a'); D.text(ctx, v, 'NEW', x, y + 3, '#ff5a5a', { scale: tt < 0.6 ? 2 : 1 }); }
    else if (!this.res.isNew && tt > 0.5) D.text(ctx, v, `혼백 조각 +${this.res.shards}`, 276, y0 + 15, '#a0ffe8');
  }
}

// ── 10회: 무덤 열 기를 차례로 깨운다 ──
export class Grave10Scene {
  constructor(results, Z, necro) {
    this.res = results; this.Z = Z; this.necro = necro;
    this.bg = paintNight(results.reduce((a, r) => a + r.no, 0), false);
    this.rain = new Rain(60, 3); this.fx = new Fx(5); this.t = 0; this.done = false;
    // 높은 등급은 뒤로. 가장 높은 하나는 풀 연출로 넘긴다.
    const order = results.map((r, i) => i).sort((a, b) => RANK(results[a].grade) - RANK(results[b].grade));
    const best = order[order.length - 1];
    this.bestIdx = RANK(results[best].grade) >= 2 ? best : -1;
    this.slots = results.map((r, i) => ({ r, x: 48 + (i % 5) * 56, y: i < 5 ? 122 : 160, sp: Z.byNo[r.no], col: CANDLE[r.grade], t0: 0, up: false }));
    let tt = 0.9; for (const i of order) { if (i === this.bestIdx) continue; this.slots[i].t0 = tt; tt += 0.28 + RANK(results[i].grade) * 0.1; }
    this.endSmall = tt + 0.3;
    if (this.bestIdx >= 0) this.slots[this.bestIdx].t0 = Infinity;
    this.full = null; this.fired = {};
  }
  skip() { if (this.full && !this.full.atPlate) { this.full.skip(); return; } this.done = true; }
  update(dt) {
    if (this.full) { this.full.update(dt); if (this.full.done) this.done = true; return; }
    this.t += dt; this.rain.update(dt); this.fx.update(dt);
    for (const [i, s] of this.slots.entries()) if (this.t > s.t0 && !this.fired[i]) {
      this.fired[i] = true; sfx(RANK(s.r.grade) >= 2 ? 'reveal' : 'dig');
      this.fx.debris(s.x, s.y - 2, 6, { ramp: ['#1a1210', '#3a2c2a', '#4e3a34', '#64503e', '#7a6450'], max: 60, fy: s.y + 2 });
      this.fx.light(s.x, s.y - 10, 14, s.col, 0.8, 0.35);
    }
    if (this.t > this.endSmall && !this.full) {
      if (this.bestIdx >= 0) this.full = new GraveScene(this.res[this.bestIdx], this.Z, this.necro);
      else if (this.t > this.endSmall + 1.2) this.done = true;
    }
  }
  get atPlate() { return this.full ? this.full.atPlate : this.t > this.endSmall; }
  draw(ctx, v) {
    if (this.full) { this.full.draw(ctx, v); return; }
    const fade = clamp(this.t / 0.5);
    ctx.save(); ctx.imageSmoothingEnabled = false; ctx.globalAlpha = fade; ctx.drawImage(this.bg, Math.round(-v.cx * v.S), Math.round(-v.cy * v.S), W * v.S, H * v.S); ctx.restore();
    this.rain.draw(ctx, v, fade);
    for (const s of this.slots) {
      const k = this.t - s.t0, open = k > 0;
      drawGrave(ctx, v, s.x, s.y, 0.6, { hole: open });
      drawCandle(ctx, v, s.x - 12, s.y + 2, s.col, open ? 1 : (this.t > s.t0 - 0.4 ? 0.2 : 0), this.t, s.x);
      if (open) {
        const up = clamp(k / 0.2), fl = clamp(1 - (k - 0.2) / 0.2);
        D.glow(ctx, v, s.x, s.y - 8, 10 + RANK(s.r.grade) * 2, s.col, 0.3);
        drawZombie(ctx, v, s.sp, s.x, s.y + (1 - up) * 8, { mode: k < 0.2 ? 'sil' : 'color', flash: k >= 0.2 ? fl : 0, sx: 1.2, sy: 1.2 });
        if (k > 0.3 && s.r.isNew) D.text(ctx, v, 'NEW', s.x + 12, s.y - 16, '#ff5a5a');
      }
    }
    this.fx.draw(ctx, v);
  }
}

// ── 묘지기 진화: 옛 모습과 새 모습이 점점 빠르게 엇갈려 깜빡이다 흰 섬광과 함께 굳는다 ──
export class EvolveScene {
  constructor(oldSp, newSp, stage) {
    this.a = oldSp; this.b = newSp; this.stage = stage; this.t = 0; this.done = false; this.fx = new Fx(9); this.fired = {};
    this.bg = paintNight(77, false); this.flashT = 0;
  }
  get atPlate() { return this.t > 4.6; }
  skip() { if (this.t < 4.6) { this.t = 4.6; this.fired = new Proxy({}, { get: () => true }); } else this.done = true; }
  once(k, fn) { if (!this.fired[k]) { this.fired[k] = true; fn(); } }
  update(dt) {
    this.t += dt; this.fx.update(dt); this.flashT = Math.max(0, this.flashT - dt); const t = this.t;
    this.once('start', () => sfx('summon'));
    if (t > 0.6 && t < 3.8 && Math.random() < dt * 22) { const a = Math.random() * TAU, r = 26 + Math.random() * 20; this.fx.sparks(160 + Math.cos(a) * r, 104 + Math.sin(a) * r * 0.6, 1, { ramp: RAMP.poison, max: 30, up: 50, life: 0.7 }); }
    if (t > 2.2) this.once('hum', () => sfx('buff'));
    if (t > 3.8) this.once('pop', () => { this.flashT = 0.12; sfx('bigreveal'); this.fx.sparks(160, 100, 40, { ramp: [this.stage.glow, '#fff'], max: 140, up: 30 }); this.fx.light(160, 100, 50, this.stage.glow, 1, 0.8); this.fx.ring(160, 128, 40, this.stage.glow, 0.6, 2); });
    if (t > 4.6) this.once('plate', () => sfx('drum'));
  }
  draw(ctx, v) {
    const t = this.t;
    ctx.save(); ctx.imageSmoothingEnabled = false; ctx.drawImage(this.bg, Math.round(-v.cx * v.S), Math.round(-v.cy * v.S), 320 * v.S, 180 * v.S);
    ctx.globalAlpha = 0.55; ctx.fillStyle = '#05030a'; ctx.fillRect(Math.round(-v.cx * v.S), Math.round(-v.cy * v.S), 320 * v.S, 180 * v.S); ctx.restore();
    // 발밑 마법진
    const k = clamp(t / 1.2);
    D.ellipse(ctx, v, 160, 130, 34 * k, 7 * k, this.stage.glow, 0.7, 1); D.ellipse(ctx, v, 160, 130, 24 * k, 5 * k, this.stage.glow, 0.4, 1);
    D.glow(ctx, v, 160, 110, 30 + Math.sin(t * 4) * 3, this.stage.glow, 0.25 + 0.2 * clamp((t - 1) / 2.8));
    // 엇갈림: 처음엔 느리게, 끝으로 갈수록 빠르게
    let showB = t > 3.8;
    if (t > 1.2 && t < 3.8) { const ph = Math.pow((t - 1.2) / 2.6, 2) * 16; showB = Math.floor(ph) % 2 === 1; }
    const sp = showB ? this.b : this.a, white = t > 1.2 && t < 3.8;
    const fr = sp.frames[sp.animations.idle.frames[Math.floor(t * 5) % sp.animations.idle.frames.length]];
    const bob = (sp.stage.float && t > 3.8) ? Math.sin(t * 2.2) * 1.5 + 3 : 0, lift = clamp((t - 0.8) / 1.5) * 6 * (t < 3.8 ? 1 : clamp(1 - (t - 3.8) / 0.4));
    ctx.save(); ctx.imageSmoothingEnabled = false;
    ctx.translate(Math.round((160 - v.cx) * v.S), Math.round((130 - lift - bob - v.cy) * v.S)); ctx.scale(v.S * 3, v.S * 3);
    ctx.drawImage(white ? silhouette(fr) : fr.img, -sp.ax, -sp.ay);
    if (white) { ctx.globalAlpha = 0.85; ctx.drawImage(fr.white, -sp.ax, -sp.ay); }
    ctx.restore();
    this.fx.draw(ctx, v);
    if (this.flashT > 0) { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height); ctx.restore(); }
    if (t > 4.6) {
      const a = clamp((t - 4.6) / 0.3);
      D.text(ctx, v, '묘지기가 새 모습을 얻었다', 160, 30, '#b8a49a', { a });
      D.text(ctx, v, this.stage.name, 160, 44, this.stage.glow, { big: true, a });
      D.text(ctx, v, `새 술법 · ${this.stage.spell}`, 160, 144, '#fff', { a });
      wrap(this.stage.desc, 30).forEach((ln, i) => D.text(ctx, v, ln, 160, 155 + i * 10, '#b8a49a', { a }));
    }
  }
}

// 어절 단위로 줄을 나눈다(한 줄 최대 n글자)
function wrap(txt, n) {
  const out = []; let cur = '';
  for (const w of txt.split(' ')) { if ((cur + ' ' + w).trim().length > n && cur) { out.push(cur); cur = w; } else cur = (cur + ' ' + w).trim(); }
  if (cur) out.push(cur); return out;
}

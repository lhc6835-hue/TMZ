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
// 비석 픽셀(1배). 원점은 비석 왼쪽 위.
function paintStone(g, v, sx, sy, sw, sh, k, crack, col) {
  D.rect(g, v, sx, sy + 2, sw, sh - 2, '#5a5468'); D.rect(g, v, sx + 1, sy + 1, sw - 2, 1, '#5a5468'); D.rect(g, v, sx + 2, sy, sw - 4, 1, '#5a5468');
  D.rect(g, v, sx + 1, sy + 2, 1, sh - 3, '#7a7488'); D.rect(g, v, sx + sw - 2, sy + 3, 1, sh - 3, '#3e3a4c');
  if (k > 0.7) { D.rect(g, v, sx + sw / 2 - 1, sy + 4, 2, 7, '#3e3a4c'); D.rect(g, v, sx + sw / 2 - 3, sy + 6, 6, 2, '#3e3a4c'); }
  if (crack > 0) {
    const cx0 = sx + sw / 2, pts = [[cx0 - 1, sy + 1], [cx0 + 1, sy + 5], [cx0 - 2, sy + 9], [cx0 + 2, sy + 13], [cx0, sy + sh - 1]];
    const n = Math.ceil(clamp(crack) * (pts.length - 1));
    for (let i = 0; i < n; i++) D.line(g, v, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], col || '#fff', 1);
  }
}
// 쓰러지는 비석: 1배 크기에서 돌리고 반투명 가장자리를 0/1로 잘라, 키워도 각진 픽셀이 유지되게 한다
const stoneCache = new Map();
function rotStone(sw, sh, k, ang, col) {
  const key = `${sw},${sh},${ang},${col}`; let r = stoneCache.get(key); if (r) return r;
  const n = Math.ceil(Math.hypot(sw, sh) * 2) + 4, c = document.createElement('canvas'); c.width = c.height = n;
  const base = document.createElement('canvas'); base.width = sw; base.height = sh;
  paintStone(base.getContext('2d'), { S: 1, cx: 0, cy: 0 }, 0, 0, sw, sh, k, col ? 1 : 0, col);
  const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.translate(n / 2, n / 2); g.rotate(ang); g.drawImage(base, -sw, -sh);
  const im = g.getImageData(0, 0, n, n), d = im.data; for (let i = 3; i < d.length; i += 4) d[i] = d[i] >= 110 ? 255 : 0;
  g.setTransform(1, 0, 0, 1, 0, 0); g.putImageData(im, 0, 0);
  r = { c, p: n / 2 }; stoneCache.set(key, r); return r;
}

// 흙무덤과 비석. lift는 들썩임, crack은 비석의 금(0~1), col은 금빛, sox는 비석 흔들림, topple은 쓰러짐(0~1)
export function drawGrave(ctx, v, x, y, sc, o = {}) {
  const k = sc;
  const sw = Math.round(14 * k), sh = Math.round(18 * k), sx = Math.round(x - sw / 2 + (o.sox || 0)), sy = Math.round(y - Math.round(12 * k) - sh - (o.lift || 0) * 0.5);
  const tp = o.topple || 0;
  if (tp > 0) {
    const ang = Math.round((tp * 1.45) / 0.1) * 0.1, r = rotStone(sw, sh, k, ang, o.crack > 0 ? o.col : null);
    const pxw = sx + sw + Math.round(4 * tp), pyw = sy + sh + Math.round(tp * 3);
    ctx.save(); ctx.imageSmoothingEnabled = false;
    ctx.drawImage(r.c, Math.round((pxw - r.p - v.cx) * v.S), Math.round((pyw - r.p - v.cy) * v.S), r.c.width * v.S, r.c.height * v.S);
    ctx.restore();
  } else {
    paintStone(ctx, v, sx, sy, sw, sh, k, o.crack, o.col);
    if (o.crack > 0) D.glow(ctx, v, sx + sw / 2, sy + sh / 2, 10 * k, o.col, 0.5 * clamp(o.crack));
  }
  // 흙무덤: 들썩이면 위로 부풀고, 터지면 구멍이 남는다
  const lift = o.lift || 0, mw = Math.round(30 * k), mh = Math.round(7 * k + lift);
  D.ellipse(ctx, v, x, y, mw / 2, mh, '#3a2c2a'); D.ellipse(ctx, v, x, y - 1, mw / 2 - 2, mh - 1.5, '#4e3a34');
  D.ellipse(ctx, v, x - 3, y - mh * 0.6, mw / 4, 1.2, '#64503e');
  if (o.hole) D.ellipse(ctx, v, x, y - 1, mw / 4, 2, '#120c10');
}

// 촛불 하나: 몸통 + 일렁이는 불꽃 + 빛
export function drawCandle(ctx, v, x, y, col, lit, t, seed, sc = 1) {
  D.rect(ctx, v, x - 1, y - 4, 2, 4, '#d8ccb4'); D.rect(ctx, v, x - 1, y - 4, 1, 4, '#f0e6d0');
  if (lit <= 0) return;
  const s = clamp(lit * 4) * sc, sway = Math.round(Math.sin(t * 5 + seed * 3) * 0.6 + Math.sin(t * 13 + seed * 7) * 0.4);
  const h = Math.max(1, Math.round(2 * s + (Math.sin(t * 11 + seed * 5) > 0.3 ? 1 : 0)));
  D.glow(ctx, v, x, y - 6, 9 * s * (0.92 + Math.sin(t * 9 + seed) * 0.08), col, 0.55);
  D.rect(ctx, v, x - 1, y - 4 - h, 2, h, col); D.rect(ctx, v, x + sway * 0.5, y - 5 - h, 1, 1, col); D.rect(ctx, v, x, y - 4 - Math.ceil(h * 0.6), 1, 1, '#fff');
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

// ── 카메라: 320×180 장면을 한 장에 그린 뒤, 초점·확대만큼 잘라 화면에 붙인다(가장 가까운 이웃 확대라 픽셀이 뭉개지지 않는다) ──
class Cam {
  constructor(x = 160, y = 100, z = 1) { this.x = this.tx = x; this.y = this.ty = y; this.z = this.tz = z; this.rate = 2.5; this.kz = 0; this.vz = 0; this.trauma = 0; this.t = 0; this.off = null; }
  aim(x, y, z, rate) { this.tx = x; this.ty = y; this.tz = z; if (rate) this.rate = rate; }
  snap() { this.x = this.tx; this.y = this.ty; this.z = this.tz; this.kz = this.vz = 0; this.trauma = 0; }
  punch(v) { this.vz += v; }                      // 확대가 툭 들어갔다 스프링으로 돌아온다
  shake(v) { this.trauma = Math.min(1, this.trauma + v); }
  update(dt) {
    const k = 1 - Math.exp(-this.rate * dt);
    this.x += (this.tx - this.x) * k; this.y += (this.ty - this.y) * k; this.z += (this.tz - this.z) * k;
    this.vz += (-260 * this.kz - 20 * this.vz) * dt; this.kz += this.vz * dt;
    this.trauma = Math.max(0, this.trauma - dt * 1.5); this.t += dt;
  }
  // 흔들림: 무작위가 아니라 서로 다른 주기의 사인을 겹친 부드러운 떨림. 세기는 trauma²
  offset() { const s = this.trauma * this.trauma * 3.2, t = this.t; return { x: s * (Math.sin(t * 41.3) * 0.6 + Math.sin(t * 23.1 + 1.7) * 0.4), y: s * (Math.sin(t * 37.9 + 0.4) * 0.6 + Math.sin(t * 29.3 + 2.9) * 0.4) }; }
  present(ctx, v0, paint) {
    const S = v0.S, w = W * S, h = H * S;
    if (!this.off || this.off.width !== w || this.off.height !== h) { this.off = document.createElement('canvas'); this.off.width = w; this.off.height = h; }
    const g = this.off.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.imageSmoothingEnabled = false; g.fillStyle = '#07060f'; g.fillRect(0, 0, w, h);
    const o = this.offset(); paint(g, { S, cx: o.x, cy: o.y });
    const z = Math.max(1, this.z + this.kz), sw = w / z, sh = h / z;
    const sx = clamp(this.x * S - sw / 2, 0, w - sw), sy = clamp(this.y * S - sh / 2, 0, h - sh);
    ctx.save(); ctx.imageSmoothingEnabled = false; ctx.drawImage(this.off, sx, sy, sw, sh, 0, 0, w, h); ctx.restore();
  }
}

// 대기 애니메이션의 지금 프레임(숨쉬기)
function idleFrame(sp, t) {
  const a = sp.animations && sp.animations.idle; if (!a || !a.frames.length) return 0;
  const tot = a.ms.reduce((x, y) => x + y, 0); let m = (t * 1000) % tot;
  for (let i = 0; i < a.frames.length; i++) { if (m < a.ms[i]) return a.frames[i]; m -= a.ms[i]; }
  return a.frames[0];
}
// 감쇠 스프링 한 축(늘어남·눌림 같은 값). v는 1을 중심으로 출렁인다.
class Wobble {
  constructor(k = 320, d = 14) { this.v = 1; this.vel = 0; this.k = k; this.d = d; }
  kick(to) { this.v = to; this.vel = 0; }
  update(dt) { this.vel += (-this.k * (this.v - 1) - this.d * this.vel) * dt; this.v += this.vel * dt; }
}
// 땅을 뚫고 나오는 손: 손목까지 솟고 손가락이 할퀴듯 오므렸다 편다
function drawHand(ctx, v, x, y, up, t, flip) {
  if (up <= 0) return;
  const h = Math.round(up * 10), skin = '#6a7a5a', dk = '#4a5a3e', curl = Math.sin(t * 14 + x) > 0 ? 1 : 0;
  D.rect(ctx, v, x - 1, y - h, 3, h, skin); D.rect(ctx, v, x + (flip ? -1 : 1), y - h, 1, h, dk);
  if (h < 4) return;
  const fy = y - h;
  for (let i = 0; i < 3; i++) { const fx = x - 1 + i, fl = 3 - (i === 1 ? 0 : 1) - curl; D.rect(ctx, v, fx + (flip ? -i * 0.5 : i * 0.5) - 0.5, fy - fl, 1, fl, skin); }
  D.rect(ctx, v, x + (flip ? -2 : 2), fy + 1 - curl, 1, 2, skin); // 엄지
  D.rect(ctx, v, x - 1, fy - 1, 3, 1, '#8a9a76');
}

// ── 한 마리 풀 연출 ──
// 넓게 시작해 혼불을 따라가고, 촛불이 켜질수록 무덤으로 밀고 들어가다, 터지는 순간 멈칫(히트스톱)+슬로모션, 착지, 공개, 이름표.
export class GraveScene {
  // res: { no, grade, isNew, shards }, Z: 좀비 스프라이트 묶음, necro: 지금 단계 묘지기 스프라이트
  constructor(res, Z, necro, o = {}) {
    this.res = res; this.Z = Z; this.sp = Z.byNo[res.no]; this.necro = necro;
    this.rank = RANK(res.grade); this.col = CANDLE[res.grade];
    this.red = res.grade === 'M';
    this.bg = paintNight(res.no, false); this.bgRed = this.red ? paintNight(res.no, true) : null;
    this.rain = new Rain(70, res.no * 13); this.fx = new Fx(res.no);
    this.t = o.start || 0; this.done = false; this.fired = {};
    this.cam = new Cam(150, 100, 1); this.cam.aim(146, 106, 1.08, 0.9);
    this.hold = 0; this.slowT = 0; this.flash = 0; this.dark = 0;
    // 시간표
    const r = this.rank, nC = 2 + r, gap = r >= 3 ? 0.24 : 0.2;
    const T = this.T = { charge: 0.45, throw: 0.95 };
    T.land = T.throw + 0.7;
    T.candles = T.land + 0.3; T.candlesEnd = T.candles + nC * gap;
    T.bolt = r >= 3 ? T.candlesEnd + 0.55 : null;
    T.rumble = (T.bolt ?? T.candlesEnd) + (r >= 3 ? 0.55 : 0.2);
    T.hands = T.rumble + 0.35;
    T.burst = T.rumble + 0.95 + r * 0.12;
    T.plate = Infinity; // 착지·공개 뒤에 정해진다
    this.cands = []; const cx = 160;
    const SPOT = [[-22, 137], [22, 137], [-32, 141], [32, 141], [-41, 135], [41, 135]];
    for (let i = 0; i < nC; i++) this.cands.push({ x: cx + SPOT[i][0], y: SPOT[i][1], t0: T.candles + i * gap, w: new Wobble(500, 12) });
    this.nec = new Wobble(260, 9); // 묘지기 몸의 출렁임
    this.z = { y: 0, vy: 0, air: false, up: false, landed: false, rev: -1, sq: new Wobble(300, 11) };
    this.motes = [];
    this.t0 = this.t;
    if (o.fromZoom) { this.t = this.t0 = T.land - 0.12; this.fired.charge = this.fired.throw = true; this.cam = new Cam(160, 120, o.fromZoom); this.cam.aim(160, 120, 1.3, 2); }
    // 마지막 구도: 좀비 키(그려지는 높이 = 프레임 높이×2)에 맞춰 확대와 초점을 정한다
    const zh = (this.sp.frameHeight || 24) * 2;
    this.endZ = clamp(118 / (zh + 34), 1.5, 2.4); this.endY = clamp(132 - zh / 2 + 6, 96, 118);
  }
  once(k, fn) { if (!this.fired[k]) { this.fired[k] = true; fn(); } }
  // 건너뛰기: 착지·공개를 끝낸 상태로 곧장 이름표 앞까지
  skip() {
    if (this.atPlate) { this.done = true; return; }
    this.fired = new Proxy({}, { get: () => true }); this.fx = new Fx(1); this.hold = this.slowT = this.flash = this.dark = 0;
    const z = this.z; z.up = z.landed = true; z.air = false; z.y = 0; z.rev = this.t = Math.max(this.t, this.T.burst + 1);
    this.T.plate = this.t + 0.05; this.cam.aim(160, this.endY, this.endZ); this.cam.snap();
  }
  get atPlate() { return this.t >= this.T.plate; }
  update(rdt) {
    const T = this.T, cam = this.cam, z = this.z;
    this.flash = Math.max(0, this.flash - rdt * 3.2);
    cam.update(rdt); this.rain.update(rdt);
    if (this.hold > 0) { this.hold -= rdt; return; } // 히트스톱: 장면이 한순간 멈춘다
    let dt = rdt; if (this.slowT > 0) { this.slowT -= rdt; dt *= 0.35; }
    this.t += dt; const t = this.t;
    this.fx.update(dt); this.nec.update(dt); for (const c of this.cands) c.w.update(dt); z.sq.update(dt);
    // 1) 묘지기가 웅크렸다 던진다
    if (t > T.charge) this.once('charge', () => sfx('candle'));
    if (t > T.throw) this.once('throw', () => { sfx('summon'); this.nec.kick(1.22); cam.aim(150, 104, 1.16, 2.2); });
    // 2) 혼불이 날아가는 동안 카메라가 따라간다
    if (t > T.throw && t < T.land) { const p = this.wisp(t); cam.tx = lerp(cam.tx, p.x + 10, 0.2); this.fx.sparks(p.x, p.y, 1, { ramp: RAMP.poison, min: 4, max: 14, up: -6, life: 0.35, fy: 140 }); }
    if (t > T.land) this.once('land', () => {
      sfx('goo'); cam.punch(0.9); cam.shake(0.25); cam.aim(160, 120, 1.32, 2);
      this.fx.ring(160, 131, 18, '#9ae64a', 0.5, 1.5); this.fx.light(160, 128, 26, '#9ae64a', 0.9, 0.5);
      this.fx.sparks(160, 130, 12, { ramp: RAMP.poison, max: 70, up: 50, fy: 136 });
    });
    // 3) 촛불: 하나 켜질 때마다 불꽃이 커졌다 자리 잡고, 카메라가 조금씩 다가간다
    for (const [i, c] of this.cands.entries()) if (t > c.t0) this.once('c' + i, () => { sfx('candle'); c.w.kick(1.9); this.fx.light(c.x, c.y - 6, 12, this.col, 0.8, 0.3); cam.aim(160, 121, 1.34 + i * 0.035); cam.punch(0.25); });
    // 높은 등급: 무덤 주위로 빛 알갱이가 피어오른다
    if (this.rank >= 2 && t > T.candles && t < T.burst + 0.6) { const n = this.rank * dt * 14; for (let i = 0; i < n; i++) this.motes.push({ x: 160 + (Math.random() - 0.5) * 50, y: 136, vy: -10 - Math.random() * 18 - this.rank * 4, life: 1 + Math.random(), t: 0 }); }
    for (const m of this.motes) { m.t += dt; m.y += m.vy * dt; m.x += Math.sin(m.t * 3 + m.y) * dt * 6; }
    this.motes = this.motes.filter((m) => m.t < m.life);
    // 4) 전설 이상: 하늘이 어두워졌다가 벼락
    if (T.bolt) {
      this.dark = t < T.bolt ? clamp((t - (T.bolt - 0.55)) / 0.5) * 0.45 : Math.max(0, 0.45 - (t - T.bolt) * 0.6);
      if (t > T.bolt) this.once('bolt', () => { this.hold = 0.09; this.flash = 0.55; cam.punch(2.2); cam.shake(0.7); sfx('thunder'); this.fx.sparks(160, 104, 22, { ramp: this.red ? RAMP.fire : RAMP.volt, max: 140 }); this.fx.light(160, 100, 40, this.col, 1, 0.5); });
    }
    // 5) 무덤이 들썩이고, 카메라가 밀고 들어간다
    if (t > T.rumble && t < T.burst) {
      const k = (t - T.rumble) / (T.burst - T.rumble);
      this.once('rumble', () => { sfx('dig'); cam.aim(160, 121, 1.55 + this.rank * 0.05, 1.4); });
      cam.trauma = Math.max(cam.trauma, 0.18 + k * 0.38);
      if (Math.random() < dt * (8 + k * 30)) this.fx.debris(160 + (Math.random() - 0.5) * 22, 130, 1, { ramp: ['#1a1210', '#3a2c2a', '#4e3a34', '#64503e', '#7a6450'], max: 40 + k * 40, fy: 134 });
    }
    if (t > T.hands) this.once('hands', () => sfx('groan'));
    // 6) 터짐: 멈칫 → 슬로모션, 좀비가 포물선으로 튀어 오른다
    if (t > T.burst) this.once('burst', () => {
      this.hold = 0.1; this.slowT = 0.45; this.flash = 0.35; cam.punch(3); cam.shake(0.85); sfx('heavy', 1.4); sfx('boom');
      this.fx.debris(160, 128, 26, { ramp: ['#1a1210', '#3a2c2a', '#4e3a34', '#64503e', '#7a6450'], max: 150, fy: 138 });
      this.fx.puff(160, 128, 14, { color: '#4a3c38', hi: '#7a6a5e', size: 5, speed: 40, alpha: 0.5, life: 1.3 });
      this.fx.ring(160, 130, 30, this.col, 0.45, 2); this.fx.light(160, 122, 26, '#ffffff', 0.7, 0.25);
      z.up = true; z.air = true; z.vy = -150 - this.rank * 8; z.y = 0; z.sq.kick(1.45);
      cam.aim(160, 112, 1.62, 3);
    });
    if (z.air) {
      z.vy += 470 * dt; z.y += z.vy * dt;
      const st = 1 + Math.min(0.4, Math.abs(z.vy) / 380); z.sq.v = st; z.sq.vel = 0;
      if (z.y >= 0 && z.vy > 0) { // 착지
        z.y = 0; z.air = false; z.landed = true; z.sq.kick(0.62); cam.punch(1.3); cam.shake(0.35); sfx('heavy');
        this.fx.puff(150, 132, 6, { color: '#4a3c38', size: 4, speed: 30, alpha: 0.5 }); this.fx.puff(170, 132, 6, { color: '#4a3c38', size: 4, speed: 30, alpha: 0.5 });
        z.rev = t + 0.32; this.T.plate = z.rev + 0.85;
      }
    }
    // 7) 공개: 실루엣이 하얗게 달아올랐다 색으로 식는다
    if (z.rev > 0 && t > z.rev) this.once('reveal', () => {
      this.flash = 0.25; z.sq.kick(1.18); cam.punch(1.1); sfx(this.rank >= 3 ? 'bigreveal' : 'reveal');
      this.fx.light(160, 114, 28, this.col, 0.8, 0.6); this.fx.sparks(160, 112, 10 + this.rank * 7, { ramp: [this.col, '#fff'], max: 100, up: 50, spread: Math.PI, fy: 134 });
      cam.aim(160, this.endY - 2, this.endZ + 0.1, 1.6);
    });
    if (t > T.plate) this.once('plate', () => { sfx('drum'); cam.aim(160, this.endY, this.endZ, 1.2); });
  }
  // 혼불 궤적: 앞으로 빠르게 떴다가 정점에서 느려지고 무덤으로 내리꽂힌다
  wisp(t) {
    const n = this.necro, tipX = 96 + (n ? n.tip[0] * 1.5 : 6), tipY = 142 + (n ? n.tip[1] * 1.5 : -20);
    const k = clamp((t - this.T.throw) / (this.T.land - this.T.throw)), kx = ease.outQuad(k);
    return { x: lerp(tipX, 160, kx), y: lerp(tipY, 130, k * k) - Math.sin(Math.min(1, kx * 1.05) * Math.PI) * 30, k };
  }
  draw(ctx, v0) {
    this.cam.present(ctx, v0, (g, v) => this.paint(g, v));
    // 화면 전체를 하얗게 덮지 않고, 살짝 밝아지기만 한다
    if (this.flash > 0) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = this.flash * 0.35; ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W * v0.S, H * v0.S); ctx.restore(); }
    if (this.t > this.T.plate) this.drawPlate(ctx, v0, this.t - this.T.plate);
  }
  paint(ctx, v) {
    const T = this.T, t = this.t, z = this.z;
    const fade = clamp((t - this.t0) / 0.45);
    ctx.save(); ctx.imageSmoothingEnabled = false; ctx.globalAlpha = fade;
    ctx.drawImage(this.bg, Math.round(-v.cx * v.S), Math.round(-v.cy * v.S), W * v.S, H * v.S);
    if (this.bgRed && T.bolt && t > T.bolt) { ctx.globalAlpha = fade * clamp((t - T.bolt) / 1.2); ctx.drawImage(this.bgRed, Math.round(-v.cx * v.S), Math.round(-v.cy * v.S), W * v.S, H * v.S); }
    ctx.restore();
    if (this.dark > 0) D.rect(ctx, v, 0, 0, W, H, '#000000', this.dark);
    this.rain.draw(ctx, v, fade);
    // 묘지기: 웅크림(예비 동작) → 던짐(늘어남) → 출렁이며 제자리
    const n = this.necro, nx = 96, ny = 142;
    if (n) {
      let sy = this.nec.v, lean = 0;
      if (t > T.charge && t < T.throw) { const k = ease.outQuad((t - T.charge) / (T.throw - T.charge)); sy = 1 - 0.12 * k; lean = -0.1 * k; }
      else if (t >= T.throw) lean = 0.14 * Math.exp(-(t - T.throw) * 5) * Math.cos((t - T.throw) * 9);
      const sx = 1 / Math.sqrt(sy), cast = t > T.throw - 0.05 && t < T.throw + 0.35;
      const fr = n.frames[cast ? (n.animations.walk.frames[1] ?? 0) : n.animations.idle.frames[Math.floor(t * 4) % n.animations.idle.frames.length]];
      ctx.save(); ctx.imageSmoothingEnabled = false; ctx.globalAlpha = fade;
      ctx.translate(Math.round((nx - v.cx) * v.S), Math.round((ny - (n.stage.float ? 3 + Math.sin(t * 2.2) : 0) - v.cy) * v.S));
      ctx.rotate(lean); ctx.scale(v.S * 1.5 * sx, v.S * 1.5 * sy);
      ctx.drawImage(fr.img, -n.ax, -n.ay); ctx.restore();
      const tipX = nx + n.tip[0] * 1.5, tipY = ny + n.tip[1] * 1.5;
      const charge = t > T.charge && t < T.throw ? (t - T.charge) / (T.throw - T.charge) : 0;
      D.glow(ctx, v, tipX, tipY, 5 + charge * 9, t < T.throw && t > T.charge ? '#9ae64a' : n.stage.glow, (0.5 + charge * 0.5) * fade);
      if (charge > 0) for (let i = 0; i < 3; i++) { const a = t * 9 + i * 2.1, r = 9 * (1 - charge); D.rect(ctx, v, tipX + Math.cos(a) * r, tipY + Math.sin(a) * r, 1, 1, '#d8ffb0'); }
    }
    // 혼불
    if (t > T.throw && t < T.land) {
      const p = this.wisp(t);
      D.glow(ctx, v, p.x, p.y, 10, '#9ae64a', 0.8); D.disc(ctx, v, p.x, p.y, 2.2, '#d8ffb0');
      for (let i = 0; i < 3; i++) { const a = t * 14 + i * 2.1; D.rect(ctx, v, p.x + Math.cos(a) * 4, p.y + Math.sin(a) * 2.5, 1, 1, '#d8ffb0'); }
    }
    // 착지한 혼불이 땅속으로 번진다(초록 핏줄)
    if (t > T.land && t < T.burst) { const k = clamp((t - T.land) / 0.6), a = 0.7 - clamp((t - T.land) / 2) * 0.4; for (let i = 0; i < 6; i++) { const an = i * 1.05 + 0.3, l = 6 + k * 14; D.line(ctx, v, 160, 131, 160 + Math.cos(an) * l, 131 + Math.sin(an) * l * 0.3, '#9ae64a', 1, a * 0.6); } }
    // 빛 알갱이
    for (const m of this.motes) D.rect(ctx, v, m.x, m.y, 1, 1, this.col, 1 - m.t / m.life);
    // 무덤: 점점 세게 들썩이고 비석이 흔들린다
    const burst = t > T.burst, rk = t > T.rumble && !burst ? (t - T.rumble) / (T.burst - T.rumble) : 0;
    const lift = rk ? (1 + rk * 2.5) * (0.6 + Math.sin(t * 21) * 0.25 + Math.sin(t * 33 + 1) * 0.15) : 0;
    const tp = burst ? (() => { const d = t - T.burst; return d < 0.32 ? ease.inQuad(d / 0.32) : 1 - Math.exp(-(d - 0.32) * 10) * Math.abs(Math.sin((d - 0.32) * 22)) * 0.12; })() : 0;
    drawGrave(ctx, v, 160, 132, 1, { lift, hole: burst, crack: T.bolt ? clamp((t - T.bolt) / 0.5) : rk * 0.6, col: this.col, sox: rk ? Math.round(Math.sin(t * 27) * rk * 1.6) : 0, topple: tp });
    for (const [i, c] of this.cands.entries()) drawCandle(ctx, v, c.x, c.y, this.col, t - c.t0, t, i, c.w.v);
    // 벼락
    if (T.bolt && t > T.bolt && t < T.bolt + 0.4) { const a = 1 - (t - T.bolt) / 0.4; D.bolt(ctx, v, 150 + (this.res.no % 20), -4, 160, 104, Math.floor(t * 30), '#fff', 2, 6); D.bolt(ctx, v, 150 + (this.res.no % 20), -4, 160, 104, Math.floor(t * 30) + 1, this.col, 1, 6); D.glow(ctx, v, 160, 104, 34 * a, this.col, 0.8 * a); }
    // 손 두 개가 먼저 흙을 할퀴며 나온다
    if (t > T.hands && t < T.burst + 0.05) { const k = clamp((t - T.hands) / (T.burst - T.hands)); drawHand(ctx, v, 152, 132, ease.outCubic(clamp(k * 1.6)), t, true); drawHand(ctx, v, 167, 133, ease.outCubic(clamp(k * 1.6 - 0.45)), t + 0.3, false); }
    // 좀비
    if (z.up) {
      const rev = z.rev > 0 && t > z.rev, wt = rev ? clamp(1 - (t - z.rev) / 0.45) : 0;
      if (rev) this.drawRays(ctx, v, t - z.rev);
      const breath = z.landed ? 1 + Math.sin(t * 2.6) * 0.015 : 1, sy = z.sq.v * breath, sx = 1 / Math.sqrt(z.sq.v);
      if (rev) D.glow(ctx, v, 160, 120, 22 + this.rank * 5, this.col, 0.22 + 0.05 * Math.sin(t * 3));
      D.ellipse(ctx, v, 160, 133, 9 * (1 - Math.min(0.6, -z.y / 60)), 2, '#000000', 0.35);
      drawZombie(ctx, v, this.sp, 160, 132 + z.y, { mode: rev ? 'color' : 'sil', frame: rev ? idleFrame(this.sp, t) : 0, flash: wt, sx: sx * 2, sy: sy * 2 });
    }
    this.fx.draw(ctx, v);
  }
  // 영웅 이상은 등 뒤로 빛줄기가 천천히 돈다
  drawRays(ctx, v, tt) {
    if (this.rank < 2) return;
    const a = Math.min(1, tt / 0.4), n = 6 + this.rank * 2, rot = tt * 0.35;
    const op = ctx.globalCompositeOperation; ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < n; i++) { const an = rot + (i / n) * TAU; D.line(ctx, v, 160 + Math.cos(an) * 8, 116 + Math.sin(an) * 8, 160 + Math.cos(an) * 60, 116 + Math.sin(an) * 60, this.col, 3, 0.1 * a); }
    ctx.globalCompositeOperation = op;
  }
  // 띠가 튕기며 들어오고, 이름이 떠오르고, 등급 도장이 쿵 찍힌다
  drawPlate(ctx, v, tt) {
    const r = ROSTER[this.res.no], g = GRADES[r[0]];
    const y0 = 140, k = ease.outBack(clamp(tt / 0.4), 1.2), x1 = lerp(-W - 20, 0, k);
    for (let i = 0; i < 26; i++) D.rect(ctx, v, x1 + i * 0.25 - 10, y0 + i, W + 20, 1, i < 2 || i > 23 ? g.color : '#140a10', i < 2 || i > 23 ? 1 : 0.86);
    if (tt > 0.18) {
      const a = clamp((tt - 0.18) / 0.2), dy = (1 - ease.outCubic(a)) * 5;
      D.text(ctx, v, this.sp.name, 160, y0 + 15 + dy, '#fff', { big: true, a });
      if (tt > 0.3) { const b = clamp((tt - 0.3) / 0.2); D.text(ctx, v, `${ROLES[r[1]].name} · ${ELEMENTS[r[2]].name} · No.${String(this.res.no).padStart(3, '0')}`, 160, y0 + 25 + (1 - b) * 3, '#b8a49a', { a: b }); }
    }
    // 등급 도장: 크게 떨어져 쿵 찍히고 살짝 튕긴다
    if (tt > 0.42) {
      const d = tt - 0.42, s = d < 0.12 ? lerp(2.4, 0.9, ease.inQuad(d / 0.12)) : 1 + Math.exp(-(d - 0.12) * 9) * Math.sin((d - 0.12) * 30) * -0.1;
      if (d >= 0.12) this.once('stamp', () => { sfx('heavy', 0.6); this.cam.punch(0.5); });
      this.stamp(ctx, v, 46, y0 + 12, s, clamp(d / 0.08), () => { D.frame(ctx, v, 30, y0 + 3, 32, 14, g.color); D.rect(ctx, v, 31, y0 + 4, 30, 12, '#140a10', 0.8); D.text(ctx, v, g.name, 46, y0 + 15, g.color); });
    }
    if (tt > 0.6) {
      const d = tt - 0.6, s = d < 0.25 ? ease.outBack(clamp(d / 0.25), 3) : 1 + Math.sin(tt * 6) * 0.04;
      if (this.res.isNew) this.stamp(ctx, v, 276, y0 + 12, s, 1, () => { D.frame(ctx, v, 262, y0 + 3, 28, 14, '#ff5a5a'); D.rect(ctx, v, 263, y0 + 4, 26, 12, '#140a10', 0.8); D.text(ctx, v, 'NEW', 276, y0 + 15, '#ff5a5a'); });
      else D.text(ctx, v, `혼백 조각 +${this.res.shards}`, 276, y0 + 15 - (1 - clamp(d / 0.2)) * 4, '#a0ffe8', { a: clamp(d / 0.2) });
    }
  }
  stamp(ctx, v, x, y, s, a, fn) {
    ctx.save(); ctx.globalAlpha = a; const px = (x - v.cx) * v.S, py = (y - v.cy) * v.S;
    ctx.translate(px, py); ctx.scale(s, s); ctx.translate(-px, -py); fn(); ctx.restore();
  }
}

// ── 10회: 무덤 열 기가 낮은 등급부터 튀어나오고, 가장 높은 하나는 카메라가 다가가 풀 연출로 넘긴다 ──
export class Grave10Scene {
  constructor(results, Z, necro) {
    this.res = results; this.Z = Z; this.necro = necro;
    this.bg = paintNight(results.reduce((a, r) => a + r.no, 0), false);
    this.rain = new Rain(60, 3); this.fx = new Fx(5); this.t = 0; this.done = false; this.hold = 0;
    this.cam = new Cam(160, 104, 1.4); this.cam.aim(160, 114, 1.2, 1.2);
    const order = results.map((r, i) => i).sort((a, b) => RANK(results[a].grade) - RANK(results[b].grade));
    const best = order[order.length - 1];
    this.bestIdx = RANK(results[best].grade) >= 2 ? best : -1;
    this.slots = results.map((r, i) => ({ r, x: 48 + (i % 5) * 56, y: i < 5 ? 122 : 160, sp: Z.byNo[r.no], col: CANDLE[r.grade], rank: RANK(r.grade), t0: 0, zy: 0, vy: 0, air: false, landed: false, rev: -1, sq: new Wobble(320, 11), cw: new Wobble(500, 12) }));
    // 묘지기의 초록 물결이 왼쪽에서 오른쪽으로 땅을 훑고, 그 뒤로 무덤이 차례로 깨어난다
    let tt = 1.0; for (const i of order) { if (i === this.bestIdx) continue; this.slots[i].t0 = tt; tt += 0.24 + this.slots[i].rank * 0.1; }
    this.endSmall = tt + 0.5;
    if (this.bestIdx >= 0) this.slots[this.bestIdx].t0 = Infinity;
    this.full = null; this.fired = {};
  }
  skip() { if (this.full) { this.full.skip(); return; } this.done = true; }
  once(k, fn) { if (!this.fired[k]) { this.fired[k] = true; fn(); } }
  update(rdt) {
    if (this.full) { this.full.update(rdt); if (this.full.done) this.done = true; return; }
    this.cam.update(rdt); this.rain.update(rdt);
    if (this.hold > 0) { this.hold -= rdt; return; }
    const dt = rdt; this.t += dt; const t = this.t;
    this.fx.update(dt);
    if (t > 0.45) this.once('wave', () => { sfx('summon'); this.fx.ring(40, 150, 40, '#9ae64a', 0.7, 1.5); });
    for (const [i, s] of this.slots.entries()) {
      s.sq.update(dt); s.cw.update(dt);
      if (t > s.t0 - 0.35) this.once('cand' + i, () => { s.cw.kick(1.9); sfx('candle', 0.5); });
      if (t > s.t0) this.once('pop' + i, () => {
        sfx(s.rank >= 2 ? 'reveal' : 'dig'); s.air = true; s.vy = -95 - s.rank * 10; s.sq.kick(1.4);
        this.fx.debris(s.x, s.y - 2, 8, { ramp: ['#1a1210', '#3a2c2a', '#4e3a34', '#64503e', '#7a6450'], max: 70, fy: s.y + 2 });
        this.fx.light(s.x, s.y - 10, 14 + s.rank * 3, s.col, 0.8, 0.35);
        this.cam.punch(0.35 + s.rank * 0.15); this.cam.shake(0.12 + s.rank * 0.06);
        this.cam.aim(lerp(160, s.x, 0.15), 114, 1.23, 1.5);
        if (s.rank >= 2) this.hold = 0.05;
      });
      if (s.air) {
        s.vy += 420 * dt; s.zy += s.vy * dt; s.sq.v = 1 + Math.min(0.35, Math.abs(s.vy) / 330); s.sq.vel = 0;
        if (s.zy >= 0 && s.vy > 0) { s.zy = 0; s.air = false; s.landed = true; s.sq.kick(0.68); s.rev = t + 0.08; this.fx.puff(s.x, s.y, 4, { color: '#4a3c38', size: 3, speed: 18, alpha: 0.45 }); sfx('hit', 0.4); }
      }
      if (s.rev > 0 && t > s.rev) this.once('rev' + i, () => { s.sq.kick(1.15); this.fx.sparks(s.x, s.y - 10, 4 + s.rank * 4, { ramp: [s.col, '#fff'], max: 60, up: 30, fy: s.y + 2 }); });
    }
    // 마지막: 가장 높은 무덤으로 카메라가 다가간 뒤 풀 연출로
    if (this.bestIdx >= 0 && t > this.endSmall - 0.6) {
      const b = this.slots[this.bestIdx];
      this.once('focus', () => { sfx('warn'); this.cam.aim(b.x, b.y - 14, 2.6, 2.6); });
      if (Math.random() < dt * 30) this.fx.debris(b.x + (Math.random() - 0.5) * 12, b.y - 1, 1, { ramp: ['#1a1210', '#3a2c2a', '#4e3a34', '#64503e', '#7a6450'], max: 30, fy: b.y + 2 });
      this.cam.trauma = Math.max(this.cam.trauma, 0.25);
    }
    if (t > this.endSmall && !this.full) {
      if (this.bestIdx >= 0) this.full = new GraveScene(this.res[this.bestIdx], this.Z, this.necro, { fromZoom: 1.9 });
      else if (t > this.endSmall + 1.2) this.done = true;
    }
  }
  get atPlate() { return this.full ? this.full.atPlate : this.t > this.endSmall; }
  draw(ctx, v0) {
    if (this.full) { this.full.draw(ctx, v0); return; }
    this.cam.present(ctx, v0, (g, v) => this.paint(g, v));
    if (this.bestIdx >= 0 && this.t > this.endSmall - 0.25) { ctx.save(); ctx.globalAlpha = clamp((this.t - (this.endSmall - 0.25)) / 0.25); ctx.fillStyle = '#07060f'; ctx.fillRect(0, 0, W * v0.S, H * v0.S); ctx.restore(); }
  }
  paint(ctx, v) {
    const t = this.t, fade = clamp(t / 0.5);
    ctx.save(); ctx.imageSmoothingEnabled = false; ctx.globalAlpha = fade; ctx.drawImage(this.bg, Math.round(-v.cx * v.S), Math.round(-v.cy * v.S), W * v.S, H * v.S); ctx.restore();
    this.rain.draw(ctx, v, fade);
    // 초록 물결이 땅을 훑는다
    if (t > 0.45 && t < 1.6) { const x = lerp(20, 320, (t - 0.45) / 1.15); D.glow(ctx, v, x, 142, 16, '#9ae64a', 0.5); for (let i = 0; i < 4; i++) D.rect(ctx, v, x - i * 6, 140 + Math.sin(x * 0.3 + i) * 10, 2, 1, '#d8ffb0', 0.8 - i * 0.2); }
    // 높은 등급 무덤은 차례가 오기 전부터 비석 틈으로 빛이 샌다
    for (const s of this.slots) {
      const k = t - s.t0, open = k > 0, near = !open && s.t0 - t < 0.6;
      const lift = near ? (1 - (s.t0 - t) / 0.6) * (1.2 + Math.sin(t * 25) * 0.6) : 0;
      drawGrave(ctx, v, s.x, s.y, 0.6, { hole: open, lift, crack: s.rank >= 2 && t > 0.8 ? 0.5 : 0, col: s.col, sox: near ? Math.round(Math.sin(t * 30) * 0.8) : 0 });
      drawCandle(ctx, v, s.x - 12, s.y + 2, s.col, t > s.t0 - 0.35 ? 1 : 0, t, s.x, s.cw.v);
      if (open) {
        const rev = s.rev > 0 && t > s.rev, fl = rev ? clamp(1 - (t - s.rev) / 0.3) : 0, sy = s.sq.v * (s.landed ? 1 + Math.sin(t * 2.6 + s.x) * 0.02 : 1), sx = 1 / Math.sqrt(s.sq.v);
        if (rev) D.glow(ctx, v, s.x, s.y - 8, 10 + s.rank * 3, s.col, 0.3);
        D.ellipse(ctx, v, s.x, s.y + 1, 5, 1.2, '#000000', 0.35);
        drawZombie(ctx, v, s.sp, s.x, s.y + s.zy, { mode: rev ? 'color' : 'sil', frame: rev ? idleFrame(s.sp, t + s.x) : 0, flash: fl, sx: 1.2 * sx, sy: 1.2 * sy });
        if (rev && s.r.isNew) { const d = t - s.rev, sc = d < 0.25 ? ease.outBack(clamp(d / 0.25), 3) : 1; if (sc > 0.3) D.text(ctx, v, 'NEW', s.x + 12, s.y - 16 - (1 - Math.min(1, sc)) * 4, '#ff5a5a', { a: Math.min(1, sc) }); }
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

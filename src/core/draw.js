// 월드 좌표로 그리는 작은 도구들. v = { S, cx, cy } (S = 월드 1px당 화면 px).
// 픽셀아트 규칙(pixelfx 가이드): 모든 도형은 월드 1px 격자에 딱 맞춘 단단한 사각형으로만 칠한다.
// 안티에일리어싱·벡터 곡선·부드러운 그라데이션 없음. 투명도는 연기·빛처럼 '진짜 반투명'이 필요한 곳에만,
// 빛은 계단식으로 끊어지는 동심원을 가산(lighter)으로 겹친다.
import { TAU, Rng } from './math.js';
import { toCss } from './color.js';

export const css = (c) => (typeof c === 'string' ? c : toCss(c));
export const X = (v, x) => (x - v.cx) * v.S;
export const Y = (v, y) => (y - v.cy) * v.S;
// 월드 픽셀 격자 위 정수 칸 → 화면 px
const gx = (v, i) => (i - v.cx) * v.S;
const gy = (v, j) => (j - v.cy) * v.S;
// 카메라 소수점까지 포함한 격자: 칸 i는 화면에서 (i - cx)*S. 칸 번호는 반올림.
const cell = (x) => Math.round(x);

function begin(ctx, c, a) { ctx.globalAlpha = a; ctx.fillStyle = css(c); ctx.beginPath(); }
function end(ctx) { ctx.fill(); ctx.globalAlpha = 1; }
// 한 줄(span) 채우기: 경로에 사각형을 쌓았다 한 번에 칠한다 → 겹쳐도 반투명이 두 번 칠해지지 않는다
const span = (ctx, v, i0, i1, j) => { if (i1 >= i0) ctx.rect(gx(v, i0), gy(v, j), (i1 - i0 + 1) * v.S, v.S); };

export function rect(ctx, v, x, y, w, h, c, a = 1) {
  if (w <= 0 || h <= 0) return;
  const i0 = cell(x), j0 = cell(y), i1 = Math.max(i0 + 1, cell(x + w)), j1 = Math.max(j0 + 1, cell(y + h));
  ctx.globalAlpha = a; ctx.fillStyle = css(c); ctx.fillRect(gx(v, i0), gy(v, j0), (i1 - i0) * v.S, (j1 - j0) * v.S); ctx.globalAlpha = 1;
}
// 사각형 테두리(1px 두께)
export function frame(ctx, v, x, y, w, h, c, a = 1) {
  const i0 = cell(x), j0 = cell(y), i1 = cell(x + w) - 1, j1 = cell(y + h) - 1;
  begin(ctx, c, a);
  span(ctx, v, i0, i1, j0); span(ctx, v, i0, i1, j1);
  for (let j = j0 + 1; j < j1; j++) { span(ctx, v, i0, i0, j); span(ctx, v, i1, i1, j); }
  end(ctx);
}
// 꽉 찬 타원·원: 칸 중심이 타원 안에 드는 칸만 칠한다(행마다 가로 구간 하나)
function ellipseSpans(ctx, v, x, y, rx, ry) {
  let any = false;
  for (let j = Math.floor(y - ry); j <= Math.ceil(y + ry); j++) {
    const dy = j + 0.5 - y, t = 1 - (dy * dy) / (ry * ry); if (t < 0) continue;
    const hw = rx * Math.sqrt(t), i0 = Math.ceil(x - hw - 0.5), i1 = Math.floor(x + hw - 0.5);
    if (i1 >= i0) { span(ctx, v, i0, i1, j); any = true; }
  }
  if (!any) span(ctx, v, Math.floor(x), Math.floor(x), Math.floor(y));
}
export function disc(ctx, v, x, y, r, c, a = 1) {
  if (r <= 0 || a <= 0) return;
  begin(ctx, c, a);
  ellipseSpans(ctx, v, x, y, r, r);
  end(ctx);
}
export function ellipse(ctx, v, x, y, rx, ry, c, a = 1, stroke = 0) {
  if (rx <= 0 || ry <= 0 || a <= 0) return;
  begin(ctx, c, a);
  if (!stroke) { ellipseSpans(ctx, v, x, y, rx, ry); end(ctx); return; }
  // 테두리: 바깥 타원 구간에서 안쪽 타원 구간을 뺀 나머지
  const w = Math.max(1, Math.round(stroke)), irx = rx - w, iry = ry - w;
  for (let j = Math.floor(y - ry); j <= Math.ceil(y + ry); j++) {
    const dy = j + 0.5 - y, t = 1 - (dy * dy) / (ry * ry); if (t < 0) continue;
    const hw = rx * Math.sqrt(t), o0 = Math.ceil(x - hw - 0.5), o1 = Math.floor(x + hw - 0.5); if (o1 < o0) continue;
    const ti = irx > 0 && iry > 0 ? 1 - (dy * dy) / (iry * iry) : -1;
    if (ti < 0) { span(ctx, v, o0, o1, j); continue; }
    const hi = irx * Math.sqrt(ti), n0 = Math.ceil(x - hi - 0.5), n1 = Math.floor(x + hi - 0.5);
    if (n1 < n0) { span(ctx, v, o0, o1, j); continue; }
    span(ctx, v, o0, Math.min(n0 - 1, o1), j); span(ctx, v, Math.max(n1 + 1, o0), o1, j);
    if (n0 - 1 < o0) span(ctx, v, o0, o0, j);
    if (n1 + 1 > o1) span(ctx, v, o1, o1, j);
  }
  end(ctx);
}
// 브레젠험 선. 두께 w는 정수 칸(1 이상)의 붓.
function plotLine(ctx, v, x0, y0, x1, y1, w) {
  let i0 = cell(x0 - 0.5), j0 = cell(y0 - 0.5); const i1 = cell(x1 - 0.5), j1 = cell(y1 - 0.5);
  const di = Math.abs(i1 - i0), dj = -Math.abs(j1 - j0), si = i0 < i1 ? 1 : -1, sj = j0 < j1 ? 1 : -1;
  let err = di + dj, n = 0;
  const b = Math.max(1, Math.round(w)), o = Math.floor((b - 1) / 2);
  for (;;) {
    ctx.rect(gx(v, i0 - o), gy(v, j0 - o), b * v.S, b * v.S);
    if ((i0 === i1 && j0 === j1) || n++ > 2000) break;
    const e2 = 2 * err;
    if (e2 >= dj) { err += dj; i0 += si; }
    if (e2 <= di) { err += di; j0 += sj; }
  }
}
export function line(ctx, v, x0, y0, x1, y1, c, w = 1, a = 1) {
  if (a <= 0) return;
  begin(ctx, c, a); plotLine(ctx, v, x0, y0, x1, y1, w); end(ctx);
}
export function poly(ctx, v, pts, c, w = 1, a = 1) {
  if (pts.length < 2 || a <= 0) return;
  begin(ctx, c, a);
  for (let i = 1; i < pts.length; i++) plotLine(ctx, v, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], w);
  end(ctx);
}
// 가산 광원: 계단식 동심원 4겹(바깥은 옅고 안쪽일수록 진하게 겹쳐짐)
const GLOW_STEPS = [1, 0.72, 0.48, 0.26];
export function glow(ctx, v, x, y, r, c, k = 0.6) {
  if (r <= 0.5 || k <= 0.01) return;
  const op = ctx.globalCompositeOperation; ctx.globalCompositeOperation = 'lighter';
  const a = Math.min(1, k) * 0.32;
  for (const s of GLOW_STEPS) { const rr = r * s; if (rr < 0.6) continue; begin(ctx, c, a); ellipseSpans(ctx, v, x, y, rr, rr); end(ctx); }
  ctx.globalCompositeOperation = op;
}
// 번개: 시드가 같으면 같은 모양, 시드를 바꾸면 꿈틀댄다
export function boltPts(x0, y0, x1, y1, seed, jag = 4, seg = 8) {
  const r = new Rng(seed), pts = [[x0, y0]];
  const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
  for (let i = 1; i < seg; i++) {
    const u = i / seg, o = r.range(-1, 1) * jag * Math.sin(u * Math.PI);
    pts.push([x0 + dx * u + nx * o, y0 + dy * u + ny * o]);
  }
  pts.push([x1, y1]); return pts;
}
export function bolt(ctx, v, x0, y0, x1, y1, seed, c = '#bfe4ff', w = 1.2, jag = 4) {
  const pts = boltPts(x0, y0, x1, y1, seed, jag, Math.max(4, Math.round(Math.hypot(x1 - x0, y1 - y0) / 5)));
  poly(ctx, v, pts, c, 3, 0.55); poly(ctx, v, pts, '#ffffff', 1);
  glow(ctx, v, (x0 + x1) / 2, (y0 + y1) / 2, Math.hypot(x1 - x0, y1 - y0) * 0.35 + 4, c, 0.25);
  return pts;
}
// 호(무기 궤적 등): 각도를 따라 칸을 찍는다
export function arcPx(ctx, v, x, y, rad, a0, a1, c, w = 1, a = 1, squash = 1) {
  if (a <= 0 || rad <= 0) return;
  begin(ctx, c, a);
  const n = Math.max(4, Math.ceil(Math.abs(a1 - a0) * rad * 1.5));
  let px, py;
  for (let i = 0; i <= n; i++) {
    const t = a0 + ((a1 - a0) * i) / n, qx = x + Math.cos(t) * rad, qy = y + Math.sin(t) * rad * squash;
    if (px !== undefined) plotLine(ctx, v, px, py, qx, qy, w); px = qx; py = qy;
  }
  end(ctx);
}

// 문자열로 그린 작은 픽셀 그림. 회전은 월드 1px 해상도에서 미리 돌린 그림(16방향)을 쓴다 → 큰 픽셀이 비스듬히 서는 일이 없다.
const cache = new Map();
export function pixmap(rows, pal) {
  const key = rows.join('|') + JSON.stringify(pal);
  let c = cache.get(key); if (c) return c;
  const h = rows.length, w = Math.max(...rows.map((r) => r.length));
  const cv = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  if (!cv) { c = { w, h, img: null }; cache.set(key, c); return c; }
  cv.width = w; cv.height = h; const g = cv.getContext('2d');
  rows.forEach((row, y) => [...row].forEach((ch, x) => { if (pal[ch]) { g.fillStyle = css(pal[ch]); g.fillRect(x, y, 1, 1); } }));
  c = { w, h, img: cv, rot: [] }; cache.set(key, c); return c;
}
const ROT_N = 16;
function rotated(pm, k) {
  if (pm.rot[k]) return pm.rot[k];
  const ang = (k / ROT_N) * TAU, src = pm.img.getContext('2d').getImageData(0, 0, pm.w, pm.h).data;
  const D = Math.ceil(Math.hypot(pm.w, pm.h)) + 2, c = document.createElement('canvas'); c.width = c.height = D;
  const g = c.getContext('2d'), out = g.createImageData(D, D), cs = Math.cos(-ang), sn = Math.sin(-ang);
  // 역방향 최근접 샘플링(1px 해상도에서 회전)
  for (let y = 0; y < D; y++) for (let x = 0; x < D; x++) {
    const dx = x + 0.5 - D / 2, dy = y + 0.5 - D / 2;
    const sx = Math.floor(dx * cs - dy * sn + pm.w / 2), sy = Math.floor(dx * sn + dy * cs + pm.h / 2);
    if (sx < 0 || sy < 0 || sx >= pm.w || sy >= pm.h) continue;
    const i = (sy * pm.w + sx) * 4, o = (y * D + x) * 4;
    for (let q = 0; q < 4; q++) out.data[o + q] = src[i + q];
  }
  g.putImageData(out, 0, 0);
  return (pm.rot[k] = { img: c, D });
}
export function sprite(ctx, v, pm, x, y, o = {}) {
  if (!pm.img) return;
  ctx.save(); ctx.globalAlpha = o.a ?? 1; ctx.imageSmoothingEnabled = false;
  const sx = (o.sx ?? 1) * (o.flip ? -1 : 1), sy = o.sy ?? 1, S = v.S;
  if (o.rot) {
    const k = ((Math.round((o.rot / TAU) * ROT_N) % ROT_N) + ROT_N) % ROT_N, r = rotated(pm, k);
    // 회전 중심(ax, ay)을 그림 중심 기준으로 옮겨 맞춘다
    const ox = (o.ax ?? pm.w / 2) - pm.w / 2, oy = (o.ay ?? pm.h / 2) - pm.h / 2, a = (k / ROT_N) * TAU;
    const rx = ox * Math.cos(a) - oy * Math.sin(a), ry = ox * Math.sin(a) + oy * Math.cos(a);
    const i = cell(x - rx - r.D / 2), j = cell(y - ry - r.D / 2);
    ctx.translate(gx(v, i) + (sx < 0 ? r.D * S : 0), gy(v, j)); ctx.scale(sx * S, sy * S);
    ctx.drawImage(r.img, 0, 0);
  } else {
    const i = cell(x - (o.ax ?? pm.w / 2) * Math.abs(sx)), j = cell(y - (o.ay ?? pm.h / 2) * sy);
    ctx.translate(gx(v, i) + (sx < 0 ? pm.w * S * -sx : 0), gy(v, j)); ctx.scale(sx * S, sy * S);
    ctx.drawImage(pm.img, 0, 0);
  }
  ctx.restore();
}

// 픽셀 글꼴 글자: 월드 1px 해상도로 그린 뒤 반투명 가장자리를 0/1로 자르고 1px 외곽선을 둘러 캐시한다.
const tcache = new Map();
export function textPx(txt, color, big = false) {
  const key = `${txt}|${color}|${big}`; let t = tcache.get(key); if (t) return t;
  if (typeof document === 'undefined') return null;
  const font = big ? '10px Galmuri9' : '8px Galmuri7';
  const ready = !document.fonts || document.fonts.check(font);
  const m = document.createElement('canvas').getContext('2d'); m.font = font;
  const w = Math.ceil(m.measureText(txt).width) + 4, h = big ? 14 : 11;
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  g.font = font; g.textBaseline = 'top'; g.fillStyle = '#fff'; g.fillText(txt, 2, 2);
  const id = g.getImageData(0, 0, w, h), d = id.data, on = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) on[i] = d[i * 4 + 3] >= 110 ? 1 : 0;
  const col = parseCss(color), out = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, o = i * 4;
    if (on[i]) { out.data[o] = col[0]; out.data[o + 1] = col[1]; out.data[o + 2] = col[2]; out.data[o + 3] = 255; continue; }
    let near = 0; for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < w && yy < h && on[yy * w + xx]) { near = 1; break; } }
    if (near) { out.data[o] = 26; out.data[o + 1] = 12; out.data[o + 2] = 20; out.data[o + 3] = 255; }
  }
  g.clearRect(0, 0, w, h); g.putImageData(out, 0, 0);
  t = { img: c, w, h };
  if (ready) tcache.set(key, t);
  return t;
}
function parseCss(c) {
  if (Array.isArray(c)) return c;
  if (c[0] === '#') { let h = c.slice(1); if (h.length === 3) h = [...h].map((q) => q + q).join(''); const n = parseInt(h, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  const m = c.match(/\d+/g); return m ? m.slice(0, 3).map(Number) : [255, 255, 255];
}
export function text(ctx, v, txt, x, y, color = '#fff', o = {}) {
  const t = textPx(txt, color, o.big); if (!t) return;
  const sc = Math.max(1, Math.round(o.scale || 1));
  ctx.save(); ctx.imageSmoothingEnabled = false; ctx.globalAlpha = o.a ?? 1;
  const i = cell(x - (t.w * sc) / 2), j = cell(y - t.h * sc + 2);
  ctx.drawImage(t.img, gx(v, i), gy(v, j), t.w * sc * v.S, t.h * sc * v.S);
  ctx.restore();
}

// 월드 좌표로 그리는 작은 도구들. v = { S, cx, cy } (S = 월드 1px당 화면 px).
import { TAU, Rng } from './math.js';
import { toCss } from './color.js';

export const css = (c) => (typeof c === 'string' ? c : toCss(c));
export const X = (v, x) => (x - v.cx) * v.S;
export const Y = (v, y) => (y - v.cy) * v.S;

export function rect(ctx, v, x, y, w, h, c, a = 1) {
  ctx.globalAlpha = a; ctx.fillStyle = css(c); ctx.fillRect(X(v, x), Y(v, y), w * v.S, h * v.S); ctx.globalAlpha = 1;
}
export function disc(ctx, v, x, y, r, c, a = 1) {
  if (r <= 0) return;
  ctx.globalAlpha = a; ctx.fillStyle = css(c); ctx.beginPath(); ctx.arc(X(v, x), Y(v, y), r * v.S, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
}
export function ellipse(ctx, v, x, y, rx, ry, c, a = 1, stroke = 0) {
  if (rx <= 0 || ry <= 0) return;
  ctx.globalAlpha = a; ctx.beginPath(); ctx.ellipse(X(v, x), Y(v, y), rx * v.S, ry * v.S, 0, 0, TAU);
  if (stroke) { ctx.strokeStyle = css(c); ctx.lineWidth = stroke * v.S; ctx.stroke(); } else { ctx.fillStyle = css(c); ctx.fill(); }
  ctx.globalAlpha = 1;
}
export function line(ctx, v, x0, y0, x1, y1, c, w = 1, a = 1) {
  ctx.globalAlpha = a; ctx.strokeStyle = css(c); ctx.lineWidth = w * v.S; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(X(v, x0), Y(v, y0)); ctx.lineTo(X(v, x1), Y(v, y1)); ctx.stroke(); ctx.globalAlpha = 1;
}
export function poly(ctx, v, pts, c, w = 1, a = 1) {
  if (pts.length < 2) return;
  ctx.globalAlpha = a; ctx.strokeStyle = css(c); ctx.lineWidth = w * v.S; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(X(v, pts[0][0]), Y(v, pts[0][1]));
  for (let i = 1; i < pts.length; i++) ctx.lineTo(X(v, pts[i][0]), Y(v, pts[i][1]));
  ctx.stroke(); ctx.globalAlpha = 1;
}
// 가산 광원
export function glow(ctx, v, x, y, r, c, k = 0.6) {
  if (r <= 0 || k <= 0) return;
  const g = ctx.createRadialGradient(X(v, x), Y(v, y), 0, X(v, x), Y(v, y), r * v.S);
  g.addColorStop(0, css(c)); g.addColorStop(1, 'rgba(0,0,0,0)');
  const op = ctx.globalCompositeOperation;
  ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = Math.min(1, k); ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(X(v, x), Y(v, y), r * v.S, 0, TAU); ctx.fill();
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = op;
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
  poly(ctx, v, pts, c, w * 2.2, 0.5); poly(ctx, v, pts, '#ffffff', w);
  return pts;
}

// 문자열로 그린 작은 픽셀 그림. 캐시해 두고 부드럽게 회전·확대해 그린다.
const cache = new Map();
export function pixmap(rows, pal) {
  const key = rows.join('|') + JSON.stringify(pal);
  let c = cache.get(key); if (c) return c;
  const h = rows.length, w = Math.max(...rows.map((r) => r.length));
  const cv = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  if (!cv) { c = { w, h, img: null }; cache.set(key, c); return c; }
  cv.width = w; cv.height = h; const g = cv.getContext('2d');
  rows.forEach((row, y) => [...row].forEach((ch, x) => { if (pal[ch]) { g.fillStyle = css(pal[ch]); g.fillRect(x, y, 1, 1); } }));
  c = { w, h, img: cv }; cache.set(key, c); return c;
}
export function sprite(ctx, v, pm, x, y, o = {}) {
  if (!pm.img) return;
  ctx.save(); ctx.globalAlpha = o.a ?? 1;
  ctx.translate(X(v, x), Y(v, y)); if (o.rot) ctx.rotate(o.rot);
  ctx.scale((o.sx ?? 1) * (o.flip ? -1 : 1) * v.S, (o.sy ?? 1) * v.S);
  ctx.drawImage(pm.img, -(o.ax ?? pm.w / 2), -(o.ay ?? pm.h / 2));
  ctx.restore();
}

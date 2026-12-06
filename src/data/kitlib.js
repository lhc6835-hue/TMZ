// 좀비 기술 공용 부품: 소품 픽셀 그림과 연출 헬퍼. 동작(윈드업·궤적)은 각 키트가 따로 갖는다.
import { R, clamp, lerp, TAU, ease } from '../core/math.js';
import { RAMP } from '../core/color.js';
import { sfx } from '../core/audio.js';
import * as D from '../core/draw.js';

// ── 작은 소품 픽셀 그림 ──
export const PM = {
  bone: () => D.pixmap(['.ww.', 'wbbw', '.bb.', '.bb.', 'wbbw', '.ww.'], { w: '#fffcf0', b: '#c0b4a0' }),
  shard: () => D.pixmap(['..w', '.bc', 'bc.', 'c..'], { w: '#ffffff', b: '#b3e6f6', c: '#3f86b8' }),
  coin: () => D.pixmap(['.gg.', 'gyyg', 'gyyg', '.gg.'], { g: '#b07e1c', y: '#ffe27a' }),
  plate: () => D.pixmap(['.www.', 'wbbbw', '.www.'], { w: '#ffffff', b: '#c4d4dc' }),
  env: () => D.pixmap(['wwwww', 'wbwbw', 'wwbww'], { w: '#f4ecd8', b: '#a89c80' }),
  envRed: () => D.pixmap(['rrrrr', 'rwrwr', 'rrwrr'], { r: '#e8402a', w: '#ffd0c0' }),
  plane: () => D.pixmap(['w....', 'wwww.', '.wwww', 'ww...'], { w: '#f0f0ea' }),
  scalpel: () => D.pixmap(['wwg', '..g'], { w: '#e6f0f4', g: '#7a8898' }),
  syringe: () => D.pixmap(['gwwwb', '..w..'], { g: '#7a8898', w: '#e8f4ff', b: '#62d86a' }),
  petal: () => D.pixmap(['.p.', 'pPp', '.p.'], { p: '#f070a8', P: '#ffd0e0' }),
  grenade: () => D.pixmap(['.m.', 'ggg', 'gGg', '.g.'], { m: '#a2a2a8', g: '#3e5a2a', G: '#6a8a3a' }),
  dyna: () => D.pixmap(['..y', '.y.', 'rr.', 'rr.', 'rr.'], { y: '#ffe48a', r: '#c8283a' }),
  cuffs: () => D.pixmap(['mm.mm', 'm.m.m', 'mm.mm'], { m: '#b4c0cc' }),
  tray: () => D.pixmap(['.mmmmm.', 'mwwwwwm', '.mmmmm.'], { m: '#7a8898', w: '#d4dce4' }),
  pizza: () => D.pixmap(['bbbbb', 'byryb', 'bbbbb'], { b: '#c8a468', y: '#ffd36a', r: '#c8283a' }),
  slice: () => D.pixmap(['yyy', '.ry', '..y'], { y: '#ffd36a', r: '#c8283a' }),
  ball: () => D.pixmap(['.dd.', 'dmmd', 'dmmd', '.dd.'], { d: '#2a323e', m: '#4a5664' }),
  bag: () => D.pixmap(['.hh.', 'bbbb', 'bbbb'], { h: '#2a1a12', b: '#5a3a24' }),
  book: () => D.pixmap(['rwwr', 'rwwr', 'rrrr'], { r: '#2a66b8', w: '#f4ecd8' }),
  football: () => D.pixmap(['.bb.', 'bwwb', '.bb.'], { b: '#7a3a1c', w: '#f4ecd8' }),
  mush: () => D.pixmap(['.rrr.', 'rwrwr', '.ss.', '.ss.'], { r: '#c8283a', w: '#ffffff', s: '#ecd8a0' }),
  skull: () => D.pixmap(['.www.', 'wwwww', 'w.w.w', 'wwwww', '.w.w.'], { w: '#fffcf0' }),
  crystal: () => D.pixmap(['.w.', 'wpw', 'pPp', 'pPp', '.p.'], { w: '#fbefff', p: '#a064e0', P: '#d6a8ff' }),
  cone: () => D.pixmap(['..o..', '..w..', '.ooo.', '.www.', 'ooooo'], { o: '#ff7a2a', w: '#ffffff' }),
};

// ── 공통 도구(동작이 아니라 연출 부품) ──
export const hp01 = (u) => clamp(u.hp / u.maxHp);
export const head = (u) => ({ x: u.x + 1, y: u.y - u.body.s.frameHeight + 3 });
export function slashArc(B, u, rad, a0, a1, color, w = 2.2, life = 0.16) { const c = u.cp(); B.fx.arc(c.x - rad * 0.4, c.y, rad, a0, a1, color, life, w); sfx('slash'); }
export function lowest(B, n = 1, except) { return B.units.filter((a) => !a.dead && a !== except).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp).slice(0, n); }
export function soundRings(B, x, y, color, n = 3) {
  for (let i = 0; i < n; i++) B.after(i * 0.1, () => B.effect({ dur: 0.5, draw(ctx, v, t) { const k = t / 0.5; D.ellipse(ctx, v, x, y, 6 + k * 40, (6 + k * 40) * 0.55, color, (1 - k) * 0.7, 1); } }));
}
export function healFx(B, a, color = '#62d86a') {
  for (let i = 0; i < 4; i++) {
    const ox = R.range(-5, 5), d = R.range(0, 0.25);
    B.effect({ dur: 0.7 + d, draw(ctx, v, t) { if (t < d) return; const k = (t - d) / 0.7, x = a.x + ox, y = a.y - 6 - k * 10; ctx.globalAlpha = 1; D.rect(ctx, v, x - 1.5, y - 0.5, 3, 1, color, 1 - k); D.rect(ctx, v, x - 0.5, y - 1.5, 1, 3, color, 1 - k); D.glow(ctx, v, x, y, 4, color, 0.4 * (1 - k)); } });
  }
  sfx('heal');
}


// 좀비 001~040의 고유 기술. 좀비마다 자기만의 윈드업·궤적·이펙트를 갖는다(이름만 바꾼 복붙 금지).
// 자세 채널: ox 앞으로, oy 위로, rot 앞으로 숙임(+), sx/sy 가로·세로 늘어남, lean 상체 앞으로 기울기(+).
// 타임라인 키: [시간, 자세, 강성 k, 감쇠 d, 콜백]. k가 크면 스냅, d가 작으면 출렁임.
import { R, clamp, lerp, TAU, ease } from '../core/math.js';
import { RAMP } from '../core/color.js';
import { sfx } from '../core/audio.js';
import * as D from '../core/draw.js';

// ── 작은 소품 픽셀 그림 ──
const PM = {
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
const hp01 = (u) => clamp(u.hp / u.maxHp);
const head = (u) => ({ x: u.x + 1, y: u.y - u.body.s.frameHeight + 3 });
function slashArc(B, u, rad, a0, a1, color, w = 2.2, life = 0.16) { const c = u.cp(); B.fx.arc(c.x - rad * 0.4, c.y, rad, a0, a1, color, life, w); sfx('slash'); }
function lowest(B, n = 1, except) { return B.units.filter((a) => !a.dead && a !== except).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp).slice(0, n); }
function soundRings(B, x, y, color, n = 3) {
  for (let i = 0; i < n; i++) B.after(i * 0.1, () => B.effect({ dur: 0.5, draw(ctx, v, t) { const k = t / 0.5; D.ellipse(ctx, v, x, y, 6 + k * 40, (6 + k * 40) * 0.55, color, (1 - k) * 0.7, 1); } }));
}
function healFx(B, a, color = '#62d86a') {
  for (let i = 0; i < 4; i++) {
    const ox = R.range(-5, 5), d = R.range(0, 0.25);
    B.effect({ dur: 0.7 + d, draw(ctx, v, t) { if (t < d) return; const k = (t - d) / 0.7, x = a.x + ox, y = a.y - 6 - k * 10; ctx.globalAlpha = 1; D.rect(ctx, v, x - 1.5, y - 0.5, 3, 1, color, 1 - k); D.rect(ctx, v, x - 0.5, y - 1.5, 1, 3, color, 1 - k); D.glow(ctx, v, x, y, 4, color, 0.4 * (1 - k)); } });
  }
  sfx('heal');
}

export const KITS = {
  // 001 좀비 — 비틀대는 두 걸음 뒤 덥석
  1: {
    skillCd: 10,
    attack(u, B) {
      u.act([
        [0, { lean: -0.12, sx: 0.94, sy: 1.06, rot: -0.06 }, 120, 12],
        [0.14, { lean: 0.06, ox: 1.6, sy: 0.96, rot: 0.04 }, 240, 14],
        [0.27, { lean: -0.16, sx: 0.92, sy: 1.09 }, 200, 13],
        [0.39, { lean: 0.36, ox: 5.5, sx: 1.22, sy: 0.85 }, 560, 26],
        [0.43, null, 0, 0, () => {
          u.hit(1, { power: 0.35 });
          const c = u.cp();
          B.effect({ dur: 0.14, draw(ctx, v, t) { const k = ease.outQuart(t / 0.14), gap = 4 * (1 - k); D.line(ctx, v, c.x - 3, c.y - 1 - gap, c.x + 2, c.y - gap, '#fffcf0', 1.2, 1 - t / 0.14); D.line(ctx, v, c.x - 3, c.y + 1 + gap, c.x + 2, c.y + gap, '#fffcf0', 1.2, 1 - t / 0.14); } });
        }],
        [0.5, { lean: 0.06, ox: 1.5, sy: 1.03 }, 150, 11],
      ]);
    },
    skill(u, B) {
      u.act([
        [0, { rot: -0.22, oy: 1.4, sy: 1.16, sx: 0.9, lean: -0.15 }, 90, 10],
        [0.35, { rot: -0.1, sy: 1.22, sx: 0.86 }, 500, 9, () => {
          sfx('groan'); const h = head(u); soundRings(B, h.x + 3, h.y + 2, '#c8d0b0');
          for (const a of B.allies(u.x, u.y, 56)) { a.buff({ id: 'horde', t: 5, aspd: 1.3 }); a.body.kick('sy', 3); }
        }],
        [0.9, {}, 120, 10],
      ]);
    },
  },

  // 002 썩은 좀비 — 할퀼수록 부패가 쌓인다
  2: {
    skillCd: 11,
    attack(u, B) {
      u.act([
        [0, { rot: -0.25, oy: 1.2, lean: -0.1, sy: 1.07 }, 110, 12],
        [0.22, { rot: 0.32, oy: -0.4, lean: 0.25, ox: 4, sx: 1.15, sy: 0.9 }, 520, 24, () => {
          const c = u.cp();
          for (let i = 0; i < 3; i++) B.effect({ dur: 0.35, draw(ctx, v, t) { const k = Math.min(1, t / 0.07); D.line(ctx, v, c.x - 4 + i * 2.5, c.y - 5, c.x - 4 + i * 2.5 + 3 * k, c.y - 5 + 8 * k, '#a8e64a', 1, 1 - t / 0.35); } });
          u.hit(0.95, { elem: 'poison', power: 0.3 }); B.status('rot', { n: 1, t: 8 });
        }],
        [0.32, { rot: 0.05, ox: 1 }, 140, 11],
      ]);
    },
    skill(u, B) {
      u.act([
        [0, { sx: 1.22, sy: 0.9, lean: -0.08 }, 60, 8],
        [0.5, { sx: 0.88, sy: 1.1, lean: 0.12 }, 400, 10, () => {
          sfx('goo'); const bx = B.boss.frontX - 6, by = u.y;
          B.status('poison', { n: 3, t: 6 });
          B.effect({ dur: 4, layer: 'back', update(e, dt) { e.acc = (e.acc || 0) + dt; if (e.acc > 0.12) { e.acc = 0; B.fx.puff(bx + R.range(-10, 14), by - R.range(0, 20), 1, { color: '#3f6a1c', hi: '#8ac43a', rise: 4, size: 3.5, alpha: 0.4, life: 1.4 }); } if ((e.tick = (e.tick || 0) + dt) > 1) { e.tick = 0; B.status('poison', { n: 1, t: 5 }); } }, draw() {} });
        }],
        [0.8, {}, 120, 10],
      ]);
    },
  },

  // 003 창백한 좀비 — 붉은 눈으로 노려본 뒤 두 번
  3: {
    mod: { crit: 0.15 },
    attack(u, B) {
      const h = head(u);
      B.effect({ dur: 0.22, draw(ctx, v, t) { const a = Math.sin((t / 0.22) * Math.PI); D.line(ctx, v, h.x + 2, h.y + 1, h.x + 6, h.y + 1, '#ff3a3a', 0.8, a); D.glow(ctx, v, h.x + 3, h.y + 1, 5, '#ff3a3a', a * 0.6); } });
      u.act([
        [0, { lean: -0.1, sy: 1.04, sx: 0.96 }, 160, 14],
        [0.22, { lean: 0.3, ox: 5, sx: 1.18, sy: 0.88, rot: 0.1 }, 620, 28, () => { slashArc(B, u, 5, -1.2, 0.8, '#ffd0d0', 1.4, 0.12); u.hit(0.55, { power: 0.25 }); }],
        [0.3, { lean: -0.05, ox: 2, rot: -0.15 }, 400, 20],
        [0.38, { lean: 0.32, ox: 5.5, sx: 1.2, sy: 0.86, rot: 0.12 }, 620, 28, () => { slashArc(B, u, 5, 0.8, -1.2, '#ffd0d0', 1.4, 0.12); u.hit(0.55, { power: 0.3 }); }],
        [0.46, {}, 150, 11],
      ]);
    },
    skill(u, B) {
      u.act([
        [0, { ox: -6, lean: -0.2, sy: 0.8, sx: 1.2 }, 160, 14],
        [0.25, { ox: 9, lean: 0.45, sx: 1.35, sy: 0.78 }, 800, 34, () => {
          const d = u.hit(2.2, { power: 0.8, elem: 'dark' }); u.heal(d);
          const c = u.cp();
          for (let i = 0; i < 6; i++) { const dl = i * 0.06; B.effect({ dur: 0.5 + dl, draw(ctx, v, t) { if (t < dl) return; const k = ease.inQuad((t - dl) / 0.5); D.disc(ctx, v, lerp(c.x, u.x, k), lerp(c.y, u.y - 7, k) - Math.sin(k * Math.PI) * 6, 1, '#c8283a'); } }); }
        }],
        [0.36, { ox: 2 }, 120, 10],
      ]);
    },
  },

  // 004 익사 좀비 — 퉁퉁 불은 배로 들이받기, 물 토하기로 젖음
  4: {
    mod: { hp: 1.15 },
    attack(u, B) {
      u.act([
        [0, { sx: 0.9, sy: 1.08, lean: -0.15, ox: -1.5 }, 90, 11],
        [0.3, { sx: 1.3, sy: 0.82, lean: 0.05, ox: 4.5 }, 600, 18, () => {
          const c = u.cp(); u.hit(0.9, { elem: 'water', power: 0.45 });
          B.fx.sparks(c.x, c.y + 3, 8, { ramp: RAMP.water, dir: -Math.PI / 2, spread: 1.4, min: 30, max: 80, fy: u.y });
          sfx('splash');
        }],
        [0.4, { ox: 0.5 }, 120, 8],
      ]);
    },
    skill(u, B) {
      u.act([
        [0, { rot: -0.3, oy: 1, sy: 1.1, lean: -0.2 }, 90, 11],
        [0.4, { rot: 0.15, lean: 0.22, sx: 1.12, sy: 0.92 }, 400, 20, () => {
          sfx('splash');
          const h = head(u);
          B.effect({ dur: 0.8, update(e, dt) { e.k = (e.k || 0) + dt; if (e.k > 0.2) { e.k = 0; B.damage(u, u.atk * 0.3, { elem: 'water', power: 0.15, noFx: true }); } },
            draw(ctx, v, t) {
              const c = u.cp(), fade = Math.min(1, t / 0.08) * (1 - Math.max(0, (t - 0.65) / 0.15));
              for (let i = 0; i < 14; i++) { const k = (i / 14 + t * 3) % 1; const x = lerp(h.x + 4, c.x, k), y = lerp(h.y + 2, c.y, k) - Math.sin(k * Math.PI) * 5; D.disc(ctx, v, x, y, 1.6 - k * 0.6, i % 2 ? '#4aa0e8' : '#9ad6ff', fade); }
              D.glow(ctx, v, c.x, c.y, 8, '#4aa0e8', 0.3 * fade);
            } });
          B.status('wet', { t: 6, v: 1 }); B.after(0.4, () => B.fx.number(B.boss.x, B.boss.y - 42, '젖음', { color: '#9ad6ff' }));
        }],
        [1.2, {}, 120, 10],
      ]);
    },
  },

  // 005 반해골 좀비 — 뼛조각을 포물선으로
  5: {
    range: 78,
    attack(u, B) {
      u.act([
        [0, { rot: -0.35, oy: 1, lean: -0.15, sy: 1.08 }, 110, 12],
        [0.24, { rot: 0.3, lean: 0.2, sx: 1.1, sy: 0.92 }, 500, 22, () => {
          sfx('throw');
          u.shoot({ speed: 130, h: 16, spin: 12, oy: 10, draw: (ctx, v, p) => D.sprite(ctx, v, PM.bone(), p.x, p.y, { rot: p.age * 14 }), onHit: () => { u.hit(1, { power: 0.3 }); B.fx.debris(B.boss.frontX, u.y, 3, { ramp: RAMP.bone }); } });
        }],
        [0.34, {}, 140, 11],
      ]);
    },
    skill(u, B) {
      u.act([[0, { sy: 1.1, rot: -0.1 }, 160, 10], [0.25, { sy: 0.95, sx: 1.05 }, 500, 12, () => {
        sfx('groan');
        B.effect({ dur: 1.1, draw(ctx, v, t) { const a = Math.sin(Math.min(1, t / 1.1) * Math.PI); D.sprite(ctx, v, PM.skull(), B.boss.x, B.boss.y - B.boss.top - 8 - t * 4, { a, sx: 2.2, sy: 2.2 }); D.glow(ctx, v, B.boss.x, B.boss.y - B.boss.top - 8, 12, '#fffcf0', 0.3 * a); } });
        B.status('fear', { v: 0.2, t: 4 }); B.boss.pose({ lean: 0.15, ox: 2 }, 300, 8);
      }], [0.6, {}, 120, 10]]);
    },
  },

  // 006 목 없는 좀비 — 아픔을 모른다. 마구 휘두르기
  6: {
    onHurt: (u, d) => d * 0.85,
    attack(u, B) {
      const k = [];
      for (let i = 0; i < 3; i++) {
        const s = i % 2 ? 1 : -1, t = i * 0.15;
        k.push([t, { rot: 0.32 * s, lean: 0.15 + R.range(-0.05, 0.05), ox: 2 + i, sx: 1.12, sy: 0.92 }, 520, 18, () => { u.hit(0.42, { power: 0.25 }); B.fx.arc(u.cp().x - 3, u.y - 7, 5, s > 0 ? -1.6 : 1.6, s > 0 ? 0.6 : -0.6, '#e0d8c8', 0.1, 1.4); }]);
      }
      k.push([0.5, { rot: 0, ox: 0 }, 120, 9]);
      u.act(k);
    },
    skill(u, B) {
      u.act([[0, { ox: -5, rot: -0.15, sx: 0.9, sy: 1.1 }, 120, 10]], () => {
        u.dash(6, 0.25);
        const k = [];
        for (let i = 0; i < 5; i++) k.push([i * 0.12, { rot: (i % 2 ? 0.4 : -0.3), lean: 0.3, ox: 4 + R.range(-1, 2), sx: 1.2, sy: 0.85 }, 600, 16, () => u.hit(0.5, { power: 0.3 })]);
        k.push([0.7, { ox: 9, lean: 0.5, sx: 1.4, sy: 0.75, rot: 0.2 }, 900, 30, () => { u.hit(1.6, { power: 1, stagger: 25, heavy: true }); B.fx.ring(B.boss.frontX, u.y, 18, '#ffe8b0'); }]);
        k.push([0.85, {}, 110, 9]);
        u.act(k);
      });
    },
  },

  // 007 불 좀비 — 불주먹, 머리 불길을 터뜨려 불기둥
  7: {
    passive(u, dt, B) { u.mem.e = (u.mem.e || 0) + dt; if (u.mem.e > 0.18 && !u.dead) { u.mem.e = 0; const h = head(u); B.fx.puff(h.x + R.range(-2, 2), h.y - 1, 1, { color: '#c2361a', hi: '#ffd36a', rise: 18, size: 1.3, alpha: 0.75, life: 0.5, speed: 3 }); } },
    attack(u, B) {
      u.act([
        [0, { ox: -2, lean: -0.12, sx: 0.9, sy: 1.08 }, 140, 13],
        [0.2, { ox: 5, lean: 0.26, sx: 1.2, sy: 0.88 }, 650, 28, () => {
          u.hit(1, { power: 0.45 }); B.status('burn', { n: 1, t: 4 });
          const c = u.cp(); B.fx.puff(c.x, c.y, 4, { color: '#c2361a', hi: '#ffae3a', rise: 14, alpha: 0.7 }); sfx('fire');
        }],
        [0.28, { ox: 1.5, lean: 0.05 }, 150, 11],
      ]);
    },
    skill(u, B) {
      u.act([
        [0, { sy: 0.8, sx: 1.15, lean: -0.05 }, 120, 12],
        [0.35, { sy: 1.25, sx: 0.85, oy: 2 }, 500, 12, () => {
          sfx('fire'); B.shake(1.5);
          const x = B.boss.frontX + 4, y = u.y + 2;
          B.effect({ dur: 1.0, update(e, dt) { e.a = (e.a || 0) + dt; if (e.a > 0.03) { e.a = 0; B.fx.puff(x + R.range(-4, 4), y - R.range(0, 6), 1, { color: '#c2361a', hi: '#ffe48a', rise: 70, size: 2.6, alpha: 0.8, life: 0.6, speed: 4 }); } e.h = (e.h || 0) + dt; if (e.h > 0.25) { e.h = 0; B.damage(u, u.atk * 0.55, { elem: 'fire', power: 0.3, skill: true, x, y: y - 20 }); } },
            draw(ctx, v, t) { const a = Math.min(1, t / 0.1) * (1 - Math.max(0, (t - 0.8) / 0.2)); D.glow(ctx, v, x, y - 20, 26, '#ff7a2a', 0.6 * a); D.ellipse(ctx, v, x, y, 9, 3, '#ffae3a', 0.5 * a); } });
          B.status('burn', { n: 3, t: 5 });
        }],
        [0.9, {}, 120, 10],
      ]);
    },
  },

  // 008 얼음 좀비 — 어깨 결정을 떼어 쏘고, 발밑에 결정 고리
  8: {
    range: 84,
    attack(u, B) {
      u.act([
        [0, { rot: -0.12, lean: -0.12, sy: 1.05 }, 140, 13],
        [0.18, { rot: 0.1, lean: 0.18, sx: 1.1, sy: 0.93 }, 520, 22, () => {
          sfx('ice');
          u.shoot({ speed: 190, oy: 9, trail: { c: '#b3e6f6', w: 1, a: 0.5, len: 5 }, draw: (ctx, v, p) => { D.sprite(ctx, v, PM.shard(), p.x, p.y, { rot: 0.5 }); D.glow(ctx, v, p.x, p.y, 5, '#71bde0', 0.5); },
            onHit: () => { u.hit(1, { power: 0.3 }); B.status('chill', { n: 1, t: 4 }); B.fx.debris(B.boss.frontX, u.y - 6, 3, { ramp: RAMP.ice, fy: u.y }); } });
        }],
        [0.3, {}, 140, 11],
      ]);
    },
    skill(u, B) {
      u.act([[0, { sy: 1.12, sx: 0.9, rot: -0.1 }, 120, 12], [0.3, { sy: 0.9, sx: 1.1, rot: 0.08 }, 500, 14, () => {
        sfx('ice'); const bx = B.boss.x, by = B.boss.y;
        const spikes = Array.from({ length: 12 }, (_, i) => ({ a: (i / 12) * TAU, h: R.range(8, 14), d: R.range(0, 0.15) }));
        const drawSpikes = (front) => (ctx, v, t) => {
          for (const s of spikes) {
            if ((Math.sin(s.a) > 0) !== front) continue;
            const k = clamp((t - s.d) / 0.1), fade = 1 - clamp((t - 0.9) / 0.3);
            const x = bx + Math.cos(s.a) * 24, y = by + Math.sin(s.a) * 7, h = s.h * ease.outBack(k);
            D.line(ctx, v, x - 1.5, y, x, y - h, '#3f86b8', 2.4, fade); D.line(ctx, v, x, y, x, y - h, '#b3e6f6', 1.2, fade); D.disc(ctx, v, x, y - h, 0.6, '#ffffff', fade);
          }
        };
        B.effect({ dur: 1.2, layer: 'back', draw: drawSpikes(false) }); B.effect({ dur: 1.2, draw: drawSpikes(true) });
        B.after(0.1, () => { B.damage(u, u.atk * 2, { elem: 'ice', power: 0.8, skill: true, heavy: true, x: bx - 10, y: by - 10 }); B.status('chill', { n: 3, t: 5 }); B.fx.light(bx, by - 6, 30, '#bfe8ff', 0.7); });
      }], [0.7, {}, 120, 10]]);
    },
  },

  // 009 독 좀비 — 독액 덩어리 포물선, 웅덩이
  9: {
    range: 70,
    attack(u, B) {
      u.act([
        [0, { rot: -0.3, lean: -0.18, sy: 1.1, sx: 0.92 }, 110, 12],
        [0.25, { rot: 0.2, lean: 0.24, sx: 1.12, sy: 0.9 }, 500, 20, () => {
          sfx('goo');
          u.shoot({ speed: 110, h: 18, oy: 9, draw: (ctx, v, p) => { D.disc(ctx, v, p.x, p.y, 2, '#3f7a1c'); D.disc(ctx, v, p.x - 0.5, p.y - 0.6, 1, '#a8e64a'); },
            onHit: () => { u.hit(0.9, { elem: 'poison', power: 0.25 }); B.status('poison', { n: 1, t: 5 }); B.fx.sparks(B.boss.frontX, u.y - 8, 5, { ramp: RAMP.poison, fy: u.y }); } });
        }],
        [0.36, {}, 140, 11],
      ]);
    },
    skill(u, B) {
      u.act([[0, { rot: -0.4, sy: 1.14, lean: -0.22 }, 90, 10], [0.4, { rot: 0.3, lean: 0.3, sx: 1.15, sy: 0.88 }, 450, 18, () => {
        sfx('goo'); const x = B.boss.frontX + 6, y = B.boss.y + 2;
        u.shoot({ speed: 90, h: 26, oy: 9, dx: 6, dy: 12, draw: (ctx, v, p) => { D.disc(ctx, v, p.x, p.y, 3.2, '#244a14'); D.disc(ctx, v, p.x - 0.8, p.y - 1, 1.6, '#6cb42a'); },
          onHit: () => {
            sfx('splash');
            B.effect({ dur: 5, layer: 'back', update(e, dt) { e.k = (e.k || 0) + dt; if (e.k > 0.8) { e.k = 0; B.status('poison', { n: 1, t: 5 }); } },
              draw(ctx, v, t) { const a = Math.min(1, t / 0.2) * Math.min(1, (5 - t) / 0.5); D.ellipse(ctx, v, x, y, 20, 6, '#3f7a1c', 0.5 * a); D.ellipse(ctx, v, x, y, 14, 4, '#6cb42a', 0.4 * a); for (let i = 0; i < 4; i++) { const b = ((t * 0.8 + i * 0.27) % 1); D.disc(ctx, v, x - 12 + i * 8, y - b * 2, 0.6 + b, '#a8e64a', a * (1 - b)); } } });
          } });
      }], [0.8, {}, 120, 10]]);
    },
  },

  // 010 전기 좀비 — 지그재그 스파크, 과충전 낙뢰
  10: {
    range: 76,
    attack(u, B) {
      const h = head(u);
      u.act([
        [0, { sy: 1.1, sx: 0.93, rot: -0.05 }, 200, 12],
        [0.16, { sy: 0.95, sx: 1.06, lean: 0.12 }, 600, 18, () => {
          sfx('zap'); const c = u.cp();
          B.effect({ dur: 0.14, draw(ctx, v, t) { D.bolt(ctx, v, h.x + 2, h.y - 2, c.x, c.y, Math.floor(t * 60) + 1, '#a8d8ff', 0.9, 5); D.glow(ctx, v, c.x, c.y, 10, '#5a8aff', 0.6); } });
          u.hit(1, { power: 0.3 });
        }],
        [0.28, {}, 150, 11],
      ]);
    },
    skill(u, B) {
      const h = head(u);
      u.act([
        [0, { sy: 1.15, sx: 0.9, oy: 1 }, 200, 6, () => {
          sfx('zap');
          B.effect({ dur: 1.0, update(e, dt) { u.body.kick('ox', R.range(-6, 6)); e.k = (e.k || 0) + dt; if (e.k > 0.05) { e.k = 0; const a = R.range(0, TAU); B.fx.sparks(h.x + Math.cos(a) * 14, h.y + Math.sin(a) * 9, 1, { ramp: RAMP.shock, min: 5, max: 10, up: 0, life: 0.2, fy: u.y }); } },
            draw(ctx, v, t) { D.glow(ctx, v, h.x, h.y, 6 + t * 10, '#a8d8ff', 0.3 + t * 0.4); } });
        }],
        [1.0, { sy: 0.9, sx: 1.1, oy: 0, lean: 0.1 }, 500, 14, () => {
          for (let i = 0; i < 3; i++) B.after(i * 0.2, () => {
            const x = B.boss.x + R.range(-12, 12), y = B.boss.y - 4;
            sfx('thunder'); B.flashScreen('#e0f0ff', 0.08, 0.6); B.shake(2.5);
            B.effect({ dur: 0.22, draw(ctx, v, t) { D.bolt(ctx, v, x + R.range(-8, 8), -10, x, y, i * 17 + Math.floor(t * 30), '#bfe4ff', 1.6, 9); D.glow(ctx, v, x, y, 24, '#a8d8ff', 0.8 * (1 - t / 0.22)); } });
            B.damage(u, u.atk * 1.6, { elem: 'shock', power: 0.9, skill: true, heavy: true, x, y: y - 14, stagger: 12 });
          });
        }],
        [1.8, {}, 120, 10],
      ]);
    },
  },

  // 011 용암 좀비 — 느리고 무거운 주먹, 균열을 보내 분화
  11: {
    mod: { aspd: 0.8, hp: 1.1 },
    attack(u, B) {
      u.act([
        [0, { rot: -0.45, oy: 2, sy: 1.18, sx: 0.88, lean: -0.2 }, 60, 10],
        [0.45, { rot: 0.5, oy: -0.5, sy: 0.78, sx: 1.28, lean: 0.32, ox: 5 }, 850, 32, () => {
          u.hit(1.6, { power: 0.8, heavy: true }); B.status('burn', { n: 1, t: 4 });
          const c = u.cp(); B.fx.sparks(c.x, c.y + 4, 10, { ramp: RAMP.lava, dir: -Math.PI / 2, spread: 1.3, fy: u.y }); B.fx.light(c.x, c.y, 16, '#ff7a2a', 0.7);
        }],
        [0.55, { rot: 0.15, ox: 2 }, 90, 9],
      ]);
    },
    skill(u, B) {
      u.act([
        [0, { sy: 1.2, sx: 0.85, oy: 3, rot: -0.2 }, 70, 10],
        [0.45, { sy: 0.72, sx: 1.32, oy: -1, rot: 0.25 }, 900, 32, () => {
          sfx('heavy'); B.shake(2.5);
          const x0 = u.x + 6, x1 = B.boss.frontX + 8, y = u.y;
          const pts = []; for (let x = x0; x <= x1; x += 4) pts.push([x, y + R.range(-1.5, 1.5)]);
          B.effect({ dur: 1.4, layer: 'back', draw(ctx, v, t) { const n = Math.floor(clamp(t / 0.35) * pts.length); const fade = 1 - clamp((t - 1) / 0.4); if (n > 1) { D.poly(ctx, v, pts.slice(0, n), '#1c0a0a', 2, fade); D.poly(ctx, v, pts.slice(0, n), '#ffa030', 0.8, fade); D.glow(ctx, v, pts[n - 1][0], y, 8, '#ff7a2a', 0.6 * fade); } } });
          B.after(0.38, () => {
            sfx('boom'); B.shake(3); B.flashScreen('#ffb070', 0.08, 0.35);
            B.fx.sparks(x1, y, 26, { ramp: RAMP.lava, dir: -Math.PI / 2, spread: 0.6, min: 80, max: 190, fy: y });
            B.fx.debris(x1, y, 10, { ramp: RAMP.lava }); B.fx.puff(x1, y - 4, 8, { color: '#4a1210', hi: '#a0260e', rise: 22 }); B.fx.light(x1, y - 10, 34, '#ff7a2a', 0.9);
            B.damage(u, u.atk * 3, { elem: 'fire', power: 1.1, skill: true, heavy: true, x: x1, y: y - 14, stagger: 20 });
            B.status('melt', { v: 0.15, t: 6 }); B.status('burn', { n: 2, t: 5 });
          });
        }],
        [0.9, {}, 100, 10],
      ]);
    },
  },

  // 012 그림자 좀비 — 보스 뒤로 순간이동해 찌른다
  12: {
    mod: { crit: 0.2 },
    attack(u, B) {
      const bs = B.boss;
      if (!u.mem.behind) {
        // 그림자로 가라앉았다가 보스 등 뒤에서 솟는다
        u.act([
          [0, { sy: 0.25, sx: 1.6, oy: -2 }, 260, 18, () => B.fx.puff(u.x, u.y, 5, { color: '#100818', hi: '#4a2470', rise: 2 })],
          [0.2, null, 0, 0, () => { u.mem.behind = true; u.body.facing = -1; u.x = bs.x + bs.hw - 2; u.body.lastX = u.x; u.body.ch.sy.set(0.25); B.fx.puff(u.x, u.y, 5, { color: '#100818', hi: '#4a2470', rise: 2 }); }],
          [0.22, { sy: 1.1, sx: 0.9 }, 300, 12],
          [0.42, {}, 160, 12],
        ]);
        return;
      }
      u.act([
        [0, { lean: -0.12, sx: 0.92, sy: 1.06 }, 200, 14],
        [0.14, { lean: 0.32, ox: 5, sx: 1.25, sy: 0.84 }, 750, 30, () => { const x = bs.x + bs.hw - 4; u.hit(1.2, { power: 0.4, x, y: u.y - 8, elem: 'dark' }); B.fx.arc(x, u.y - 8, 5, 2.2, 3.8, '#a65ae0', 0.12, 1.4); }],
        [0.24, {}, 150, 11],
      ]);
    },
    skill(u, B) {
      u.act([[0, { sy: 1.1, rot: 0.1 }, 160, 12], [0.25, { sy: 0.9 }, 400, 12, () => {
        sfx('roar'); const bs = B.boss;
        const hands = Array.from({ length: 6 }, (_, i) => ({ x: bs.x - 16 + i * 6.5, d: i * 0.05, h: R.range(14, 26), s: R.sign() }));
        B.effect({ dur: 1.6, draw(ctx, v, t) {
          D.ellipse(ctx, v, bs.x, bs.y, 26, 6, '#08040e', 0.7 * (1 - clamp((t - 1.3) / 0.3)));
          for (const h of hands) {
            const k = ease.outBack(clamp((t - h.d) / 0.2)), f = 1 - clamp((t - 1.2) / 0.4), top = bs.y - h.h * k;
            const pts = [[h.x, bs.y], [h.x + h.s * 2, lerp(bs.y, top, 0.5)], [h.x + h.s * 1, top]];
            D.poly(ctx, v, pts, '#26123a', 3, f); D.poly(ctx, v, pts, '#08040e', 1.8, f);
            for (let c = -1; c <= 1; c++) D.line(ctx, v, h.x + h.s, top, h.x + h.s + c * 2, top - 3, '#8a4ac8', 0.8, f);
          }
        } });
        B.after(0.18, () => { B.damage(u, u.atk * 2.5, { elem: 'dark', power: 1, skill: true, heavy: true, stagger: 30, x: bs.x, y: bs.y - 18 }); B.critAllT = 3; B.fx.number(bs.x, bs.y - 50, '모든 공격 치명타', { color: '#d6a8ff' }); });
      }], [0.8, {}, 120, 10]]);
    },
  },

  // 013 수정 좀비 — 가는 광선, 수정 보호막(깨질 때 파편)
  13: {
    range: 68,
    attack(u, B) {
      const sx = u.x + 4, sy = u.y - 9;
      u.act([
        [0, { sy: 1.06, lean: -0.06 }, 200, 14, () => B.effect({ dur: 0.15, draw(ctx, v, t) { D.glow(ctx, v, sx, sy, 3 + t * 20, '#d6a8ff', 0.6); } })],
        [0.15, { lean: 0.1, sx: 1.05 }, 400, 18, () => {
          sfx('shoot'); const c = u.cp();
          B.effect({ dur: 0.16, draw(ctx, v, t) { const a = 1 - t / 0.16; D.line(ctx, v, sx, sy, c.x, c.y, '#6a36a8', 2.2, a * 0.7); D.line(ctx, v, sx, sy, c.x, c.y, '#fbefff', 0.8, a); D.glow(ctx, v, c.x, c.y, 7, '#a064e0', a * 0.6); } });
          u.hit(0.9, { elem: 'earth', power: 0.25 });
        }],
        [0.3, {}, 150, 11],
      ]);
    },
    skill(u, B) {
      u.act([[0, { sy: 1.12, sx: 0.92 }, 120, 12], [0.3, { sy: 0.95, sx: 1.05 }, 400, 12, () => {
        sfx('ice');
        for (const a of lowest(B, 3)) {
          a.shield = a.maxHp * 0.25; a.mem.shieldColor = '#d6a8ff';
          a.mem.onShieldBreak = (al) => {
            sfx('ice'); B.fx.debris(al.x, al.y - 6, 8, { ramp: RAMP.crystal });
            for (let i = 0; i < 3; i++) B.lob({ x: al.x, y: al.y - 8, tx: B.boss.frontX + 2, ty: al.y - 10 + i * 3, t: 0.3 + i * 0.05, h: 6, draw: (ctx, v, p) => { D.sprite(ctx, v, PM.crystal(), p.x, p.y, { rot: p.age * 10 }); }, onLand: () => B.damage(u, u.atk * 0.8, { elem: 'earth', power: 0.3 }) });
          };
          B.effect({ dur: 0.6, draw(ctx, v, t) { for (let i = 0; i < 5; i++) { const ag = (i / 5) * TAU + t * 3; D.sprite(ctx, v, PM.crystal(), a.x + Math.cos(ag) * 8 * (1 - t), a.y - 6 + Math.sin(ag) * 4 * (1 - t), { a: 1 - t / 0.6 }); } } });
        }
      }], [0.6, {}, 120, 10]]);
    },
  },

  // 014 이끼 좀비 — 덩굴 채찍, 개화로 치유
  14: {
    range: 26,
    attack(u, B) {
      u.act([
        [0, { rot: -0.25, lean: -0.15, oy: 1 }, 120, 12],
        [0.22, { rot: 0.25, lean: 0.2, sx: 1.1, sy: 0.92 }, 520, 22, () => {
          const sx = u.x + 4, sy = u.y - 7, c = u.cp();
          B.effect({ dur: 0.25, draw(ctx, v, t) { const k = ease.outQuart(Math.min(1, t / 0.12)), f = 1 - clamp((t - 0.15) / 0.1); const pts = []; for (let i = 0; i <= 8; i++) { const q = (i / 8) * k; pts.push([lerp(sx, c.x, q), lerp(sy, c.y, q) + Math.sin(q * 9 - t * 30) * 2 * (1 - q)]); } D.poly(ctx, v, pts, '#346a22', 1.6, f); D.poly(ctx, v, pts, '#90d450', 0.6, f); } });
          B.after(0.1, () => u.hit(0.9, { elem: 'earth', power: 0.3 }));
        }],
        [0.36, {}, 140, 11],
      ]);
    },
    skill(u, B) {
      u.act([[0, { sy: 0.88, sx: 1.1 }, 120, 12], [0.3, { sy: 1.15, sx: 0.9, oy: 1 }, 400, 9, () => {
        const h = head(u);
        B.effect({ dur: 1.0, draw(ctx, v, t) { const k = ease.outBack(Math.min(1, t / 0.3)), f = 1 - clamp((t - 0.7) / 0.3); for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + t; D.disc(ctx, v, h.x + Math.cos(a) * 4 * k, h.y + Math.sin(a) * 2.5 * k, 1.6 * k, '#f070a8', f); } D.disc(ctx, v, h.x, h.y, 1.2 * k, '#ffe27a', f); D.glow(ctx, v, h.x, h.y, 14 * k, '#62d86a', 0.5 * f); } });
        for (const a of B.allies(u.x, u.y, 62)) { a.heal(a.maxHp * 0.2); healFx(B, a); }
        for (let i = 0; i < 10; i++) B.fx.sparks(h.x, h.y, 1, { ramp: RAMP.petal, min: 20, max: 50, up: 40, fy: u.y + R.range(-6, 6), life: 0.9 });
      }], [0.7, {}, 120, 10]]);
    },
  },

  // 015 버섯 좀비 — 포자 주먹, 버섯 지뢰밭
  15: {
    range: 0,
    attack(u, B) {
      u.act([
        [0, { ox: -1.5, lean: -0.15, sy: 1.08 }, 140, 13],
        [0.22, { ox: 4.5, lean: 0.24, sx: 1.18, sy: 0.88 }, 600, 26, () => {
          u.hit(0.9, { elem: 'poison', power: 0.35 }); B.status('poison', { n: 1, t: 4 });
          const c = u.cp(); B.fx.puff(c.x, c.y, 4, { color: '#8a2a4a', hi: '#d0507a', rise: 6, size: 1.8 });
        }],
        [0.3, {}, 150, 11],
      ]);
    },
    skill(u, B) {
      u.act([[0, { sy: 0.85, sx: 1.12, rot: 0.2 }, 120, 12], [0.3, { sy: 1.05 }, 300, 12, () => {
        const bs = B.boss;
        [[-8, -8], [-2, 9], [-14, 2]].forEach(([dx, dy], i) => {
          const m = { x: bs.frontX + dx, y: bs.y + dy, t: 0, dur: 1.4 + i * 0.5, grow: 0 };
          m.draw = (ctx, v, o) => { const k = ease.outBack(clamp(o.t / 0.3)), swell = o.t > o.dur - 0.4 ? 1 + (o.t - (o.dur - 0.4)) * 1.2 : 1; D.sprite(ctx, v, PM.mush(), o.x, o.y - 2, { sx: k * swell, sy: k * swell, ay: 4 }); };
          m.update = (o) => { if (o.t >= o.dur - 0.02 && !o.popped) { o.popped = true; sfx('goo'); B.fx.puff(o.x, o.y - 3, 7, { color: '#7a1a48', hi: '#f070a8', speed: 22, alpha: 0.6 }); B.damage(u, u.atk * 1.2, { elem: 'poison', power: 0.5, skill: true, x: o.x, y: o.y - 8 }); B.status('poison', { n: 2, t: 5 }); } };
          B.objects.push(m);
        });
      }], [0.6, {}, 120, 10]]);
    },
  },

  // 016 모래 좀비 — 모래 뿌리기로 실명, 몸이 부서져 회피
  16: {
    mod: { hp: 1.05 },
    onHurt(u, d, o) { if (R.chance(0.2)) { u.B.fx.number(u.x, u.y - 14, '스르륵', { color: '#e8c890' }); u.B.fx.puff(u.x, u.y - 5, 3, { color: '#9a7444', hi: '#ecd8a0' }); return 0; } return d; },
    attack(u, B) {
      u.act([
        [0, { rot: 0.3, oy: -1, lean: 0.1, sy: 0.92 }, 140, 13],
        [0.2, { rot: -0.25, oy: 1, lean: 0.22, sx: 1.1 }, 520, 20, () => {
          const c = u.cp();
          for (let i = 0; i < 10; i++) B.fx.sparks(u.x + 5, u.y - 6, 1, { ramp: RAMP.earth, dir: -0.3, spread: 0.5, min: 60, max: 110, up: 20, fy: u.y + 2, life: 0.4 });
          B.after(0.12, () => { u.hit(0.6, { elem: 'earth', power: 0.2, x: c.x, y: c.y }); B.status('blind', { v: 0.2, t: 3 }); });
        }],
        [0.34, {}, 140, 11],
      ]);
    },
    skill(u, B) {
      u.act([[0, { sy: 0.85, sx: 1.15 }, 140, 10], [0.25, {}, 200, 12, () => {
        sfx('dig');
        B.effect({ dur: 5, layer: 'back', update(e, dt) { e.k = (e.k || 0) + dt; if (e.k > 0.3) { e.k = 0; for (const a of B.allies(u.x, u.y, 32)) a.buff({ id: 'sandstorm', t: 0.5, dr: 0.7 }); } },
          draw(ctx, v, t) { const f = Math.min(1, t / 0.3) * Math.min(1, (5 - t) / 0.5); for (let i = 0; i < 26; i++) { const a = (i / 26) * TAU + t * (2 + (i % 3) * 0.6), r = 18 + (i % 4) * 5; D.rect(ctx, v, u.x + Math.cos(a) * r, u.y - 4 + Math.sin(a) * r * 0.32 - (i % 5), 1, 1, i % 2 ? '#c8a468' : '#ecd8a0', f * 0.8); } D.ellipse(ctx, v, u.x, u.y - 2, 32, 10, '#c8a468', 0.12 * f); } });
      }], [0.5, {}, 120, 10]]);
    },
  },

  // 017 석상 좀비 — 무거운 돌주먹, 석화(무적+도발)
  17: {
    mod: { hp: 1.4, atk: 1.0, aspd: 0.85 },
    passive(u, dt) { if (u.mem.stoneT > 0) { u.mem.stoneT -= dt; if (u.mem.stoneT <= 0) u.body.filter = null; } },
    attack(u, B) {
      u.act([
        [0, { rot: -0.3, oy: 1.5, sy: 1.12, sx: 0.9, lean: -0.15 }, 70, 11],
        [0.4, { rot: 0.35, oy: -0.5, sy: 0.8, sx: 1.25, lean: 0.25, ox: 4 }, 800, 32, () => { u.hit(1.2, { elem: 'earth', power: 0.75, stagger: 12 }); B.fx.puff(u.cp().x, u.y, 4, { color: '#4c4c58', hi: '#a2a2a8' }); B.fx.debris(u.cp().x, u.y, 4, { ramp: RAMP.stone }); }],
        [0.5, { rot: 0.1, ox: 1 }, 90, 9],
      ]);
    },
    skill(u, B) {
      u.act([[0, { sy: 0.9, sx: 1.1 }, 300, 30, () => {
        sfx('dig'); u.body.filter = 'grayscale(1) brightness(1.15) contrast(1.1)'; u.mem.stoneT = 4; u.invuln = 4; u.taunt = 4;
        u.body.breath = 0;
      }], [4, { sy: 1.2, sx: 0.88, oy: 2 }, 300, 12], [4.25, { sy: 0.8, sx: 1.25, oy: 0 }, 800, 28, () => {
        u.body.breath = 1; sfx('heavy'); B.shake(2); B.fx.ring(u.x, u.y, 30, '#d4d4d6', 0.4, 2); B.fx.debris(u.x, u.y, 12, { ramp: RAMP.stone });
        if (Math.abs(u.x - B.boss.frontX) < 30) B.damage(u, u.atk * 1.5, { elem: 'earth', power: 0.8, skill: true, stagger: 15 });
      }], [4.5, {}, 120, 10]]);
    },
  },

  // 018 황금 좀비 — 금화 튕기기, 황금 소나기(마나 생산)
  18: {
    range: 62,
    attack(u, B) {
      u.act([
        [0, { sy: 0.95, rot: 0.08 }, 200, 14],
        [0.12, { sy: 1.08, rot: -0.12, oy: 1 }, 600, 18, () => {
          sfx('coin');
          const coinDraw = (ctx, v, p) => { D.sprite(ctx, v, PM.coin(), p.x, p.y, { sx: Math.abs(Math.cos(p.age * 20)) + 0.15 }); D.glow(ctx, v, p.x, p.y, 4, '#ffe27a', 0.3); };
          u.shoot({ speed: 150, h: 22, oy: 10, draw: coinDraw, onHit: () => {
            u.hit(1, { power: 0.3 }); sfx('coin');
            const c = u.cp(); B.lob({ x: c.x, y: c.y, tx: u.x + 3, ty: u.y - 10, t: 0.5, h: 18, draw: coinDraw });
          } });
        }],
        [0.3, {}, 140, 11],
      ]);
    },
    skill(u, B) {
      u.act([[0, { sy: 1.15, sx: 0.9, oy: 1.5, rot: -0.1 }, 140, 10], [0.3, { sy: 0.95 }, 300, 12, () => {
        const bs = B.boss;
        for (let i = 0; i < 18; i++) B.after(i * 0.07, () => {
          const x = bs.x + R.range(-18, 14), y = bs.y - R.range(4, 30);
          B.lob({ x: x + R.range(-10, 10), y: -10, tx: x, ty: y, t: 0.35, h: 0, draw: (ctx, v, p) => D.sprite(ctx, v, PM.coin(), p.x, p.y, { sx: Math.abs(Math.cos(p.age * 18)) + 0.2 }),
            onLand: () => { sfx('coin'); B.damage(u, u.atk * 0.3, { power: 0.15, skill: true, x, y, noNumber: i % 3 !== 0 }); B.fx.sparks(x, y, 2, { ramp: RAMP.gold, fy: bs.y + 2 }); } });
        });
        B.after(1.3, () => {
          for (let i = 0; i < 6; i++) { const d = i * 0.05; B.effect({ dur: 0.7 + d, draw(ctx, v, t) { if (t < d) return; const k = ease.inQuad((t - d) / 0.7); D.sprite(ctx, v, PM.coin(), lerp(bs.x, B.necro.x, k), lerp(bs.y - 30, B.necro.y - 14, k) - Math.sin(k * Math.PI) * 30, {}); } }); }
          B.after(0.75, () => { B.mana = Math.min(B.manaMax, B.mana + 2); B.fx.number(B.necro.x, B.necro.y - 24, '마나 +2', { color: '#a0ffe8', big: true }); sfx('coin'); });
        });
      }], [0.7, {}, 120, 10]]);
    },
  },

  // 019 방사능 좀비 — 계속 쬐는 감마선, 노심 붕괴
  19: {
    range: 72, mod: { aspd: 0.7 },
    attack(u, B) {
      const sx = u.x + 3, sy = u.y - 8;
      u.mem.rad = Math.min(10, (u.mem.rad || 0) + 1);
      const amp = 1 + u.mem.rad * 0.1;
      u.act([
        [0, { sy: 1.06, lean: 0.06 }, 300, 14],
        [1.2, {}, 140, 11],
      ]);
      B.effect({ dur: 1.2, update(e, dt) { e.k = (e.k || 0) + dt; if (e.k > 0.2) { e.k = 0; B.damage(u, u.atk * 0.28 * amp, { elem: 'poison', power: 0.12, noFx: true }); u.body.kick('sx', 0.6); } },
        draw(ctx, v, t) {
          const c = u.cp(), f = Math.min(1, t / 0.08) * (1 - clamp((t - 1.05) / 0.15));
          const pts = []; for (let i = 0; i <= 10; i++) { const k = i / 10; pts.push([lerp(sx, c.x, k), lerp(sy, c.y, k) + Math.sin(k * 14 - t * 40) * 1.2]); }
          D.poly(ctx, v, pts, '#3a8a10', 3 + amp, f * 0.5); D.poly(ctx, v, pts, '#c8ff40', 1.2, f); D.glow(ctx, v, c.x, c.y, 10 + amp * 3, '#7ae020', 0.5 * f); D.glow(ctx, v, sx, sy, 6, '#c8ff40', 0.5 * f);
        } });
      sfx('zap');
    },
    skill(u, B) {
      u.act([
        [0, { sy: 1.1, sx: 0.92 }, 200, 6, () => {
          B.effect({ dur: 2, update() { u.body.kick('ox', R.range(-5, 5)); }, draw(ctx, v, t) { const k = t / 2; D.glow(ctx, v, u.x, u.y - 6, 8 + k * 30, '#7ae020', 0.3 + k * 0.6); if (Math.floor(t * (6 + k * 20)) % 2) u.flash(); } });
          sfx('zap');
        }],
        [2.0, { sy: 0.7, sx: 1.4 }, 900, 20, () => {
          sfx('boom'); B.shake(5); B.freeze(0.15); B.flashScreen('#c8ff40', 0.2, 0.6);
          for (let i = 0; i < 3; i++) B.after(i * 0.07, () => B.fx.ring(u.x + 30, u.y, 60 + i * 30, '#c8ff40', 0.6, 3));
          B.fx.sparks(B.boss.frontX, u.y - 8, 30, { ramp: RAMP.rad, spread: Math.PI });
          B.damage(u, u.atk * 8, { elem: 'poison', power: 1.5, skill: true, heavy: true, stagger: 60 });
          B.status('poison', { n: 5, t: 6 });
          u.hp = Math.max(1, u.hp - u.maxHp * 0.3); u.mem.rad = 0; u.flash();
        }],
        [2.4, {}, 100, 9],
      ]);
    },
  },

  // 020 피투성이 좀비 — 체력이 낮을수록 강해지는 X자 할퀴기, 피의 광란
  20: {
    atkScale: (u) => 1 + (1 - hp01(u)) * 0.8,
    passive(u, dt, B) { if (u.buffs.some((b) => b.id === 'frenzy')) { u.mem.tr = (u.mem.tr || 0) + dt; if (u.mem.tr > 0.06) { u.mem.tr = 0; B.fx.puff(u.x - 2, u.y - 1, 1, { color: '#8a1420', hi: '#c8283a', rise: 0, size: 1.2, alpha: 0.6, life: 0.6, speed: 2 }); } } },
    attack(u, B) {
      u.act([
        [0, { lean: -0.15, sy: 1.1, sx: 0.9, oy: 1 }, 140, 12],
        [0.2, { lean: 0.3, ox: 5, sx: 1.2, sy: 0.86, rot: 0.15 }, 650, 26, () => {
          const c = u.cp(); B.fx.arc(c.x - 2, c.y - 2, 5, -2, -0.2, '#f05a5a', 0.14, 1.6); B.fx.arc(c.x - 2, c.y + 2, 5, 2, 0.2, '#f05a5a', 0.14, 1.6);
          u.hit(1, { power: 0.4 }); B.status('bleed', { n: 1, t: 4 });
        }],
        [0.3, {}, 150, 11],
      ]);
    },
    skill(u, B) {
      u.act([[0, { sy: 0.82, sx: 1.18, rot: 0.2 }, 160, 10], [0.25, { sy: 1.15, sx: 0.9 }, 600, 10, () => {
        u.hp = Math.max(1, u.hp - u.maxHp * 0.2); u.flash();
        B.fx.sparks(u.x, u.y - 6, 14, { ramp: RAMP.blood, fy: u.y + 2 }); sfx('groan');
        u.buff({ id: 'frenzy', t: 5, aspd: 2 });
      }], [0.5, {}, 120, 10]]);
    },
  },

  // 021 꽃 좀비 — 꽃잎 세 장 부채꼴, 만개 지대
  21: {
    range: 70,
    attack(u, B) {
      u.act([
        [0, { sy: 1.08, rot: -0.1 }, 160, 13],
        [0.18, { sy: 0.94, rot: 0.08, lean: 0.12 }, 500, 18, () => {
          sfx('shoot');
          [-6, 0, 6].forEach((dy, i) => u.shoot({ speed: 140 + i * 10, h: 4 - i * 2, oy: 11, dy, draw: (ctx, v, p) => D.sprite(ctx, v, PM.petal(), p.x, p.y, { rot: p.age * 8 }), onHit: () => u.hit(0.45, { elem: 'earth', power: 0.2 }) }));
        }],
        [0.3, {}, 140, 11],
      ]);
    },
    skill(u, B) {
      u.act([[0, { sy: 0.85, sx: 1.12 }, 120, 10], [0.35, { sy: 1.2, sx: 0.88, oy: 1 }, 400, 8, () => {
        sfx('heal'); const x = u.x, y = u.y;
        B.hazard({ shape: 'circle', x, y, r: 40, dur: 6, ally: (dt, h) => { h.k = (h.k || 0) + dt; if (h.k > 0.5) { h.k = 0; for (const a of B.allies(x, y, 40)) { a.heal(a.maxHp * 0.02, true); a.buff({ id: 'bloom', t: 0.6, atk: 1.2 }); } } },
          draw(ctx, v, h, f) {
            D.ellipse(ctx, v, x, y, 40, 13, '#62d86a', 0.12 * f);
            for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + h.t * 0.5; D.ellipse(ctx, v, x + Math.cos(a) * 30, y + Math.sin(a) * 10, 4, 1.6, '#f070a8', 0.5 * f); }
            for (let i = 0; i < 6; i++) { const k = (h.t * 0.6 + i / 6) % 1; D.disc(ctx, v, x + Math.cos(i * 2.3) * 28 * (1 - k * 0.3), y - k * 22, 0.7, '#ffe27a', f * (1 - k)); }
          } });
        const h = head(u);
        B.effect({ dur: 1.2, draw(ctx, v, t) { const k = ease.outBack(Math.min(1, t / 0.35)), f = 1 - clamp((t - 0.9) / 0.3); for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; D.ellipse(ctx, v, h.x + Math.cos(a) * 6 * k, h.y + Math.sin(a) * 4 * k, 2.5 * k, 1.5 * k, '#f070a8', f); } D.disc(ctx, v, h.x, h.y, 2 * k, '#ffe27a', f); D.glow(ctx, v, h.x, h.y, 20 * k, '#ff8ab0', 0.4 * f); } });
      }], [0.8, {}, 120, 10]]);
    },
  },

  // 022 경찰 좀비 — 경찰봉 내려치기, 수갑 체포
  22: {
    attack(u, B) {
      u.act([
        [0, { rot: -0.32, oy: 1.5, sx: 0.94, sy: 1.1, lean: -0.1 }, 110, 13],
        [0.26, { rot: 0.38, sx: 1.18, sy: 0.88, lean: 0.25, ox: 4 }, 600, 28, () => slashArc(B, u, 7, -2.2, 0.3, '#c9d6ff', 2)],
        [0.32, null, 0, 0, () => u.hit(1, { power: 0.5, stagger: 8 })],
        [0.36, { rot: 0.08, ox: 1 }, 140, 10],
      ]);
    },
    skill(u, B) {
      u.act([[0, { rot: -0.4, oy: 1, lean: -0.2, sy: 1.08 }, 120, 12], [0.3, { rot: 0.3, lean: 0.25, sx: 1.12 }, 500, 20, () => {
        sfx('throw');
        u.shoot({ speed: 170, h: 10, oy: 9, draw: (ctx, v, p) => D.sprite(ctx, v, PM.cuffs(), p.x, p.y, { rot: p.age * 16 }), onHit: () => {
          sfx('coin'); B.damage(u, u.atk * 1.2, { power: 0.6, skill: true, stagger: 35, x: u.cp().x, y: u.cp().y });
          B.fx.number(B.boss.x, B.boss.y - 46, '체포!', { color: '#c9d6ff', big: true });
          const bs = B.boss; B.effect({ dur: 1.2, draw(ctx, v, t) { const f = 1 - clamp((t - 0.9) / 0.3); D.ellipse(ctx, v, bs.x - 2, bs.y - 18, 12, 3, '#b4c0cc', f, 1.2); D.ellipse(ctx, v, bs.x - 2, bs.y - 18, 12, 3, '#eef4f8', f * 0.6, 0.5); } });
        } });
      }], [0.6, {}, 120, 10]]);
    },
  },

  // 023 진압경찰 좀비 — 방패 밀치기, 방패벽
  23: {
    mod: { hp: 1.2 },
    passive(u, dt) { if (u.mem.wallT > 0) u.mem.wallT -= dt; },
    onHurt(u, d) { return u.mem.wallT > 0 ? d * 0.5 : d; },
    attack(u, B) {
      u.act([
        [0, { ox: -2.5, lean: -0.1, sx: 0.9, sy: 1.06 }, 120, 12],
        [0.25, { ox: 4.5, lean: 0.15, sx: 1.2, sy: 0.92 }, 600, 24, () => {
          u.hit(0.9, { power: 0.45, stagger: 6 }); const c = u.cp();
          B.effect({ dur: 0.15, draw(ctx, v, t) { D.line(ctx, v, c.x - 1, c.y - 6, c.x - 1, c.y + 6, '#ffffff', 1.2, 1 - t / 0.15); } });
        }],
        [0.35, { ox: 1 }, 130, 10],
      ]);
    },
    skill(u, B) {
      u.act([[0, { sy: 0.88, sx: 1.12, lean: 0.1 }, 300, 18, () => {
        sfx('heavy'); u.mem.wallT = 6; u.taunt = 6; B.shake(1);
        B.effect({ dur: 6, draw(ctx, v, t) {
          const f = Math.min(1, t / 0.2) * Math.min(1, (6 - t) / 0.4), x = u.x + 6, y = u.y;
          D.rect(ctx, v, x, y - 13, 2, 13, '#2a323e', f); D.rect(ctx, v, x + 0.5, y - 12, 1, 11, '#7a8898', f);
          D.line(ctx, v, x + 3, y - 22, x + 3, y + 6, '#9ad6ff', 0.6, f * (0.4 + Math.sin(t * 6) * 0.15));
          D.ellipse(ctx, v, x - 12, y, 18, 6, '#9ad6ff', 0.08 * f);
        } });
      }], [6, {}, 120, 10]]);
    },
  },

  // 024 소방관 좀비 — 손도끼로 방어구 쪼개기, 소화 분사
  24: {
    attack(u, B) {
      u.act([
        [0, { rot: -0.45, oy: 1.5, sy: 1.12, lean: -0.15 }, 90, 11],
        [0.3, { rot: 0.45, sy: 0.86, sx: 1.15, lean: 0.25, ox: 4 }, 700, 30, () => { slashArc(B, u, 6, -2.4, 0.2, '#ffd0a0', 1.8); u.hit(1, { power: 0.5 }); B.status('armor', { n: 1, t: 6 }); B.fx.sparks(u.cp().x, u.cp().y, 4, { ramp: RAMP.metal, fy: u.y }); }],
        [0.4, { rot: 0.1 }, 120, 10],
      ]);
    },
    skill(u, B) {
      u.act([[0, { lean: -0.1, sy: 1.05 }, 160, 14], [0.2, { lean: 0.15, sx: 1.08 }, 300, 18, () => {
        sfx('splash');
        B.hazards = B.hazards.filter((h) => !h.fire);
        B.effect({ dur: 1.0, update(e, dt) { e.k = (e.k || 0) + dt; if (e.k > 0.25) { e.k = 0; B.damage(u, u.atk * 0.3, { elem: 'water', power: 0.15, noFx: true }); } u.body.kick('ox', -3); },
          draw(ctx, v, t) { const c = u.cp(), sx = u.x + 5, sy = u.y - 6, f = Math.min(1, t / 0.08) * (1 - clamp((t - 0.85) / 0.15)); for (let i = 0; i < 16; i++) { const k = (i / 16 + t * 4) % 1; D.disc(ctx, v, lerp(sx, c.x, k), lerp(sy, c.y, k) - Math.sin(k * Math.PI) * 4 + Math.sin(i * 3.1) * k * 2, 0.9 + k * 1.4, i % 3 ? '#9ad6ff' : '#e6f8ff', f * 0.9); } } });
        B.status('wet', { t: 6, v: 1 }); B.after(0.3, () => B.fx.number(B.boss.x, B.boss.y - 42, '젖음', { color: '#9ad6ff' }));
      }], [1.1, {}, 120, 10]]);
    },
  },

  // 025 의사 좀비 — 메스 투척(치명타), 응급 수술
  25: {
    range: 60, mod: { crit: 0.35 },
    attack(u, B) {
      u.act([
        [0, { rot: -0.1, lean: -0.08, sy: 1.04 }, 220, 15],
        [0.12, { rot: 0.12, lean: 0.15, sx: 1.08 }, 650, 24, () => {
          sfx('throw');
          u.shoot({ speed: 280, oy: 8, trail: { c: '#e6f0f4', w: 0.6, a: 0.6, len: 4 }, draw: (ctx, v, p) => D.sprite(ctx, v, PM.scalpel(), p.x, p.y, {}), onHit: () => u.hit(0.9, { power: 0.25 }) });
        }],
        [0.24, {}, 150, 11],
      ]);
    },
    skill(u, B) {
      const t = lowest(B, 1)[0];
      if (!t) return;
      const home = u.x;
      u.act([[0, { lean: 0.2, sx: 1.1 }, 200, 14]], () => {
        u.dash(t.x - 6 - u.x, 0.3, ease.inOutQuad);
        u.act([[0.32, { sy: 0.9, sx: 1.1, lean: 0.15 }, 400, 16, () => {
          t.heal(t.maxHp * 0.45); healFx(B, t, '#ff5a5a'); t.body.kick('sy', 4);
          B.effect({ dur: 0.6, draw(ctx, v, tt) { const f = 1 - tt / 0.6; D.rect(ctx, v, t.x - 3, t.y - 20 - tt * 6, 6, 2, '#ffffff', f); D.rect(ctx, v, t.x - 1, t.y - 22 - tt * 6, 2, 6, '#ffffff', f); D.rect(ctx, v, t.x - 2.5, t.y - 19.5 - tt * 6, 5, 1, '#e8402a', f); D.rect(ctx, v, t.x - 0.5, t.y - 21.5 - tt * 6, 1, 5, '#e8402a', f); } });
        }], [0.6, {}, 120, 10]], () => u.dash(home - u.x, 0.4, ease.inOutQuad));
      });
    },
  },

  // 026 간호사 좀비 — 진정제 주사, 회복 주사 셋
  26: {
    range: 56,
    attack(u, B) {
      u.act([
        [0, { rot: -0.15, lean: -0.1 }, 200, 14],
        [0.15, { rot: 0.15, lean: 0.12, sx: 1.06 }, 550, 22, () => {
          sfx('throw');
          u.shoot({ speed: 200, oy: 9, draw: (ctx, v, p) => D.sprite(ctx, v, PM.syringe(), p.x, p.y, {}), onHit: () => { u.hit(0.85, { power: 0.2 }); B.status('slow', { v: 0.1, t: 2 }); } });
        }],
        [0.28, {}, 140, 11],
      ]);
    },
    skill(u, B) {
      u.act([[0, { sy: 1.08, rot: -0.15 }, 160, 12], [0.25, { sy: 0.96, rot: 0.1 }, 400, 14, () => {
        for (const a of lowest(B, 3)) {
          sfx('throw');
          B.lob({ x: u.x + 3, y: u.y - 10, tx: a.x, ty: a.y - 8, t: 0.45, h: 16, draw: (ctx, v, p) => D.sprite(ctx, v, PM.syringe(), p.x, p.y, { rot: p.age * 10 }),
            onLand: () => { if (!a.dead) { a.buff({ id: 'hot', t: 5, hot: a.maxHp * 0.07 }); healFx(B, a); } } });
        }
      }], [0.6, {}, 120, 10]]);
    },
  },

  // 027 환자 좀비 — 수액으로 버티는 링거대 휘두르기
  27: {
    mod: { hp: 1.1 },
    passive(u, dt) { if (!u.dead) u.heal(u.maxHp * 0.01 * dt, true); },
    attack(u, B) {
      u.act([
        [0, { rot: -0.2, lean: -0.2, ox: -1.5, sx: 0.92 }, 90, 11],
        [0.32, { rot: 0.25, lean: 0.25, ox: 3, sx: 1.15, sy: 0.92 }, 450, 18, () => {
          const c = u.cp(); B.fx.arc(c.x - 8, c.y - 3, 11, -2.8, -0.1, '#c4d4dc', 0.2, 1.4); sfx('slash');
          u.hit(0.9, { power: 0.4 });
        }],
        [0.45, {}, 110, 9],
      ]);
    },
    skill(u, B) {
      u.act([[0, { sy: 1.1, rot: -0.15 }, 160, 12], [0.25, { sy: 0.9, sx: 1.1 }, 500, 14, () => {
        sfx('splash'); u.heal(u.maxHp * 0.4); u.buff({ id: 'iv', t: 5, dr: 0.7 }); healFx(B, u, '#9ad6ff');
        B.fx.sparks(u.x + 3, u.y - 10, 10, { ramp: RAMP.water, fy: u.y + 1, min: 20, max: 60 });
      }], [0.6, {}, 120, 10]]);
    },
  },

  // 028 요리사 좀비 — 식칼 세 번, 플람베
  28: {
    attack(u, B) {
      const k = [];
      for (let i = 0; i < 3; i++) {
        const t = i * 0.15;
        k.push([t, { rot: -0.22, oy: 0.8, lean: -0.05, sy: 1.06 }, 420, 22]);
        k.push([t + 0.07, { rot: 0.3, lean: 0.18, sx: 1.1, sy: 0.92, ox: 3 }, 700, 30, () => { const c = u.cp(); B.fx.arc(c.x - 2, c.y - 2, 4, -1.6, 0.5, '#e8eef4', 0.1, 1.4); sfx('slash'); }]);
        k.push([t + 0.09, null, 0, 0, () => u.hit(0.38, { power: 0.2 })]);
      }
      k.push([0.5, {}, 150, 12]);
      u.act(k);
    },
    skill(u, B) {
      u.act([[0, { rot: -0.45, oy: 1.5, lean: -0.2, sy: 1.1 }, 100, 11], [0.35, { rot: 0.4, lean: 0.3, sx: 1.18, sy: 0.88, ox: 3 }, 600, 24, () => {
        sfx('fire'); const sx = u.x + 6, sy = u.y - 8, c = u.cp();
        B.fx.arc(sx - 2, sy, 6, -2.4, 0.4, '#ffae3a', 0.2, 2.5);
        for (let i = 0; i < 16; i++) { const a = R.range(-0.35, 0.35), sp = R.range(60, 110); B.fx.ps.push({ k: 'puff', x: sx, y: sy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.5 - 5, r0: R.range(1.2, 2.4), life: R.range(0.4, 0.6), t: 0, c: '#c2361a', hi: '#ffd36a', a: 0.85, drag: 3 }); }
        B.fx.light(c.x, c.y, 20, '#ff7a2a', 0.7);
        B.after(0.15, () => { B.damage(u, u.atk * 1.8, { elem: 'fire', power: 0.7, skill: true, x: c.x, y: c.y }); B.status('burn', { n: 2, t: 5 }); });
      }], [0.6, {}, 120, 10]]);
    },
  },

  // 029 정육점 좀비 — 고기칼 내려찍기, 갈고리 정육(처형)
  29: {
    mod: { aspd: 0.75, atk: 1.1 },
    attack(u, B) {
      u.act([
        [0, { rot: -0.5, oy: 2, sx: 0.88, sy: 1.22, lean: -0.22 }, 55, 10],
        [0.55, { rot: 0.55, oy: -0.5, sx: 1.3, sy: 0.74, lean: 0.35, ox: 5 }, 900, 34, () => slashArc(B, u, 10, -2.6, 0.6, '#ff8a8a', 3, 0.22)],
        [0.6, null, 0, 0, () => { u.hit(1.5, { power: 0.9, heavy: true }); B.status('bleed', { n: 1, t: 4 }); B.fx.sparks(u.cp().x, u.cp().y, 8, { ramp: RAMP.blood, fy: u.y }); }],
        [0.68, { rot: 0.25, sy: 0.95, ox: 3 }, 90, 9],
      ]);
    },
    skill(u, B) {
      const bs = B.boss;
      u.act([
        [0, { rot: -0.2, lean: -0.15 }, 160, 12],
        [0.2, { rot: 0.2, lean: 0.2, sx: 1.1 }, 500, 18, () => {
          sfx('throw'); const sx = u.x + 5, sy = u.y - 8, c = u.cp();
          B.effect({ dur: 0.7, draw(ctx, v, t) { const out = Math.min(1, t / 0.15), back = clamp((t - 0.25) / 0.3), k = out - back * 0.4; const ex = lerp(sx, c.x, k), ey = lerp(sy, c.y, k); D.line(ctx, v, sx, sy, ex, ey, '#7a8898', 0.8); D.line(ctx, v, ex, ey, ex + 2, ey - 2, '#b4c0cc', 1); D.line(ctx, v, ex + 2, ey - 2, ex + 3, ey, '#b4c0cc', 1); } });
          B.after(0.18, () => { sfx('hit'); bs.pose({ lean: -0.2, ox: -4 }, 300, 10); });
        }],
        [0.55, { rot: -0.6, oy: 2.5, sx: 0.85, sy: 1.25, lean: -0.25 }, 90, 10],
        [0.95, { rot: 0.6, oy: -0.5, sx: 1.35, sy: 0.7, lean: 0.4, ox: 6 }, 1000, 36, () => {
          slashArc(B, u, 12, -2.8, 0.7, '#ff5a5a', 3.4, 0.25);
          const miss = 1 - bs.hp / bs.maxHp;
          B.damage(u, u.atk * (2 + 4 * miss), { power: 1.2, skill: true, heavy: true, stagger: 25, x: u.cp().x, y: u.cp().y });
          B.status('bleed', { n: 3, t: 5 }); B.fx.sparks(u.cp().x, u.cp().y, 20, { ramp: RAMP.blood, fy: u.y });
        }],
        [1.1, {}, 100, 9],
      ]);
    },
  },

  // 030 웨이터 좀비 — 빙글 도는 접시, 쟁반 부메랑
  30: {
    range: 74,
    attack(u, B) {
      u.act([
        [0, { rot: 0.2, lean: -0.1, oy: 0.5 }, 160, 13],
        [0.18, { rot: -0.15, lean: 0.15, sx: 1.08 }, 520, 22, () => {
          sfx('throw');
          u.shoot({ speed: 160, h: 6, oy: 9, draw: (ctx, v, p) => D.sprite(ctx, v, PM.plate(), p.x, p.y, { sy: 0.6 + Math.abs(Math.sin(p.age * 18)) * 0.5 }), onHit: () => {
            u.hit(1, { power: 0.3 }); sfx('ice'); const c = u.cp(); B.fx.debris(c.x, c.y, 6, { ramp: RAMP.paper, fy: u.y });
          } });
        }],
        [0.3, {}, 140, 11],
      ]);
    },
    skill(u, B) {
      u.act([[0, { rot: 0.3, lean: -0.2, ox: -1 }, 120, 12], [0.3, { rot: -0.25, lean: 0.22, sx: 1.12, ox: 2 }, 600, 24, () => {
        sfx('throw'); const c = u.cp(), sx = u.x + 5, sy = u.y - 9;
        B.effect({ dur: 1.0, draw(ctx, v, t) {
          const k = t / 1.0, out = k < 0.5, q = out ? ease.outQuad(k * 2) : ease.inQuad((k - 0.5) * 2);
          const x = out ? lerp(sx, c.x, q) : lerp(c.x, sx, q), y = (out ? lerp(sy, c.y, q) : lerp(c.y, sy, q)) - Math.sin(k * TAU) * 10;
          D.sprite(ctx, v, PM.tray(), x, y, { rot: t * 25, sy: 0.7 });
        } });
        B.after(0.45, () => B.damage(u, u.atk * 1.2, { power: 0.5, skill: true, x: c.x, y: c.y }));
        B.after(0.6, () => B.damage(u, u.atk * 1.2, { power: 0.5, skill: true, x: c.x, y: c.y - 6 }));
      }], [1.1, {}, 120, 10]]);
    },
  },

  // 031 광부 좀비 — 곡괭이로 방어 깎기, 다이너마이트 발파
  31: {
    passive(u, dt, B) { },
    attack(u, B) {
      u.act([
        [0, { rot: -0.55, oy: 2, sy: 1.15, sx: 0.9, lean: -0.2 }, 80, 11],
        [0.38, { rot: 0.5, sy: 0.84, sx: 1.18, lean: 0.3, ox: 4 }, 800, 32, () => {
          slashArc(B, u, 8, -2.7, 0.4, '#e0e0e0', 1.8, 0.18);
          u.hit(1, { elem: 'earth', power: 0.55 }); B.status('armor', { n: 1, t: 6 });
          B.fx.sparks(u.cp().x, u.cp().y, 8, { ramp: RAMP.volt, fy: u.y }); B.fx.debris(u.cp().x, u.cp().y, 3, { ramp: RAMP.stone, fy: u.y });
        }],
        [0.48, { rot: 0.15, ox: 1 }, 100, 9],
      ]);
    },
    skill(u, B) {
      u.act([[0, { sy: 0.85, sx: 1.12, lean: 0.2, rot: 0.3 }, 200, 14], [0.3, {}, 140, 11, () => {
        const bs = B.boss, x = bs.frontX + 4, y = u.y + 1;
        sfx('dig');
        B.objects.push({ x, y, t: 0, dur: 1.5, draw(ctx, v, o) {
          D.sprite(ctx, v, PM.dyna(), o.x, o.y - 2.5, {});
          const fx = o.x + 1.5, fy = o.y - 5 + o.t * 1.4; D.glow(ctx, v, fx, fy, 3 + Math.random() * 2, '#ffe48a', 0.8); D.disc(ctx, v, fx, fy, 0.6, '#ffffff');
        }, update(o) { if (o.t > o.dur - 0.02 && !o.boom) { o.boom = true; sfx('boom'); B.shake(4); B.freeze(0.1); B.flashScreen('#ffd8a0', 0.1, 0.5);
          B.fx.sparks(x, y - 4, 26, { ramp: RAMP.fire }); B.fx.debris(x, y, 14, { ramp: RAMP.earth, max: 120 }); B.fx.puff(x, y - 6, 12, { color: '#3a2c28', hi: '#7a6a60', speed: 30, rise: 14 }); B.fx.light(x, y - 8, 40, '#ffae3a', 1);
          B.damage(u, u.atk * 3, { elem: 'earth', power: 1.3, skill: true, heavy: true, stagger: 40, x, y: y - 12 }); } } });
        B.fx.number(x, y - 14, '1.5', { color: '#ffe48a' });
      }], [0.6, {}, 120, 10]]);
    },
  },

  // 032 군인 좀비 — 3점사, 수류탄
  32: {
    range: 88,
    attack(u, B) {
      const k = [[0, { lean: -0.05, sy: 1.02 }, 300, 18]];
      for (let i = 0; i < 3; i++) k.push([0.1 + i * 0.09, { ox: -1.2, lean: -0.1, rot: -0.06 }, 900, 14, () => {
        sfx('gun'); const c = u.cp(), sx = u.x + 7, sy = u.y - 7, yy = c.y + R.range(-2, 2);
        B.effect({ dur: 0.07, draw(ctx, v, t) { D.line(ctx, v, sx, sy, c.x, yy, '#fff2a0', 0.8, 1 - t / 0.07); D.glow(ctx, v, sx, sy, 5, '#ffd36a', 0.8); } });
        u.hit(0.4, { power: 0.15, x: c.x, y: yy });
      }]);
      k.push([0.45, {}, 150, 11]);
      u.act(k);
    },
    skill(u, B) {
      u.act([[0, { rot: -0.4, oy: 1, lean: -0.2 }, 110, 12], [0.3, { rot: 0.3, lean: 0.2, sx: 1.1 }, 500, 20, () => {
        sfx('throw'); const c = u.cp(), mx = lerp(u.x, c.x, 0.75), my = u.y;
        B.lob({ x: u.x + 3, y: u.y - 10, tx: mx, ty: my, t: 0.5, h: 30, draw: (ctx, v, p) => D.sprite(ctx, v, PM.grenade(), p.x, p.y, { rot: p.age * 12 }), onLand: () => {
          sfx('hit');
          B.lob({ x: mx, y: my, tx: c.x - 2, ty: u.y, t: 0.3, h: 8, draw: (ctx, v, p) => D.sprite(ctx, v, PM.grenade(), p.x, p.y, { rot: p.age * 12 }), onLand: () => {
            sfx('boom'); B.shake(3); B.flashScreen('#ffe8c0', 0.07, 0.4);
            B.fx.sparks(c.x, u.y - 3, 22, { ramp: RAMP.fire }); B.fx.puff(c.x, u.y - 4, 10, { color: '#3a3430', hi: '#8a8070', speed: 30 }); B.fx.light(c.x, u.y - 6, 34, '#ffae3a', 0.9); B.fx.ring(c.x, u.y, 20, '#ffd36a', 0.3);
            B.damage(u, u.atk * 2.6, { power: 1, skill: true, heavy: true, stagger: 18, x: c.x, y: u.y - 10 });
          } });
        } });
      }], [0.6, {}, 120, 10]]);
    },
  },

  // 033 건설 노동자 좀비 — 흙 한 삽, 바리케이드
  33: {
    mod: { hp: 1.1 },
    attack(u, B) {
      u.act([
        [0, { rot: 0.35, oy: -1, sy: 0.9, lean: 0.15 }, 110, 12],
        [0.28, { rot: -0.3, oy: 1.5, sy: 1.1, lean: -0.05 }, 500, 18, () => {
          sfx('dig'); const c = u.cp();
          for (let i = 0; i < 5; i++) B.lob({ x: u.x + 5, y: u.y - 4, tx: c.x + R.range(-2, 2), ty: c.y + R.range(-4, 4), t: 0.3 + i * 0.03, h: 10 + i * 2, draw: (ctx, v, p) => D.rect(ctx, v, p.x, p.y, 1.5, 1.5, i % 2 ? '#6a4a28' : '#9a7444') });
          B.after(0.32, () => { u.hit(0.8, { elem: 'earth', power: 0.3 }); B.fx.puff(c.x, c.y, 3, { color: '#6a4a28', hi: '#9a7444' }); });
        }],
        [0.42, {}, 140, 11],
      ]);
    },
    skill(u, B) {
      u.act([[0, { sy: 0.85, sx: 1.12, rot: 0.25 }, 160, 12], [0.4, {}, 140, 11, () => {
        sfx('dig'); const x = u.x + 9, y = u.y + 1;
        const ob = { x, y, hp: u.maxHp * 0.8, max: u.maxHp * 0.8, absorb: true, t: 0, dur: 6, draw(ctx, v, o) {
          const k = ease.outBack(clamp(o.t / 0.25)), j = o.hitT > 0 ? Math.sin(o.t * 80) * 0.6 : 0, f = Math.min(1, (o.dur - o.t) / 0.3);
          D.sprite(ctx, v, PM.cone(), o.x - 6 + j, o.y - 2.5, { sy: k, ay: 5, a: f });
          D.sprite(ctx, v, PM.cone(), o.x + 6 + j, o.y - 2.5, { sy: k, ay: 5, a: f });
          D.rect(ctx, v, o.x - 7 + j, o.y - 6 * k, 14, 2, '#ff7a2a', f); D.rect(ctx, v, o.x - 7 + j, o.y - 6 * k, 3, 2, '#ffffff', f); D.rect(ctx, v, o.x - 1 + j, o.y - 6 * k, 3, 2, '#ffffff', f); D.rect(ctx, v, o.x + 5 + j, o.y - 6 * k, 2, 2, '#ffffff', f);
          D.rect(ctx, v, o.x - 6, o.y - 10, 12 * clamp(o.hp / o.max), 1, '#ffb070', 0.8 * f);
        } };
        B.objects.push(ob); B.fx.puff(x, y, 5, { color: '#6a4a28', hi: '#9a7444' });
      }], [0.6, {}, 120, 10]]);
    },
  },

  // 034 농부 좀비 — 긴 쇠스랑 찌르기, 밭갈이 돌격
  34: {
    onSpawn(u) { u.slotX += 8; },
    attack(u, B) {
      u.act([
        [0, { ox: -2.5, lean: -0.15, sx: 0.92 }, 110, 12],
        [0.25, { ox: 4, lean: 0.25, sx: 1.2, sy: 0.9 }, 650, 26, () => {
          const sx = u.x + 6, c = u.cp();
          B.effect({ dur: 0.18, draw(ctx, v, t) { const k = ease.outQuart(Math.min(1, t / 0.06)), f = 1 - clamp((t - 0.1) / 0.08), ex = lerp(sx, c.x + 1, k); D.line(ctx, v, sx, c.y, ex, c.y, '#8a6a3a', 1, f); for (const d of [-1.5, 0, 1.5]) D.line(ctx, v, ex - 3, c.y + d, ex, c.y + d, '#d4d4d6', 0.6, f); } });
          B.after(0.05, () => u.hit(0.9, { power: 0.35 }));
        }],
        [0.36, {}, 140, 11],
      ]);
    },
    skill(u, B) {
      u.act([[0, { ox: -4, lean: -0.2, sy: 0.9, sx: 1.1 }, 120, 12]], () => {
        u.dash(B.boss.frontX - 4 - u.x, 0.28, ease.inQuad);
        B.after(0.1, () => B.fx.puff(u.x, u.y, 4, { speed: 12 }));
        u.act([[0.28, { ox: 4, rot: -0.35, lean: 0.3, sx: 1.25, sy: 0.85, oy: 2 }, 800, 26, () => {
          B.damage(u, u.atk * 1.8, { power: 0.9, skill: true, heavy: true, stagger: 35, x: u.cp().x, y: u.cp().y });
          B.boss.ch.oy.kick(26); B.fx.puff(B.boss.frontX, B.boss.y, 6, { speed: 20 });
        }], [0.5, {}, 110, 9]]);
      });
    },
  },

  // 035 우체부 좀비 — 팔랑이는 편지, 여덟 통 속달(마지막은 경고장)
  35: {
    range: 72,
    attack(u, B) {
      u.act([
        [0, { rot: -0.2, lean: -0.1 }, 180, 14],
        [0.15, { rot: 0.15, lean: 0.15, sx: 1.06 }, 550, 22, () => {
          sfx('throw');
          u.shoot({ speed: 120, oy: 9, draw: (ctx, v, p) => D.sprite(ctx, v, PM.env(), p.x, p.y + Math.sin(p.age * 18) * 1.5, { rot: Math.sin(p.age * 12) * 0.5 }), onHit: () => u.hit(0.95, { power: 0.2 }) });
        }],
        [0.28, {}, 140, 11],
      ]);
    },
    skill(u, B) {
      const k = [[0, { lean: -0.1 }, 200, 14]];
      for (let i = 0; i < 8; i++) k.push([0.1 + i * 0.09, { rot: i % 2 ? 0.2 : -0.1, lean: 0.12, sx: 1.05 }, 700, 20, () => {
        sfx('throw'); const last = i === 7;
        u.shoot({ speed: 150, oy: 9, dy: R.range(-5, 5), draw: (ctx, v, p) => D.sprite(ctx, v, last ? PM.envRed() : PM.env(), p.x, p.y + Math.sin(p.age * 20) * 1.2, { rot: Math.sin(p.age * 14) * 0.5 }),
          onHit: () => { B.damage(u, u.atk * 0.45, { power: 0.15, skill: true }); if (last) { B.status('vuln', { v: 0.15, t: 5 }); B.fx.number(B.boss.x, B.boss.y - 44, '경고장', { color: '#ff7a6a', big: true }); } } });
      }]);
      k.push([0.95, {}, 140, 11]);
      u.act(k);
    },
  },

  // 036 피자 배달부 좀비 — 상자로 납작하게, 보스 주위를 질주
  36: {
    attack(u, B) {
      u.act([
        [0, { rot: -0.1, ox: -1.5, lean: -0.1, sx: 0.92 }, 140, 13],
        [0.2, { rot: 0.05, ox: 4, lean: 0.2, sx: 1.2, sy: 0.9 }, 650, 26, () => {
          const c = u.cp(); B.effect({ dur: 0.18, draw(ctx, v, t) { D.sprite(ctx, v, PM.pizza(), c.x - 1, c.y, { sx: 1.2, sy: 0.6 + t, a: 1 - t / 0.18 }); } });
          u.hit(1, { power: 0.4 });
        }],
        [0.3, {}, 150, 11],
      ]);
    },
    skill(u, B) {
      const bs = B.boss, cx = bs.x, cy = bs.y, home = { x: u.x, y: u.y };
      const dur = 1.6;
      u.mem.hold = true; // 질주하는 동안 AI 이동을 멈춘다
      B.effect({ dur, update(e, dt) {
        const k = e.t / dur, a = Math.PI + k * TAU;
        u.x = lerp(home.x, cx + Math.cos(a) * (bs.hw + 8), Math.min(1, k * 5)); u.y = lerp(home.y, cy + Math.sin(a) * 12, Math.min(1, k * 5));
        u.body.facing = Math.sin(a) > 0 ? -1 : 1;
        e.h = (e.h || 0) + dt; if (e.h > 0.28) { e.h = 0; B.damage(u, u.atk * 0.6, { power: 0.3, skill: true, x: u.x, y: u.y - 8 }); B.lob({ x: u.x, y: u.y - 8, tx: u.x + R.range(-10, 10), ty: u.y + R.range(-3, 3), t: 0.4, h: 12, draw: (ctx, v, p) => D.sprite(ctx, v, PM.slice(), p.x, p.y, { rot: p.age * 10 }) }); }
        if (e.t >= dur - 0.02 || u.dead) { u.mem.hold = false; u.body.facing = 1; u.x = home.x; u.y = home.y; u.body.lastX = u.x; e.t = dur; }
      }, draw() {} });
    },
  },

  // 037 죄수 좀비 — 쇠공 내려치기, 탈옥(빙빙 돌리다 날리기)
  37: {
    mod: { aspd: 0.85 },
    attack(u, B) {
      const c0 = u.cp();
      u.act([
        [0, { rot: -0.3, lean: -0.2, sy: 1.08, oy: 1 }, 90, 11],
        [0.4, { rot: 0.35, lean: 0.25, sx: 1.18, sy: 0.88, ox: 3 }, 600, 24],
        [0.46, null, 0, 0, () => { u.hit(1.3, { power: 0.75, stagger: 10 }); B.fx.debris(u.cp().x, u.y, 4, { ramp: RAMP.stone }); }],
        [0.56, {}, 110, 9],
      ]);
      B.effect({ dur: 0.56, draw(ctx, v, t) {
        const k = t / 0.56, a = k < 0.7 ? lerp(Math.PI * 0.9, -Math.PI * 0.4, ease.inQuad(k / 0.7)) : -Math.PI * 0.4 + (k - 0.7) * 2, hx = u.x + 4, hy = u.y - 7;
        const bx = hx + Math.cos(a) * 9, by = hy - Math.sin(a) * 9 + (k > 0.7 ? 7 : 0) * ((k - 0.7) / 0.3);
        D.line(ctx, v, hx, hy, bx, by, '#7a8898', 0.6); D.sprite(ctx, v, PM.ball(), bx, by, {});
      } });
    },
    skill(u, B) {
      const dur = 2.4;
      u.act([[0, { rot: -0.1, sy: 1.05 }, 200, 12], [dur, { rot: 0.4, lean: 0.3, sx: 1.2, ox: 3 }, 700, 24], [dur + 0.3, {}, 110, 9]]);
      B.effect({ dur: dur + 0.5, update(e, dt) { e.h = (e.h || 0) + dt; if (e.t < dur && e.h > 0.3) { e.h = 0; B.damage(u, u.atk * 0.5, { power: 0.3, skill: true }); sfx('slash'); } if (e.t >= dur && !e.launched) { e.launched = true; sfx('heavy'); const c = u.cp(); B.fx.sparks(u.x + 4, u.y - 10, 10, { ramp: RAMP.volt }); B.lob({ x: u.x + 4, y: u.y - 10, tx: c.x, ty: c.y, t: 0.25, h: 4, draw: (ctx, v, p) => D.sprite(ctx, v, PM.ball(), p.x, p.y, { sx: 1.5, sy: 1.5 }), onLand: () => { B.damage(u, u.atk * 2.5, { power: 1.2, skill: true, heavy: true, stagger: 30 }); B.fx.ring(c.x, u.y, 20, '#d4d4d6'); } }); } },
        draw(ctx, v, t) { if (t >= dur) return; const a = t * 14, hx = u.x + 1, hy = u.y - 10, r = 11; const bx = hx + Math.cos(a) * r, by = hy + Math.sin(a) * r * 0.4; D.ellipse(ctx, v, hx, hy, r, r * 0.4, '#d4d4d6', 0.15, 0.6); D.line(ctx, v, hx, hy, bx, by, '#7a8898', 0.6); D.sprite(ctx, v, PM.ball(), bx, by, {}); } });
    },
  },

  // 038 회사원 좀비 — 서류가방 후려치기, 야근 모드(공속↑ 체력↓)
  38: {
    range: 0,
    attack(u, B) {
      u.act([
        [0, { rot: -0.3, lean: -0.15, ox: -1 }, 120, 12],
        [0.24, { rot: 0.3, lean: 0.22, sx: 1.12, ox: 3 }, 600, 24, () => { const c = u.cp(); B.fx.arc(c.x - 4, c.y, 6, -2, 0.2, '#c4bcaa', 0.14, 1.6); sfx('slash'); u.hit(0.95, { power: 0.35 }); }],
        [0.34, {}, 140, 11],
      ]);
    },
    skill(u, B) {
      u.act([[0, { sy: 1.1, rot: -0.1 }, 160, 12], [0.3, { sy: 0.92 }, 500, 12, () => {
        sfx('buff');
        for (const a of B.allies(u.x, u.y, 56)) {
          a.buff({ id: 'overtime', t: 6, aspd: 1.25, drain: 0.02 });
          B.effect({ dur: 1.2, draw(ctx, v, t) { const f = 1 - t / 1.2; for (let i = 0; i < 2; i++) D.disc(ctx, v, a.x - 2 + i * 3 + Math.sin(t * 6 + i) * 1, a.y - 16 - t * 8 - i * 2, 1, '#e8e0cc', f * 0.6); } });
        }
        B.fx.number(u.x, u.y - 24, '야근!', { color: '#ffd36a' });
      }], [0.6, {}, 120, 10]]);
    },
  },

  // 039 학생 좀비 — 종이비행기, 벼락치기(쌓이는 공격력)
  39: {
    range: 70,
    attack(u, B) {
      u.act([
        [0, { rot: -0.15, lean: -0.1, oy: 0.5 }, 160, 13],
        [0.16, { rot: 0.1, lean: 0.12 }, 450, 20, () => {
          sfx('throw');
          u.shoot({ speed: 95, oy: 10, draw: (ctx, v, p) => D.sprite(ctx, v, PM.plane(), p.x, p.y + Math.sin(p.age * 6) * 3, { rot: Math.cos(p.age * 6) * 0.3 }), onHit: () => u.hit(0.95, { power: 0.2 }) });
        }],
        [0.3, {}, 140, 11],
      ]);
    },
    skill(u, B) {
      u.act([[0, { sy: 0.92, rot: 0.25 }, 160, 12, () => {
        const h = head(u);
        B.effect({ dur: 1.0, draw(ctx, v, t) { const f = 1 - clamp((t - 0.8) / 0.2); D.sprite(ctx, v, PM.book(), h.x + 2, h.y - 5 - Math.sin(t * 4) * 1, { a: f, sx: 1 + Math.sin(t * 20) * 0.15 }); if (Math.floor(t * 10) % 2) D.line(ctx, v, h.x + 1, h.y - 8, h.x + 3, h.y - 10, '#fff27a', 0.6, f); } });
      }], [0.9, { rot: -0.3, lean: -0.15, oy: 1 }, 120, 12], [1.15, { rot: 0.3, lean: 0.25, sx: 1.12 }, 600, 22, () => {
        u.stack = Math.min(5, u.stack + 1); u.say(`공부 ${u.stack}단계`, '#fff27a');
        sfx('throw'); u.shoot({ speed: 140, h: 12, oy: 9, draw: (ctx, v, p) => D.sprite(ctx, v, PM.bag(), p.x, p.y, { rot: p.age * 8 }), onHit: () => B.damage(u, u.atk * 1.5, { power: 0.6, skill: true }) });
      }], [1.3, {}, 140, 11]]);
    },
  },

  // 040 미식축구 좀비 — 숄더 태클, 터치다운
  40: {
    mod: { hp: 1.1 },
    attack(u, B) {
      u.act([
        [0, { ox: -7, lean: -0.15, sx: 0.88, sy: 1.1 }, 70, 11],
        [0.38, { ox: 12, lean: 0.4, sx: 1.35, sy: 0.8 }, 700, 30, () => B.fx.puff(u.x - 4, u.y, 4, { speed: 16 })],
        [0.46, null, 0, 0, () => { u.hit(1.3, { power: 0.85, stagger: 14 }); B.fx.ring(B.boss.frontX, u.y, 16, '#ffe8b0'); }],
        [0.5, { ox: 4, lean: -0.1, sx: 0.9, sy: 1.08 }, 120, 9],
      ]);
    },
    skill(u, B) {
      u.act([[0, { lean: -0.2, sy: 1.05 }, 160, 12]], () => {
        u.dash(-40, 0.5, ease.outCubic);
        u.act([[0.5, { lean: 0.45, sx: 1.3, sy: 0.82, ox: 2 }, 300, 18, () => {
          u.dash(B.boss.frontX - 2 - u.x, 0.35, ease.inQuad);
          B.effect({ dur: 0.35, update() { B.fx.puff(u.x - 4, u.y, 1, { speed: 10, life: 0.4 }); }, draw(ctx, v, t) { for (let i = 0; i < 4; i++) D.line(ctx, v, u.x - 8 - i * 3, u.y - 3 - i * 2.5, u.x - 16 - i * 4, u.y - 3 - i * 2.5, '#fff2c8', 0.6, 0.6); } });
        }], [0.85, { ox: 8, lean: 0.5, sx: 1.4, sy: 0.75 }, 900, 32, () => {
          B.damage(u, u.atk * 3, { power: 1.4, skill: true, heavy: true, stagger: 50, x: u.cp().x, y: u.cp().y });
          B.fx.ring(B.boss.frontX, u.y, 34, '#ffe8b0', 0.45, 2.5); B.shake(4); B.flashScreen('#fff2c8', 0.08, 0.4);
          B.fx.number(u.x, u.y - 28, '터치다운!', { color: '#ffe14a', big: true });
          B.lob({ x: u.x, y: u.y - 10, tx: u.x - 6, ty: u.y, t: 0.5, h: 20, draw: (ctx, v, p) => D.sprite(ctx, v, PM.football(), p.x, p.y, { rot: p.age * 14 }) });
        }], [1.05, { ox: 2, lean: -0.1 }, 110, 9]]);
      });
    },
  },
};

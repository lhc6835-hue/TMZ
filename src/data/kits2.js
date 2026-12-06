// 좀비 041~080: 직업(41~62)과 역사·판타지(63~80). 좀비마다 자기 윈드업·궤적·이펙트를 갖는다.
// 자세 채널: ox 앞으로, oy 위로, rot 앞으로 숙임(+), sx/sy 늘어남, lean 상체 앞으로(+). 키: [시간, 자세, k, d, 콜백].
import { R, clamp, lerp, TAU, ease } from '../core/math.js';
import { RAMP } from '../core/color.js';
import { sfx } from '../core/audio.js';
import * as D from '../core/draw.js';
import { Unit } from '../game/unit.js';
import { PM, hp01, head, slashArc, lowest, soundRings, healFx } from './kitlib.js';

const px = (rows, pal) => () => D.pixmap(rows, pal);
const P2 = {
  bat: px(['....ww', '...wb.', '..wb..', '.bb...', 'gb....'], { w: '#e8d4a8', b: '#b08a54', g: '#3a2a1c' }),
  baseball: px(['.ww.', 'wrww', 'wwrw', '.ww.'], { w: '#fffcf0', r: '#c8283a' }),
  glove: px(['.rr.', 'rrrr', 'rrrr', '.ww.'], { r: '#c8283a', w: '#fffcf0' }),
  pom: px(['.y.y.', 'yryry', '.yry.', '..y..'], { y: '#ffe14a', r: '#e8402a' }),
  flaskG: px(['.w.', '.w.', 'ggg', 'gGg'], { w: '#e8f4ff', g: '#3f7a1c', G: '#a8e64a' }),
  flaskR: px(['.w.', '.w.', 'rrr', 'rRr'], { w: '#e8f4ff', r: '#c2361a', R: '#ffae3a' }),
  flaskB: px(['.w.', '.w.', 'bbb', 'bBb'], { w: '#e8f4ff', b: '#3f86b8', B: '#b3e6f6' }),
  wrench: px(['m.m', 'mmm', '.m.', '.m.', '.m.'], { m: '#b4c0cc' }),
  mop: px(['..g', '.g.', 'g..', 'www', 'w.w'], { g: '#8a6a3a', w: '#d4dce4' }),
  axe: px(['.mm', 'mmb', '.mb', '..b', '..b'], { m: '#b4c0cc', b: '#7a4a2a' }),
  log: px(['bbbbbbbbbbbbbbbbbbbbbbbbo', 'BbBbBBbbBbBBbbBbBBbbBbBbo', 'bbbbbbbbbbbbbbbbbbbbbbbbo'], { b: '#6a4428', B: '#8a5a34', o: '#c8a468' }),
  fish: px(['..ss..', 'ssSSsw', '..ss..'], { s: '#7a98b8', S: '#b4d0e8', w: '#3a4a5a' }),
  camera: px(['.dd..', 'ddddd', 'dwlwd', 'ddddd'], { d: '#2a2a32', w: '#7a8898', l: '#a8d8ff' }),
  note: px(['..ww', '..w.', '..w.', 'ww..', 'ww..'], { w: '#fff27a' }),
  hammerToy: px(['rrrr', 'rrrr', '.y..', '.y..', '.y..'], { r: '#e8402a', y: '#ffd36a' }),
  box: px(['pppp', 'pyyp', 'pppp'], { p: '#d0507a', y: '#ffe14a' }),
  card: px(['ww', 'wr', 'ww'], { w: '#fffcf0', r: '#c8283a' }),
  dove: px(['.ww..', 'wwwww', '..ww.'], { w: '#ffffff' }),
  rosary: px(['.y.', 'y.y', '.y.', '.y.', 'yyy', '.y.'], { y: '#e0c050' }),
  bouquet: px(['pwp', 'wpw', '.g.', '.g.'], { p: '#f070a8', w: '#ffffff', g: '#56a034' }),
  gift: px(['rgr', 'ggg', 'rgr'], { r: '#c8283a', g: '#56a034' }),
  hook: px(['.mm', 'm.m', '..m', '.mm'], { m: '#b4c0cc' }),
  cannonball: px(['.dd.', 'dddd', 'dwdd', '.dd.'], { d: '#2a2a32', w: '#7a8898' }),
  shield: px(['.bbb.', 'bmymb', 'bmymb', '.bmb.', '..b..'], { b: '#6a4428', m: '#8a5a34', y: '#e0c050' }),
  shuriken: px(['.m.', 'mdm', '.m.'], { m: '#b4c0cc', d: '#2a2a32' }),
  talisman: px(['yyy', 'yry', 'yyy', 'yry'], { y: '#ffe48a', r: '#c8283a' }),
  batA: px(['d.d.d', 'ddddd', '..d..'], { d: '#2a1a2c' }),
  orbG: px(['.g.', 'gGg', '.g.'], { g: '#3f9a2a', G: '#c8ff70' }),
  star: px(['..y..', '.yyy.', 'yyyyy', '.y.y.'], { y: '#fff0a0' }),
  snow: px(['w.w', '.w.', 'w.w'], { w: '#ffffff' }),
  helmet: px(['.yyy.', 'ybbby', 'ybwby', '.yyy.'], { y: '#c8a050', b: '#2a3a4a', w: '#9ad6ff' }),
};
const C = (u) => u.cp();
function lineFx(B, x0, y0, x1, y1, c, w, dur) { B.effect({ dur, draw(ctx, v, t) { D.line(ctx, v, x0, y0, x1, y1, c, w * (1 - t / dur), 1 - t / dur); } }); }
function burst(B, x, y, ramp, n = 8, o = {}) { B.fx.sparks(x, y, n, { ramp, ...o }); }

export const K2 = {
  // 041 야구 선수 — 배트를 어깨에 메고 크게 비틀었다가 풀스윙
  41: {
    attack(u, B) {
      u.act([
        [0, { rot: -0.4, lean: -0.22, ox: -2, sx: 0.92, sy: 1.06 }, 90, 11],
        [0.3, { rot: 0.45, lean: 0.28, ox: 4, sx: 1.18, sy: 0.9 }, 700, 22, () => { const c = C(u); B.fx.arc(c.x - 5, c.y, 8, -2.4, 0.6, '#e8d4a8', 0.14, 2); sfx('slash'); u.hit(1.05, { power: 0.5 }); }],
        [0.42, { rot: 0.2, lean: 0.05 }, 130, 9],
      ]);
      B.effect({ dur: 0.45, draw(ctx, v, t) { const k = t / 0.45, a = k < 0.66 ? lerp(-2.2, -2.6, k / 0.66) : lerp(-2.6, 0.8, (k - 0.66) / 0.34); D.sprite(ctx, v, P2.bat(), u.x + 2 + Math.cos(a) * 5, u.y - 8 + Math.sin(a) * 5, { rot: a + 1.6 }); } });
    },
    skill(u, B) {
      // 공을 띄우고(토스) → 정점에서 풀스윙. 공 높이 정점에 맞으면 '정타' 치명타.
      const sweet = R.chance(0.6);
      u.act([
        [0, { rot: -0.1, oy: 1, sy: 1.08 }, 160, 12, () => B.lob({ x: u.x + 4, y: u.y - 10, tx: u.x + 5, ty: u.y - 10, t: 0.6, h: 22, draw: (ctx, v, p) => D.sprite(ctx, v, P2.baseball(), p.x, p.y, { rot: p.age * 9 }) })],
        [0.3, { rot: -0.55, lean: -0.3, sx: 0.88, sy: 1.1, ox: -2 }, 70, 10],
        [0.6, { rot: 0.6, lean: 0.35, ox: 3, sx: 1.25, sy: 0.85 }, 900, 26, () => {
          sfx('heavy'); B.freeze(0.05); B.fx.flashStar(u.x + 6, u.y - 11, 6);
          B.lob({ x: u.x + 6, y: u.y - 11, tx: B.boss.x - 4, ty: B.boss.y - 24, t: 0.25, h: 4, trail: { c: '#fffcf0', w: 1, a: 0.7, len: 8 }, draw: (ctx, v, p) => D.sprite(ctx, v, P2.baseball(), p.x, p.y, {}),
            onLand: () => { B.damage(u, u.atk * (sweet ? 3.2 : 2), { power: 1, skill: true, heavy: true, crit: sweet }); if (sweet) B.fx.number(u.x, u.y - 26, '만루 홈런!', { color: '#ffe14a', big: true }); B.fx.ring(B.boss.x - 4, B.boss.y - 24, 16, '#fffcf0'); } });
        }],
        [0.8, { rot: 0.25, lean: 0.1 }, 110, 9],
      ]);
    },
  },

  // 042 권투 선수 — 잽 잽 스트레이트, 카운터 자세
  42: {
    onHurt(u, d) {
      if (!(u.mem.counterT > 0)) return d;
      u.mem.counterT = 0; const B = u.B; sfx('heavy'); B.freeze(0.06);
      u.act([[0, { oy: -2, sy: 0.82, sx: 1.15, lean: -0.1 }, 600, 20], [0.08, { oy: 8, sy: 1.3, sx: 0.85, lean: 0.25, rot: -0.2 }, 900, 24, () => {
        B.damage(u, u.atk * 3.2, { power: 1.2, skill: true, heavy: true, stagger: 30, x: C(u).x, y: C(u).y - 6 });
        B.fx.number(u.x, u.y - 24, '카운터!', { color: '#ffe14a', big: true }); B.fx.ring(C(u).x, C(u).y - 6, 14, '#fff2c8');
      }], [0.3, {}, 120, 9]]);
      return d * 0.1;
    },
    passive(u, dt) { if (u.mem.counterT > 0) u.mem.counterT -= dt; },
    attack(u, B) {
      const jab = (t, m) => [t, { ox: 4, lean: 0.12, sx: 1.08 }, 900, 30, () => { u.hit(m, { power: 0.2 }); B.fx.flashStar(C(u).x, C(u).y, 2.5); }];
      u.act([[0, { ox: -1, lean: -0.05 }, 400, 20], jab(0.08, 0.3), [0.15, { ox: 0 }, 600, 22], jab(0.22, 0.3), [0.29, { ox: -2, rot: -0.1, lean: -0.1 }, 400, 20],
        [0.4, { ox: 6, lean: 0.32, rot: 0.12, sx: 1.18, sy: 0.9 }, 900, 30, () => { u.hit(0.7, { power: 0.5 }); B.fx.ring(C(u).x, C(u).y, 8, '#ffd0c0', 0.2, 1); }], [0.5, {}, 140, 11]]);
    },
    skill(u, B) {
      u.mem.counterT = 3; u.say('덤벼!', '#ffd0c0');
      u.act([[0, { sy: 0.82, sx: 1.12, lean: -0.15, oy: -1 }, 300, 18], [3, { sy: 0.85, sx: 1.1 }, 300, 18], [3.05, {}, 120, 10]]);
      B.effect({ dur: 3, update(e) { if (!(u.mem.counterT > 0)) e.t = e.dur; }, draw(ctx, v, t) { const a = 0.4 + Math.sin(t * 12) * 0.2; D.glow(ctx, v, u.x + 2, u.y - 6, 7, '#ffd0c0', a); } });
    },
  },

  // 043 마라톤 — 스쳐 지나가며 치고 빠지기. 라스트 스퍼트는 보스 주위를 뱅뱅
  43: {
    mod: { spd: 1.6 },
    attack(u, B) {
      u.act([[0, { lean: 0.35, sx: 1.1 }, 300, 16]], () => {
        u.dash(10, 0.16, ease.inQuad); B.after(0.1, () => { u.hit(0.9, { power: 0.25 }); B.fx.arc(C(u).x - 2, C(u).y, 5, -0.4, 0.4, '#fff', 0.1, 1); });
        B.after(0.18, () => u.dash(-10, 0.3));
        u.act([[0.18, { lean: -0.1, sx: 0.95 }, 200, 12], [0.4, {}, 120, 10]]);
      });
    },
    skill(u, B) {
      const dur = 4.5, bs = B.boss, home = { x: u.x, y: u.y }; u.mem.hold = true; u.say('라스트 스퍼트!', '#ffe48a');
      B.effect({ dur, update(e, dt) {
        if (u.dead) { e.t = dur; return; }
        const a = e.t * 5, x = bs.x + Math.cos(a) * (bs.hw + 10), y = bs.y + Math.sin(a) * 10;
        u.body.facing = Math.sin(a) > 0 ? -1 : 1; u.x = x; u.y = y; u.body.lastX = x;
        e.h = (e.h || 0) + dt; if (e.h > 0.35) { e.h = 0; B.damage(u, u.atk * 0.55, { power: 0.25, skill: true, x, y: y - 8 }); u.hp -= u.maxHp * 0.03; if (u.hp <= 1) u.hp = 1; }
        if (Math.random() < 0.4) B.fx.puff(x, y, 1, { speed: 4, life: 0.3, size: 1 });
        if (e.t >= dur - 0.02) { u.mem.hold = false; u.body.facing = 1; u.x = home.x; u.y = home.y; u.body.lastX = u.x; }
      }, draw() {} });
      u.act([[0, { lean: 0.45, sx: 1.12, sy: 0.92 }, 400, 16], [dur, {}, 120, 10]]);
    },
  },

  // 044 치어리더 — 응원 술 탁탁, 파이팅 콜
  44: {
    attack(u, B) {
      u.act([[0, { oy: 2, sy: 1.12 }, 400, 12], [0.12, { oy: 0, sy: 0.9, lean: 0.2, ox: 3 }, 700, 20, () => { u.hit(0.5, { power: 0.15 }); B.fx.sparks(C(u).x, C(u).y, 3, { ramp: RAMP.volt }); }],
        [0.24, { oy: 2, sy: 1.1, lean: 0 }, 500, 14], [0.36, { sy: 0.9, lean: 0.2, ox: 3 }, 700, 20, () => u.hit(0.5, { power: 0.15 })], [0.48, {}, 140, 10]]);
      const h = head(u); B.effect({ dur: 0.5, draw(ctx, v, t) { const s = Math.sin(t * 25); D.sprite(ctx, v, P2.pom(), h.x + 4, h.y + 4 + s * 2, {}); D.sprite(ctx, v, P2.pom(), h.x - 4, h.y + 4 - s * 2, {}); } });
    },
    skill(u, B) {
      sfx('buff');
      u.act([[0, { oy: 6, sy: 1.25, sx: 0.85, rot: -0.1 }, 400, 10], [0.25, { oy: 0, sy: 0.85, sx: 1.15 }, 500, 10, () => {
        soundRings(B, u.x, u.y - 8, '#ffe14a', 2); B.fx.number(u.x, u.y - 26, '파이팅!', { color: '#ffe14a', big: true });
        for (const a of B.allies(u.x, u.y, 70)) { a.buff({ id: 'cheer', t: 6, atk: 1.2, spd: 1.3 }); a.body.kick('oy', 20); }
      }], [0.5, { oy: 4, sy: 1.15 }, 400, 10], [0.7, {}, 140, 10]]);
    },
  },

  // 045 과학자 — 색 따라 다른 플라스크, 세 가지 섞기
  45: {
    range: 74,
    attack(u, B) {
      const kind = R.int(0, 2), pm = [P2.flaskG, P2.flaskR, P2.flaskB][kind], elem = ['poison', 'fire', 'ice'][kind], ramp = [RAMP.poison, RAMP.fire, RAMP.ice][kind];
      u.act([[0, { rot: -0.25, lean: -0.12 }, 140, 12], [0.2, { rot: 0.25, lean: 0.18, sx: 1.08 }, 500, 20, () => {
        sfx('throw'); u.shoot({ speed: 120, h: 16, oy: 10, draw: (ctx, v, p) => D.sprite(ctx, v, pm(), p.x, p.y, { rot: p.age * 10 }),
          onHit: () => { sfx('splash'); B.damage(u, u.atk * 1, { elem, power: 0.3 }); B.status(['poison', 'burn', 'chill'][kind], { n: 1, t: 4 }); burst(B, C(u).x, C(u).y, ramp, 8); } });
      }], [0.34, {}, 130, 11]]);
    },
    skill(u, B) {
      const h = head(u);
      u.act([[0, { rot: 0.1, sy: 1.05 }, 160, 10, () => B.effect({ dur: 0.8, draw(ctx, v, t) { [P2.flaskG, P2.flaskR, P2.flaskB].forEach((pm, i) => { const a = t * 9 + (i * TAU) / 3; D.sprite(ctx, v, pm(), h.x + 2 + Math.cos(a) * 5 * (1 - t / 0.8), h.y - 4 + Math.sin(a) * 2, {}); }); } })],
        [0.8, { rot: -0.3, lean: -0.15 }, 160, 11], [1.0, { rot: 0.35, lean: 0.25, sx: 1.12 }, 600, 20, () => {
          sfx('throw'); u.shoot({ speed: 110, h: 20, oy: 10, draw: (ctx, v, p) => { D.sprite(ctx, v, P2.flaskG(), p.x, p.y, { rot: p.age * 12 }); D.glow(ctx, v, p.x, p.y, 6, '#d6a8ff', 0.5); }, onHit: () => {
            const c = C(u);
            [['poison', RAMP.poison, 'poison'], ['fire', RAMP.fire, 'burn'], ['ice', RAMP.ice, 'chill']].forEach(([el, rp, st], i) => B.after(i * 0.18, () => {
              sfx(i === 1 ? 'boom' : i === 2 ? 'ice' : 'goo'); B.damage(u, u.atk * 1.1, { elem: el, power: 0.5, skill: true, x: c.x + i * 3, y: c.y - i * 4 });
              B.status(st, { n: 2, t: 5 }); B.fx.ring(c.x, c.y - i * 4, 10 + i * 5, rp[3], 0.3, 1.5); burst(B, c.x, c.y - i * 4, rp, 10);
            }));
          } });
        }], [1.2, {}, 130, 11]]);
    },
  },

  // 046 방호복 — 둔하게 들이받기, 오염 제거
  46: {
    mod: { hp: 1.1 },
    onHurt(u, d, o) { return o && (o.dot || o.fire) ? d * 0.5 : d; },
    attack(u, B) {
      u.act([[0, { ox: -3, sx: 0.92, sy: 1.08, lean: -0.1 }, 70, 10], [0.4, { ox: 6, sx: 1.25, sy: 0.85, lean: 0.2 }, 650, 22, () => { u.hit(1, { power: 0.5 }); B.fx.puff(C(u).x, C(u).y, 3, { color: '#c8b048', hi: '#ffe48a', speed: 10 }); }], [0.5, {}, 100, 8]]);
    },
    skill(u, B) {
      u.act([[0, { sy: 1.1, rot: -0.1 }, 160, 10], [0.3, { sy: 0.9, sx: 1.1 }, 500, 14, () => {
        sfx('splash'); let n = 0;
        for (const a of B.allies(u.x, u.y, 70)) { if (a.frozenT > 0 || a.mem.stunT > 0) n++; a.frozenT = 0; a.mem.stunT = 0; healFx(B, a, '#e8f4ff'); }
        B.effect({ dur: 0.6, draw(ctx, v, t) { const k = t / 0.6; for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU; D.disc(ctx, v, u.x + Math.cos(a) * 30 * k, u.y - 4 + Math.sin(a) * 10 * k, 1, '#e8f4ff', 1 - k); } } });
        B.after(0.4, () => { sfx('goo'); u.shoot({ speed: 160, oy: 9, trail: { c: '#a8e64a', w: 1.4, a: 0.6, len: 6 }, draw: (ctx, v, p) => D.disc(ctx, v, p.x, p.y, 2, '#6cb42a'), onHit: () => { B.status('poison', { n: 2 + n, t: 6 }); B.damage(u, u.atk * (1 + n * 0.4), { elem: 'poison', power: 0.4, skill: true }); } }); });
      }], [0.7, {}, 120, 10]]);
    },
  },

  // 047 정비공 — 렌치 조이기, 구조물 수리
  47: {
    attack(u, B) {
      u.act([[0, { rot: -0.3, lean: 0.1, ox: 2 }, 300, 16], [0.15, { rot: 0.4, lean: 0.2, ox: 3 }, 600, 20, () => { u.hit(0.6, { power: 0.25 }); sfx('metal'); }], [0.3, { rot: -0.3 }, 600, 20], [0.45, { rot: 0.4 }, 600, 20, () => { u.hit(0.6, { power: 0.25 }); B.fx.sparks(C(u).x, C(u).y, 4, { ramp: RAMP.volt }); }], [0.55, {}, 140, 10]]);
      B.effect({ dur: 0.55, draw(ctx, v, t) { D.sprite(ctx, v, P2.wrench(), u.x + 5, u.y - 8, { rot: Math.sin(t * 22) * 0.8 }); } });
    },
    skill(u, B) {
      sfx('metal');
      u.act([[0, { rot: 0.4, lean: 0.2 }, 300, 14], [0.2, { rot: -0.2 }, 500, 14], [0.4, { rot: 0.4 }, 500, 14], [0.6, {}, 120, 10]]);
      const obs = B.objects.filter((o) => !o.dead);
      for (const o of obs) { o.dur += 4; if (o.max) o.hp = Math.min(o.max, o.hp + o.max * 0.5); B.fx.sparks(o.x, o.y - 6, 8, { ramp: RAMP.volt }); B.fx.number(o.x, o.y - 18, '수리', { color: '#ffe48a' }); }
      for (const a of B.allies(u.x, u.y, 60)) { if (a.shield > 0) a.shield *= 1.5; else a.shield = a.maxHp * 0.12; a.mem.shieldColor = '#b4c0cc'; }
      if (!obs.length) B.fx.number(u.x, u.y - 24, '임시 보강', { color: '#b4c0cc' });
    },
  },

  // 048 청소부 — 대걸레로 문질러 젖히기, 바닥 청소
  48: {
    attack(u, B) {
      const k = []; for (let i = 0; i < 3; i++) k.push([i * 0.14, { ox: i % 2 ? 1 : 4, lean: 0.2, rot: i % 2 ? -0.1 : 0.15 }, 500, 16, () => { u.hit(0.32, { elem: 'water', power: 0.15 }); B.fx.sparks(C(u).x, C(u).y + 3, 2, { ramp: RAMP.water }); }]);
      k.push([0.45, {}, 140, 10]); u.act(k); B.status('wet', { t: 3, v: 1 });
      B.effect({ dur: 0.45, draw(ctx, v, t) { D.sprite(ctx, v, P2.mop(), u.x + 6 + Math.sin(t * 20) * 2, u.y - 4, {}); } });
    },
    skill(u, B) {
      sfx('splash');
      u.act([[0, { lean: 0.3, ox: 2 }, 300, 14], [0.2, { lean: 0.3, ox: -2 }, 300, 14], [0.4, { lean: 0.3, ox: 2 }, 300, 14], [0.6, {}, 120, 10]]);
      const n = B.hazards.length;
      for (const h of B.hazards) { const x = h.x ?? (h.x0 + h.x1) / 2, y = h.y ?? (h.y0 + h.y1) / 2; B.fx.puff(x, y, 4, { color: '#9ad6ff', hi: '#e6f8ff', speed: 12 }); }
      B.hazards = [];
      for (let i = 0; i < 6; i++) B.after(i * 0.08, () => B.fx.sparks(R.range(40, 200), R.range(120, 166), 3, { ramp: RAMP.water }));
      B.fx.number(u.x, u.y - 24, n ? `${n}곳 청소 완료` : '반짝반짝', { color: '#9ad6ff' });
      B.status('wet', { t: 6, v: 1 });
    },
  },

  // 049 벌목꾼 — 장작 패듯 찍기, 통나무 넘어뜨리기
  49: {
    attack(u, B) {
      u.act([[0, { rot: -0.55, oy: 2, sy: 1.12, lean: -0.15 }, 80, 10], [0.36, { rot: 0.5, oy: -1, sy: 0.85, sx: 1.15, lean: 0.3 }, 900, 30, () => { u.hit(1.15, { power: 0.6, heavy: true }); B.fx.debris(C(u).x, u.y, 4, { ramp: RAMP.earth }); }], [0.5, { rot: 0.2 }, 120, 9]]);
    },
    skill(u, B) {
      const x = B.boss.x - 4, y = B.boss.y;
      u.say('나무 넘어간다!', '#c8a468');
      u.act([[0, { rot: -0.6, lean: -0.2 }, 120, 10], [0.4, { rot: 0.5, lean: 0.3 }, 800, 26, () => sfx('dig')], [0.6, {}, 120, 10]]);
      B.after(0.5, () => B.effect({ dur: 0.75, update(e) { if (e.t >= 0.55 && !e.hit) { e.hit = true; sfx('boom'); B.shake(3.5); B.freeze(0.06); B.damage(u, u.atk * 3.4, { power: 1.4, skill: true, heavy: true, stagger: 35, x, y: y - 20 }); B.fx.debris(x, y, 14, { ramp: RAMP.earth }); B.fx.puff(x, y, 8, { speed: 22 }); } },
        draw(ctx, v, t) { const k = ease.inQuad(clamp(t / 0.55)), ang = lerp(-Math.PI / 2, 0.05, k); D.sprite(ctx, v, P2.log(), x - 22 + Math.cos(ang) * 20, y - 2 + Math.sin(ang) * 20, { rot: ang, sx: 1.6, sy: 1.6 }); } }));
    },
  },

  // 050 어부 — 생선 따귀, 그물
  50: {
    attack(u, B) {
      u.act([[0, { rot: -0.35, lean: -0.1, ox: -1 }, 200, 13], [0.18, { rot: 0.4, lean: 0.25, ox: 4, sx: 1.12 }, 850, 26, () => { u.hit(1, { elem: 'water', power: 0.35 }); sfx('splash'); B.status('wet', { t: 4, v: 1 }); B.fx.sparks(C(u).x, C(u).y, 6, { ramp: RAMP.water }); }], [0.3, {}, 140, 10]]);
      B.effect({ dur: 0.3, draw(ctx, v, t) { const a = lerp(-2.2, 0.6, ease.inQuad(clamp(t / 0.18))); D.sprite(ctx, v, P2.fish(), u.x + 3 + Math.cos(a) * 6, u.y - 8 + Math.sin(a) * 6, { rot: a }); } });
    },
    skill(u, B) {
      u.act([[0, { rot: -0.4, lean: -0.15, oy: 1 }, 120, 11], [0.35, { rot: 0.35, lean: 0.25, sx: 1.1 }, 600, 20, () => {
        sfx('throw'); const bs = B.boss;
        B.effect({ dur: 6.4, draw(ctx, v, t) {
          const k = clamp(t / 0.4), w = (bs.hw + 4) * k, top = bs.y - bs.top * k, a = 1 - clamp((t - 6) / 0.4);
          for (let i = 0; i <= 6; i++) { const x = bs.x - w + (2 * w * i) / 6; D.line(ctx, v, x, top, x + Math.sin(t * 2 + i) * 1.5, bs.y, '#d8cfa8', 0.5, a * 0.8); }
          for (let j = 0; j <= 5; j++) { const y = lerp(top, bs.y, j / 5); D.line(ctx, v, bs.x - w, y, bs.x + w, y, '#d8cfa8', 0.5, a * 0.8); }
        } });
        B.after(0.4, () => { B.status('slow', { v: 0.3, t: 6 }); B.fx.number(bs.x, bs.y - 46, '그물!', { color: '#d8cfa8' }); });
      }], [0.5, {}, 130, 10]]);
    },
  },

  // 051 관광객 — 셀카 플래시, 단체 사진
  51: {
    range: 46,
    attack(u, B) {
      u.act([[0, { rot: -0.1, oy: 1 }, 200, 13], [0.22, { rot: 0.05 }, 600, 20, () => {
        sfx('ui'); const h = head(u); B.fx.flashStar(h.x + 5, h.y + 3, 5); B.fx.light(h.x + 5, h.y + 3, 18, '#ffffff', 0.9, 0.1);
        B.damage(u, u.atk * 0.9, { power: 0.2 }); if (R.chance(0.25)) B.status('blind', { v: 0.15, t: 2 });
      }], [0.4, {}, 130, 10]]);
      B.effect({ dur: 0.4, draw(ctx, v) { const h = head(u); D.sprite(ctx, v, P2.camera(), h.x + 5, h.y + 4, {}); } });
    },
    skill(u, B) {
      const us = B.allies(u.x, u.y, 80); u.say('모두 모여!', '#fff');
      for (const a of us) a.body.act([[0, { oy: 4, sy: 1.1 }, 300, 12], [0.3, {}, 140, 10]]);
      for (let i = 0; i < 3; i++) B.after(0.6 + i * 0.25, () => { sfx('ui'); B.flashScreen('#ffffff', 0.07, 0.55); B.fx.light(B.boss.x, B.boss.y - 20, 50, '#ffffff', 1, 0.1); });
      B.after(1.2, () => { B.boss.stun(1.2 + us.length * 0.15); B.fx.number(B.boss.x, B.boss.y - 50, '찰칵!', { color: '#ffffff', big: true }); B.damage(u, u.atk * (0.5 + us.length * 0.25), { power: 0.4, skill: true }); });
    },
  },

  // 052 로커 — 기타 리프 음파, 앰프 폭발
  52: {
    range: 72,
    attack(u, B) {
      u.act([[0, { rot: -0.15, lean: -0.15, sy: 1.04 }, 300, 14], [0.12, { rot: 0.2, lean: 0.2, oy: 1 }, 800, 22, () => {
        sfx('zap'); u.shoot({ speed: 140, oy: 8, draw: (ctx, v, p) => { const s = 3 + Math.sin(p.age * 30); D.arcPx(ctx, v, p.x, p.y, s, -0.9, 0.9, '#fff27a', 1); D.arcPx(ctx, v, p.x - 3, p.y, s - 1, -0.9, 0.9, '#a8d8ff', 1, 0.6); }, onHit: () => B.damage(u, u.atk * 1, { elem: 'shock', power: 0.3 }) });
      }], [0.22, { rot: -0.1 }, 600, 20], [0.32, {}, 140, 10]]);
    },
    skill(u, B) {
      u.act([[0, { sy: 1.2, sx: 0.85, oy: 3 }, 300, 10], [0.45, { sy: 0.85, sx: 1.15, lean: 0.2, oy: 0 }, 800, 12, () => {
        sfx('thunder'); B.shake(2.5);
        for (let i = 0; i < 4; i++) B.after(i * 0.08, () => B.fx.ring(u.x + 4, u.y - 6, 30 + i * 25, i % 2 ? '#fff27a' : '#5a8aff', 0.5, 2));
        B.after(0.25, () => { B.damage(u, u.atk * 2.6, { elem: 'shock', power: 1, skill: true, heavy: true, stagger: 20 }); B.fx.number(u.x, u.y - 26, '♪♪♪', { color: '#fff27a', big: true }); });
      }], [0.8, {}, 120, 10]]);
    },
  },

  // 053 화가 — 물감 튀기기, 걸작(칠한 색 효과를 모든 공격에)
  53: {
    range: 64,
    attack(u, B) {
      const col = R.pick([['#e8402a', 'fire', 'burn'], ['#3f86b8', 'ice', 'chill'], ['#6cb42a', 'poison', 'poison']]);
      u.act([[0, { rot: -0.3 }, 200, 12], [0.16, { rot: 0.35, lean: 0.15 }, 700, 22, () => {
        for (let i = 0; i < 3; i++) u.shoot({ speed: 130 + i * 20, h: 6 + i * 4, oy: 9, dy: R.range(-6, 6), draw: (ctx, v, p) => D.disc(ctx, v, p.x, p.y, 1.3, col[0]), onHit: i ? null : () => { B.damage(u, u.atk * 1, { elem: col[1], power: 0.25 }); B.status(col[2], { n: 1, t: 3 }); } });
      }], [0.3, {}, 140, 10]]);
    },
    skill(u, B) {
      const col = R.pick([['#e8402a', 'burn', '불꽃 화풍'], ['#3f86b8', 'chill', '푸른 시대'], ['#6cb42a', 'poison', '초록 점묘']]), bs = B.boss;
      u.act([[0, { rot: -0.4, lean: -0.1 }, 160, 12], [0.3, { rot: 0.5, lean: 0.3, sx: 1.15 }, 600, 20, () => {
        sfx('splash'); B.fx.number(bs.x, bs.y - 50, col[2], { color: col[0], big: true });
        B.effect({ dur: 7, update(e, dt) { e.k = (e.k || 0) + dt; if (e.k > 0.8) { e.k = 0; B.status(col[1], { n: 1, t: 3 }); } },
          draw(ctx, v, t) { const a = (1 - clamp((t - 6.5) / 0.5)) * 0.8; for (let i = 0; i < 7; i++) D.disc(ctx, v, bs.x - 10 + ((i * 37) % 22), bs.y - 6 - ((i * 53) % 26), 2 + (i % 3), col[0], a * 0.6); } });
      }], [0.5, {}, 120, 10]]);
    },
  },

  // 054 광대 — 삑삑 망치(가끔 엄청 아픔), 깜짝 상자
  54: {
    attack(u, B) {
      const big = R.chance(0.15);
      u.act([[0, { rot: -0.5, oy: 2, sy: 1.1 }, 140, 10], [0.25, { rot: 0.5, sx: 1.2, sy: 0.8, lean: 0.2 }, 800, 18, () => {
        u.hit(big ? 3 : 0.8, { power: big ? 1 : 0.2, heavy: big }); sfx(big ? 'heavy' : 'ui'); if (big) { B.fx.number(u.x, u.y - 24, '뿅!!', { color: '#ff8ab0', big: true }); B.shake(2); }
      }], [0.38, {}, 120, 8]]);
      B.effect({ dur: 0.38, draw(ctx, v, t) { const a = lerp(-2.4, 0.3, ease.inQuad(clamp(t / 0.25))); D.sprite(ctx, v, P2.hammerToy(), u.x + 3 + Math.cos(a) * 6, u.y - 8 + Math.sin(a) * 6, { rot: a + 1.6, sx: big ? 1.6 : 1, sy: big ? 1.6 : 1 }); } });
    },
    skill(u, B) {
      const pick = R.int(0, 3), x = u.x + 7, y = u.y - 6;
      u.act([[0, { sy: 0.9, sx: 1.1 }, 200, 10], [0.4, { sy: 1.2, sx: 0.88, oy: 2 }, 600, 8], [0.7, {}, 120, 10]]);
      B.effect({ dur: 0.5, draw(ctx, v, t) { D.sprite(ctx, v, P2.box(), x, y + 2, {}); if (t > 0.35) D.line(ctx, v, x, y, x, y - 8 * clamp((t - 0.35) / 0.08), '#a2a2a8', 0.6); } });
      B.after(0.45, () => {
        sfx('reveal');
        if (pick === 0) { for (let i = 0; i < 5; i++) B.after(i * 0.1, () => { const tx = B.boss.x + R.range(-12, 12), ty = B.boss.y - R.range(10, 34); B.fx.sparks(tx, ty, 10, { ramp: R.pick([RAMP.fire, RAMP.petal, RAMP.volt]) }); sfx('boom'); B.damage(u, u.atk * 0.6, { elem: 'fire', power: 0.3, skill: true, x: tx, y: ty }); }); B.fx.number(x, y - 14, '폭죽!', { color: '#ffae3a' }); }
        else if (pick === 1) { for (const a of B.allies(u.x, u.y, 60)) { a.shield += a.maxHp * 0.15; a.mem.shieldColor = '#ff8ab0'; } B.fx.number(x, y - 14, '풍선!', { color: '#ff8ab0' }); }
        else if (pick === 2) { B.lob({ x, y: y - 8, tx: C(u).x, ty: C(u).y, t: 0.15, h: 0, draw: (ctx, v, p) => D.sprite(ctx, v, P2.glove(), p.x, p.y, { sx: 1.5, sy: 1.5 }), onLand: () => { B.damage(u, u.atk * 2.6, { power: 1.2, skill: true, heavy: true, stagger: 25 }); B.fx.ring(C(u).x, C(u).y, 12, '#fff'); } }); B.fx.number(x, y - 14, '주먹!', { color: '#e8402a' }); }
        else { B.lob({ x, y: y - 8, tx: B.boss.x - 4, ty: B.boss.y - 30, t: 0.4, h: 14, draw: (ctx, v, p) => { D.disc(ctx, v, p.x, p.y, 3, '#fffcf0'); D.disc(ctx, v, p.x, p.y + 1, 3, '#c8a468', 0.6); }, onLand: () => { B.status('blind', { v: 0.35, t: 4 }); B.damage(u, u.atk * 0.8, { power: 0.3, skill: true }); B.fx.puff(B.boss.x - 4, B.boss.y - 30, 6, { color: '#fffcf0', hi: '#ffffff', speed: 18 }); } }); B.fx.number(x, y - 14, '파이!', { color: '#fffcf0' }); }
      });
    },
  },

  // 055 마술사 — 카드 표창, 모자 속으로 사라지는 마술
  55: {
    range: 80,
    attack(u, B) {
      u.act([[0, { rot: -0.2, lean: -0.08 }, 260, 14], [0.12, { rot: 0.25, lean: 0.15 }, 900, 26, () => {
        for (let i = 0; i < 3; i++) B.after(i * 0.06, () => { sfx('throw'); u.shoot({ speed: 230, oy: 9, dy: (i - 1) * 4, trail: { c: '#fffcf0', w: 0.6, a: 0.5, len: 4 }, draw: (ctx, v, p) => D.sprite(ctx, v, P2.card(), p.x, p.y, { rot: p.age * 30 }), onHit: () => B.damage(u, u.atk * 0.42, { elem: 'dark', power: 0.15 }) }); });
      }], [0.3, {}, 140, 10]]);
    },
    skill(u, B) {
      const pick = lowest(B, 1)[0] || u, hx = pick.x, hy = pick.y;
      u.act([[0, { rot: -0.15, oy: 1 }, 200, 12], [0.3, { rot: 0.2, sy: 1.1 }, 500, 14], [0.6, {}, 120, 10]]);
      sfx('reveal'); pick.invuln = 2.2; pick.body.alpha = 0;
      B.fx.puff(hx, hy - 4, 8, { color: '#2a1a2c', hi: '#7a5a9a', speed: 14 });
      B.effect({ dur: 2.2, draw(ctx, v, t) { D.rect(ctx, v, pick.x - 4, pick.y - 7, 8, 6, '#1a1018'); D.rect(ctx, v, pick.x - 6, pick.y - 1, 12, 1.5, '#1a1018'); D.rect(ctx, v, pick.x - 4, pick.y - 3, 8, 1, '#c8283a'); } });
      for (let i = 0; i < 8; i++) B.after(0.2 + i * 0.15, () => {
        const sx = R.range(40, 120), sy = R.range(30, 80);
        B.lob({ x: sx, y: sy, tx: B.boss.x + R.range(-8, 8), ty: B.boss.y - R.range(10, 34), t: 0.45, h: 6, draw: (ctx, v, p) => D.sprite(ctx, v, P2.dove(), p.x, p.y + Math.sin(p.age * 30), {}), onLand: () => { B.damage(u, u.atk * 0.4, { elem: 'dark', power: 0.15, skill: true }); B.fx.sparks(B.boss.x, B.boss.y - 20, 2, { ramp: RAMP.paper }); } });
      });
      B.after(2.2, () => { pick.body.alpha = 1; sfx('reveal'); B.fx.puff(pick.x, pick.y - 4, 8, { color: '#ffffff', hi: '#ffffff', speed: 14 }); pick.body.kick('oy', 30); pick.heal(pick.maxHp * 0.2); });
    },
  },

  // 056 성직자 — 성수 뿌리기, 축복(한 번 죽음을 버팀)
  56: {
    range: 56,
    attack(u, B) {
      u.act([[0, { rot: -0.2, lean: -0.1 }, 200, 13], [0.18, { rot: 0.25, lean: 0.15 }, 700, 22, () => {
        for (let i = 0; i < 5; i++) u.shoot({ speed: 110 + i * 10, h: 8 + i * 2, oy: 9, dy: R.range(-5, 5), draw: (ctx, v, p) => { D.disc(ctx, v, p.x, p.y, 0.8, '#e6f8ff'); D.glow(ctx, v, p.x, p.y, 3, '#fff2b0', 0.4); }, onHit: i ? null : () => B.damage(u, u.atk * 1, { elem: 'holy', power: 0.25 }) });
      }], [0.32, {}, 140, 10]]);
    },
    skill(u, B) {
      const cands = B.units.filter((a) => !a.dead && !a.mem.guard).sort((a, b) => b.maxHp * b.atk - a.maxHp * a.atk);
      const t = cands[0]; if (!t) return;
      u.act([[0, { oy: 1, sy: 1.08, rot: -0.1 }, 200, 12], [0.4, { sy: 0.95 }, 300, 12], [0.6, {}, 120, 10]]);
      sfx('heal'); B.fx.number(t.x, t.y - 22, '축복', { color: '#fff2b0' });
      t.mem.guard = (a) => { a.hp = a.maxHp * 0.3; a.invuln = 1; sfx('bigreveal'); B.fx.number(a.x, a.y - 24, '버텼다!', { color: '#fff2b0', big: true }); B.fx.light(a.x, a.y - 6, 22, '#fff2b0', 1); return true; };
      B.effect({ dur: 1.2, draw(ctx, v, tt) { const a = 1 - tt / 1.2; D.ellipse(ctx, v, t.x, t.y - 16, 4, 1.2, '#fff2b0', a, 0.8); D.glow(ctx, v, t.x, t.y - 8, 12, '#fff2b0', a * 0.5); } });
    },
  },

  // 057 수녀 — 묵주 채찍, 참회의 기도(보스가 받는 피해 증가)
  57: {
    range: 40,
    attack(u, B) {
      u.act([[0, { rot: -0.3, lean: -0.1 }, 200, 12], [0.2, { rot: 0.35, lean: 0.2 }, 800, 22, () => {
        const c = C(u), h = head(u);
        B.effect({ dur: 0.18, draw(ctx, v, t) { const k = t / 0.18; const pts = []; for (let i = 0; i <= 8; i++) { const q = i / 8; pts.push([lerp(h.x + 3, c.x, q), lerp(h.y + 5, c.y, q) - Math.sin(q * Math.PI) * 6 * (1 - k)]); } pts.forEach(([x, y]) => D.rect(ctx, v, x, y, 1, 1, '#e0c050', 1 - k)); } });
        B.damage(u, u.atk * 1, { elem: 'holy', power: 0.3 });
      }], [0.34, {}, 140, 10]]);
    },
    skill(u, B) {
      const dur = 5;
      u.mem.hold = true;
      u.act([[0, { sy: 0.85, sx: 1.08, rot: 0.2, lean: -0.05, oy: -1 }, 200, 12], [dur, { sy: 0.85, rot: 0.2 }, 200, 12], [dur + 0.1, {}, 120, 10, () => { u.mem.hold = false; }]]);
      B.status('vuln', { v: 0.25, t: dur });
      B.effect({ dur, update() { if (u.dead) u.mem.hold = false; }, draw(ctx, v, t) { const a = 0.5 + Math.sin(t * 4) * 0.2, bs = B.boss; D.glow(ctx, v, u.x, u.y - 8, 10, '#fff2b0', a * 0.5); D.rect(ctx, v, bs.x - 0.5, bs.y - bs.top - 14, 1, 7, '#fff2b0', a); D.rect(ctx, v, bs.x - 2.5, bs.y - bs.top - 12, 5, 1, '#fff2b0', a); } });
      B.fx.number(B.boss.x, B.boss.y - 50, '참회하라', { color: '#fff2b0' });
    },
  },

  // 058 신부 — 부케 던지기(받은 아군 강화), 서약(피해 나눠 받기)
  58: {
    range: 60,
    attack(u, B) {
      u.act([[0, { rot: -0.25, oy: 1 }, 200, 13], [0.2, { rot: 0.3, lean: 0.12 }, 600, 20, () => {
        sfx('throw'); u.shoot({ speed: 110, h: 18, oy: 10, draw: (ctx, v, p) => D.sprite(ctx, v, P2.bouquet(), p.x, p.y, { rot: Math.sin(p.age * 10) * 0.4 }), onHit: () => {
          B.damage(u, u.atk * 0.9, { elem: 'holy', power: 0.2 }); B.fx.sparks(C(u).x, C(u).y, 5, { ramp: RAMP.petal });
          const near = B.units.filter((a) => !a.dead && a !== u).sort((a, b) => b.x - a.x)[0];
          if (near) { near.buff({ id: 'bouquet', t: 4, atk: 1.2 }); B.fx.number(near.x, near.y - 18, '받았다!', { color: '#f070a8' }); }
        } });
      }], [0.34, {}, 140, 10]]);
    },
    skill(u, B) {
      const t = B.units.filter((a) => !a.dead && a !== u).sort((a, b) => b.atk - a.atk)[0]; if (!t) return;
      sfx('heal'); u.act([[0, { rot: 0.15, sy: 0.95 }, 200, 12], [0.5, {}, 120, 10]]);
      t.mem.share = { to: u, k: 0.5, t: 8 }; u.buff({ id: 'vow', t: 8, dr: 0.7 });
      B.fx.number(t.x, t.y - 22, '서약', { color: '#f070a8' });
      B.effect({ dur: 8, update(e) { if (u.dead || t.dead) e.t = e.dur; }, draw(ctx, v, tt) { const a = 0.35 + Math.sin(tt * 5) * 0.15; D.line(ctx, v, u.x, u.y - 8, t.x, t.y - 8, '#f070a8', 0.5, a); const k = (tt * 0.8) % 1; D.sprite(ctx, v, PM.petal(), lerp(u.x, t.x, k), lerp(u.y, t.y, k) - 8, { a }); } });
    },
  },

  // 059 신랑 — 반지 주먹, 첫 춤(신부가 있으면 같이, 없으면 회피 왈츠)
  59: {
    attack(u, B) {
      u.act([[0, { ox: -2, lean: -0.12 }, 200, 13], [0.18, { ox: 5, lean: 0.28, sx: 1.15 }, 850, 28, () => { u.hit(1, { power: 0.4 }); B.fx.flashStar(C(u).x, C(u).y, 3); B.fx.sparks(C(u).x, C(u).y, 3, { ramp: RAMP.gold }); }], [0.3, {}, 140, 10]]);
    },
    skill(u, B) {
      const bride = B.units.find((a) => !a.dead && a.no === 58);
      const spin = (who) => who.act([[0, { rot: 0.3, ox: 3, oy: 2 }, 200, 10], [0.3, { rot: -0.3, ox: -3, oy: 0 }, 200, 10], [0.6, { rot: 0.3, ox: 3, oy: 2 }, 200, 10], [0.9, { rot: 0, ox: 0 }, 200, 10], [1.2, {}, 120, 10]]);
      spin(u); sfx('buff');
      if (bride) { spin(bride); for (const a of [u, bride]) a.buff({ id: 'firstdance', t: 8, atk: 1.35, aspd: 1.25 }); B.fx.number(u.x, u.y - 26, '첫 춤', { color: '#f070a8', big: true }); }
      else { u.buff({ id: 'waltz', t: 5, dr: 0.5 }); B.fx.number(u.x, u.y - 26, '홀로 왈츠', { color: '#c4bcaa' }); }
      B.effect({ dur: 1.2, draw(ctx, v, t) { for (let i = 0; i < 4; i++) { const a = t * 5 + i * 1.6; D.sprite(ctx, v, PM.petal(), u.x + Math.cos(a) * 9, u.y - 6 + Math.sin(a) * 3, { a: 1 - t / 1.2 }); } } });
    },
  },

  // 060 산타 — 선물 상자 투척, 썰매 습격(아군 마나 1)
  60: {
    range: 70,
    attack(u, B) {
      u.act([[0, { rot: -0.4, oy: 1, lean: -0.15 }, 140, 12], [0.25, { rot: 0.3, lean: 0.2 }, 550, 20, () => {
        sfx('throw'); u.shoot({ speed: 100, h: 22, oy: 10, spin: 8, draw: (ctx, v, p) => D.sprite(ctx, v, P2.gift(), p.x, p.y, { rot: p.age * 8 }), onHit: () => { B.damage(u, u.atk * 1, { elem: 'ice', power: 0.3 }); B.status('chill', { n: 1, t: 3 }); for (let i = 0; i < 6; i++) B.fx.sparks(C(u).x, C(u).y, 1, { ramp: RAMP.ice, min: 10, max: 30 }); } });
      }], [0.38, {}, 140, 10]]);
    },
    skill(u, B) {
      u.act([[0, { oy: 2, sy: 1.15, rot: -0.15 }, 160, 10], [0.4, { sy: 0.95 }, 300, 10], [0.6, {}, 120, 10]]);
      sfx('bigreveal'); B.mana = Math.min(B.manaMax, B.mana + 1); B.fx.number(u.x, u.y - 26, '메리 크리스마스!', { color: '#e8402a', big: true });
      B.effect({ dur: 2.2, update(e, dt) { e.d = (e.d || 0) + dt; const x = lerp(-20, 340, e.t / 2.2); if (e.d > 0.18 && x > 140 && x < 300) { e.d = 0; const tx = B.boss.x + R.range(-14, 14); B.lob({ x, y: 30, tx, ty: B.boss.y - R.range(4, 30), t: 0.5, h: -4, draw: (ctx, v, p) => D.sprite(ctx, v, P2.gift(), p.x, p.y, { rot: p.age * 6 }), onLand: () => { B.damage(u, u.atk * 0.7, { elem: 'ice', power: 0.4, skill: true }); B.fx.sparks(tx, B.boss.y - 15, 8, { ramp: RAMP.ice }); sfx('boom'); } }); } },
        draw(ctx, v, t) { const x = lerp(-20, 340, t / 2.2), y = 30 + Math.sin(t * 3) * 3; D.rect(ctx, v, x - 6, y, 12, 3, '#c8283a'); D.line(ctx, v, x - 8, y + 4, x + 6, y + 4, '#e0c050', 0.8); for (let i = 0; i < 2; i++) { D.rect(ctx, v, x + 10 + i * 6, y - 1, 4, 2, '#8a5a34'); D.rect(ctx, v, x + 13 + i * 6, y - 3, 1, 2, '#8a5a34'); } D.line(ctx, v, x + 6, y + 1, x + 10, y, '#a2a2a8', 0.4); for (let i = 0; i < 5; i++) D.disc(ctx, v, x - 8 - i * 6, y + 2 + Math.sin(t * 9 + i) * 1.5, 0.6, '#ffffff', 0.7 - i * 0.12); } });
    },
  },

  // 061 잠수부 — 놋쇠 헬멧 박치기, 고압 물줄기
  61: {
    mod: { hp: 1.1 },
    attack(u, B) {
      u.act([[0, { rot: -0.25, ox: -3, lean: -0.2, sy: 1.05 }, 80, 10], [0.42, { rot: 0.35, ox: 6, lean: 0.35, sx: 1.2, sy: 0.88 }, 800, 26, () => { u.hit(1.05, { power: 0.55 }); sfx('metal'); B.fx.ring(C(u).x, C(u).y, 8, '#c8a050', 0.2, 1); }], [0.52, {}, 110, 9]]);
    },
    skill(u, B) {
      u.act([[0, { rot: -0.1, sy: 1.08 }, 200, 12], [0.3, { rot: 0.15, lean: 0.2, ox: -2 }, 500, 14, () => {
        sfx('splash'); const h = head(u);
        B.effect({ dur: 1.6, update(e, dt) { u.body.kick('ox', -8); e.k = (e.k || 0) + dt; if (e.k > 0.15) { e.k = 0; B.damage(u, u.atk * 0.35, { elem: 'water', power: 0.25, skill: true, noFx: true }); B.boss.ch.ox.kick(4); } },
          draw(ctx, v, t) { const c = C(u), a = Math.min(1, t / 0.1) * (1 - clamp((t - 1.4) / 0.2)); D.line(ctx, v, h.x + 4, h.y + 3, c.x, c.y, '#2a66b8', 3.4, a); D.line(ctx, v, h.x + 4, h.y + 3, c.x, c.y, '#9ad6ff', 1.6, a); D.line(ctx, v, h.x + 4, h.y + 2.5, c.x, c.y - 0.5, '#e6f8ff', 0.5, a); for (let i = 0; i < 3; i++) D.disc(ctx, v, c.x + R.range(-3, 3), c.y + R.range(-4, 4), 1, '#e6f8ff', a); } });
        B.status('wet', { t: 6, v: 1 });
      }], [1.9, {}, 120, 10]]);
    },
  },

  // 062 우주비행사 — 레이저 포인터, 무중력(보스 공격 장판을 띄워 없앰)
  62: {
    range: 86,
    attack(u, B) {
      const h = head(u);
      u.act([[0, { rot: -0.08, sy: 1.04 }, 300, 14], [0.12, { rot: 0.05, lean: 0.08 }, 600, 20, () => {
        sfx('zap'); B.effect({ dur: 0.3, draw(ctx, v, t) { const c = C(u); D.line(ctx, v, h.x + 4, h.y + 6, c.x, c.y, '#ff3a3a', 0.7, 1 - t / 0.3); D.glow(ctx, v, c.x, c.y, 4, '#ff3a3a', 0.8); } });
        B.effect({ dur: 0.3, update(e, dt) { e.k = (e.k || 0) + dt; if (e.k > 0.1) { e.k = 0; B.damage(u, u.atk * 0.36, { elem: 'shock', power: 0.1 }); } } });
      }], [0.42, {}, 140, 10]]);
    },
    skill(u, B) {
      u.act([[0, { oy: 5, sy: 1.1 }, 60, 6], [1.6, { oy: 0 }, 120, 10]]);
      sfx('reveal'); B.fx.number(u.x, u.y - 26, '무중력', { color: '#a8d8ff', big: true });
      const n = B.warns.filter((w) => w.owner === B.boss).length;
      for (const w of B.warns) if (w.owner === B.boss) { const x = w.x ?? (w.x0 + w.x1) / 2, y = w.y ?? (w.y0 + w.y1) / 2; B.effect({ dur: 0.8, draw(ctx, v, t) { D.ellipse(ctx, v, x, y - t * 30, (w.r || 20) * (1 - t), 3 * (1 - t), '#a8d8ff', 1 - t / 0.8, 1); } }); }
      B.warns = B.warns.filter((w) => w.owner !== B.boss);
      for (const a of B.allies(u.x, u.y, 80)) a.body.kick('oy', 25);
      B.boss.ch.oy.kick(30); B.boss.stun(0.6, false);
      if (n) B.fx.number(B.boss.x, B.boss.y - 50, `공격 ${n}개 무산`, { color: '#a8d8ff' });
    },
  },

  // 063 해적 — 갈고리 할퀴기, 어디선가 끌고 온 대포
  63: {
    attack(u, B) {
      u.act([[0, { rot: -0.3, ox: 1 }, 200, 12], [0.2, { rot: 0.45, lean: 0.25, ox: 4 }, 800, 24, () => { u.hit(0.95, { power: 0.35 }); const c = C(u); B.effect({ dur: 0.25, draw(ctx, v, t) { D.arcPx(ctx, v, c.x, c.y, 4, -1.8, 1.2, '#b4c0cc', 1, 1 - t / 0.25); } }); B.status('bleed', { n: 1, t: 4 }); }], [0.32, {}, 140, 10]]);
    },
    skill(u, B) {
      const cx = u.x + 10, cy = u.y;
      B.effect({ dur: 1.6, draw(ctx, v, t) { const k = clamp(t / 0.4), x = lerp(cx - 20, cx, ease.outCubic(k)), kick = t > 0.9 ? Math.max(0, 1 - (t - 0.9) * 6) * 3 : 0; D.rect(ctx, v, x - 5 - kick, cy - 5, 9, 3, '#2a2a32'); D.rect(ctx, v, x + 3 - kick, cy - 5.5, 2, 4, '#3a3a44'); D.disc(ctx, v, x - 3, cy - 1, 2, '#6a4428'); D.disc(ctx, v, x + 2, cy - 1, 2, '#6a4428'); if (t > 0.6 && t < 0.9) D.disc(ctx, v, x - 6, cy - 6, 0.8, '#ffae3a', Math.sin(t * 60) * 0.5 + 0.5); } });
      u.act([[0, { lean: -0.2, ox: -2 }, 120, 10], [0.4, { lean: 0.2 }, 300, 12], [1.0, { lean: -0.3, ox: -3 }, 600, 14], [1.3, {}, 120, 10]]);
      B.after(0.9, () => { sfx('boom'); B.shake(2.5); B.fx.puff(cx + 5, cy - 4, 6, { color: '#5e5464', hi: '#c4b4a8', speed: 20 });
        B.lob({ x: cx + 5, y: cy - 4, tx: B.boss.frontX + 4, ty: B.boss.y - 16, t: 0.3, h: 6, draw: (ctx, v, p) => D.sprite(ctx, v, P2.cannonball(), p.x, p.y, {}), onLand: () => { B.damage(u, u.atk * 3, { power: 1.3, skill: true, heavy: true, stagger: 30 }); B.fx.sparks(B.boss.frontX + 4, B.boss.y - 16, 14, { ramp: RAMP.fire }); B.fx.light(B.boss.frontX, B.boss.y - 16, 26, '#ffae3a'); } }); });
    },
  },

  // 064 카우보이 — 리볼버 속사, 정오의 결투
  64: {
    range: 90,
    attack(u, B) {
      const shot = (t) => [t, { rot: -0.08, ox: -1.5, lean: -0.05 }, 900, 22, () => { sfx('gun'); const c = C(u), h = head(u); B.fx.flashStar(h.x + 6, h.y + 6, 3); lineFx(B, h.x + 6, h.y + 6, c.x, c.y, '#fff2c8', 1, 0.06); B.damage(u, u.atk * 0.5, { power: 0.2, x: c.x, y: c.y }); }];
      u.act([[0, { rot: 0.05 }, 300, 14], shot(0.1), [0.17, { rot: 0 }, 500, 18], shot(0.24), [0.38, {}, 140, 10]]);
    },
    skill(u, B) {
      u.act([[0, { rot: 0.02, sy: 1.02 }, 300, 20], [1.2, { rot: -0.12, ox: -2, lean: -0.05 }, 900, 30], [1.5, {}, 120, 10]]);
      sfx('warn'); B.slowT = 1.0; B.flashScreen('#ffe48a', 0.25, 0.18);
      B.effect({ dur: 1.15, draw(ctx, v, t) { const a = Math.min(1, t / 0.2) * 0.7; D.rect(ctx, v, 0, 0, 320, 14, '#000000', a); D.rect(ctx, v, 0, 166, 320, 14, '#000000', a); } });
      B.after(1.2, () => {
        const h = head(u);
        for (let i = 0; i < 6; i++) B.after(i * 0.03, () => { sfx('gun'); const ty = B.boss.y - 8 - i * 4; lineFx(B, h.x + 6, h.y + 6, B.boss.frontX, ty, '#fffbd0', 1.2, 0.1); B.damage(u, u.atk * 0.7, { power: 0.4, skill: true, crit: true, x: B.boss.frontX + 2, y: ty }); });
        B.fx.number(u.x, u.y - 26, '정오다', { color: '#ffe48a', big: true });
      });
    },
  },

  // 065 바이킹 — 방패로 막고 도끼로 찍기, 광전사
  65: {
    onHurt(u, d) { return u.mem.berserk ? d : d * 0.8; },
    attack(u, B) {
      if (u.mem.berserk) {
        u.act([[0, { rot: -0.6, lean: -0.1 }, 400, 14], [0.1, { rot: 0.6, lean: 0.35, ox: 4, sx: 1.15 }, 1000, 26, () => { u.hit(0.7, { power: 0.4 }); B.status('bleed', { n: 1, t: 3 }); }], [0.2, { rot: -0.6 }, 900, 26], [0.3, { rot: 0.6, ox: 5 }, 1000, 26, () => u.hit(0.7, { power: 0.4 })], [0.4, {}, 140, 10]]);
        return;
      }
      u.act([[0, { lean: -0.2, ox: -1, sx: 0.95 }, 200, 12, () => B.effect({ dur: 0.25, draw(ctx, v, t) { D.sprite(ctx, v, P2.shield(), u.x + 5, u.y - 6, { a: 1 - t / 0.25 }); } })], [0.25, { rot: -0.5, lean: -0.1 }, 160, 11], [0.45, { rot: 0.5, lean: 0.3, ox: 4, sx: 1.15 }, 850, 26, () => { u.hit(1.1, { power: 0.5 }); B.fx.arc(C(u).x - 3, C(u).y, 6, -2, 0.3, '#b4c0cc', 0.14, 1.6); }], [0.55, {}, 130, 10]]);
    },
    skill(u, B) {
      sfx('roar'); u.say('발할라!', '#e8402a');
      B.lob({ x: u.x + 4, y: u.y - 6, tx: B.boss.frontX + 3, ty: B.boss.y - 14, t: 0.35, h: 8, draw: (ctx, v, p) => D.sprite(ctx, v, P2.shield(), p.x, p.y, { rot: p.age * 20 }), onLand: () => { B.damage(u, u.atk * 1.3, { power: 0.7, skill: true, stagger: 12 }); sfx('metal'); } });
      u.mem.berserk = true; u.buff({ id: 'berserk', t: 8, aspd: 1.6, atk: 1.2 });
      u.act([[0, { sy: 1.2, sx: 0.85, oy: 3 }, 300, 10], [0.3, {}, 140, 10]]);
      B.effect({ dur: 8, update(e) { if (e.t > 7.9) u.mem.berserk = false; if (Math.random() < 0.2) B.fx.puff(u.x, u.y - 8, 1, { color: '#8a1420', hi: '#f05a5a', rise: 10, size: 1.2, alpha: 0.5 }); } });
    },
  },

  // 066 기사 — 정직한 검격, 기사의 맹세(대신 맞고 반격)
  66: {
    mod: { hp: 1.15 },
    attack(u, B) {
      u.act([[0, { rot: -0.45, lean: -0.1, oy: 1 }, 120, 12], [0.32, { rot: 0.4, lean: 0.25, ox: 4, sx: 1.12, sy: 0.92 }, 800, 28, () => { slashArc(B, u, 7, -1.6, 1.0, '#d4d4d6', 2, 0.16); u.hit(1.1, { power: 0.5 }); }], [0.45, {}, 130, 10]]);
    },
    skill(u, B) {
      const dur = 7; u.mem.hold = true; sfx('metal'); u.say('맹세한다', '#d4d4d6');
      u.act([[0, { rot: 0.5, oy: 2, lean: 0.2, sy: 0.92 }, 300, 14], [dur, { rot: 0.5, sy: 0.92 }, 300, 14], [dur + 0.1, {}, 120, 10, () => { u.mem.hold = false; }]]);
      const prot = B.allies(u.x, u.y, 70).filter((a) => a !== u);
      for (const a of prot) a.mem.share = { to: u, k: 0.7, t: dur, onShare: (s) => { B.damage(u, s * 1.5 + u.atk * 0.3, { power: 0.3, skill: true, noFx: true }); B.fx.arc(C(u).x - 2, C(u).y, 5, -1, 1, '#d4d4d6', 0.12, 1.2); } };
      u.buff({ id: 'oath', t: dur, dr: 0.6 });
      B.effect({ dur, update() { if (u.dead) u.mem.hold = false; }, draw(ctx, v, t) { D.line(ctx, v, u.x + 4, u.y, u.x + 4, u.y - 12, '#d4d4d6', 1.2); D.rect(ctx, v, u.x + 2, u.y - 9, 5, 1, '#a2a2a8'); for (const a of prot) if (!a.dead) D.line(ctx, v, u.x, u.y - 6, a.x, a.y - 6, '#d4d4d6', 0.4, 0.3 + Math.sin(t * 4) * 0.15); } });
    },
  },

  // 067 사무라이 — 발도, 일섬 후 납도 순간 폭발
  67: {
    mod: { crit: 0.25 },
    attack(u, B) {
      u.act([[0, { lean: -0.15, sy: 0.95, rot: 0.1 }, 200, 16], [0.3, { lean: 0.35, ox: 6, rot: -0.2, sx: 1.25, sy: 0.85 }, 1200, 40, () => { const c = C(u); B.effect({ dur: 0.12, draw(ctx, v, t) { D.line(ctx, v, c.x - 8, c.y + 4, c.x + 6, c.y - 6, '#ffffff', 1.6 * (1 - t / 0.12)); } }); sfx('slash'); u.hit(1.3, { power: 0.5 }); }], [0.4, { ox: 2 }, 150, 12]]);
    },
    skill(u, B) {
      const bs = B.boss, sx = u.x;
      u.act([[0, { lean: -0.2, sy: 0.9, rot: 0.2 }, 200, 16], [0.45, null, 0, 0, () => { u.dash(bs.x + bs.hw + 8 - u.x, 0.08, (k) => k); sfx('slash'); B.flashScreen('#ffffff', 0.05, 0.6); B.freeze(0.05);
        B.effect({ dur: 1.3, draw(ctx, v, t) { const y = bs.y - 16, a = t < 0.9 ? 1 : 1 - (t - 0.9) / 0.4; D.line(ctx, v, sx, y + 4, bs.x + bs.hw + 8, y - 4, '#ffffff', t < 0.9 ? 0.8 : 2.5 * a, a); } }); }],
        [0.55, { lean: 0.4, rot: -0.3, sx: 1.2, sy: 0.85 }, 600, 30], [1.3, { lean: 0, rot: 0.05, sy: 1.02 }, 300, 18, () => {
          sfx('metal'); sfx('boom'); B.shake(4); B.freeze(0.08);
          B.damage(u, u.atk * 4.2, { power: 1.5, skill: true, heavy: true, crit: true, stagger: 40, x: bs.x, y: bs.y - 16 });
          for (let i = 0; i < 6; i++) B.after(i * 0.04, () => B.fx.sparks(bs.x - 20 + i * 8, bs.y - 16 + (i - 3), 6, { ramp: RAMP.holy }));
        }], [1.6, null, 0, 0, () => u.dash(sx - u.x, 0.35)], [2.0, {}, 120, 10]]);
    },
  },

  // 068 닌자 — 수리검 세 개, 분신술
  68: {
    range: 78,
    attack(u, B) {
      u.act([[0, { rot: -0.25, oy: 1 }, 300, 14], [0.12, { rot: 0.3, lean: 0.2 }, 900, 26, () => {
        for (let i = 0; i < 3; i++) { sfx('throw'); u.shoot({ speed: 210, oy: 9, dy: (i - 1) * 5, h: (i - 1) * 3, draw: (ctx, v, p) => D.sprite(ctx, v, P2.shuriken(), p.x, p.y, { rot: p.age * 40 }), onHit: () => { B.damage(u, u.atk * 0.4, { elem: 'dark', power: 0.15 }); B.status('bleed', { n: 1, t: 3 }); } }); }
      }], [0.26, {}, 140, 10]]);
    },
    skill(u, B) {
      if (u.mem.clone) return;
      sfx('summon'); B.fx.puff(u.x, u.y - 4, 8, { color: '#100818', hi: '#4a2470', speed: 16 });
      const kit = { range: u.range, attack: K2[68].attack, passive(c, dt) { c.mem.life -= dt; if (c.mem.life <= 0 && !c.dead) { B.fx.puff(c.x, c.y - 4, 5, { color: '#100818', hi: '#4a2470' }); B.killUnit(c, true); } } };
      for (let i = 0; i < 3; i++) {
        const c = new Unit(B, 68, u.x + R.range(-8, 8), clamp(u.y + (i - 1) * 12, 116, 166), {}, kit);
        c.maxHp = c.hp = u.maxHp * 0.3; c.baseAtk = u.baseAtk * 0.5; c.mem.clone = true; c.mem.life = 7; c.state = 'move'; c.body.alpha = 0.6; c.atkT = 0.1 + i * 0.08;
        B.units.push(c);
      }
    },
  },

  // 069 로마 병사 — 긴 창 찌르기, 귀갑 진형(로마 병사가 많을수록 단단)
  69: {
    attack(u, B) {
      u.act([[0, { ox: -3, lean: -0.1 }, 200, 14], [0.25, { ox: 6, lean: 0.25, sx: 1.12 }, 900, 30, () => { u.hit(1, { power: 0.4 }); lineFx(B, u.x + 2, u.y - 7, C(u).x + 2, C(u).y, '#b4c0cc', 1, 0.12); }], [0.38, {}, 140, 10]]);
    },
    skill(u, B) {
      const romans = B.units.filter((a) => !a.dead && a.no === 69), n = romans.length;
      sfx('metal'); B.fx.number(u.x, u.y - 26, `귀갑 진형 ×${n}`, { color: '#c8283a' });
      for (const a of B.allies(u.x, u.y, 60)) { a.buff({ id: 'testudo', t: 6, dr: Math.max(0.35, 0.8 - n * 0.12) }); a.body.kick('sy', -2); }
      u.act([[0, { sy: 0.85, sx: 1.1, oy: -1 }, 400, 16], [6, { sy: 0.88 }, 300, 16], [6.1, {}, 120, 10]]);
      B.effect({ dur: 6, draw(ctx, v, t) { for (const a of B.allies(u.x, u.y, 60)) D.rect(ctx, v, a.x + 2, a.y - 9, 3, 7, '#c8283a', 0.55); } });
    },
  },

  // 070 미라 — 붕대 채찍, 파라오의 저주(보스 피해 일부가 아군 회복으로)
  70: {
    range: 46,
    attack(u, B) {
      const h = head(u);
      u.act([[0, { rot: -0.35, lean: -0.15 }, 160, 11], [0.24, { rot: 0.4, lean: 0.25 }, 750, 22, () => {
        const c = C(u); B.effect({ dur: 0.25, draw(ctx, v, t) { const k = t / 0.25; const pts = []; for (let i = 0; i <= 10; i++) { const q = i / 10; pts.push([lerp(h.x + 3, c.x, q), lerp(h.y + 6, c.y, q) + Math.sin(q * 9 + t * 30) * 1.5 * (1 - q)]); } D.poly(ctx, v, pts, '#e8e0cc', 1.4, 1 - k); D.poly(ctx, v, pts, '#a89c80', 0.5, 1 - k); } });
        B.damage(u, u.atk * 1, { elem: 'dark', power: 0.3 });
      }], [0.38, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = B.boss, dur = 6;
      u.act([[0, { rot: -0.2, sy: 1.08 }, 160, 12], [0.4, { rot: 0.2, lean: 0.2 }, 500, 16], [0.7, {}, 120, 10]]);
      sfx('groan'); B.fx.number(bs.x, bs.y - 50, '파라오의 저주', { color: '#e0c050' });
      let lastHp = bs.hp;
      B.effect({ dur, update(e, dt) { const d = lastHp - bs.hp; lastHp = bs.hp; if (d > 0) { const l = lowest(B, 1)[0]; if (l) l.heal(d * 0.08, true); } e.k = (e.k || 0) + dt; if (e.k > 1) { e.k = 0; const l = lowest(B, 1)[0]; if (l) healFx(B, l, '#e0c050'); } },
        draw(ctx, v, t) { const a = 1 - clamp((t - dur + 0.4) / 0.4); for (let i = 0; i < 5; i++) { const y = bs.y - 6 - i * 7, w = bs.hw * (0.9 - i * 0.08); D.line(ctx, v, bs.x - w, y + Math.sin(t * 2 + i), bs.x + w, y - 3 + Math.sin(t * 2 + i), '#e8e0cc', 1.2, 0.7 * a); } } });
    },
  },

  // 071 강시 — 콩콩 뛰어와 팔 찌르기, 부적 떼기 폭주
  71: {
    attack(u, B) {
      u.act([[0, { oy: 0, sy: 0.85, sx: 1.1 }, 500, 14], [0.1, { oy: 6, sy: 1.12, sx: 0.9 }, 600, 14], [0.22, { oy: 0, sy: 0.85, sx: 1.1 }, 700, 14], [0.3, { oy: 6, sy: 1.12 }, 600, 14], [0.42, { oy: 0, ox: 5, lean: 0.2, sy: 0.9 }, 900, 26, () => { u.hit(1.05, { elem: 'dark', power: 0.45 }); B.fx.flashStar(C(u).x, C(u).y, 3); }], [0.55, {}, 140, 10]]);
    },
    skill(u, B) {
      const h = head(u); sfx('roar');
      B.lob({ x: h.x + 2, y: h.y + 2, tx: h.x - 6, ty: u.y, t: 0.8, h: 10, draw: (ctx, v, p) => D.sprite(ctx, v, P2.talisman(), p.x, p.y, { rot: Math.sin(p.age * 12) * 0.6 }) });
      u.buff({ id: 'jiangshi', t: 8, atk: 2 }); u.say('폭주!', '#ff5a5a');
      u.act([[0, { sy: 1.25, sx: 0.85, oy: 4 }, 400, 8], [0.4, {}, 140, 10]]);
      B.effect({ dur: 8, update() { if (Math.random() < 0.25) B.fx.puff(u.x, u.y - 6, 1, { color: '#2a1838', hi: '#8a4ac8', rise: 14, size: 1.4, alpha: 0.6 }); }, draw(ctx, v, t) { if (t > 7.7) { const h2 = head(u); D.sprite(ctx, v, P2.talisman(), h2.x + 2, h2.y + 2 + (8 - t) * 20, {}); } } });
      B.after(8, () => { if (!u.dead) { sfx('ui'); B.fx.number(u.x, u.y - 22, '부적 붙임', { color: '#ffe48a' }); } });
    },
  },

  // 072 흡혈 — 물어 빨기, 박쥐 떼로 흩어졌다 피를 나눠 줌
  72: {
    attack(u, B) {
      u.act([[0, { lean: -0.2, ox: -2 }, 200, 12], [0.2, { lean: 0.4, ox: 6, rot: 0.15, sx: 1.15 }, 900, 26, () => {
        const d = u.hit(0.95, { elem: 'dark', power: 0.3 }); u.heal(d * 0.4); const c = C(u);
        for (let i = 0; i < 3; i++) { const dl = i * 0.07; B.effect({ dur: 0.4 + dl, draw(ctx, v, t) { if (t < dl) return; const k = (t - dl) / 0.4; D.disc(ctx, v, lerp(c.x, u.x + 2, k), lerp(c.y, u.y - 8, k), 0.8, '#c8283a'); } }); }
      }], [0.34, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = B.boss, dur = 2.4; u.mem.hold = true; u.body.alpha = 0; u.invuln = dur; sfx('summon');
      const bats = Array.from({ length: 10 }, (_, i) => ({ a: (i / 10) * TAU, r: R.range(8, 16), s: R.range(5, 8) }));
      let drawn = 0;
      B.effect({ dur, update(e, dt) { e.k = (e.k || 0) + dt; if (e.k > 0.2) { e.k = 0; drawn += B.damage(u, u.atk * 0.35, { elem: 'dark', power: 0.15, skill: true, noFx: true }); } if (e.t >= dur - 0.02) { u.body.alpha = 1; u.mem.hold = false; for (const a of lowest(B, 3)) { a.heal(drawn * 0.5); healFx(B, a, '#c8283a'); } } },
        draw(ctx, v, t) { for (const b of bats) { const k = Math.min(1, t / 0.3), back = clamp((t - dur + 0.3) / 0.3), cx = lerp(u.x, bs.x, k * (1 - back)), cy = lerp(u.y - 8, bs.y - 18, k * (1 - back)), a = b.a + t * b.s; D.sprite(ctx, v, P2.batA(), cx + Math.cos(a) * b.r, cy + Math.sin(a) * b.r * 0.6, { sy: Math.sin(t * 30 + b.a) > 0 ? 1 : 0.5 }); } } });
    },
  },

  // 073 봉합 — 실밥 터질 듯한 주먹, 볼트에 벼락 맞고 재충전
  73: {
    mod: { hp: 1.1 },
    attack(u, B) {
      u.act([[0, { ox: -3, rot: -0.3, sx: 0.9, sy: 1.1 }, 70, 10], [0.4, { ox: 6, rot: 0.3, lean: 0.3, sx: 1.25, sy: 0.85 }, 800, 24, () => { u.hit(1.1, { power: 0.55 }); B.fx.debris(C(u).x, C(u).y, 3, { ramp: RAMP.bone }); }], [0.5, {}, 110, 8]]);
    },
    skill(u, B) {
      const h = head(u);
      u.act([[0, { sy: 1.2, sx: 0.85, oy: 2, rot: -0.2 }, 200, 8], [0.6, {}, 300, 10]]);
      B.after(0.35, () => {
        sfx('thunder'); B.flashScreen('#e0f0ff', 0.08, 0.5); B.shake(2);
        B.effect({ dur: 0.25, draw(ctx, v, t) { D.bolt(ctx, v, h.x + R.range(-4, 4), -8, h.x, h.y, Math.floor(t * 40), '#bfe4ff', 1.6, 7); D.glow(ctx, v, h.x, h.y, 16, '#a8d8ff', 1 - t / 0.25); } });
        u.heal(u.maxHp * 0.35); u.buff({ id: 'charged', t: 8, atk: 1.25 });
      });
      B.effect({ dur: 8.4, update(e, dt) { if (e.t < 0.4 || u.dead) return; e.k = (e.k || 0) + dt; if (e.k > 0.9 && u.state === 'fight') { e.k = 0; B.damage(u, u.atk * 0.4, { elem: 'shock', power: 0.2, skill: true }); const c = C(u); B.effect({ dur: 0.1, draw(ctx, v, t) { D.bolt(ctx, v, u.x, u.y - 8, c.x, c.y, Math.floor(t * 60), '#bfe4ff', 0.7, 3); } }); } }, draw(ctx, v, t) { if (t < 0.4) return; if (Math.sin(t * 17) > 0.6) D.bolt(ctx, v, u.x - 4, u.y - 10, u.x + 4, u.y - 3, Math.floor(t * 9), '#a8d8ff', 0.5, 2); } });
    },
  },

  // 074 마녀 — 저주 구슬, 가마솥으로 보스를 개구리로(보스당 1회)
  74: {
    range: 74,
    attack(u, B) {
      u.act([[0, { rot: -0.15, sy: 1.05 }, 200, 13], [0.2, { rot: 0.2, lean: 0.15 }, 700, 22, () => {
        sfx('zap'); u.shoot({ speed: 120, oy: 10, draw: (ctx, v, p) => { const y = p.y + Math.sin(p.age * 14) * 2; D.sprite(ctx, v, P2.orbG(), p.x, y, {}); D.glow(ctx, v, p.x, y, 5, '#7ee04a', 0.6); }, onHit: () => { B.damage(u, u.atk * 1, { elem: 'poison', power: 0.3 }); B.status('poison', { n: 1, t: 4 }); } });
      }], [0.34, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = B.boss, x = u.x + 9, y = u.y;
      u.act([[0, { rot: 0.3, lean: 0.2 }, 200, 12], [0.3, { rot: -0.2 }, 400, 12], [0.6, { rot: 0.3 }, 400, 12], [0.9, { rot: -0.2 }, 400, 12], [1.2, { rot: 0.5, lean: 0.3, oy: 3 }, 500, 14], [1.5, {}, 120, 10]]);
      B.effect({ dur: 1.5, update(e) { if (Math.random() < 0.4) B.fx.puff(x, y - 6, 1, { color: '#2e5010', hi: '#9adc2c', rise: 14, size: 1.5, alpha: 0.6 }); }, draw(ctx, v, t) { D.ellipse(ctx, v, x, y - 2, 5, 3, '#1a1018'); D.ellipse(ctx, v, x, y - 4, 4.5, 1.2, '#7ee04a', 0.8 + Math.sin(t * 9) * 0.2); D.glow(ctx, v, x, y - 4, 8, '#7ee04a', 0.4); } });
      if (bs.mem74) { B.after(1.2, () => { B.status('poison', { n: 4, t: 6 }); B.damage(u, u.atk * 2, { elem: 'poison', power: 0.8, skill: true }); B.fx.number(bs.x, bs.y - 50, '저주 가중', { color: '#7ee04a' }); }); return; }
      B.after(1.2, () => {
        bs.mem74 = true; sfx('reveal'); B.fx.puff(bs.x, bs.y - 20, 14, { color: '#2e5010', hi: '#9adc2c', speed: 30 }); B.flashScreen('#9adc2c', 0.12, 0.3);
        bs.stun(3, false); bs.morphT = 3;
        bs.morph = (ctx, v, b) => { const j = Math.abs(Math.sin(b.t * 5)) * 4, X = b.x, Y = b.y - j; D.ellipse(ctx, v, X, b.y + 1, 12, 2.5, '#1a0e16', 0.4); D.ellipse(ctx, v, X, Y - 7, 12, 8, '#3f7a1c'); D.ellipse(ctx, v, X - 1, Y - 6, 9, 5, '#6cb42a'); D.disc(ctx, v, X - 6, Y - 15, 3, '#6cb42a'); D.disc(ctx, v, X + 6, Y - 15, 3, '#6cb42a'); D.disc(ctx, v, X - 6, Y - 15, 1.4, '#ffffff'); D.disc(ctx, v, X + 6, Y - 15, 1.4, '#ffffff'); D.rect(ctx, v, X - 6.5, Y - 15.5, 1, 1, '#000'); D.rect(ctx, v, X + 5.5, Y - 15.5, 1, 1, '#000'); D.line(ctx, v, X - 5, Y - 9, X + 5, Y - 9, '#244a14', 0.8); };
        B.fx.number(bs.x, bs.y - 40, '개굴!', { color: '#9adc2c', big: true });
        B.after(3, () => { B.fx.puff(bs.x, bs.y - 20, 12, { color: '#2e5010', hi: '#9adc2c', speed: 30 }); sfx('reveal'); });
      });
    },
  },

  // 075 마법사 — 지팡이 별 마력탄, 유성우
  75: {
    range: 84,
    attack(u, B) {
      const h = head(u);
      u.act([[0, { rot: -0.2, sy: 1.06, oy: 1 }, 200, 13], [0.22, { rot: 0.18, lean: 0.12 }, 700, 22, () => {
        sfx('zap'); B.fx.flashStar(h.x + 5, h.y - 2, 3);
        u.shoot({ speed: 150, oy: 12, h: 6, trail: { c: '#fff0a0', w: 1, a: 0.6, len: 6 }, draw: (ctx, v, p) => { D.sprite(ctx, v, P2.star(), p.x, p.y, { rot: p.age * 8 }); D.glow(ctx, v, p.x, p.y, 6, '#fff0a0', 0.6); }, onHit: () => { B.damage(u, u.atk * 1.05, { elem: 'holy', power: 0.35 }); B.fx.sparks(C(u).x, C(u).y, 6, { ramp: RAMP.holy }); } });
      }], [0.36, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = B.boss;
      u.act([[0, { sy: 1.15, sx: 0.9, oy: 3, rot: -0.1 }, 200, 10], [2.2, { sy: 1.1 }, 200, 10], [2.4, {}, 120, 10]]);
      sfx('bigreveal');
      for (let i = 0; i < 9; i++) B.after(0.3 + i * 0.2, () => {
        const tx = bs.x + R.range(-16, 16), ty = bs.y - R.range(4, 30);
        B.lob({ x: tx - 60, y: -20, tx, ty, t: 0.35, h: 0, trail: { c: '#fff0a0', w: 1.6, a: 0.8, len: 10 }, draw: (ctx, v, p) => { D.disc(ctx, v, p.x, p.y, 2, '#fffde8'); D.glow(ctx, v, p.x, p.y, 8, '#fff0a0', 0.7); },
          onLand: () => { sfx('boom'); B.shake(1.2); B.damage(u, u.atk * 0.8, { elem: 'holy', power: 0.4, skill: true, x: tx, y: ty }); B.fx.sparks(tx, ty, 8, { ramp: RAMP.holy }); B.fx.light(tx, ty, 18, '#fff0a0', 0.8); } });
      });
    },
  },

  // 076 왕 — 왕홀 내려치기, 왕명(모든 좀비 경례, 전 능력치 +30%)
  76: {
    attack(u, B) {
      u.act([[0, { oy: 2, sy: 1.12, rot: -0.15 }, 100, 12], [0.4, { oy: 0, sy: 0.88, sx: 1.12, rot: 0.3, lean: 0.2, ox: 3 }, 700, 26, () => { u.hit(1.1, { elem: 'holy', power: 0.6 }); B.fx.ring(C(u).x, C(u).y, 10, '#fff2b0', 0.25, 1.4); B.fx.sparks(C(u).x, C(u).y, 6, { ramp: RAMP.gold }); }], [0.55, {}, 110, 9]]);
    },
    skill(u, B) {
      sfx('bigreveal'); B.flashScreen('#fff2b0', 0.15, 0.3);
      u.act([[0, { sy: 1.25, sx: 0.88, oy: 4, rot: -0.15 }, 300, 10], [0.6, { sy: 1.05, oy: 1 }, 200, 10], [1, {}, 120, 10]]);
      B.fx.number(u.x, u.y - 28, '왕명이다!', { color: '#ffe27a', big: true });
      for (const a of B.units) { if (a.dead || a === u) continue; a.body.act([[0.2, { rot: 0.35, lean: 0.25, sy: 0.92 }, 300, 14], [0.8, {}, 120, 10]]); }
      for (const a of B.units) if (!a.dead) a.buff({ id: 'royal', t: 10, atk: 1.3, aspd: 1.3, spd: 1.3, dr: 0.77 });
      B.effect({ dur: 10, draw(ctx, v, t) { const a = 0.5 + Math.sin(t * 4) * 0.2; for (const z of B.units) if (!z.dead) D.rect(ctx, v, z.x - 1.5, z.y - z.body.s.frameHeight - 4, 3, 1, '#ffe27a', a); const h = head(u); D.glow(ctx, v, h.x, h.y - 2, 10, '#ffe27a', a * 0.6); } });
    },
  },

  // 077 여왕 — 얼음 시선, 알현(4초 무릎, 받는 피해 +50%)
  77: {
    range: 70,
    attack(u, B) {
      const h = head(u);
      u.act([[0, { rot: -0.05, sy: 1.04 }, 300, 16], [0.3, { rot: 0.03 }, 500, 18, () => {
        sfx('ice'); const c = C(u);
        B.effect({ dur: 0.3, draw(ctx, v, t) { const a = 1 - t / 0.3; D.line(ctx, v, h.x + 3, h.y + 3, c.x, c.y - 2, '#b3e6f6', 1.2, a); D.line(ctx, v, h.x + 3, h.y + 4, c.x, c.y + 1, '#eafcff', 0.5, a); } });
        B.damage(u, u.atk * 1, { elem: 'ice', power: 0.25 }); B.status('chill', { n: 1, t: 4 });
      }], [0.42, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = B.boss;
      u.act([[0, { sy: 1.15, sx: 0.92, oy: 2 }, 160, 12], [0.6, { sy: 1.05, rot: 0.05 }, 300, 14], [1, {}, 120, 10]]);
      B.after(0.5, () => {
        sfx('ice'); sfx('heavy'); B.shake(3); B.flashScreen('#eafcff', 0.12, 0.4);
        bs.stun(4); bs.pose({ 'torso.r': -0.35, 'torso.y': 3, 'head.r': -0.3, 'head.y': 3, sy: 0.8, sx: 1.1, oy: -3 }, 300, 14);
        B.status('vuln', { v: 0.5, t: 4 });
        B.fx.number(bs.x, bs.y - 50, '무릎 꿇어라', { color: '#eafcff', big: true });
        B.effect({ dur: 4, draw(ctx, v, t) { const a = 1 - clamp((t - 3.6) / 0.4); for (let i = 0; i < 8; i++) { const x = bs.x - bs.hw + (i / 7) * bs.hw * 2; D.line(ctx, v, x, bs.y + 1, x + 1, bs.y - 5 - (i % 3) * 2, '#b3e6f6', 1.6, a); } } });
      });
    },
  },

  // 078 광신도 — 후드 속 암흑 구체, 희생 의식(쓰러진 아군만큼 강함)
  78: {
    range: 74,
    attack(u, B) {
      const h = head(u);
      u.act([[0, { rot: 0.15, sy: 0.96 }, 200, 13], [0.25, { rot: -0.1, lean: 0.1 }, 600, 20, () => {
        sfx('zap'); u.shoot({ speed: 110, oy: 11, draw: (ctx, v, p) => { D.disc(ctx, v, p.x, p.y, 2.2, '#26123a'); D.disc(ctx, v, p.x, p.y, 1, '#e2b8ff'); D.glow(ctx, v, p.x, p.y, 5, '#a65ae0', 0.5); }, onHit: () => B.damage(u, u.atk * 1, { elem: 'dark', power: 0.3 }) });
        B.fx.light(h.x + 3, h.y + 3, 6, '#a65ae0', 0.8);
      }], [0.38, {}, 140, 10]]);
    },
    skill(u, B) {
      const n = B.stats.deaths, bs = B.boss;
      u.act([[0, { rot: 0.4, sy: 0.85, oy: -1 }, 200, 12], [1.2, { rot: -0.2, sy: 1.15, oy: 3 }, 400, 10], [1.5, {}, 120, 10]]);
      sfx('groan');
      for (let i = 0; i < Math.min(8, n + 1); i++) { const sx = R.range(20, 140), sy = R.range(120, 166), dl = i * 0.1; B.effect({ dur: 1.2, draw(ctx, v, t) { const k = clamp((t - dl) / 0.9); if (t < dl) return; const x = lerp(sx, bs.x, k * k), y = lerp(sy, bs.y - 20, k) - Math.sin(k * Math.PI) * 20; D.disc(ctx, v, x, y, 1.4, '#e2b8ff', 1 - k * 0.5); D.glow(ctx, v, x, y, 5, '#a65ae0', 0.5); } }); }
      B.after(1.2, () => { B.damage(u, u.atk * (1.5 + n * 0.6), { elem: 'dark', power: 0.8, skill: true, heavy: true }); B.status('weak', { v: Math.min(0.4, 0.1 + n * 0.05), t: 6 }); B.fx.number(bs.x, bs.y - 50, `희생 ${n}`, { color: '#a65ae0', big: true }); });
    },
  },

  // 079 역병 의사 — 향 주머니, 독을 모아 주사
  79: {
    range: 36,
    attack(u, B) {
      u.act([[0, { rot: -0.3, lean: -0.1 }, 180, 12], [0.2, { rot: 0.3, lean: 0.2 }, 700, 22, () => { B.damage(u, u.atk * 0.9, { elem: 'poison', power: 0.25 }); B.fx.puff(C(u).x, C(u).y, 3, { color: '#6a5a3a', hi: '#c8b048', rise: 6 }); }], [0.34, {}, 140, 10]]);
    },
    skill(u, B) {
      const st = B.boss.st; let pot = 0;
      for (const a of B.allies(u.x, u.y, 80)) { if (a.hp < a.maxHp) { a.heal(a.maxHp * 0.12); pot++; } }
      u.act([[0, { rot: -0.2 }, 200, 12], [0.4, { rot: 0.5, ox: 5, lean: 0.3, sx: 1.12 }, 800, 26, () => {
        sfx('goo'); const c = C(u); B.effect({ dur: 0.4, draw(ctx, v, t) { D.sprite(ctx, v, PM.syringe(), c.x - 4 + t * 4, c.y, {}); } });
        B.status('poison', { n: 3 + pot, t: 7 }); B.damage(u, u.atk * (1.2 + (st.poison ? st.poison.n * 0.15 : 0)), { elem: 'poison', power: 0.6, skill: true });
        B.fx.number(B.boss.x, B.boss.y - 50, '농축 주사', { color: '#a8e64a' });
      }], [0.6, {}, 120, 10]]);
    },
  },

  // 080 사형집행인 — 천천히 들어 올려 내려찍는 도끼, 단두대
  80: {
    mod: { aspd: 1.3 },
    attack(u, B) {
      u.act([[0, { rot: -0.6, oy: 2, sy: 1.15, lean: -0.2 }, 40, 9], [0.7, { rot: -0.7, oy: 3, sy: 1.18 }, 60, 10], [0.85, { rot: 0.5, sy: 0.82, sx: 1.2, lean: 0.35, ox: 4 }, 1000, 32, () => { u.hit(2, { power: 0.9, heavy: true, stagger: 12 }); B.shake(2); B.fx.debris(C(u).x, u.y, 6, { ramp: RAMP.stone }); B.status('bleed', { n: 2, t: 5 }); }], [1.0, {}, 110, 9]]);
    },
    skill(u, B) {
      const bs = B.boss, low = bs.hp / bs.maxHp <= 0.2;
      if (!low) { u.stack = Math.min(5, u.stack + 1); u.say(`처형 준비 ${u.stack}`, '#c8283a'); u.act([[0, { sy: 1.1, rot: -0.2 }, 200, 12], [0.4, {}, 120, 10]]); return; }
      const x = bs.x, top = bs.y - bs.top - 30;
      u.act([[0, { rot: -0.4, sy: 1.1 }, 160, 12], [0.8, { rot: 0.4, lean: 0.3, sy: 0.88 }, 900, 30], [1.1, {}, 120, 10]]);
      sfx('warn');
      B.effect({ dur: 1.4, draw(ctx, v, t) { const k = t < 0.8 ? 0 : ease.inQuad(clamp((t - 0.8) / 0.12)), y = lerp(top, bs.y - 20, k), a = 1 - clamp((t - 1.1) / 0.3); D.rect(ctx, v, x - 16, top - 10, 2, bs.top + 40, '#5a3a24', a); D.rect(ctx, v, x + 14, top - 10, 2, bs.top + 40, '#5a3a24', a); D.rect(ctx, v, x - 14, y, 28, 4, '#b4c0cc', a); D.line(ctx, v, x - 14, y + 4, x + 14, y + 1, '#eef4f8', 1, a); } });
      B.after(0.92, () => { sfx('heavy'); sfx('boom'); B.shake(5); B.freeze(0.15); B.flashScreen('#c8283a', 0.12, 0.4); B.damage(u, u.atk * (8 + u.stack * 2), { power: 1.5, skill: true, heavy: true, crit: true, stagger: 60 }); u.stack = 0; B.fx.number(bs.x, bs.y - 55, '처형', { color: '#c8283a', big: true }); });
    },
  },
};

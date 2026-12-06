// 좀비 081~120: 산적·탐험가, 변이체(83~97), 동물(98~100), 원소(101~115), 직업(116~120).
import { R, clamp, lerp, TAU, ease } from '../core/math.js';
import { RAMP } from '../core/color.js';
import { sfx } from '../core/audio.js';
import * as D from '../core/draw.js';
import { Unit } from '../game/unit.js';
import { ROSTER } from './roster.js';
import { KITS } from './kits.js'; // 순환 참조지만 실행 중에만 읽으므로 안전
import { PM, hp01, head, slashArc, lowest, soundRings, healFx } from './kitlib.js';

const px = (rows, pal) => () => D.pixmap(rows, pal);
const P3 = {
  dagger: px(['..w', '.w.', 'b..'], { w: '#e6f0f4', b: '#5a3a24' }),
  torch: px(['.y.', 'yoy', '.b.', '.b.', '.b.'], { y: '#ffe48a', o: '#ee6a1e', b: '#6a4428' }),
  cane: px(['bb.', '..b', '..b', '..b'], { b: '#8a5a34' }),
  dyn: px(['..y', 'rr.', 'rr.'], { y: '#ffe48a', r: '#c8283a' }),
  seed: px(['yo', 'oy'], { y: '#ffe48a', o: '#ee6a1e' }),
  head: px(['.gg.', 'gwgw', 'gggg', '.gg.'], { g: '#7a9a5a', w: '#fffcf0' }),
  rat: px(['....p', '.gggg', 'gggg.', 'g.g..'], { g: '#6e5e5c', p: '#f070a8' }),
  crow: px(['d...d', '.ddd.', '..dy'], { d: '#1a1420', y: '#ffd36a' }),
  snowball: px(['.ww.', 'wwbw', 'wbww', '.ww.'], { w: '#ffffff', b: '#c8dcec' }),
  web: px(['w.w.w', '.www.', 'wwwww', '.www.', 'w.w.w'], { w: '#e8e8ee' }),
  egg: px(['.w.', 'wgw', '.w.'], { w: '#f4f0e0', g: '#a8b088' }),
  spider: px(['d.d.d', '.ddd.', 'd.d.d'], { d: '#1a1018' }),
  hive: px(['.yy.', 'ybby', 'yyyy', 'ybby', '.yy.'], { y: '#e0b040', b: '#7a5a10' }),
  bee: px(['yb', 'yb'], { y: '#ffe14a', b: '#1a1018' }),
  spike: px(['g.', '.g'], { g: '#c8e0a0' }),
  mug: px(['www.', 'wbww', 'www.'], { w: '#f4ecd8', b: '#6a3a1c' }),
  book: px(['bbbb', 'bwwb', 'bbbb'], { b: '#7a3a1c', w: '#f4ecd8' }),
  pointer: px(['...w', '..b.', '.b..', 'b...'], { w: '#ffffff', b: '#8a5a34' }),
  key: px(['yy..', 'y.yy', 'yy.y'], { y: '#e0c050' }),
  mush: px(['.bbb.', 'bcbcb', '..w..', '..w..'], { b: '#3a8ac8', c: '#a0ffe8', w: '#d8e8f0' }),
};
const C = (u) => u.cp();
const bs_ = (B) => B.boss;

export const K3 = {
  // 081 산적 — 복면 단검 찌르기, 노상강도(보스 강화를 빼앗아 아군에게)
  81: {
    attack(u, B) {
      u.act([[0, { lean: -0.15, ox: -2, sy: 0.95 }, 300, 16], [0.14, { lean: 0.35, ox: 6, sx: 1.15 }, 1000, 30, () => { u.hit(0.95, { power: 0.25 }); B.fx.flashStar(C(u).x, C(u).y, 2); }], [0.22, { ox: -1 }, 200, 12], [0.32, {}, 140, 10]]);
      B.effect({ dur: 0.3, draw(ctx, v, t) { D.sprite(ctx, v, P3.dagger(), u.x + 4 + (t < 0.14 ? 0 : 3), u.y - 7, {}); } });
    },
    skill(u, B) {
      const bs = bs_(B);
      u.act([[0, { lean: 0.4, ox: 7, sx: 1.15 }, 900, 26], [0.25, { lean: -0.2, ox: -5 }, 500, 16], [0.5, {}, 120, 10]]);
      sfx('coin'); let what = '';
      if (bs.shield > 0) { const s = bs.shield * 0.5; bs.shield -= s; for (const a of B.allies(u.x, u.y, 80)) { a.shield += s / 3; a.mem.shieldColor = '#bfe8ff'; } what = '보호막 강탈'; }
      else if (bs.coreT <= 0 && bs.defense > 0.05) { bs.defense -= 0.03; for (const a of B.allies(u.x, u.y, 80)) a.buff({ id: 'loot', t: 8, dr: 0.85 }); what = '갑옷 조각 강탈'; }
      else { B.status('weak', { v: 0.15, t: 6 }); for (const a of B.allies(u.x, u.y, 80)) a.buff({ id: 'loot', t: 6, atk: 1.15 }); what = '힘 강탈'; }
      B.fx.number(bs.x, bs.y - 50, what, { color: '#ffe27a' });
      for (let i = 0; i < 5; i++) { const dl = i * 0.06; B.effect({ dur: 0.6 + dl, draw(ctx, v, t) { if (t < dl) return; const k = (t - dl) / 0.6; D.sprite(ctx, v, PM.coin(), lerp(bs.frontX, u.x, k), lerp(bs.y - 20, u.y - 10, k) - Math.sin(k * Math.PI) * 14, {}); } }); }
    },
  },

  // 082 탐험가 — 횃불로 지지기, 횃불 투척
  82: {
    attack(u, B) {
      u.act([[0, { rot: -0.35, lean: -0.1 }, 160, 12], [0.22, { rot: 0.4, lean: 0.25, ox: 3 }, 700, 22, () => { u.hit(0.9, { elem: 'fire', power: 0.3 }); B.status('burn', { n: 1, t: 3 }); B.fx.puff(C(u).x, C(u).y, 3, { color: '#c2361a', hi: '#ffae3a', rise: 12 }); }], [0.34, {}, 140, 10]]);
      B.effect({ dur: 0.34, draw(ctx, v, t) { const a = lerp(-2.2, 0.5, ease.inQuad(clamp(t / 0.22))), x = u.x + 3 + Math.cos(a) * 6, y = u.y - 8 + Math.sin(a) * 6; D.sprite(ctx, v, P3.torch(), x, y, { rot: a + 1.6 }); D.glow(ctx, v, x, y, 5, '#ffae3a', 0.5); } });
    },
    skill(u, B) {
      u.act([[0, { rot: -0.45, lean: -0.15, oy: 1 }, 140, 11], [0.3, { rot: 0.35, lean: 0.25, sx: 1.1 }, 600, 20, () => {
        sfx('throw'); const bs = bs_(B), x = bs.frontX + 2, y = bs.y;
        B.lob({ x: u.x + 4, y: u.y - 10, tx: x, ty: y, t: 0.5, h: 18, draw: (ctx, v, p) => { D.sprite(ctx, v, P3.torch(), p.x, p.y, { rot: p.age * 14 }); D.glow(ctx, v, p.x, p.y, 5, '#ffae3a', 0.6); },
          onLand: () => { sfx('fire'); B.status('burn', { n: 3, t: 6 });
            B.effect({ dur: 5, layer: 'back', update(e, dt) { e.k = (e.k || 0) + dt; if (e.k > 0.5) { e.k = 0; B.damage(u, u.atk * 0.3, { elem: 'fire', power: 0.1, skill: true, noFx: true }); } if (Math.random() < 0.5) B.fx.puff(x + R.range(-14, 20), y - R.range(0, 4), 1, { color: '#c2361a', hi: '#ffe48a', rise: 22, size: 1.6, alpha: 0.7, life: 0.5 }); },
              draw(ctx, v, t) { const a = Math.min(1, t / 0.2) * Math.min(1, (5 - t) / 0.5); D.ellipse(ctx, v, x + 3, y, 20, 5, '#ee6a1e', 0.3 * a); D.glow(ctx, v, x + 3, y - 4, 18, '#ffae3a', 0.25 * a); } });
          } });
      }], [0.45, {}, 130, 10]]);
    },
  },

  // 083 아이 — 작고 빠른 깨물기, 술래잡기(어그로 + 회피)
  83: {
    mod: { spd: 1.5, aspd: 0.8 },
    attack(u, B) {
      u.act([[0, { oy: 3, sy: 0.85, sx: 1.12 }, 600, 14], [0.08, { oy: 0, ox: 4, lean: 0.3 }, 900, 24, () => { u.hit(0.8, { power: 0.15 }); }], [0.18, {}, 200, 12]]);
    },
    skill(u, B) {
      u.taunt = 4; u.buff({ id: 'tag', t: 4, evade: 0.6, evadeC: '#ffd0e0' }); u.say('나 잡아 봐라~', '#ffd0e0');
      const k = []; for (let i = 0; i < 8; i++) k.push([i * 0.5, { oy: 6, sy: 1.1, ox: i % 2 ? 4 : -4 }, 300, 10], [i * 0.5 + 0.25, { oy: 0, sy: 0.9 }, 400, 12]);
      k.push([4, {}, 120, 10]); u.act(k);
    },
  },

  // 084 노인 — 지팡이 콕, 옛날이야기(아군 스킬 쿨 단축)
  84: {
    mod: { spd: 0.8 },
    range: 30,
    attack(u, B) {
      u.act([[0, { rot: 0.2, lean: 0.1, sy: 0.96 }, 160, 12], [0.3, { rot: 0.3, ox: 3, lean: 0.25 }, 600, 18, () => { B.damage(u, u.atk * 1, { power: 0.2 }); }], [0.45, { rot: 0.2 }, 140, 10]]);
      B.effect({ dur: 0.45, draw(ctx, v, t) { D.sprite(ctx, v, P3.cane(), u.x + 5 + (t > 0.3 ? 3 : 0), u.y - 4, {}); } });
    },
    skill(u, B) {
      u.mem.hold = true;
      u.act([[0, { rot: 0.25, sy: 0.92, oy: -1 }, 150, 12], [2.0, { rot: 0.2 }, 150, 12], [2.1, {}, 120, 10, () => { u.mem.hold = false; }]]);
      const us = B.allies(u.x, u.y, 80).filter((a) => a !== u);
      B.effect({ dur: 2, draw(ctx, v, t) { const h = head(u); D.text(ctx, v, ['옛날 옛적에…', '호랑이가…', '그래서 말이지…'][Math.floor(t / 0.7) % 3], h.x + 2, h.y - 6, '#e8e0cc', { a: 0.9 }); for (const a of us) D.disc(ctx, v, a.x, a.y - a.body.s.frameHeight - 2 - Math.sin(t * 4) * 1, 0.7, '#e8e0cc', 0.6); } });
      B.after(2, () => { u.mem.hold = false; for (const a of us) if (!a.dead) { a.skillT += a.skillCd * 0.35; healFx(B, a, '#e8e0cc'); } sfx('buff'); });
    },
  },

  // 085 비대 — 배치기, 부풀기(어그로·체력↑, 죽으면 독가스)
  85: {
    mod: { hp: 1.2, spd: 0.75 },
    onFatal(u, B) { if (u.mem.inflated && !u.mem.popped) { u.mem.popped = true; sfx('boom'); B.fx.puff(u.x, u.y - 8, 16, { color: '#3f7a1c', hi: '#a8e64a', speed: 30 }); B.damage(u, u.atk * 3, { elem: 'poison', power: 0.8, skill: true }); B.status('poison', { n: 4, t: 8 }); } return false; },
    attack(u, B) {
      u.act([[0, { sx: 0.88, sy: 1.12, ox: -2, lean: -0.2 }, 70, 9], [0.42, { sx: 1.35, sy: 0.8, ox: 5, lean: 0.1 }, 600, 14, () => { u.hit(1, { power: 0.5 }); B.fx.ring(C(u).x, u.y, 8, '#a8e64a', 0.2, 1); }], [0.55, {}, 100, 7]]);
    },
    skill(u, B) {
      sfx('goo'); u.mem.inflated = true; const add = u.maxHp * 0.6; u.maxHp += add; u.hp += add; u.taunt = 6;
      u.act([[0, { sx: 1.5, sy: 1.25 }, 80, 6], [0.6, { sx: 1.3, sy: 1.15 }, 120, 8]]);
      B.fx.number(u.x, u.y - 26, '부풀기!', { color: '#a8e64a' });
      B.effect({ dur: 6, draw(ctx, v, t) { D.ellipse(ctx, v, u.x, u.y - 7, 9 + Math.sin(t * 6), 8, '#a8e64a', 0.15); } });
    },
  },

  // 086 자폭 — 가스 트림, 달려가 자폭
  86: {
    range: 30,
    attack(u, B) {
      u.act([[0, { sy: 1.1, sx: 0.92, rot: -0.15 }, 200, 10], [0.3, { sy: 0.9, sx: 1.12, rot: 0.15, lean: 0.15 }, 600, 14, () => { const h = head(u); sfx('goo'); B.fx.puff(h.x + 4, h.y + 4, 4, { color: '#c8a048', hi: '#ffe48a', speed: 14 }); B.damage(u, u.atk * 0.9, { elem: 'fire', power: 0.2 }); }], [0.45, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = bs_(B); u.mem.hold = true; u.say('잘 있어라…', '#ffae3a');
      u.act([[0, { lean: 0.5, sx: 1.15, sy: 0.9 }, 300, 12]]);
      B.effect({ dur: 1.2, update(e, dt) { if (u.dead) { e.t = e.dur; return; } u.x += (bs.frontX - u.x) * Math.min(1, dt * 4); u.body.lastX = u.x; if (Math.random() < 0.5) B.fx.puff(u.x - 3, u.y - 2, 1, { color: '#c2361a', hi: '#ffe48a', rise: 6, size: 1.2 }); u.body.kick('sx', Math.sin(e.t * 50) * 4);
        if (e.t >= 1.15 && !e.done) { e.done = true; sfx('boom'); B.shake(5); B.freeze(0.12); B.flashScreen('#ffe48a', 0.12, 0.6); B.damage(u, u.atk * 7, { elem: 'fire', power: 1.5, skill: true, heavy: true, stagger: 50, x: bs.frontX, y: u.y - 8 }); B.fx.sparks(u.x, u.y - 6, 30, { ramp: RAMP.fire, min: 60, max: 180 }); B.fx.puff(u.x, u.y - 6, 14, { color: '#423a48', hi: '#ffae3a', speed: 36 }); B.fx.ring(u.x, u.y, 30, '#ffe48a', 0.4, 3); u.mem.hold = false; B.killUnit(u, true); } },
        draw(ctx, v, t) { if (Math.floor(t * 12) % 2) D.glow(ctx, v, u.x, u.y - 6, 10, '#ff3a3a', 0.5); } });
    },
  },

  // 087 거인 — 땅이 울리는 주먹, 들어 메치기
  87: {
    mod: { hp: 1.3, aspd: 1.2 },
    attack(u, B) {
      u.act([[0, { sy: 1.15, sx: 0.9, oy: 3, rot: -0.2 }, 50, 9], [0.55, { sy: 0.8, sx: 1.25, oy: 0, rot: 0.35, lean: 0.3, ox: 4 }, 900, 30, () => { u.hit(1.6, { power: 0.9, heavy: true, stagger: 12 }); B.shake(2.5); B.fx.debris(C(u).x, u.y, 8, { ramp: RAMP.earth }); B.fx.ring(C(u).x, u.y, 18, '#c8a468', 0.3, 2); }], [0.7, {}, 100, 8]]);
    },
    skill(u, B) {
      const bs = bs_(B);
      u.act([[0, { lean: 0.35, ox: 5, sx: 1.1 }, 400, 16, () => sfx('roar')], [0.4, { sy: 1.3, sx: 0.85, oy: 6, rot: -0.5, lean: -0.3 }, 300, 12, () => { bs.stun(1.6, false); bs.pose({ oy: 28, ox: -14, 'torso.r': 0.8, sy: 1.05 }, 160, 9); }],
        [1.0, { sy: 0.75, sx: 1.3, oy: 0, rot: 0.6, lean: 0.4 }, 900, 26, () => {
          bs.pose({ oy: -2, ox: 6, 'torso.r': -0.5, sy: 0.82, sx: 1.15 }, 900, 20); sfx('boom'); B.shake(5); B.freeze(0.12);
          B.damage(u, u.atk * 4, { power: 1.5, skill: true, heavy: true, stagger: 45 }); B.fx.debris(bs.x, bs.y, 20, { ramp: RAMP.earth, max: 120 }); B.fx.ring(bs.x, bs.y, 36, '#c8a468', 0.45, 3);
          B.fx.number(bs.x, bs.y - 50, '들어 메치기!', { color: '#ffe14a', big: true });
        }], [1.4, {}, 100, 9]]);
    },
  },

  // 088 기어다니는 — 바닥에서 발목 물기, 매복
  88: {
    attack(u, B) {
      u.act([[0, { sy: 0.7, sx: 1.25, oy: -2, lean: 0.3 }, 300, 14], [0.2, { sy: 0.65, sx: 1.35, ox: 4, lean: 0.4 }, 900, 26, () => { B.damage(u, u.atk * 1, { power: 0.25, x: bs_(B).frontX + 2, y: bs_(B).y - 2 }); B.status('slow', { v: 0.08, t: 2 }); }], [0.35, { sy: 0.75, sx: 1.2 }, 200, 12]]);
    },
    skill(u, B) {
      const bs = bs_(B), sx = u.x, sy = u.y; u.mem.hold = true; u.invuln = 1.6;
      u.act([[0, { sy: 0.3, sx: 1.4, oy: -6 }, 300, 12]]);
      B.after(0.35, () => { u.body.alpha = 0; B.fx.debris(sx, sy, 6, { ramp: RAMP.earth }); });
      B.effect({ dur: 1.5, draw(ctx, v, t) { if (t < 0.35 || t > 1.2) return; const k = (t - 0.35) / 0.85, x = lerp(sx, bs.x, k); D.ellipse(ctx, v, x, bs.y + (sy - bs.y) * (1 - k), 4, 1.2, '#4a3a2a', 0.8); if (Math.random() < 0.3) B.fx.debris(x, lerp(sy, bs.y, k), 1, { ramp: RAMP.earth, max: 20 }); } });
      B.after(1.2, () => { u.x = bs.x - 2; u.y = bs.y + 1; u.body.lastX = u.x; u.body.alpha = 1; sfx('dig'); B.fx.debris(u.x, u.y, 12, { ramp: RAMP.earth, max: 90 });
        u.act([[0, { sy: 1.5, sx: 0.8, oy: 10, lean: 0.3 }, 600, 10, () => { B.damage(u, u.atk * 3, { power: 1, skill: true, heavy: true, stagger: 30, x: bs.x, y: bs.y - 6 }); bs.ch.oy.kick(20); }], [0.5, {}, 120, 10, () => { u.mem.hold = false; u.x = bs.frontX - 4; u.body.lastX = u.x; }]]); });
    },
  },

  // 089 비명 — 비명 음파, 동료 호출(일반 좀비 둘)
  89: {
    range: 52,
    attack(u, B) {
      const h = head(u);
      u.act([[0, { rot: -0.2, sy: 1.06 }, 200, 12], [0.18, { rot: -0.25, sy: 1.12, oy: 1 }, 700, 10, () => {
        sfx('groan'); B.effect({ dur: 0.4, draw(ctx, v, t) { const k = t / 0.4, c = C(u); for (let i = 0; i < 3; i++) { const q = clamp(k * 1.3 - i * 0.15); D.arcPx(ctx, v, lerp(h.x + 4, c.x, q), lerp(h.y + 3, c.y, q), 2 + q * 5, -0.8, 0.8, '#d6a8ff', 1, 1 - q); } } });
        B.after(0.15, () => B.damage(u, u.atk * 1, { elem: 'dark', power: 0.25 }));
      }], [0.4, {}, 140, 10]]);
    },
    skill(u, B) {
      const h = head(u);
      u.act([[0, { rot: -0.35, sy: 1.25, sx: 0.85, oy: 3 }, 300, 6], [1.0, {}, 120, 10]]);
      sfx('roar'); soundRings(B, h.x + 2, h.y + 2, '#d6a8ff', 4); B.shake(1.5);
      const pool = Object.keys(ROSTER).map(Number).filter((n) => ROSTER[n][0] === 'N' && n <= 40 && n !== 89);
      for (let i = 0; i < 2; i++) B.after(0.4 + i * 0.2, () => {
        if (B.units.filter((a) => !a.dead).length >= 12) return;
        const no = R.pick(pool), x = clamp(u.x + R.range(-10, 10), 10, 120), y = clamp(u.y + (i ? 12 : -12), 116, 166);
        const z = new Unit(B, no, x, y, { lv: u.card ? u.card.lv : 1, star: 1 }, KITS[no] || {});
        z.hp = z.maxHp * 0.8; B.units.push(z); B.fx.debris(x, y, 8, { ramp: RAMP.earth }); B.fx.light(x, y - 4, 12, '#d6a8ff', 0.6);
        const b = z.body; b.ch.sy.set(0.2); b.ch.sx.set(1.35); b.pose({}, 160, 9); b.kick('sy', 8);
      });
    },
  },

  // 090 침 뱉는 — 산성 침(방어력 녹임), 연속 가래
  90: {
    range: 70,
    attack(u, B) {
      u.act([[0, { rot: -0.25, sy: 1.1, sx: 0.92 }, 160, 11], [0.22, { rot: 0.2, sy: 0.92, sx: 1.08, lean: 0.15 }, 650, 18, () => {
        sfx('goo'); u.shoot({ speed: 150, h: 6, oy: 10, trail: { c: '#9adc2c', w: 0.8, a: 0.6, len: 4 }, draw: (ctx, v, p) => D.disc(ctx, v, p.x, p.y, 1.2, '#9adc2c'), onHit: () => { B.damage(u, u.atk * 1, { elem: 'poison', power: 0.2 }); B.status('melt', { v: 0.06, t: 5 }); B.fx.puff(C(u).x, C(u).y, 2, { color: '#5a9418', hi: '#dcff7a', rise: 6 }); } });
      }], [0.34, {}, 140, 10]]);
    },
    skill(u, B) {
      const k = [];
      for (let i = 0; i < 5; i++) {
        k.push([i * 0.22, { rot: -0.2, sy: 1.1 }, 500, 14]);
        k.push([i * 0.22 + 0.1, { rot: 0.2, sy: 0.9, lean: 0.15 }, 800, 16, () => { sfx('goo'); u.shoot({ speed: 160, h: 4 + i * 2, oy: 10, dy: R.range(-6, 6), trail: { c: '#9adc2c', w: 1, a: 0.6, len: 5 }, draw: (ctx, v, p) => D.disc(ctx, v, p.x, p.y, 1.6, '#9adc2c'), onHit: () => { B.damage(u, u.atk * 0.7, { elem: 'poison', power: 0.2, skill: true }); B.status('melt', { v: 0.04 + i * 0.02, t: 6 }); B.status('poison', { n: 1, t: 4 }); } }); }]);
      }
      k.push([1.2, {}, 140, 10]); u.act(k);
    },
  },

  // 091 폭탄 — 다이너마이트 투척, 조끼 폭발(살아남으면 다시 착용)
  91: {
    range: 64,
    attack(u, B) {
      u.act([[0, { rot: -0.4, lean: -0.15 }, 140, 12], [0.26, { rot: 0.3, lean: 0.2 }, 550, 20, () => {
        sfx('throw'); u.shoot({ speed: 100, h: 20, oy: 10, spin: 10, draw: (ctx, v, p) => { D.sprite(ctx, v, P3.dyn(), p.x, p.y, { rot: p.age * 12 }); if (Math.floor(p.age * 30) % 2) D.disc(ctx, v, p.x + 1, p.y - 2, 0.7, '#ffe48a'); }, onHit: () => { sfx('boom'); B.damage(u, u.atk * 1.1, { elem: 'fire', power: 0.45 }); B.fx.sparks(C(u).x, C(u).y, 10, { ramp: RAMP.fire }); B.fx.puff(C(u).x, C(u).y, 4, { color: '#423a48', hi: '#ffae3a', speed: 14 }); } });
      }], [0.4, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = bs_(B), home = { x: u.x }; u.mem.hold = true; sfx('fire');
      u.act([[0, { lean: 0.5, sx: 1.15 }, 300, 12]]);
      B.effect({ dur: 1.6, update(e, dt) { if (u.dead) { e.t = e.dur; u.mem.hold = false; return; }
        if (e.t < 0.7) { u.x += (bs.frontX - 2 - u.x) * Math.min(1, dt * 6); u.body.lastX = u.x; B.fx.sparks(u.x, u.y - 8, 1, { ramp: RAMP.fire, min: 10, max: 30 }); }
        else if (!e.done) { e.done = true; sfx('boom'); B.shake(4); B.freeze(0.08); B.damage(u, u.atk * 4.5, { elem: 'fire', power: 1.3, skill: true, heavy: true, stagger: 35, x: bs.frontX, y: u.y - 8 }); B.fx.sparks(u.x, u.y - 6, 24, { ramp: RAMP.fire, min: 60, max: 160 }); B.fx.puff(u.x, u.y - 6, 10, { color: '#423a48', hi: '#ffae3a', speed: 30 }); u.takeDot(u.maxHp * 0.6, '#ffae3a'); u.act([[0, { sy: 0.6, sx: 1.4, rot: -0.4 }, 400, 10], [0.4, {}, 100, 8]]); }
        else if (e.t > 1.0) { u.x += (home.x - u.x) * Math.min(1, dt * 3); u.body.lastX = u.x; }
        if (e.t >= 1.58) { u.mem.hold = false; if (!u.dead) u.say('조끼 다시 착용', '#ffae3a'); } } });
    },
  },

  // 092 팔 넷 돌연변이 — 네 팔 연타, 사방 붙잡고 박치기
  92: {
    attack(u, B) {
      const k = [];
      for (let i = 0; i < 4; i++) k.push([i * 0.09, { ox: 3 + (i % 2) * 2, rot: i % 2 ? 0.2 : -0.1, lean: 0.2, oy: i % 2 ? 1 : -1, sx: 1.08 }, 1000, 26, () => { u.hit(0.32, { power: 0.15 }); const c = C(u); B.fx.flashStar(c.x, c.y + (i - 1.5) * 3, 2); }]);
      k.push([0.45, {}, 150, 11]); u.act(k);
    },
    skill(u, B) {
      const bs = bs_(B); u.mem.hold = true; u.say('꽉 잡았다!', '#ffd0c0'); bs.stun(1.8, false);
      const k = [[0, { ox: 7, lean: 0.4, sx: 1.2 }, 600, 18]];
      for (let i = 0; i < 4; i++) k.push([0.3 + i * 0.35, { ox: 3, lean: -0.2, rot: -0.3 }, 400, 14], [0.45 + i * 0.35, { ox: 8, lean: 0.5, rot: 0.35, sx: 1.2, sy: 0.85 }, 1000, 26, () => { u.hit(1, { power: 0.6, stagger: 8 }); sfx('heavy'); B.shake(1.5); B.fx.ring(C(u).x, C(u).y - 4, 8, '#ffd0c0', 0.2, 1.4); }]);
      k.push([1.9, {}, 130, 10, () => { u.mem.hold = false; }]); u.act(k);
      B.effect({ dur: 1.9, draw(ctx, v, t) { const c = C(u); for (let i = 0; i < 4; i++) D.line(ctx, v, u.x + 3, u.y - 6 - i, c.x + 2, c.y - 10 + i * 6, '#7a9a5a', 1.2); } });
    },
  },

  // 093 쌍두 — 두 머리가 번갈아 주문, 쌍둥이 주문(화염+냉기 → 증기 폭발)
  93: {
    range: 72,
    attack(u, B) {
      const odd = (u.mem.alt = !u.mem.alt), h = head(u), col = odd ? '#a65ae0' : '#6a2c96';
      u.act([[0, { rot: odd ? -0.15 : 0.1, sy: 1.04 }, 300, 14], [0.18, { rot: odd ? 0.15 : -0.1, lean: 0.12 }, 700, 20, () => {
        sfx('zap'); u.shoot({ speed: 130, oy: odd ? 12 : 9, h: odd ? 8 : -4, draw: (ctx, v, p) => { D.disc(ctx, v, p.x, p.y, 1.5, col); D.glow(ctx, v, p.x, p.y, 4, col, 0.5); }, onHit: () => B.damage(u, u.atk * 1, { elem: 'dark', power: 0.25 }) });
        B.fx.light(h.x + (odd ? -2 : 3), h.y + 2, 6, col, 0.7);
      }], [0.32, {}, 140, 10]]);
    },
    skill(u, B) {
      const c = C(u);
      u.act([[0, { sy: 1.12, sx: 0.92 }, 200, 10], [0.6, { sy: 0.9, sx: 1.12, lean: 0.2 }, 700, 16, () => {
        sfx('fire'); sfx('ice');
        u.shoot({ speed: 120, oy: 12, h: 10, trail: { c: '#ff7a2a', w: 1.2, a: 0.7, len: 7 }, draw: (ctx, v, p) => D.disc(ctx, v, p.x, p.y, 2, '#ffae3a'), onHit: () => B.status('burn', { n: 2, t: 4 }) });
        u.shoot({ speed: 120, oy: 8, h: -6, trail: { c: '#71bde0', w: 1.2, a: 0.7, len: 7 }, draw: (ctx, v, p) => D.disc(ctx, v, p.x, p.y, 2, '#b3e6f6'), onHit: () => {
          sfx('boom'); B.shake(2.5); B.damage(u, u.atk * 3.2, { elem: 'water', power: 1, skill: true, heavy: true, stagger: 20 }); B.status('wet', { t: 5, v: 1 });
          B.fx.puff(c.x, c.y - 6, 16, { color: '#c8d8e8', hi: '#ffffff', speed: 34, rise: 20, size: 3 }); B.fx.number(c.x, c.y - 30, '증기 폭발', { color: '#e6f8ff', big: true });
        } });
      }], [0.8, {}, 130, 10]]);
    },
  },

  // 094 눈알 — 온몸의 눈으로 응시, 모든 것을 보는 눈(아군 치명타↑)
  94: {
    range: 64,
    attack(u, B) {
      u.act([[0, { sy: 1.06 }, 300, 12], [0.3, { sy: 0.96, lean: 0.06 }, 500, 14, () => {
        const eyes = [[-3, -9], [2, -11], [4, -6], [-1, -5]];
        B.effect({ dur: 0.35, draw(ctx, v, t) { const c = C(u), a = 1 - t / 0.35; for (const [ex, ey] of eyes) { D.line(ctx, v, u.x + ex, u.y + ey, c.x, c.y, '#d6a8ff', 0.4, a * 0.7); D.disc(ctx, v, u.x + ex, u.y + ey, 0.8, '#ffffff', a); } } });
        B.damage(u, u.atk * 1, { elem: 'dark', power: 0.25 });
      }], [0.45, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = bs_(B);
      u.act([[0, { sy: 1.15, sx: 0.92, oy: 2 }, 200, 10], [1, {}, 120, 10]]);
      sfx('reveal'); B.critAllT = Math.max(B.critAllT, 0); for (const a of B.units) if (!a.dead) a.buff({ id: 'allsee', t: 10, crit: 1.3 });
      B.fx.number(bs.x, bs.y - 50, '약점 간파', { color: '#e2b8ff', big: true });
      B.effect({ dur: 10, draw(ctx, v, t) { const a = (1 - clamp((t - 9.5) / 0.5)) * (0.6 + Math.sin(t * 3) * 0.2), y = bs.y - bs.top - 10; D.ellipse(ctx, v, bs.x, y, 6, 3, '#fbefff', a); D.disc(ctx, v, bs.x + Math.sin(t) * 2, y, 1.6, '#6a2c96', a); D.disc(ctx, v, bs.x + Math.sin(t) * 2, y, 0.6, '#000', a); D.glow(ctx, v, bs.x, y, 10, '#d6a8ff', a * 0.4); } });
    },
  },

  // 095 유령 — 원한의 손길(흡혈), 빙의(보스가 자기를 친다)
  95: {
    range: 40,
    attack(u, B) {
      u.act([[0, { oy: 3, lean: -0.1 }, 100, 6], [0.3, { oy: 4, lean: 0.25, ox: 4 }, 400, 10, () => { const d = B.damage(u, u.atk * 1, { elem: 'dark', power: 0.2 }); u.heal(d * 0.3, true); const c = C(u); B.effect({ dur: 0.3, draw(ctx, v, t) { const a = 1 - t / 0.3; for (let i = 0; i < 3; i++) D.line(ctx, v, c.x - 2, c.y - 2 + i * 2, c.x + 3, c.y - 3 + i * 2, '#c8e0ff', 0.6, a); } }); }], [0.5, { oy: 3 }, 100, 6]]);
    },
    passive(u, dt) { u.body.alpha = u.mem.possess ? 0 : 0.65 + Math.sin(u.B.time * 3) * 0.1; },
    skill(u, B) {
      const bs = bs_(B); u.mem.possess = true; u.mem.hold = true; u.invuln = 3.2; sfx('groan');
      bs.stun(3, false);
      B.effect({ dur: 3.1, update(e, dt) {
        e.k = (e.k || 0) + dt;
        if (e.k > 0.55) { e.k = 0; const side = R.chance(0.5) ? 1 : -1; bs.pose({ 'torso.r': -0.4 * side, 'head.r': 0.3 * side, 'armL.r': 1.2, 'armR.r': 0.8, ox: 3 * side }, 600, 16); B.after(0.12, () => { const d = bs.atk * 3.5; bs.hp -= d * (1 - bs.defense); B.stats.damage += d * (1 - bs.defense); bs.hit(0.8); sfx('heavy'); B.shake(2); B.fx.number(bs.x, bs.y - 40, Math.round(d * (1 - bs.defense)), { color: '#c8e0ff', big: true }); bs.addStagger(6); if (bs.hp <= 0 && !bs.dead) B.bossDie(); }); }
        if (e.t >= 3.05) { u.mem.possess = false; u.mem.hold = false; bs.rest(); }
      }, draw(ctx, v, t) { const a = 0.5 + Math.sin(t * 8) * 0.2; D.glow(ctx, v, bs.x, bs.y - bs.top * 0.6, 26, '#c8e0ff', a * 0.4); } });
      B.fx.number(bs.x, bs.y - 50, '빙의', { color: '#c8e0ff', big: true });
    },
  },

  // 096 호박머리 — 불붙은 호박씨 퉤퉤, 잭오랜턴(머리 촛불을 키워 불길로)
  96: {
    range: 66,
    attack(u, B) {
      const k = [];
      for (let i = 0; i < 3; i++) k.push([i * 0.12, { rot: -0.1, sy: 1.08 }, 600, 14], [i * 0.12 + 0.06, { rot: 0.1, sy: 0.94, lean: 0.1 }, 900, 18, () => { sfx('shoot'); u.shoot({ speed: 170, oy: 11, dy: R.range(-4, 4), draw: (ctx, v, p) => { D.sprite(ctx, v, P3.seed(), p.x, p.y, {}); D.glow(ctx, v, p.x, p.y, 3, '#ffae3a', 0.5); }, onHit: () => B.damage(u, u.atk * 0.36, { elem: 'fire', power: 0.1 }) }); }]);
      k.push([0.45, {}, 140, 10]); u.act(k);
    },
    skill(u, B) {
      const bs = bs_(B), h = head(u);
      u.act([[0, { sy: 1.1, rot: -0.1 }, 200, 10], [1.0, { sy: 0.95 }, 300, 12], [1.3, {}, 120, 10]]);
      B.effect({ dur: 1.0, draw(ctx, v, t) { D.glow(ctx, v, h.x + 1, h.y + 3, 3 + t * 12, '#ffae3a', 0.4 + t * 0.4); } });
      B.after(1.0, () => {
        sfx('fire'); B.status('burn', { n: 3, t: 6 });
        B.effect({ dur: 4, update(e, dt) { e.k = (e.k || 0) + dt; if (e.k > 0.4) { e.k = 0; B.damage(u, u.atk * 0.45, { elem: 'fire', power: 0.15, skill: true, noFx: true }); } if (Math.random() < 0.6) B.fx.puff(bs.x + R.range(-14, 14), bs.y - R.range(0, bs.top), 1, { color: '#7a2a0a', hi: '#ffae3a', rise: 20, size: 2, alpha: 0.7, life: 0.5 }); },
          draw(ctx, v, t) { const a = Math.min(1, t / 0.2) * Math.min(1, (4 - t) / 0.4); D.glow(ctx, v, bs.x, bs.y - bs.top * 0.5, 30, '#ee6a1e', 0.35 * a); for (let i = 0; i < 3; i++) { const x = bs.x - 10 + i * 10, y = bs.y - bs.top - 4 + Math.sin(t * 4 + i) * 2; D.rect(ctx, v, x - 2, y - 2, 4, 3, '#ee6a1e', a); D.rect(ctx, v, x - 1, y - 1, 1, 1, '#ffe48a', a); D.rect(ctx, v, x + 1, y - 1, 1, 1, '#ffe48a', a); } } });
      });
    },
  },

  // 097 굴러다니는 머리 — 통통 튀며 박치기, 볼링
  97: {
    attack(u, B) {
      u.act([[0, { oy: 0, sy: 0.8, sx: 1.2 }, 600, 12], [0.12, { oy: 9, sy: 1.15, sx: 0.88, rot: 0.6 }, 600, 10], [0.3, { oy: 2, ox: 4, rot: 1.2, sy: 0.85 }, 800, 16, () => u.hit(1, { power: 0.3 })], [0.45, { rot: 0 }, 140, 10]]);
    },
    skill(u, B) {
      const bs = bs_(B), sx = u.x; u.mem.hold = true;
      u.act([[0, { ox: -6, rot: -0.6 }, 300, 12]]);
      B.after(0.3, () => {
        sfx('dig'); u.dash(bs.frontX + 4 - u.x, 0.35, ease.inQuad);
        B.effect({ dur: 0.35, update() { u.body.kick('rot', 30); if (Math.random() < 0.6) B.fx.puff(u.x - 2, u.y, 1, { speed: 6, size: 1 }); } });
        B.after(0.35, () => { sfx('heavy'); B.shake(3); bs.pose({ 'torso.r': 0.5, 'head.r': 0.4, ox: 6, sy: 0.9 }, 400, 10); B.after(0.5, () => bs.rest()); B.damage(u, u.atk * 1.8, { power: 1.2, skill: true, heavy: true, stagger: 55 }); B.fx.number(bs.x, bs.y - 50, '스트라이크!', { color: '#ffe14a', big: true }); for (let i = 0; i < 10; i++) B.fx.debris(bs.frontX + 2, bs.y, 1, { ramp: RAMP.paper }); u.dash(sx - u.x, 0.6); u.mem.hold = false; });
      });
    },
  },

  // 098 좀비 개 — 물고 늘어지기, 사냥 본능(보스 체력이 낮을수록)
  98: {
    mod: { spd: 1.4 },
    atkScale(u) { return u.mem.hunt > 0 ? 1 + (1 - hp01({ hp: u.B.boss.hp, maxHp: u.B.boss.maxHp })) * 1.2 : 1; },
    passive(u, dt) { if (u.mem.hunt > 0) u.mem.hunt -= dt; },
    attack(u, B) {
      u.act([[0, { lean: -0.2, ox: -3, sy: 0.9 }, 300, 14], [0.12, { lean: 0.4, ox: 6, oy: 3, sx: 1.2 }, 900, 24, () => { u.hit(0.6, { power: 0.2 }); }], [0.22, { ox: 5, rot: 0.2 }, 500, 8, () => { u.hit(0.4, { power: 0.15 }); B.status('bleed', { n: 1, t: 3 }); }], [0.4, {}, 160, 10]]);
    },
    skill(u, B) {
      sfx('roar'); u.mem.hunt = 8; u.buff({ id: 'hunt', t: 8, aspd: 1.4 + (1 - B.boss.hp / B.boss.maxHp), spd: 1.3 }); u.say('그르릉…', '#ff5a5a');
      u.act([[0, { sy: 0.8, sx: 1.2, lean: -0.2 }, 300, 12], [0.4, {}, 140, 10]]);
      B.effect({ dur: 8, draw(ctx, v) { const h = head(u); D.rect(ctx, v, h.x + 3, h.y + 2, 1, 1, '#ff3a3a'); D.glow(ctx, v, h.x + 3, h.y + 2, 3, '#ff3a3a', 0.5); } });
    },
  },

  // 099 좀비 쥐 — 갉아먹기, 쥐 떼
  99: {
    attack(u, B) {
      const k = []; for (let i = 0; i < 4; i++) k.push([i * 0.07, { ox: 2 + (i % 2), lean: 0.25, sy: i % 2 ? 0.95 : 1.02 }, 900, 20, () => i % 2 ? null : u.hit(0.45, { elem: 'poison', power: 0.1 })]);
      k.push([0.35, {}, 160, 10]); u.act(k);
    },
    skill(u, B) {
      const bs = bs_(B); sfx('groan');
      for (let i = 0; i < 5; i++) {
        const y0 = clamp(u.y + R.range(-14, 14), 116, 166), dl = i * 0.12;
        B.effect({ dur: 3 + dl, update(e, dt) { if (e.t < dl + 0.6) return; e.k = (e.k || 0) + dt; if (e.k > 0.35) { e.k = 0; B.damage(u, u.atk * 0.25, { elem: 'poison', power: 0.08, skill: true, noFx: true }); B.status('poison', { n: 1, t: 3 }); } },
          draw(ctx, v, t) { if (t < dl) return; const k = clamp((t - dl) / 0.6), x = lerp(u.x, bs.frontX + R.range(-1, 1) * 0 + i * 2, k), y = lerp(y0, bs.y - 2 + (i - 2) * 3, k) - (k >= 1 ? Math.abs(Math.sin(t * 20 + i)) * 2 : 0); D.sprite(ctx, v, P3.rat(), x, y, { a: 1 - clamp((t - 2.7 - dl) / 0.3) }); } });
      }
    },
  },

  // 100 좀비 까마귀 — 하늘에서 급강하, 까마귀 떼(보스 공격 빗나감)
  100: {
    range: 70,
    attack(u, B) {
      u.act([[0, { oy: 4, sy: 1.1 }, 200, 10], [0.4, {}, 160, 10]]);
      const c = C(u), sx = u.x;
      B.lob({ x: sx, y: u.y - 30, tx: c.x, ty: c.y, t: 0.3, h: -10, draw: (ctx, v, p) => D.sprite(ctx, v, P3.crow(), p.x, p.y, { rot: 0.6 }), onLand: () => { B.damage(u, u.atk * 1, { elem: 'dark', power: 0.25 }); B.fx.sparks(c.x, c.y, 3, { ramp: RAMP.shadow }); } });
    },
    skill(u, B) {
      const bs = bs_(B); sfx('groan'); B.status('blind', { v: 0.35, t: 6 });
      const crows = Array.from({ length: 12 }, (_, i) => ({ a: (i / 12) * TAU, r: R.range(10, 20), s: R.range(3, 6), y: R.range(-30, -6) }));
      B.effect({ dur: 6, update(e, dt) { e.k = (e.k || 0) + dt; if (e.k > 0.5) { e.k = 0; B.damage(u, u.atk * 0.3, { elem: 'dark', power: 0.1, skill: true, noFx: true }); } },
        draw(ctx, v, t) { const a = Math.min(1, t / 0.4) * (1 - clamp((t - 5.5) / 0.5)); for (const c of crows) { const ang = c.a + t * c.s, x = bs.x + Math.cos(ang) * c.r, y = bs.y + c.y + Math.sin(ang) * 4; D.sprite(ctx, v, P3.crow(), x, y, { a, sy: Math.sin(t * 25 + c.a) > 0 ? 1 : 0.4 }); } } });
      B.fx.number(bs.x, bs.y - 50, '시야 차단', { color: '#a2a2a8' });
    },
  },

  // 101 먹구름 — 머리 위 먹구름 빗방울(젖음), 뇌우
  101: {
    range: 80,
    passive(u, dt) { u.mem.cx = lerp(u.mem.cx ?? u.x, u.x, Math.min(1, dt * 3)); },
    attack(u, B) {
      const bs = bs_(B);
      u.act([[0, { sy: 1.05 }, 300, 12], [0.3, { sy: 0.96 }, 500, 14, () => {
        for (let i = 0; i < 4; i++) B.after(i * 0.05, () => B.lob({ x: bs.frontX + R.range(-4, 8), y: bs.y - bs.top - 16, tx: bs.frontX + R.range(-2, 8), ty: bs.y - R.range(4, 20), t: 0.25, h: 0, draw: (ctx, v, p) => D.rect(ctx, v, p.x, p.y, 0.6, 2, '#9ad6ff') }));
        B.after(0.25, () => { B.damage(u, u.atk * 1, { elem: 'water', power: 0.2 }); B.status('wet', { t: 4, v: 1 }); });
      }], [0.5, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = bs_(B), dur = 4;
      u.act([[0, { sy: 1.2, sx: 0.9, oy: 2 }, 200, 10], [dur, { sy: 1.1 }, 200, 10], [dur + 0.2, {}, 120, 10]]);
      B.status('wet', { t: dur + 2, v: 1 });
      B.effect({ dur, update(e, dt) { e.k = (e.k || 0) + dt; if (e.k > 0.6) { e.k = 0; const x = bs.x + R.range(-12, 12); sfx('thunder'); B.flashScreen('#e0f0ff', 0.06, 0.3); B.damage(u, u.atk * 1, { elem: 'shock', power: 0.5, skill: true, x, y: bs.y - 20 }); B.effect({ dur: 0.18, draw(ctx, v, t) { D.bolt(ctx, v, x, bs.y - bs.top - 18, x + R.range(-4, 4), bs.y - 4, Math.floor(t * 40), '#e0f0ff', 1.4, 6); } }); } if (Math.random() < 0.9) B.fx.sparks(bs.x + R.range(-20, 20), bs.y - bs.top - 14, 1, { ramp: RAMP.water, dir: Math.PI / 2, spread: 0.1, min: 60, max: 90, up: 0, fy: bs.y }); },
        draw(ctx, v, t) { const a = Math.min(1, t / 0.3) * (1 - clamp((t - dur + 0.3) / 0.3)), y = bs.y - bs.top - 20; for (let i = 0; i < 5; i++) D.disc(ctx, v, bs.x - 16 + i * 8, y + Math.sin(t * 2 + i) * 1.5, 6 + (i % 2) * 2, i % 2 ? '#2a3240' : '#3a4250', a * 0.9); } });
    },
  },

  // 102 눈사람 — 눈덩이, 눈사태(거대한 눈덩이 굴리기)
  102: {
    range: 76,
    attack(u, B) {
      u.act([[0, { rot: 0.3, oy: -1, sy: 0.9 }, 160, 11], [0.2, { rot: -0.3, sy: 1.08 }, 300, 12], [0.35, { rot: 0.25, lean: 0.2, sx: 1.1 }, 700, 20, () => {
        sfx('throw'); u.shoot({ speed: 120, h: 14, oy: 10, draw: (ctx, v, p) => D.sprite(ctx, v, P3.snowball(), p.x, p.y, {}), onHit: () => { B.damage(u, u.atk * 1, { elem: 'ice', power: 0.3 }); B.status('chill', { n: 1, t: 3 }); B.fx.puff(C(u).x, C(u).y, 4, { color: '#c8dcec', hi: '#ffffff', speed: 14 }); } });
      }], [0.5, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = bs_(B), y = u.y;
      u.act([[0, { lean: 0.4, ox: 3 }, 200, 12], [1.2, { lean: 0.3, ox: 6, sx: 1.15 }, 600, 20], [1.4, {}, 120, 10]]);
      B.effect({ dur: 1.6, update(e) { if (e.t > 1.4 && !e.hit) { e.hit = true; sfx('boom'); sfx('ice'); B.shake(3.5); B.damage(u, u.atk * 3.4, { elem: 'ice', power: 1.3, skill: true, heavy: true, stagger: 30 }); B.status('chill', { n: 3, t: 5 }); B.fx.puff(bs.frontX, y - 8, 16, { color: '#c8dcec', hi: '#ffffff', speed: 30 }); } },
        draw(ctx, v, t) { if (t > 1.45) return; const k = clamp(t / 1.4), x = lerp(u.x + 6, bs.frontX - 4, ease.inQuad(k)), r = 3 + k * 9, yy = lerp(y, bs.y, k) - r; D.disc(ctx, v, x, yy, r, '#ffffff'); D.disc(ctx, v, x + r * 0.3, yy + r * 0.3, r * 0.6, '#c8dcec', 0.6); D.disc(ctx, v, x + Math.cos(t * 20) * r * 0.6, yy + Math.sin(t * 20) * r * 0.6, 1, '#9ab0c8'); } });
    },
  },

  // 103 잿더미 — 뜨거운 재(시야 흐림), 잿불 폭풍
  103: {
    range: 60,
    attack(u, B) {
      u.act([[0, { rot: -0.3, sy: 1.06 }, 200, 12], [0.2, { rot: 0.3, lean: 0.2 }, 700, 20, () => {
        for (let i = 0; i < 6; i++) u.shoot({ speed: 90 + i * 12, h: 4 + i * 2, oy: 9, dy: R.range(-8, 8), draw: (ctx, v, p) => D.rect(ctx, v, p.x, p.y, 1, 1, i % 2 ? '#7e7484' : '#ff7a2a'), onHit: i ? null : () => { B.damage(u, u.atk * 1, { elem: 'fire', power: 0.2 }); B.status('blind', { v: 0.1, t: 3 }); } });
      }], [0.34, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = bs_(B), dur = 3;
      u.act([[0, { sy: 1.15, rot: -0.2 }, 200, 10], [0.4, { sy: 0.9, rot: 0.3, lean: 0.2 }, 600, 14], [0.7, {}, 120, 10]]);
      const st = B.boss.st, mult = st.blind ? 1.6 : 1; if (st.blind) B.fx.number(bs.x, bs.y - 50, '재에 불이 붙었다', { color: '#ff9a50' });
      B.effect({ dur, update(e, dt) { e.k = (e.k || 0) + dt; if (e.k > 0.3) { e.k = 0; B.damage(u, u.atk * 0.45 * mult, { elem: 'fire', power: 0.12, skill: true, noFx: true }); } },
        draw(ctx, v, t) { const a = Math.min(1, t / 0.3) * (1 - clamp((t - dur + 0.3) / 0.3)); for (let i = 0; i < 24; i++) { const ang = t * (2 + (i % 3)) + i, r = 8 + (i % 5) * 5; D.rect(ctx, v, bs.x + Math.cos(ang) * r, bs.y - 18 + Math.sin(ang) * r * 0.6, 1, 1, i % 3 ? '#ff7a2a' : '#ffe48a', a); } D.glow(ctx, v, bs.x, bs.y - 18, 28, '#ee6a1e', 0.25 * a); } });
    },
  },

  // 104 산호 — 산호 가시(맞을수록 반사), 산호초 갑옷
  104: {
    mod: { hp: 1.1 },
    onHurt(u, d) { const B = u.B; B.damage(u, d * 0.3 + u.atk * 0.2, { elem: 'water', power: 0.05, noFx: true, noNumber: d < 4 }); return d; },
    attack(u, B) {
      u.act([[0, { ox: -2, lean: -0.1, sy: 1.04 }, 200, 13], [0.25, { ox: 5, lean: 0.25, sx: 1.12 }, 850, 28, () => { u.hit(1, { elem: 'water', power: 0.35 }); B.fx.sparks(C(u).x, C(u).y, 4, { ramp: RAMP.pink }); }], [0.38, {}, 140, 10]]);
    },
    skill(u, B) {
      sfx('splash'); const us = B.allies(u.x, u.y, 60);
      for (const a of us) { a.buff({ id: 'reef', t: 8, dr: 0.8 }); if (!a.mem.reefT) { const prev = a.kit.onHurt; a.mem.reefT = 8; a.kit = { ...a.kit, onHurt(x, d, o) { if (x.mem.reefT > 0) B.damage(u, d * 0.4, { elem: 'water', power: 0.05, noFx: true }); return prev ? prev(x, d, o) : d; } }; B.after(8, () => { a.mem.reefT = 0; }); } }
      u.act([[0, { sy: 1.1, sx: 0.95 }, 200, 10], [0.5, {}, 120, 10]]);
      B.effect({ dur: 8, draw(ctx, v, t) { const a = 1 - clamp((t - 7.6) / 0.4); for (const z of us) if (!z.dead) { D.rect(ctx, v, z.x - 4, z.y - 6, 1, 3, '#f070a8', a); D.rect(ctx, v, z.x + 3, z.y - 7, 1, 4, '#ff8ab0', a); D.rect(ctx, v, z.x - 1, z.y - z.body.s.frameHeight, 1, 2, '#f070a8', a); } } });
    },
  },

  // 105 거미줄 — 끈적이는 거미줄, 거미 알 부화
  105: {
    range: 70,
    attack(u, B) {
      u.act([[0, { rot: -0.15, sy: 1.05 }, 300, 14], [0.15, { rot: 0.15, lean: 0.15 }, 700, 20, () => {
        sfx('throw'); const h = head(u), c = C(u);
        B.effect({ dur: 0.35, draw(ctx, v, t) { const k = Math.min(1, t / 0.12), a = 1 - clamp((t - 0.2) / 0.15); D.line(ctx, v, h.x + 4, h.y + 5, lerp(h.x + 4, c.x, k), lerp(h.y + 5, c.y, k), '#e8e8ee', 0.6, a); if (k >= 1) D.sprite(ctx, v, P3.web(), c.x, c.y, { a }); } });
        B.after(0.12, () => { B.damage(u, u.atk * 0.9, { elem: 'poison', power: 0.15 }); B.status('slow', { v: 0.12, t: 3 }); });
      }], [0.32, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = bs_(B), eggs = Array.from({ length: 4 }, () => [R.range(-12, 12), R.range(6, bs.top - 6)]);
      u.act([[0, { rot: -0.3 }, 160, 12], [0.3, { rot: 0.35, lean: 0.2 }, 600, 20], [0.5, {}, 120, 10]]);
      B.effect({ dur: 2, draw(ctx, v, t) { for (const [ex, ey] of eggs) D.sprite(ctx, v, P3.egg(), bs.x + ex, bs.y - ey, { sx: 1 + Math.sin(t * 10) * 0.08 * t }); } });
      B.after(2, () => {
        sfx('goo');
        for (const [ex, ey] of eggs) { B.fx.puff(bs.x + ex, bs.y - ey, 2, { color: '#a8b088', hi: '#f4f0e0', speed: 8 });
          const sp = Array.from({ length: 3 }, () => ({ a: R.range(0, TAU), s: R.range(2, 5) }));
          B.effect({ dur: 4, update(e, dt) { e.k = (e.k || 0) + dt; if (e.k > 0.5) { e.k = 0; B.damage(u, u.atk * 0.2, { elem: 'poison', power: 0.05, skill: true, noFx: true }); B.status('poison', { n: 1, t: 3 }); } },
            draw(ctx, v, t) { const a = 1 - clamp((t - 3.6) / 0.4); for (const s of sp) D.sprite(ctx, v, P3.spider(), bs.x + ex + Math.cos(s.a + t * s.s) * 5, bs.y - ey + Math.sin(s.a + t * s.s * 1.3) * 5, { a }); } }); }
      });
    },
  },

  // 106 벌집 — 벌 한 마리, 벌집 던져 깨뜨리기
  106: {
    range: 74,
    attack(u, B) {
      u.act([[0, { rot: -0.1 }, 300, 14], [0.15, { rot: 0.1, lean: 0.08 }, 600, 18, () => {
        const c = C(u), sx = u.x + 4, sy = u.y - 10;
        B.effect({ dur: 0.6, draw(ctx, v, t) { const k = t / 0.6, x = lerp(sx, c.x, k) + Math.sin(t * 40) * 2, y = lerp(sy, c.y, k) + Math.cos(t * 33) * 2; D.sprite(ctx, v, P3.bee(), x, y, {}); D.rect(ctx, v, x - 1, y - 1.5, 1, 1, '#e6f8ff', Math.sin(t * 80) > 0 ? 0.8 : 0); } });
        B.after(0.6, () => { B.damage(u, u.atk * 1, { elem: 'poison', power: 0.2 }); B.status('poison', { n: 1, t: 3 }); });
      }], [0.3, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = bs_(B);
      u.act([[0, { rot: -0.4, lean: -0.15 }, 140, 11], [0.3, { rot: 0.35, lean: 0.25, sx: 1.1 }, 600, 20, () => {
        sfx('throw'); u.shoot({ speed: 100, h: 18, oy: 10, draw: (ctx, v, p) => D.sprite(ctx, v, P3.hive(), p.x, p.y, { rot: p.age * 6 }), onHit: () => {
          sfx('splash'); B.fx.debris(bs.frontX, bs.y - 16, 8, { ramp: RAMP.gold });
          const bees = Array.from({ length: 14 }, () => ({ a: R.range(0, TAU), r: R.range(6, 18), s: R.range(4, 9), y: R.range(0, bs.top) }));
          B.effect({ dur: 6, update(e, dt) { e.k = (e.k || 0) + dt; if (e.k > 0.3) { e.k = 0; B.damage(u, u.atk * 0.22, { elem: 'poison', power: 0.05, skill: true, noFx: true }); if (Math.random() < 0.4) B.status('poison', { n: 1, t: 4 }); } },
            draw(ctx, v, t) { const a = 1 - clamp((t - 5.5) / 0.5); for (const b of bees) { const ang = b.a + t * b.s; D.sprite(ctx, v, P3.bee(), bs.x + Math.cos(ang) * b.r, bs.y - b.y + Math.sin(ang * 1.7) * 3, { a }); } } });
        } });
      }], [0.45, {}, 130, 10]]);
    },
  },

  // 107 덩굴 — 덩굴 채찍, 휘감기(보스 다리 묶기)
  107: {
    range: 48,
    attack(u, B) {
      u.act([[0, { rot: -0.3, lean: -0.12 }, 180, 12], [0.22, { rot: 0.35, lean: 0.25 }, 750, 22, () => {
        const c = C(u), x0 = u.x + 3, y0 = u.y - 6;
        B.effect({ dur: 0.3, draw(ctx, v, t) { const k = Math.min(1, t / 0.1), a = 1 - clamp((t - 0.15) / 0.15), pts = []; for (let i = 0; i <= 10; i++) { const q = (i / 10) * k; pts.push([lerp(x0, c.x, q), lerp(y0, c.y, q) + Math.sin(q * 8) * 2]); } D.poly(ctx, v, pts, '#346a22', 1.6, a); D.poly(ctx, v, pts, '#90d450', 0.6, a); } });
        B.damage(u, u.atk * 1, { elem: 'earth', power: 0.3 });
      }], [0.36, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = bs_(B), dur = 5;
      u.act([[0, { sy: 0.88, sx: 1.1, rot: 0.3 }, 200, 12], [0.5, { sy: 1.05 }, 300, 14], [0.7, {}, 120, 10]]);
      sfx('dig'); B.status('slow', { v: 0.45, t: dur }); bs.stun(0.8, false); B.fx.number(bs.x, bs.y - 50, '휘감기', { color: '#90d450' });
      B.effect({ dur, layer: 'back', draw(ctx, v, t) { const a = 1 - clamp((t - dur + 0.4) / 0.4), h = Math.min(1, t / 0.4) * 18; for (let i = 0; i < 5; i++) { const x = bs.x - bs.hw + i * (bs.hw / 2), pts = []; for (let j = 0; j <= 8; j++) { const q = j / 8; pts.push([x + Math.sin(q * 6 + i + t * 2) * 3, bs.y - q * h]); } D.poly(ctx, v, pts, '#346a22', 1.6, a); D.poly(ctx, v, pts, '#56a034', 0.8, a); } } });
    },
  },

  // 108 선인장 — 가시 박치기(맞으면 가시가 튐), 가시 사방 발사
  108: {
    mod: { hp: 1.1 },
    onHurt(u, d) { const B = u.B; for (let i = 0; i < 3; i++) B.fx.sparks(u.x, u.y - 6, 1, { ramp: RAMP.leaf, min: 30, max: 70 }); B.damage(u, u.atk * 0.25, { elem: 'earth', power: 0.02, noFx: true, noNumber: true }); return d; },
    attack(u, B) {
      u.act([[0, { ox: -2, sy: 1.06, lean: -0.1 }, 160, 12], [0.3, { ox: 6, lean: 0.3, sx: 1.15, sy: 0.9 }, 750, 24, () => { u.hit(1, { elem: 'earth', power: 0.4 }); }], [0.42, {}, 130, 10]]);
    },
    skill(u, B) {
      u.act([[0, { sx: 0.85, sy: 0.85 }, 200, 10], [0.4, { sx: 1.3, sy: 1.3 }, 900, 12, () => {
        sfx('shoot'); B.shake(1);
        for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU; B.lob({ x: u.x, y: u.y - 7, tx: u.x + Math.cos(a) * 40, ty: u.y - 7 + Math.sin(a) * 20, t: 0.3, h: 0, draw: (ctx, v, p) => D.sprite(ctx, v, P3.spike(), p.x, p.y, { rot: a }) }); }
        B.lob({ x: u.x, y: u.y - 7, tx: C(u).x, ty: C(u).y, t: 0.25, h: 0, draw: () => {}, onLand: () => B.damage(u, u.atk * 2.2, { elem: 'earth', power: 0.6, skill: true }) });
        for (const a of B.units) if (!a.dead && a !== u && Math.hypot(a.x - u.x, a.y - u.y) < 30) a.buff({ id: 'thorn', t: 4, atk: 1.15 });
      }], [0.6, {}, 120, 10]]);
    },
  },

  // 109 안개 — 안개 뭉쳐 치기, 짙은 안개(아군 30% 회피)
  109: {
    range: 50,
    attack(u, B) {
      u.act([[0, { sy: 1.06, rot: -0.1 }, 200, 12], [0.3, { sy: 0.96, lean: 0.15 }, 500, 14, () => {
        u.shoot({ speed: 90, oy: 8, draw: (ctx, v, p) => { D.disc(ctx, v, p.x, p.y, 2.5, '#c8d8e8', 0.6); D.disc(ctx, v, p.x - 1, p.y - 1, 1.5, '#ffffff', 0.5); }, onHit: () => B.damage(u, u.atk * 1, { elem: 'water', power: 0.2 }) });
      }], [0.45, {}, 140, 10]]);
    },
    skill(u, B) {
      const dur = 8; sfx('splash');
      u.act([[0, { sy: 1.15, sx: 0.9 }, 200, 10], [0.6, {}, 120, 10]]);
      for (const a of B.units) if (!a.dead) a.buff({ id: 'mist', t: dur, evade: 0.3, evadeC: '#e6f8ff' });
      B.effect({ dur, draw(ctx, v, t) { const a = Math.min(1, t / 0.6) * (1 - clamp((t - dur + 0.6) / 0.6)); for (let i = 0; i < 9; i++) { const x = ((i * 47 + t * 8) % 260) + 10, y = 118 + (i % 4) * 14 + Math.sin(t + i) * 3; D.ellipse(ctx, v, x, y, 30, 5, '#e6f8ff', 0.12 * a); } } });
      B.fx.number(u.x, u.y - 26, '짙은 안개', { color: '#e6f8ff' });
    },
  },

  // 110 흑요석 — 유리 팔 베기, 반사 갑주
  110: {
    mod: { hp: 1.2 },
    onHurt(u, d) { if (u.mem.mirrorT > 0) { u.B.damage(u, d * 0.5, { elem: 'dark', power: 0.2, noFx: true }); u.B.fx.flashStar(u.x + 2, u.y - 8, 3); return d * 0.7; } return d; },
    passive(u, dt) { if (u.mem.mirrorT > 0) u.mem.mirrorT -= dt; },
    attack(u, B) {
      u.act([[0, { rot: -0.4, lean: -0.1 }, 160, 12], [0.28, { rot: 0.4, lean: 0.25, ox: 4, sx: 1.12 }, 900, 28, () => { slashArc(B, u, 7, -1.4, 0.9, '#a65ae0', 1.6, 0.14); u.hit(1.1, { elem: 'dark', power: 0.45 }); B.status('bleed', { n: 1, t: 3 }); }], [0.4, {}, 130, 10]]);
    },
    skill(u, B) {
      u.mem.mirrorT = 6; u.taunt = 6; sfx('metal'); B.fx.number(u.x, u.y - 26, '반사 갑주', { color: '#e2b8ff' });
      u.act([[0, { sy: 1.1, sx: 0.95 }, 300, 12], [0.4, {}, 140, 10]]);
      B.effect({ dur: 6, draw(ctx, v, t) { const a = 1 - clamp((t - 5.6) / 0.4), s = (t * 1.5) % 1; D.line(ctx, v, u.x - 5 + s * 10, u.y - 12, u.x - 7 + s * 10, u.y - 2, '#ffffff', 0.8, a * 0.7); D.ellipse(ctx, v, u.x, u.y - 6, 7, 8, '#e2b8ff', a * 0.4, 0.8); } });
    },
  },

  // 111 푸른 불꽃 — 청염(화상+냉기), 역화(보스가 공격할수록 커짐)
  111: {
    range: 76,
    attack(u, B) {
      u.act([[0, { rot: -0.2, sy: 1.05 }, 200, 13], [0.2, { rot: 0.25, lean: 0.15 }, 700, 22, () => {
        sfx('fire'); u.shoot({ speed: 130, h: 8, oy: 10, trail: { c: '#4aa0e8', w: 1.2, a: 0.6, len: 6 }, draw: (ctx, v, p) => { D.disc(ctx, v, p.x, p.y, 2, '#2a66b8'); D.disc(ctx, v, p.x, p.y - 1, 1.2, '#9ad6ff'); D.glow(ctx, v, p.x, p.y, 5, '#4aa0e8', 0.6); }, onHit: () => { B.damage(u, u.atk * 1, { elem: 'ice', power: 0.3 }); B.status('chill', { n: 1, t: 3 }); if (!B.boss.st.wet) B.status('burn', { n: 1, t: 3, dps: 3 }); } });
      }], [0.34, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = bs_(B), dur = 10; let lastKeys = bs.keys, size = 1;
      u.act([[0, { sy: 1.15 }, 200, 10], [0.5, {}, 120, 10]]);
      sfx('fire'); B.fx.number(bs.x, bs.y - 50, '역화', { color: '#9ad6ff' });
      B.effect({ dur, update(e, dt) { if (bs.keys && bs.keys !== lastKeys) { size = Math.min(4, size + 0.6); B.damage(u, u.atk * 0.8 * size, { elem: 'ice', power: 0.4, skill: true }); sfx('fire'); } lastKeys = bs.keys; e.k = (e.k || 0) + dt; if (e.k > 0.5) { e.k = 0; B.damage(u, u.atk * 0.15 * size, { elem: 'ice', power: 0.05, skill: true, noFx: true }); } if (Math.random() < 0.3 * size) B.fx.puff(bs.x + R.range(-12, 12), bs.y - R.range(0, bs.top), 1, { color: '#1a3a78', hi: '#9ad6ff', rise: 20, size: 1.4 + size * 0.4, alpha: 0.7, life: 0.5 }); },
        draw(ctx, v, t) { const a = 1 - clamp((t - dur + 0.5) / 0.5); D.glow(ctx, v, bs.x, bs.y - bs.top * 0.5, 12 + size * 6, '#4aa0e8', 0.25 * a); } });
    },
  },

  // 112 네온 — 형광 광선, 네온사인(실명)
  112: {
    range: 84,
    attack(u, B) {
      const col = R.pick(['#ff4ad8', '#4affe0', '#fff24a']), h = head(u);
      u.act([[0, { rot: -0.08 }, 300, 14], [0.1, { rot: 0.05, lean: 0.06 }, 800, 22, () => {
        sfx('zap'); const c = C(u);
        B.effect({ dur: 0.2, draw(ctx, v, t) { const a = 1 - t / 0.2; D.line(ctx, v, h.x + 4, h.y + 5, c.x, c.y, col, 2 * a, a * 0.6); D.line(ctx, v, h.x + 4, h.y + 5, c.x, c.y, '#ffffff', 0.6, a); D.glow(ctx, v, c.x, c.y, 6, col, a); } });
        B.damage(u, u.atk * 1, { elem: 'shock', power: 0.25 });
      }], [0.3, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = bs_(B), dur = 5;
      u.act([[0, { sy: 1.1 }, 200, 10], [0.4, {}, 140, 10]]);
      sfx('zap'); B.status('blind', { v: 0.4, t: dur });
      B.effect({ dur, draw(ctx, v, t) { const on = Math.floor(t * 6) % 3 !== 0, a = (1 - clamp((t - dur + 0.4) / 0.4)) * (on ? 1 : 0.2), x = bs.x - 14, y = bs.y - bs.top - 14; D.frame(ctx, v, x, y, 28, 8, '#ff4ad8', a); D.text(ctx, v, 'OPEN', bs.x, y + 1, '#4affe0', { a }); D.glow(ctx, v, bs.x, y + 4, 18, '#ff4ad8', 0.3 * a); } });
    },
  },

  // 113 녹슨 — 녹슨 팔(방어 녹임), 산화
  113: {
    mod: { hp: 1.1 },
    attack(u, B) {
      u.act([[0, { rot: -0.35, ox: -1, sy: 1.05 }, 140, 12], [0.3, { rot: 0.35, ox: 4, lean: 0.25, sx: 1.12 }, 750, 26, () => { u.hit(1, { elem: 'earth', power: 0.4 }); B.status('armor', { n: 1, t: 6 }); B.fx.sparks(C(u).x, C(u).y, 4, { ramp: RAMP.ember }); }], [0.42, {}, 130, 10]]);
    },
    skill(u, B) {
      const bs = bs_(B);
      u.act([[0, { sy: 1.12, sx: 0.92 }, 200, 10], [0.5, { sy: 0.92, sx: 1.1 }, 500, 14], [0.8, {}, 120, 10]]);
      sfx('dig'); B.status('armor', { n: 4, t: 8 }); B.fx.number(bs.x, bs.y - 50, '산화', { color: '#c87a3a' });
      B.effect({ dur: 3, draw(ctx, v, t) { const a = 1 - t / 3; for (let i = 0; i < 20; i++) { const ang = i * 2.4 + t * 0.6, r = 6 + ((i * 7) % 20) + t * 6; D.rect(ctx, v, bs.x + Math.cos(ang) * r, bs.y - 18 + Math.sin(ang) * r * 0.6, 1, 1, i % 2 ? '#a0521a' : '#c87a3a', a); } } });
    },
  },

  // 114 점액 — 점액 끼얹기(느리게), 분열
  114: {
    mod: { hp: 1.15 },
    passive(u, dt, B) {
      if (u.mem.split || u.mem.child || u.hp > u.maxHp * 0.5 || u.dead) return;
      u.mem.split = true; sfx('goo'); B.fx.puff(u.x, u.y - 4, 8, { color: '#3f7a1c', hi: '#a8e64a', speed: 16 });
      for (let i = 0; i < 2; i++) { if (B.units.filter((a) => !a.dead).length >= 12) break; const c = new Unit(B, 114, u.x + (i ? 6 : -6), clamp(u.y + (i ? 8 : -8), 116, 166), u.card || {}, u.kit); c.maxHp = c.hp = u.maxHp * 0.35; c.mem.child = true; c.state = 'move'; c.body.ch.sx.set(0.7); c.body.ch.sy.set(0.7); B.units.push(c); }
      B.fx.number(u.x, u.y - 22, '분열!', { color: '#a8e64a' });
    },
    attack(u, B) {
      u.act([[0, { sy: 1.2, sx: 0.85, oy: 2 }, 90, 8], [0.35, { sy: 0.8, sx: 1.25, lean: 0.2, ox: 4 }, 500, 10, () => { u.hit(1, { elem: 'poison', power: 0.3 }); B.status('slow', { v: 0.1, t: 3 }); B.fx.puff(C(u).x, C(u).y, 3, { color: '#3f7a1c', hi: '#a8e64a', speed: 10 }); }], [0.5, {}, 100, 6]]);
    },
    skill(u, B) {
      u.act([[0, { sy: 0.7, sx: 1.4 }, 200, 6], [0.4, { sy: 1.3, sx: 0.8 }, 400, 6, () => { sfx('goo'); u.shoot({ speed: 90, h: 12, oy: 8, draw: (ctx, v, p) => { D.disc(ctx, v, p.x, p.y, 3, '#3f7a1c'); D.disc(ctx, v, p.x - 1, p.y - 1, 1.5, '#a8e64a'); }, onHit: () => { B.status('slow', { v: 0.25, t: 5 }); B.damage(u, u.atk * 1.8, { elem: 'poison', power: 0.5, skill: true }); } }); }], [0.7, {}, 100, 6]]);
    },
  },

  // 115 발광 버섯 — 빛나는 포자, 버섯 등불(근처 아군 회복+스킬 가속)
  115: {
    range: 62,
    attack(u, B) {
      u.act([[0, { sy: 0.92, sx: 1.06 }, 200, 10], [0.25, { sy: 1.1, sx: 0.94 }, 600, 10, () => {
        for (let i = 0; i < 3; i++) u.shoot({ speed: 70 + i * 15, h: 10 + i * 5, oy: 12, dy: R.range(-6, 6), draw: (ctx, v, p) => { D.disc(ctx, v, p.x, p.y, 0.8, '#a0ffe8'); D.glow(ctx, v, p.x, p.y, 3, '#4ac8b8', 0.6); }, onHit: i ? null : () => B.damage(u, u.atk * 1, { elem: 'earth', power: 0.15 }) });
      }], [0.4, {}, 140, 10]]);
    },
    skill(u, B) {
      const x = u.x + 8, y = u.y + 2, dur = 8;
      u.act([[0, { rot: 0.4, lean: 0.3 }, 200, 12], [0.4, {}, 120, 10]]);
      sfx('heal');
      B.effect({ dur, layer: 'back', update(e, dt) { for (const a of B.allies(x, y, 36)) { a.heal(a.maxHp * 0.03 * dt, true); a.skillT += dt * 0.5; } if (Math.random() < 0.15) B.fx.sparks(x, y - 6, 1, { ramp: RAMP.soul, min: 5, max: 15, up: 20 }); },
        draw(ctx, v, t) { const a = Math.min(1, t / 0.3) * (1 - clamp((t - dur + 0.4) / 0.4)); D.ellipse(ctx, v, x, y, 36, 18, '#4ac8b8', 0.08 * a); D.sprite(ctx, v, P3.mush(), x, y - 3, { a, sy: Math.min(1, t * 4) }); D.glow(ctx, v, x, y - 4, 10 + Math.sin(t * 3) * 2, '#a0ffe8', 0.5 * a); } });
    },
  },

  // 116 간수 — 경찰봉, 감금(철창으로 패턴 봉쇄)
  116: {
    mod: { hp: 1.1 },
    attack(u, B) {
      u.act([[0, { rot: -0.4, lean: -0.1 }, 170, 12], [0.24, { rot: 0.35, lean: 0.25, ox: 4 }, 850, 26, () => { u.hit(1, { power: 0.45, stagger: 6 }); }], [0.36, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = bs_(B), dur = 3;
      u.act([[0, { rot: -0.1, sy: 1.08 }, 200, 12], [0.3, { rot: 0.1 }, 300, 12], [0.6, {}, 120, 10]]);
      B.effect({ dur: 0.6, draw(ctx, v, t) { const h = head(u); D.sprite(ctx, v, P3.key(), h.x + 5 + Math.sin(t * 30) * 1.5, h.y + 6, {}); } });
      B.after(0.5, () => {
        sfx('metal'); sfx('heavy'); B.shake(2.5); bs.stun(dur, false); B.status('slow', { v: 0.3, t: dur + 3 }); B.fx.number(bs.x, bs.y - 50, '감금', { color: '#b4c0cc', big: true });
        B.effect({ dur, draw(ctx, v, t) { const k = ease.outBack(clamp(t / 0.2)), a = 1 - clamp((t - dur + 0.3) / 0.3), top = bs.y - bs.top - 8; for (let i = 0; i <= 6; i++) { const x = bs.x - bs.hw - 2 + i * ((bs.hw * 2 + 4) / 6); D.rect(ctx, v, x, lerp(top - 40, top, k), 1.4, bs.top + 8, '#4a5664', a); D.rect(ctx, v, x, lerp(top - 40, top, k), 0.5, bs.top + 8, '#b4c0cc', a); } D.rect(ctx, v, bs.x - bs.hw - 3, lerp(top - 40, top, k), bs.hw * 2 + 6, 2, '#4a5664', a); } });
      });
    },
  },

  // 117 바리스타 — 뜨거운 커피, 샷 추가(아군 하나 공속 크게↑)
  117: {
    range: 40,
    attack(u, B) {
      u.act([[0, { rot: -0.3 }, 200, 12], [0.2, { rot: 0.35, lean: 0.2 }, 700, 22, () => {
        const c = C(u); for (let i = 0; i < 6; i++) u.shoot({ speed: 120, h: 4 + i, oy: 8, dy: R.range(-4, 4), draw: (ctx, v, p) => D.disc(ctx, v, p.x, p.y, 0.8, '#6a3a1c'), onHit: i ? null : () => { B.damage(u, u.atk * 1, { elem: 'fire', power: 0.2 }); B.fx.puff(c.x, c.y - 4, 2, { color: '#a89c80', hi: '#ffffff', rise: 16 }); } });
      }], [0.34, {}, 140, 10]]);
    },
    skill(u, B) {
      const t = B.units.filter((a) => !a.dead && a !== u).sort((a, b) => b.atk - a.atk)[0]; if (!t) return;
      u.act([[0, { lean: 0.3, ox: 2 }, 300, 12], [0.4, {}, 120, 10]]);
      sfx('buff'); B.lob({ x: u.x + 4, y: u.y - 8, tx: t.x, ty: t.y - 8, t: 0.4, h: 12, draw: (ctx, v, p) => D.sprite(ctx, v, P3.mug(), p.x, p.y, {}), onLand: () => { t.buff({ id: 'espresso', t: 7, aspd: 1.8 }); B.fx.number(t.x, t.y - 20, '샷 추가!', { color: '#c8a468' }); for (let i = 0; i < 4; i++) B.fx.puff(t.x, t.y - 12, 1, { color: '#a89c80', hi: '#ffffff', rise: 20 }); } });
      B.effect({ dur: 7.4, draw(ctx, v, tt) { if (tt < 0.4 || t.dead) return; if (Math.floor(tt * 10) % 2) D.rect(ctx, v, t.x + 4, t.y - 12, 1, 2, '#ffe48a'); } });
    },
  },

  // 118 사서 — 두꺼운 책 던지기, 정숙!(보스 침묵)
  118: {
    range: 70,
    attack(u, B) {
      u.act([[0, { rot: -0.35, lean: -0.1 }, 150, 12], [0.25, { rot: 0.3, lean: 0.2 }, 600, 20, () => {
        sfx('throw'); u.shoot({ speed: 110, h: 14, oy: 10, draw: (ctx, v, p) => D.sprite(ctx, v, P3.book(), p.x, p.y, { rot: p.age * 9 }), onHit: () => { B.damage(u, u.atk * 1.05, { power: 0.35 }); B.fx.debris(C(u).x, C(u).y, 3, { ramp: RAMP.paper }); } });
      }], [0.38, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = bs_(B), h = head(u);
      u.act([[0, { rot: 0.1, ox: 2 }, 300, 14], [0.8, {}, 120, 10]]);
      sfx('deny'); B.fx.number(h.x, h.y - 6, '쉿!', { color: '#ffffff', big: true });
      bs.cancel(); bs.next = Math.max(bs.next, 4); bs.ch['head.r'] && bs.ch['head.r'].kick(-2);
      B.effect({ dur: 4, draw(ctx, v, t) { const a = (1 - clamp((t - 3.6) / 0.4)) * 0.9, y = bs.y - bs.top - 10; D.disc(ctx, v, bs.x, y, 5, '#ffffff', a * 0.8); D.line(ctx, v, bs.x - 3, y + 3, bs.x + 3, y - 3, '#c8283a', 1.2, a); D.text(ctx, v, '…', bs.x, y - 2, '#1a1018', { a }); } });
      B.fx.number(bs.x, bs.y - 50, '침묵', { color: '#c4bcaa' });
    },
  },

  // 119 교사 — 지시봉, 수업 시간(학생은 두 배)
  119: {
    range: 30,
    attack(u, B) {
      u.act([[0, { rot: -0.15, lean: 0.05 }, 300, 14], [0.12, { rot: 0.25, ox: 3, lean: 0.2 }, 900, 26, () => { B.damage(u, u.atk * 1, { power: 0.25 }); B.fx.flashStar(C(u).x, C(u).y, 2); }], [0.3, {}, 140, 10]]);
      B.effect({ dur: 0.3, draw(ctx, v, t) { D.sprite(ctx, v, P3.pointer(), u.x + 6 + (t > 0.12 ? 2 : 0), u.y - 9, {}); } });
    },
    skill(u, B) {
      sfx('buff'); u.say('수업 시작!', '#f4ecd8');
      u.act([[0, { rot: -0.2, sy: 1.08 }, 200, 12], [0.4, { rot: 0.25, ox: 2 }, 600, 18], [0.6, {}, 120, 10]]);
      for (const a of B.allies(u.x, u.y, 80)) { const st = a.no === 39; a.buff({ id: 'class', t: 8, atk: st ? 1.5 : 1.2 }); if (st) { a.stack = Math.min(5, a.stack + 1); B.fx.number(a.x, a.y - 20, '우등생!', { color: '#fff27a' }); } B.effect({ dur: 0.8, draw(ctx, v, t) { D.text(ctx, v, ['A', '+', '!'][a.id % 3], a.x, a.y - 16 - t * 8, '#fff27a', { a: 1 - t / 0.8 }); } }); }
    },
  },

  // 120 게이머 — 마우스 연타(콤보 누적), 극한 컨트롤
  120: {
    range: 74,
    atkScale(u) { return 1 + Math.min(30, u.mem.combo || 0) * 0.012; },
    attack(u, B) {
      const k = [];
      for (let i = 0; i < 3; i++) k.push([i * 0.08, { oy: 1, sy: 0.97 }, 1000, 30, () => { u.mem.combo = (u.mem.combo || 0) + 1; sfx('ui', 0.3); B.damage(u, u.atk * 0.24, { elem: 'shock', power: 0.08, noFx: true }); B.fx.sparks(C(u).x + R.range(-2, 2), C(u).y + R.range(-4, 4), 1, { ramp: RAMP.shock, min: 20, max: 40 }); }], [i * 0.08 + 0.04, {}, 1000, 30]);
      k.push([0.3, {}, 140, 10]); u.act(k);
      if (u.mem.combo % 10 < 3) u.say(`${u.mem.combo} COMBO`, '#4affe0');
    },
    skill(u, B) {
      const bs = bs_(B);
      u.act([[0, { sy: 0.92, lean: 0.12 }, 600, 20], [2.0, { sy: 0.92 }, 600, 20], [2.2, {}, 120, 10]]);
      u.mem.combo = Math.max(u.mem.combo || 0, 30); sfx('warn'); B.fx.number(u.x, u.y - 26, 'MAX COMBO', { color: '#4affe0', big: true });
      B.effect({ dur: 2, update(e, dt) { e.k = (e.k || 0) + dt; if (e.k > 0.07) { e.k = 0; B.damage(u, u.atk * 0.28, { elem: 'shock', power: 0.1, skill: true, noFx: true, noNumber: Math.random() < 0.6 }); u.body.kick('oy', 6); } },
        draw(ctx, v, t) { for (let i = 0; i < 3; i++) { const x = bs.x + R.range(-12, 12), y = bs.y - R.range(4, bs.top); D.rect(ctx, v, x - 1, y - 1, 2, 2, '#4affe0', 0.8); } const h = head(u); D.rect(ctx, v, h.x - 6, h.y - 8, 12, 2, '#1a1018'); D.rect(ctx, v, h.x - 6, h.y - 8, 12 * (t / 2), 2, '#4affe0'); } });
      B.after(2.0, () => { sfx('boom'); B.damage(u, u.atk * 3, { elem: 'shock', power: 1.2, skill: true, heavy: true, crit: true, stagger: 25 }); B.fx.number(bs.x, bs.y - 50, 'K.O.', { color: '#4affe0', big: true }); });
    },
  },
};

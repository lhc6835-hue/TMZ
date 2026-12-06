// 좀비 161~200: 판타지(161~175), 축제·놀이(176~185), 변이체(186~200).
import { R, clamp, lerp, TAU, ease } from '../core/math.js';
import { RAMP } from '../core/color.js';
import { sfx } from '../core/audio.js';
import * as D from '../core/draw.js';
import { Unit } from '../game/unit.js';
import { KITS } from './kits.js'; // 순환 참조지만 실행 중에만 읽는다
import { PM, hp01, head, slashArc, lowest, soundRings, healFx } from './kitlib.js';

const px = (rows, pal) => () => D.pixmap(rows, pal);
const P5 = {
  flail: px(['.m.', 'mMm', '.m.'], { m: '#4a4258', M: '#c8b4ff' }),
  shield: px(['ggggg', 'gbrbg', 'gbbbg', '.gbg.', '..g..'], { g: '#c8a440', b: '#2a4a8a', r: '#e8e0cc' }),
  dagger: px(['m..', '.m.', '..h'], { m: '#c8d4e0', h: '#4a2470' }),
  hammer: px(['ddd', 'ddd', '.b.', '.b.'], { d: '#7a8898', b: '#8a5a34' }),
  arrow: px(['g....', '.yyyw', 'g....'], { g: '#90d450', y: '#e8d088', w: '#fffbe0' }),
  bolt: px(['.mmmw', 'm....'], { m: '#6a5a4a', w: '#e8f4ff' }),
  sun: px(['.y.y.', 'yYYYy', '.YwY.', 'yYYYy', '.y.y.'], { y: '#e8a020', Y: '#ffd25a', w: '#fffbe0' }),
  parrot: px(['.rr.', 'rryr', '.gg.', '.b..'], { r: '#e8402a', y: '#ffe14a', g: '#3aa04a', b: '#2a66b8' }),
  anchor: px(['.c.', 'ccc', '.c.', 'c.c', '.c.'], { c: '#a0ffe8' }),
  scythe: px(['mmmm.', '....m', '...b.', '..b..', '.b...'], { m: '#c8d4e0', b: '#3a2a1a' }),
  halo: px(['.yyy.', 'y...y', '.yyy.'], { y: '#8a8274' }),
  egg: px(['.p.', 'pyp', 'ppp', '.p.'], { p: '#ff8ab0', y: '#ffe14a' }),
  gift: px(['rgr', 'ggg', 'rgr'], { r: '#e8402a', g: '#3aa04a' }),
  cap: px(['ddddd', '.ddd.', '..y..'], { d: '#1a1a22', y: '#ffe14a' }),
  pillow: px(['wwww', 'wWWw', 'wwww'], { w: '#e8e0f4', W: '#ffffff' }),
  cloud: px(['.ccc..', 'cCCccc', 'cccccc'], { c: '#7a8898', C: '#b4c0cc' }),
  sheet: px(['.ww.', 'wbbw', 'wwww', 'w.ww'], { w: '#f0f0f4', b: '#1a1a22' }),
  mask: px(['wwww', 'wbwb', 'wwww', '.ww.'], { w: '#f4ecd8', b: '#1a1018' }),
  rat: px(['g..', 'ggg', '.g.'], { g: '#7a7484' }),
  missile: px(['wmmr'], { w: '#e8e0cc', m: '#a2a2a8', r: '#ff5a3a' }),
  firework: px(['r', 'w', 'b'], { r: '#ff5a5a', w: '#ffffff', b: '#8a5a34' }),
};
const C = (u) => u.cp();
const BS = (B) => B.boss;
const SPARK = [RAMP.fire, RAMP.volt, RAMP.pink, RAMP.ice, RAMP.leaf];

// 쓰러진 아군의 그림자를 잠깐 불러낸다(망자의 날). 카드를 쓰지 않고 수명이 있다.
function ghost(B, card, x, y, life, alpha = 0.55) {
  const base = KITS[card.no] || {};
  const kit = { ...base, skill: undefined, passive(c, dt) { c.mem.life -= dt; if (c.mem.life <= 0 && !c.dead) { B.fx.puff(c.x, c.y - 4, 5, { color: '#2a1838', hi: '#ffae3a' }); B.killUnit(c, true); } } };
  const p = B.clampSummon(x, y), c = new Unit(B, card.no, p.x, p.y, { lv: card.lv, star: card.star }, kit);
  c.mem.life = life; c.state = 'move'; c.body.alpha = alpha; c.mem.ghost = true;
  B.units.push(c); return c;
}

export const K5 = {
  // 161 타락한 성기사 — 철퇴(신성+암흑), 심판(검은 빛기둥 + 아군 보호막)
  161: {
    mod: { hp: 1.1 },
    attack(u, B) {
      u.act([[0, { rot: -0.6, lean: -0.15, oy: 1, sy: 1.08 }, 100, 10], [0.4, { rot: 0.55, lean: 0.3, ox: 4, sx: 1.18, sy: 0.88 }, 950, 30, () => { u.hit(0.7, { elem: 'holy', power: 0.5, heavy: true }); B.damage(u, u.atk * 0.5, { elem: 'dark', power: 0.1, noFx: true }); B.fx.sparks(C(u).x, C(u).y, 4, { ramp: RAMP.holy }); B.fx.sparks(C(u).x, C(u).y, 4, { ramp: RAMP.dark }); sfx('heavy'); }], [0.55, {}, 120, 9]]);
      B.effect({ dur: 0.55, draw(ctx, v, t) { const a = lerp(-2.4, 0.5, ease.inQuad(clamp(t / 0.4))), r = 9, x = u.x + 3 + Math.cos(a) * r, y = u.y - 9 + Math.sin(a) * r; D.line(ctx, v, u.x + 3, u.y - 9, x, y, '#6a6478', 0.5); D.sprite(ctx, v, P5.flail(), x, y, {}); } });
    },
    skill(u, B) {
      const bs = BS(B);
      u.act([[0, { sy: 1.2, rot: -0.3, oy: 3 }, 160, 10], [0.7, { sy: 0.82, sx: 1.2, rot: 0.4, lean: 0.3 }, 1000, 26], [1.0, {}, 120, 10]]);
      sfx('warn');
      B.after(0.7, () => {
        sfx('thunder'); B.shake(4.5); B.freeze(0.1); B.flashScreen('#1a1028', 0.12, 0.6);
        B.damage(u, u.atk * 4.2, { elem: 'holy', power: 1.4, skill: true, heavy: true, stagger: 40 }); B.damage(u, u.atk * 1.6, { elem: 'dark', power: 0.2, noFx: true });
        for (const a of B.allies(u.x, u.y, 80)) { a.shield += a.maxHp * 0.25; a.mem.shieldColor = '#c8b4ff'; }
      });
      B.effect({ dur: 1.3, draw(ctx, v, t) { if (t < 0.7) { const k = t / 0.7; D.rect(ctx, v, bs.x - 2, 0, 4, bs.y, '#c8b4ff', 0.1 + k * 0.2); return; } const k = (t - 0.7) / 0.6, w = 18 * (1 - k); D.rect(ctx, v, bs.x - w / 2, 0, w, bs.y, '#14081e', 0.9 * (1 - k)); D.rect(ctx, v, bs.x - w / 4, 0, w / 2, bs.y, '#fff6d8', 0.8 * (1 - k)); D.ellipse(ctx, v, bs.x, bs.y, 30 * (0.5 + k), 8 * (0.5 + k), '#c8b4ff', 0.6 * (1 - k), 1); } });
    },
  },

  // 162 기사 — 방패 강타, 돌격 명령(근접 아군 모두 돌격 강타)
  162: {
    mod: { hp: 1.1 },
    attack(u, B) {
      u.act([[0, { ox: -3, lean: -0.1, sx: 0.92 }, 200, 12], [0.3, { ox: 6, lean: 0.25, sx: 1.18, sy: 0.9 }, 900, 26, () => { u.hit(1, { power: 0.45, stagger: 4 }); sfx('metal'); }], [0.45, {}, 130, 10]]);
      B.effect({ dur: 0.45, draw(ctx, v, t) { D.sprite(ctx, v, P5.shield(), u.x + 5 + (t > 0.3 ? 4 : 0), u.y - 8, {}); } });
    },
    skill(u, B) {
      const team = [u, ...B.units.filter((a) => !a.dead && a !== u && a.range <= 0)].slice(0, 7);
      sfx('roar'); u.say('돌격하라!', '#c8a440');
      team.forEach((a, i) => B.after(0.25 + i * 0.12, () => {
        if (a.dead) return; a.body.act([[0, { ox: -4, lean: -0.15 }, 300, 12], [0.15, { ox: 10, lean: 0.45, sx: 1.25 }, 1100, 28], [0.35, {}, 140, 10]]);
        B.after(0.15, () => { if (a.dead) return; sfx('heavy', 0.6); B.damage(a, a.atk * (a === u ? 2.2 : 1.3), { power: 0.7, skill: true, stagger: 8 }); B.fx.flashStar(a.cp().x, a.cp().y, 3); B.shake(1); });
      }));
    },
  },

  // 163 어쌔신 — 쌍단검, 그림자 베기(사라졌다 등 뒤에서 연속)
  163: {
    mod: { crit: 0.25 },
    attack(u, B) {
      const k = []; for (let i = 0; i < 4; i++) k.push([i * 0.08, { ox: 4 + (i % 2) * 2, lean: 0.25, rot: i % 2 ? 0.25 : -0.25 }, 1300, 34, () => { u.hit(0.28, { elem: 'dark', power: 0.1 }); B.fx.arc(C(u).x - 2, C(u).y + (i % 2 ? 2 : -2), 4, i % 2 ? 0.2 : -1.2, i % 2 ? 1.2 : -0.2, '#c8d4e0', 0.08, 1); }]);
      k.push([0.38, {}, 140, 10]); u.act(k);
    },
    skill(u, B) {
      const bs = BS(B), hx = u.x, hy = u.y; u.mem.hold = true; u.invuln = 1.6;
      B.fx.puff(u.x, u.y - 4, 8, { color: '#100818', hi: '#4a2470', speed: 16 }); sfx('reveal'); u.body.alpha = 0;
      B.after(0.5, () => {
        u.x = bs.x + bs.hw + 4; u.body.lastX = u.x; u.body.facing = -1; u.body.alpha = 1;
        const k = []; for (let i = 0; i < 5; i++) k.push([i * 0.12, { ox: 4, lean: 0.35, rot: i % 2 ? 0.4 : -0.4 }, 1300, 34, () => { sfx('slash', 0.6); B.damage(u, u.atk * 0.85, { elem: 'dark', power: 0.3, skill: true, crit: i === 4, x: bs.x + bs.hw - 2, y: u.y - 10 }); B.fx.arc(bs.x + bs.hw - 2, u.y - 10 + (i % 3 - 1) * 4, 7, 2, 4.2, '#c8b4ff', 0.12, 1.5); }]);
        k.push([0.7, {}, 140, 10, () => { B.fx.puff(u.x, u.y - 4, 6, { color: '#100818', hi: '#4a2470' }); u.x = hx; u.y = hy; u.body.lastX = hx; u.body.facing = 1; u.mem.hold = false; }]);
        u.act(k);
      });
    },
  },

  // 164 드워프 전사 — 전투 망치, 대지 진동(발밑 균열)
  164: {
    mod: { hp: 1.1 },
    attack(u, B) {
      u.act([[0, { rot: -0.6, sy: 1.12, oy: 1 }, 120, 10], [0.36, { rot: 0.5, sy: 0.82, sx: 1.18, lean: 0.25, ox: 3 }, 1000, 30, () => { u.hit(1.1, { elem: 'earth', power: 0.55 }); B.fx.debris(C(u).x, u.y, 3, { ramp: RAMP.stone }); sfx('metal'); }], [0.5, {}, 120, 9]]);
      B.effect({ dur: 0.5, draw(ctx, v, t) { const a = t < 0.36 ? -2.2 : 0.3; D.sprite(ctx, v, P5.hammer(), u.x + 3 + Math.cos(a) * 6, u.y - 9 + Math.sin(a) * 6, { rot: a + 1.57 }); } });
    },
    skill(u, B) {
      const bs = BS(B), x0 = u.x + 6;
      u.act([[0, { sy: 1.25, sx: 0.85, oy: 4, rot: -0.5 }, 120, 9], [0.5, { sy: 0.75, sx: 1.3, rot: 0.6, lean: 0.35 }, 1100, 28], [0.75, {}, 120, 9]]);
      B.after(0.5, () => { sfx('boom'); B.shake(3.5); B.freeze(0.07);
        for (let i = 0; i < 8; i++) B.after(i * 0.04, () => B.fx.debris(lerp(x0, bs.x, i / 7), bs.y - R.range(-6, 6), 2, { ramp: RAMP.stone, max: 60 }));
        B.after(0.32, () => { B.damage(u, u.atk * 3.4, { elem: 'earth', power: 1.3, skill: true, heavy: true, stagger: 40 }); B.status('slow', { v: 0.25, t: 4 }); });
        B.effect({ dur: 2.5, layer: 'back', draw(ctx, v, t) { const a = 1 - clamp((t - 2) / 0.5), k = Math.min(1, t / 0.32), xe = lerp(x0, bs.x + 6, k); let y = bs.y + 2, px0 = x0; for (let x = x0 + 4; x <= xe; x += 4) { const ny = bs.y + 2 + Math.sin(x * 1.3) * 3; D.line(ctx, v, px0, y, x, ny, '#1a1008', 1.4, a); D.line(ctx, v, px0, y + 1, x, ny + 1, '#ffae3a', 0.5, a * 0.5); px0 = x; y = ny; } } });
      });
    },
  },

  // 165 엘프 궁수 — 빛 화살, 관통 사격(꿰뚫린 자리가 약점)
  165: {
    range: 100,
    attack(u, B) {
      u.act([[0, { lean: -0.1 }, 200, 14], [0.32, { lean: -0.12, sx: 0.95 }, 300, 16], [0.36, { lean: 0.05 }, 900, 22, () => { sfx('shoot'); u.shoot({ speed: 260, oy: 9, trail: { c: '#fff6c0', w: 0.6, a: 0.5, len: 5 }, draw: (ctx, v, p) => D.sprite(ctx, v, P5.arrow(), p.x, p.y, {}), onHit: () => B.damage(u, u.atk * 1.1, { elem: 'holy', power: 0.3 }) }); }], [0.5, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = BS(B), y = u.y - 9;
      u.act([[0, { lean: -0.3, sx: 0.88 }, 120, 10], [0.9, { lean: -0.32, sx: 0.85 }, 200, 10], [0.95, { lean: 0.15, ox: -3 }, 900, 20], [1.2, {}, 140, 10]]);
      B.effect({ dur: 0.9, draw(ctx, v, t) { const k = t / 0.9; D.glow(ctx, v, u.x + 5, y, 3 + k * 6, '#fff6c0', 0.4 + k * 0.4); for (let i = 0; i < 3; i++) { const a = t * 6 + i * 2.1, r = 10 * (1 - k); D.disc(ctx, v, u.x + 5 + Math.cos(a) * r, y + Math.sin(a) * r, 0.7, '#fff6c0'); } } });
      B.after(0.95, () => { sfx('zap'); sfx('heavy'); B.shake(2); B.damage(u, u.atk * 3.6, { elem: 'holy', power: 1.1, skill: true, heavy: true, crit: true, stagger: 25 }); B.status('vuln', { v: 0.25, t: 6 });
        B.effect({ dur: 0.35, draw(ctx, v, t) { const a = 1 - t / 0.35; D.rect(ctx, v, u.x + 5, y - 1, 330, 2, '#fff6c0', a); D.rect(ctx, v, u.x + 5, y - 0.5, 330, 1, '#ffffff', a); } });
        B.effect({ dur: 6, draw(ctx, v, t) { const a = (1 - clamp((t - 5.5) / 0.5)) * (0.5 + Math.sin(t * 6) * 0.3); D.disc(ctx, v, bs.x, y, 2, '#fff6c0', a); D.ellipse(ctx, v, bs.x, y, 5, 5, '#fff6c0', a * 0.7, 0.6); } });
      });
    },
  },

  // 166 오크 — 거대 주먹, 와아아그!(근접 아군 광폭)
  166: {
    mod: { hp: 1.15 },
    attack(u, B) {
      u.act([[0, { rot: -0.4, ox: -3, sx: 0.9, sy: 1.1 }, 100, 10], [0.42, { rot: 0.4, ox: 7, lean: 0.35, sx: 1.25, sy: 0.85 }, 900, 26, () => { u.hit(1.35, { power: 0.8, heavy: true }); B.fx.flashStar(C(u).x, C(u).y, 5); B.shake(1.2); }], [0.58, {}, 120, 9]]);
    },
    skill(u, B) {
      const team = B.units.filter((a) => !a.dead && a.range <= 0);
      u.act([[0, { sy: 0.85, sx: 1.15, oy: -2 }, 200, 10], [0.3, { sy: 1.25, sx: 0.85, oy: 3, rot: -0.1 }, 500, 8], [1.4, { sy: 1.2 }, 300, 10], [1.6, {}, 140, 10]]);
      B.after(0.3, () => { sfx('roar'); B.shake(3); B.flashScreen('#a82018', 0.1, 0.3); B.fx.number(u.x, u.y - 30, '와아아아그!', { color: '#ff5a3a', big: true }); soundRings(B, head(u).x, head(u).y, '#ff5a3a', 3);
        for (const a of team) { a.buff({ id: 'waagh', t: 8, atk: 1.45, aspd: 1.35, spd: 1.3, dr: 1.1 }); a.body.kick('oy', 12); }
        B.effect({ dur: 8, draw(ctx, v, t) { const a = (1 - clamp((t - 7.5) / 0.5)) * 0.5; for (const z of team) if (!z.dead) { const h = head(z); D.disc(ctx, v, h.x - 1, h.y + 1, 0.6, '#ff3a2a', a * 2); D.disc(ctx, v, h.x + 1, h.y + 1, 0.6, '#ff3a2a', a * 2); } } });
      });
    },
  },

  // 167 마녀사냥꾼 — 은 석궁(암흑 보스에 강함), 화형식
  167: {
    range: 88,
    attack(u, B) {
      const dark = (B.region.resist || []).includes('dark') || B.region.weak.includes('holy');
      u.act([[0, { rot: 0.03 }, 400, 18], [0.4, { rot: -0.12, ox: -2 }, 900, 22, () => { sfx('shoot'); u.shoot({ speed: 230, oy: 9, trail: { c: '#e8f4ff', w: 0.5, a: 0.4, len: 4 }, draw: (ctx, v, p) => D.sprite(ctx, v, P5.bolt(), p.x, p.y, {}), onHit: () => { B.damage(u, u.atk * (dark ? 1.5 : 1.1), { elem: 'holy', power: dark ? 0.5 : 0.3 }); if (dark) B.fx.sparks(C(u).x, C(u).y, 4, { ramp: RAMP.holy }); } }); }], [0.55, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = BS(B), dur = 4;
      u.act([[0, { rot: -0.3 }, 200, 12], [0.3, { rot: 0.3, lean: 0.2 }, 600, 18], [0.6, {}, 140, 10]]);
      sfx('throw');
      B.after(0.4, () => { sfx('metal'); bs.stun(1.2, false); B.fx.number(bs.x, bs.y - 50, '화형식', { color: '#ff8a3a', big: true });
        B.after(0.4, () => { sfx('fire'); B.status('burn', { n: 4, t: dur + 2 }); });
        B.effect({ dur, update(e, dt) { e.k = (e.k || 0) + dt; if (e.k > 0.4 && e.t > 0.4) { e.k = 0; B.damage(u, u.atk * 0.45, { elem: 'fire', power: 0.1, skill: true, noFx: true }); B.fx.sparks(bs.x + R.range(-8, 8), bs.y - 4, 3, { ramp: RAMP.fire, up: 30 }); } },
          draw(ctx, v, t) { const a = 1 - clamp((t - dur + 0.4) / 0.4); D.rect(ctx, v, bs.x - 1, bs.y - bs.top - 6, 3, bs.top + 6, '#5a3a22', a); D.line(ctx, v, bs.x - bs.hw, bs.y - bs.top * 0.5, bs.x + bs.hw, bs.y - bs.top * 0.45, '#c8a468', 0.8, a); D.line(ctx, v, bs.x - bs.hw, bs.y - bs.top * 0.25, bs.x + bs.hw, bs.y - bs.top * 0.3, '#c8a468', 0.8, a); for (let i = 0; i < 6; i++) D.rect(ctx, v, bs.x - 12 + i * 4, bs.y - 3, 4, 2, i % 2 ? '#6a4428' : '#8a5a34', a); if (t > 0.4) for (let i = 0; i < 5; i++) { const h = 6 + Math.abs(Math.sin(t * 9 + i * 1.7)) * 10; D.rect(ctx, v, bs.x - 10 + i * 5, bs.y - h, 3, h, i % 2 ? '#ff8a2a' : '#ffd25a', a * 0.7); } } });
      });
    },
  },

  // 168 근위병 — 총검 찌르기, 부동자세(넉백·기절 면역 + 피해 감소)
  168: {
    mod: { hp: 1.15 },
    onHurt(u, d, o) { if (u.mem.standT > 0) o.knock = 0; return d; },
    passive(u, dt) { if (u.mem.standT > 0) { u.mem.standT -= dt; u.frozenT = 0; u.mem.stunT = 0; } },
    attack(u, B) {
      u.act([[0, { ox: -2, lean: -0.05 }, 300, 16], [0.3, { ox: 7, lean: 0.25, sx: 1.12 }, 1100, 32, () => { u.hit(1, { power: 0.4 }); B.fx.flashStar(C(u).x, C(u).y, 2); }], [0.45, {}, 140, 10]]);
    },
    skill(u, B) {
      const dur = 7; u.mem.standT = dur; u.taunt = dur; sfx('metal'); u.say('부동!', '#c8283a');
      u.buff({ id: 'stand', t: dur, dr: 0.45 });
      u.act([[0, { sy: 1.12, sx: 0.88, oy: 1 }, 600, 22], [0.15, { sy: 1.08, sx: 0.92 }, 300, 18]]);
      B.effect({ dur, draw(ctx, v, t) { if (u.dead) return; const a = (1 - clamp((t - dur + 0.4) / 0.4)) * 0.5; D.rect(ctx, v, u.x - 5, u.y, 10, 1, '#c8283a', a); D.rect(ctx, v, u.x - 1, u.y - u.body.s.frameHeight - 6, 2, 4, '#c8283a', a * 1.5); } });
    },
  },

  // 169 파라오 — 태양 원반 굴리기, 사막의 태양(지속 화상 + 아군 치유)
  169: {
    range: 74,
    attack(u, B) {
      u.act([[0, { rot: 0.3, lean: -0.1, oy: 2, sy: 1.08 }, 200, 12], [0.3, { rot: -0.2, lean: 0.25, ox: 3 }, 700, 20, () => { sfx('throw'); u.shoot({ speed: 120, h: 0, oy: 4, draw: (ctx, v, p) => { D.sprite(ctx, v, P5.sun(), p.x, p.y, { rot: p.age * 14 }); D.glow(ctx, v, p.x, p.y, 6, '#ffd25a', 0.5); }, onHit: () => { B.damage(u, u.atk * 1.2, { elem: 'holy', power: 0.35 }); B.status('burn', { n: 1, t: 3 }); B.fx.sparks(C(u).x, C(u).y, 6, { ramp: RAMP.gold }); } }); }], [0.45, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = BS(B), dur = 9, sx = (u.x + bs.x) / 2, sy = 46; u.mem.hold = true;
      u.act([[0, { sy: 1.2, sx: 0.88, oy: 3, rot: -0.1 }, 160, 10], [1, { sy: 1.15 }, 200, 10], [1.2, {}, 140, 10, () => { u.mem.hold = false; }]]);
      sfx('bigreveal'); B.flashScreen('#ffd25a', 0.12, 0.3);
      B.effect({ dur, update(e, dt) { e.k = (e.k || 0) + dt; if (e.k > 0.5) { e.k = 0; B.damage(u, u.atk * 0.55, { elem: 'holy', power: 0.15, skill: true, noFx: true }); B.status('burn', { n: 1, t: 2 }); for (const a of B.units) if (!a.dead) a.heal(a.maxHp * 0.018, true); } },
        draw(ctx, v, t) { const a = Math.min(1, t / 0.6) * (1 - clamp((t - dur + 0.6) / 0.6)), y = lerp(-20, sy, ease.outBack ? ease.outBack(Math.min(1, t / 0.8)) : Math.min(1, t / 0.8));
          D.glow(ctx, v, sx, y, 26, '#ffd25a', 0.35 * a); D.disc(ctx, v, sx, y, 7, '#ffd25a', a); D.disc(ctx, v, sx, y, 4.5, '#fffbe0', a);
          for (let i = 0; i < 8; i++) { const an = t * 0.8 + i * TAU / 8; D.line(ctx, v, sx + Math.cos(an) * 9, y + Math.sin(an) * 9, sx + Math.cos(an) * 13, y + Math.sin(an) * 13, '#ffd25a', 1, a); }
          if (Math.floor(t * 2) % 2 === 0) D.line(ctx, v, sx, y + 8, bs.x, bs.y - bs.top * 0.6, '#ffd25a', 1.5, a * 0.35);
          D.rect(ctx, v, 0, 0, 320, 180, '#ffd25a', 0.04 * a); } });
    },
  },

  // 170 해적 선장 — 앵무새 쪼기, 보물 지도(보상 증가)
  170: {
    range: 70,
    attack(u, B) {
      const h = head(u);
      u.act([[0, { rot: 0.1 }, 300, 14], [0.2, { rot: -0.1, lean: 0.15 }, 700, 20, () => {
        const c = C(u); B.effect({ dur: 0.6, draw(ctx, v, t) { const k = t / 0.6, x = k < 0.5 ? lerp(h.x, c.x, k * 2) : lerp(c.x, h.x, (k - 0.5) * 2), y = (k < 0.5 ? lerp(h.y - 2, c.y, k * 2) : lerp(c.y, h.y - 2, (k - 0.5) * 2)) - Math.sin(k * Math.PI) * 10; D.sprite(ctx, v, P5.parrot(), x, y + (Math.floor(t * 20) % 2), { sx: k < 0.5 ? 1 : -1 }); } });
        B.after(0.3, () => { sfx('hit', 0.4); B.damage(u, u.atk * 1.05, { power: 0.2 }); B.fx.sparks(c.x, c.y, 3, { ramp: RAMP.blood }); });
      }], [0.4, {}, 140, 10]]);
    },
    skill(u, B) {
      const h = head(u); B.stats.treasure = (B.stats.treasure || 0) + 1; sfx('coin');
      u.act([[0, { rot: -0.15, sy: 1.06 }, 300, 12], [0.8, { rot: 0.1 }, 300, 12], [1.2, {}, 140, 10]]);
      B.effect({ dur: 1.6, draw(ctx, v, t) { const k = t / 1.6, x = h.x + Math.sin(t * 4) * 30 + 20, y = h.y - 20 - Math.sin(k * Math.PI) * 20; D.sprite(ctx, v, P5.parrot(), x, y, {}); if (t > 0.9) D.sprite(ctx, v, PM.coin(), x + 2, y + 5, {}); } });
      B.after(1.2, () => { sfx('coin'); B.fx.number(u.x, u.y - 28, `보물 ×${Math.min(4, B.stats.treasure)}`, { color: '#ffe27a', big: true }); B.fx.sparks(u.x, u.y - 10, 10, { ramp: RAMP.gold }); B.mana = Math.min(B.manaMax, B.mana + 0.5); });
    },
  },

  // 171 유령 선원 — 유령 닻, 유령선 포격
  171: {
    range: 72,
    attack(u, B) {
      u.act([[0, { rot: -0.4, sy: 1.06 }, 150, 12], [0.28, { rot: 0.35, lean: 0.2 }, 600, 20, () => { sfx('throw'); u.shoot({ speed: 110, h: 14, oy: 10, draw: (ctx, v, p) => { D.sprite(ctx, v, P5.anchor(), p.x, p.y, { rot: p.age * 8, a: 0.7 }); D.glow(ctx, v, p.x, p.y, 5, '#a0ffe8', 0.3); }, onHit: () => { B.damage(u, u.atk * 1.1, { elem: 'water', power: 0.35 }); B.status('slow', { v: 0.1, t: 2 }); } }); }], [0.42, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = BS(B), y = 100, dur = 4;
      u.act([[0, { rot: -0.2, sy: 1.08 }, 200, 12], [0.5, {}, 140, 10]]);
      sfx('groan'); B.flashScreen('#2a5a60', 0.2, 0.25);
      B.effect({ dur, update(e) { const n = Math.floor((e.t - 1) / 0.45); if (e.t > 1 && e.t < dur - 0.6 && n !== e.n) { e.n = n; sfx('boom'); const tx = bs.x + R.range(-12, 12), ty = bs.y - R.range(4, 28); B.lob({ x: 56, y: y - 10, tx, ty, t: 0.4, h: 18, draw: (ctx, v, p) => { D.disc(ctx, v, p.x, p.y, 1.8, '#a0ffe8', 0.9); D.glow(ctx, v, p.x, p.y, 4, '#4ac8b8', 0.5); }, onLand: () => { B.shake(1.5); B.damage(u, u.atk * 0.9, { elem: 'water', power: 0.5, skill: true, x: tx, y: ty }); B.fx.puff(tx, ty, 4, { color: '#2a5a60', hi: '#a0ffe8', speed: 14 }); } }); } },
        draw(ctx, v, t) { const a = Math.min(1, t / 0.8) * (1 - clamp((t - dur + 0.6) / 0.6)) * 0.6, x = 40 + Math.sin(t) * 2, yy = y + Math.sin(t * 1.5) * 2;
          D.rect(ctx, v, 0, y - 30, 320, 40, '#9ac8c4', 0.06 * a);
          D.poly(ctx, v, [[x - 30, yy], [x + 26, yy], [x + 18, yy + 8], [x - 24, yy + 8], [x - 30, yy]], '#2a5a60', 2, a); D.rect(ctx, v, x - 24, yy - 1, 44, 8, '#1a3a40', a * 0.8);
          D.rect(ctx, v, x - 2, yy - 34, 2, 34, '#2a5a60', a); D.rect(ctx, v, x - 16, yy - 30, 14, 18, '#c8f0e8', a * 0.35); D.rect(ctx, v, x + 1, yy - 26, 12, 14, '#c8f0e8', a * 0.3);
          for (let i = 0; i < 3; i++) D.disc(ctx, v, x - 14 + i * 10, yy + 3, 1.2, '#a0ffe8', a); } });
    },
  },

  // 172 떠돌이 무사 — 삿갓 베기, 무념(5초 회피 100% + 반격)
  172: {
    mod: { crit: 0.2 },
    attack(u, B) {
      u.act([[0, { lean: -0.1, sx: 0.95 }, 400, 20], [0.36, { lean: -0.12 }, 400, 20], [0.4, { ox: 8, lean: 0.4, sx: 1.25, sy: 0.9 }, 1400, 36, () => { slashArc(B, u, 10, -0.4, 0.4, '#f0f4ff', 1.4, 0.1); u.hit(1.3, { power: 0.5, crit: R.chance(0.3) }); }], [0.6, {}, 120, 10]]);
    },
    skill(u, B) {
      const dur = 5; sfx('reveal'); u.say('무념.', '#f0f4ff'); u.taunt = dur;
      u.buff({ id: 'munen', t: dur, evade: 1, evadeC: '#f0f4ff', onEvade(z) {
        z.body.act([[0, { ox: 6, lean: 0.4, sx: 1.2 }, 1400, 34], [0.18, {}, 140, 10]]);
        sfx('slash', 0.7); B.damage(z, z.atk * 1.6, { power: 0.5, skill: true, crit: true }); B.fx.arc(z.cp().x, z.cp().y, 8, -0.6, 0.6, '#f0f4ff', 0.12, 1.4);
      } });
      u.act([[0, { sy: 0.92, lean: -0.05 }, 300, 16]]);
      B.effect({ dur, draw(ctx, v, t) { if (u.dead) return; const a = (1 - clamp((t - dur + 0.4) / 0.4)) * 0.6; for (let i = 0; i < 3; i++) { const an = t * 2 + i * 2.1; D.disc(ctx, v, u.x + Math.cos(an) * 8, u.y - 6 + Math.sin(an) * 3, 0.6, '#f0f4ff', a); } } });
    },
  },

  // 173 사신 — 큰 낫, 수확의 시간(보스 체력 비율 수확)
  173: {
    attack(u, B) {
      u.act([[0, { rot: -0.7, lean: -0.2, ox: -2 }, 100, 10], [0.4, { rot: 0.6, lean: 0.35, ox: 5, sx: 1.2 }, 900, 30, () => { slashArc(B, u, 13, -2.4, 0.8, '#c8d4e0', 2.6, 0.2); u.hit(1.4, { elem: 'dark', power: 0.6, heavy: true }); B.status('rot', { n: 1, t: 4 }); }], [0.56, {}, 120, 9]]);
      B.effect({ dur: 0.56, draw(ctx, v, t) { const a = lerp(-2.6, 0.7, ease.inQuad(clamp(t / 0.4))); D.sprite(ctx, v, P5.scythe(), u.x + 3 + Math.cos(a) * 6, u.y - 9 + Math.sin(a) * 6, { rot: a + 0.8 }); } });
    },
    skill(u, B) {
      const bs = BS(B);
      u.act([[0, { rot: -1, lean: -0.3, oy: 4, sy: 1.15 }, 80, 10], [0.9, { rot: -1.05, oy: 5 }, 200, 10], [1.0, { rot: 0.9, lean: 0.5, ox: 8, sx: 1.3, sy: 0.85 }, 1000, 30], [1.3, {}, 120, 9]]);
      sfx('groan'); B.flashScreen('#000000', 0.3, 0.5); B.slowT = Math.max(B.slowT || 0, 0.6);
      B.after(1.0, () => {
        const low = 1 - hp01(bs), d = Math.min(bs.maxHp * (0.04 + 0.08 * low), u.atk * (6 + 10 * low));
        sfx('slash'); sfx('heavy'); B.shake(4); B.freeze(0.12);
        B.damage(u, d + u.atk * 1.5, { elem: 'dark', power: 1.5, skill: true, heavy: true, stagger: 40 });
        B.fx.number(bs.x, bs.y - 56, '수확', { color: '#c8d4e0', big: true });
        for (let i = 0; i < 8; i++) B.after(i * 0.05, () => B.effect({ dur: 0.8, draw(ctx, v, t) { const k = t / 0.8, x = lerp(bs.x, u.x, ease.inQuad(k)), y = lerp(bs.y - 20, u.y - 10, k) - Math.sin(k * Math.PI) * (10 + i * 2); D.disc(ctx, v, x, y, 1.4, '#9ae64a', 1 - k * 0.5); D.glow(ctx, v, x, y, 4, '#9ae64a', 0.4); } }));
      });
      B.effect({ dur: 1.2, draw(ctx, v, t) { const a = t < 1 ? Math.min(1, t * 2) : 1 - (t - 1) / 0.2; D.arcPx(ctx, v, bs.x, bs.y - 20, 34, -2.2, -0.4, '#c8d4e0', 2, a * 0.5); if (t > 1) D.arcPx(ctx, v, bs.x, bs.y - 20, 34, -0.4, 2.2, '#ffffff', 3, a); } });
    },
  },

  // 174 타락 천사 — 꺼진 후광 원반, 추락(빛과 어둠의 기둥)
  174: {
    range: 70,
    attack(u, B) {
      const h = head(u);
      u.act([[0, { rot: -0.2, oy: 1 }, 300, 14], [0.25, { rot: 0.2, lean: 0.15 }, 800, 20, () => { sfx('throw'); u.shoot({ speed: 150, h: 6, oy: h.y < u.y ? u.body.s.frameHeight - 2 : 12, draw: (ctx, v, p) => D.sprite(ctx, v, P5.halo(), p.x, p.y, { rot: p.age * 20 }), onHit: () => { B.damage(u, u.atk * 0.7, { elem: 'holy', power: 0.2 }); B.damage(u, u.atk * 0.55, { elem: 'dark', power: 0.1, noFx: true }); } }); }], [0.4, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = BS(B), hx = u.x; u.mem.hold = true; u.invuln = 2;
      u.act([[0, { sy: 1.3, sx: 0.8, oy: 4 }, 200, 10], [0.25, { sy: 0.8, sx: 1.1, oy: -3 }, 900, 20]]);
      B.effect({ dur: 1.9, update(e) {
        if (u.dead) { e.t = e.dur; u.mem.hold = false; return; }
        if (e.t > 0.25 && e.t < 0.7) u.body.ch.oy.set(ease.inQuad((e.t - 0.25) / 0.45) * 180);
        if (e.t >= 0.7 && e.t < 1.2) { u.x = bs.x; u.body.lastX = u.x; u.body.ch.oy.set(180 * (1 - ease.inQuad((e.t - 0.7) / 0.5))); u.body.ch.rot.set(Math.PI); }
        if (e.t >= 1.2 && !e.hit) { e.hit = true; u.body.ch.oy.set(0); u.body.ch.rot.set(0); sfx('thunder'); sfx('boom'); B.shake(5.5); B.freeze(0.14); B.flashScreen('#ffffff', 0.08, 0.7);
          B.damage(u, u.atk * 4.5, { elem: 'holy', power: 1.5, skill: true, heavy: true, stagger: 45 }); B.damage(u, u.atk * 3.5, { elem: 'dark', power: 0.4, skill: true, noFx: true });
          B.fx.ring(bs.x, bs.y, 30, '#fff6d8', 0.4, 3); B.fx.ring(bs.x, bs.y, 22, '#4a2470', 0.5, 2); B.fx.debris(bs.x, bs.y, 14, { ramp: RAMP.stone }); }
        if (e.t > 1.85) { u.x = hx; u.body.lastX = hx; u.mem.hold = false; u.act([[0, {}, 140, 10]]); }
      }, draw(ctx, v, t) { if (t < 0.6) return; const k = t < 1.2 ? (t - 0.6) / 0.6 : 1 - (t - 1.2) / 0.7, w = t < 1.2 ? 3 + k * 6 : 14 * k; D.rect(ctx, v, bs.x - w / 2 - w * 0.3, 0, w * 0.6, bs.y, '#fff6d8', 0.55 * k); D.rect(ctx, v, bs.x + w * 0.0, 0, w * 0.6, bs.y, '#2a1438', 0.6 * k); } });
    },
  },

  // 175 악마 — 불타는 손톱, 계약(아군 체력을 받아 지옥불)
  175: {
    attack(u, B) {
      u.act([[0, { rot: -0.4, lean: -0.15, sy: 1.08 }, 150, 12], [0.26, { rot: 0.4, lean: 0.3, ox: 5, sx: 1.15 }, 1000, 30, () => { u.hit(0.75, { elem: 'fire', power: 0.4 }); for (let i = 0; i < 3; i++) B.fx.arc(C(u).x - 2, C(u).y - 3 + i * 3, 6, -0.9, 0.5, '#ff8a2a', 0.14, 1); B.status('burn', { n: 1, t: 3 }); }], [0.36, { rot: -0.2, ox: 2 }, 800, 24], [0.46, { rot: 0.45, lean: 0.3, ox: 5 }, 1000, 30, () => { u.hit(0.75, { elem: 'fire', power: 0.4 }); }], [0.6, {}, 120, 10]]);
    },
    skill(u, B) {
      const bs = BS(B), d = B.units.filter((a) => !a.dead && a !== u && !a.mem.ghost).sort((a, b) => b.hp - a.hp)[0];
      const paid = d ? Math.min(d.hp - 1, d.maxHp * 0.35) : 0;
      if (d) { d.hp -= paid; d.body.flash(); B.fx.number(d.x, d.y - 20, `계약 -${Math.round(paid)}`, { color: '#ff3a2a' }); }
      u.act([[0, { sy: 1.25, sx: 0.85, oy: 3, rot: -0.2 }, 200, 10], [1, { sy: 0.85, sx: 1.2, lean: 0.4 }, 1000, 26], [1.3, {}, 140, 10]]);
      sfx('groan'); B.flashScreen('#4a0808', 0.25, 0.4);
      if (d) B.effect({ dur: 0.9, draw(ctx, v, t) { const k = t / 0.9; for (let i = 0; i < 5; i++) { const q = clamp(k * 1.4 - i * 0.08), x = lerp(d.x, u.x, q), y = lerp(d.y - 8, u.y - 10, q) - Math.sin(q * Math.PI) * 10; D.disc(ctx, v, x, y, 1.2, '#ff3a2a', 1 - q * 0.3); } } });
      B.after(1, () => { sfx('fire'); sfx('boom'); B.shake(4); B.freeze(0.08);
        B.damage(u, u.atk * 2 + paid * 1.6, { elem: 'fire', power: 1.4, skill: true, heavy: true, stagger: 35 }); B.status('burn', { n: 4, t: 6 });
        B.effect({ dur: 1.2, draw(ctx, v, t) { const a = 1 - t / 1.2; for (let i = 0; i < 9; i++) { const x = bs.x - 20 + i * 5, h = (16 + Math.abs(Math.sin(i * 1.9 + t * 12)) * 26) * Math.min(1, t * 5) * a; D.rect(ctx, v, x, bs.y - h, 4, h, i % 2 ? '#c2361a' : '#ff8a2a', a); D.rect(ctx, v, x + 1, bs.y - h * 0.6, 2, h * 0.6, '#ffd25a', a); } D.glow(ctx, v, bs.x, bs.y - 14, 28, '#ff5a2a', 0.4 * a); } });
      });
    },
  },

  // 176 토끼탈 — 깡총 박치기, 부활절 달걀(무작위 보상)
  176: {
    attack(u, B) {
      u.act([[0, { oy: 0, sy: 0.8, sx: 1.15 }, 300, 12], [0.12, { oy: 10, sy: 1.15, sx: 0.9, ox: 3 }, 800, 18], [0.3, { oy: 0, sy: 0.85, ox: 5, lean: 0.25 }, 900, 22, () => { u.hit(1, { power: 0.3 }); }], [0.44, {}, 140, 10]]);
    },
    skill(u, B) {
      const x = u.x + R.range(-10, 14), y = clamp(u.y + R.range(-10, 10), 116, 166), col = R.pick(['#ff8ab0', '#8fdcff', '#ffe14a', '#90d450']);
      u.act([[0, { sy: 0.8, rot: 0.3 }, 300, 12], [0.4, {}, 140, 10]]);
      sfx('ui'); B.fx.number(x, y - 12, '?', { color: col });
      B.effect({ dur: 2.2, layer: 'back', update(e) { if (e.t > 2 && !e.done) { e.done = true; const r = R.int(0, 2); sfx('coin'); B.fx.sparks(x, y - 3, 10, { ramp: RAMP.pink });
        if (r === 0) { B.mana = Math.min(B.manaMax, B.mana + 1.5); B.fx.number(x, y - 16, '마나 +1.5', { color: '#a0ffe8' }); }
        else if (r === 1) { for (const a of B.allies(x, y, 70)) { a.heal(a.maxHp * 0.25); healFx(B, a, '#ff8ab0'); } B.fx.number(x, y - 16, '회복!', { color: '#7ee07a' }); }
        else { const bs = BS(B); B.lob({ x, y: y - 4, tx: bs.x, ty: bs.y - 14, t: 0.5, h: 30, draw: (ctx, v, p) => D.sprite(ctx, v, P5.egg(), p.x, p.y, { rot: p.age * 10 }), onLand: () => { sfx('boom'); B.shake(2.5); B.damage(u, u.atk * 3.2, { power: 1, skill: true, heavy: true, stagger: 20 }); B.fx.puff(bs.x, bs.y - 14, 6, { color: '#ff8ab0', hi: '#ffe14a', speed: 20 }); } }); B.fx.number(x, y - 16, '폭탄!', { color: '#ff5a5a' }); }
      } }, draw(ctx, v, t) { if (t > 2) return; const w = t > 1.6 ? Math.sin(t * 40) * 0.3 : 0; D.sprite(ctx, v, P5.egg(), x, y - 3, { rot: w }); D.rect(ctx, v, x - 3, y - 1, 6, 1, '#3aa04a'); } });
    },
  },

  // 177 순록 — 뿔 들이받기, 빨간 코(전장을 밝혀 명중·치명타)
  177: {
    attack(u, B) {
      u.act([[0, { ox: -3, lean: -0.15, rot: 0.2 }, 200, 12], [0.3, { ox: 6, lean: 0.35, rot: -0.15, sx: 1.12 }, 900, 26, () => { u.hit(1, { elem: 'holy', power: 0.4 }); }], [0.45, {}, 140, 10]]);
    },
    skill(u, B) {
      const dur = 8; sfx('reveal'); delete B.boss.st.blind;
      for (const a of B.units) if (!a.dead) a.buff({ id: 'rudolph', t: dur, crit: 1.2, atk: 1.1 });
      u.act([[0, { sy: 1.1, rot: -0.15 }, 300, 12], [0.5, {}, 140, 10]]);
      B.effect({ dur, draw(ctx, v, t) { if (u.dead) return; const h = head(u), a = (1 - clamp((t - dur + 0.5) / 0.5)), p = 0.7 + Math.sin(t * 5) * 0.3; D.glow(ctx, v, h.x + 4, h.y + 4, 20 * p, '#ff3a3a', 0.3 * a); D.disc(ctx, v, h.x + 4, h.y + 4, 1.3, '#ff3a3a', a); D.rect(ctx, v, 0, 0, 320, 180, '#ffd0c0', 0.04 * a); } });
    },
  },

  // 178 엘프 일꾼 — 방울 흔들기, 선물 포장(아군 하나 무적)
  178: {
    range: 40,
    attack(u, B) {
      u.act([[0, { rot: -0.2 }, 500, 16], [0.08, { rot: 0.2 }, 500, 16], [0.16, { rot: -0.2 }, 500, 16, () => { sfx('coin', 0.5); soundRings(B, u.x + 5, u.y - 8, '#ffe14a', 2); B.damage(u, u.atk * 1, { power: 0.15 }); }], [0.28, {}, 140, 10]]);
    },
    skill(u, B) {
      const t = lowest(B, 1)[0]; if (!t) return;
      const dur = 3; t.invuln = dur; t.cancelAct(); t.mem.hold = true; sfx('ui');
      u.act([[0, { rot: 0.3, lean: 0.15 }, 300, 12], [0.5, {}, 140, 10]]);
      B.effect({ dur, update(e) { if (e.t >= dur - 0.05 && !e.done) { e.done = true; t.mem.hold = false; t.heal(t.maxHp * 0.2); B.fx.sparks(t.x, t.y - 6, 10, { ramp: RAMP.pink }); sfx('coin'); } },
        draw(ctx, v, tt) { if (t.dead) return; const k = Math.min(1, tt / 0.2), y = t.y; D.rect(ctx, v, t.x - 6, y - 12 * k, 12, 12 * k, '#e8402a'); D.rect(ctx, v, t.x - 1, y - 12 * k, 2, 12 * k, '#3aa04a'); D.rect(ctx, v, t.x - 6, y - 7 * k, 12, 2, '#3aa04a'); if (k >= 1) { D.disc(ctx, v, t.x - 2, y - 13, 1.6, '#3aa04a'); D.disc(ctx, v, t.x + 2, y - 13, 1.6, '#3aa04a'); } } });
    },
  },

  // 179 파티광 — 파티 피리, 폭죽
  179: {
    range: 50,
    attack(u, B) {
      const h = head(u);
      u.act([[0, { sy: 1.1, rot: -0.1 }, 200, 12], [0.15, { sy: 0.92, rot: 0.1, lean: 0.1 }, 700, 20, () => { sfx('ui'); B.effect({ dur: 0.3, draw(ctx, v, t) { const k = Math.sin(Math.min(1, t / 0.3) * Math.PI); for (let i = 0; i < 8; i++) D.rect(ctx, v, h.x + 4 + i * 1.5 * k, h.y + 5 + (i % 2), 1.5, 1, i % 2 ? '#ff5a8a' : '#ffe14a'); } }); B.damage(u, u.atk * 1, { power: 0.15, stagger: 3 }); }], [0.35, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = BS(B);
      u.act([[0, { rot: -0.2, sy: 1.06 }, 200, 12], [0.3, { rot: 0.1, sy: 0.95 }, 500, 14], [0.6, {}, 140, 10]]);
      for (let i = 0; i < 5; i++) B.after(0.2 + i * 0.18, () => { sfx('shoot'); const tx = bs.x + R.range(-24, 24), ty = R.range(30, 70), ramp = R.pick(SPARK);
        B.lob({ x: u.x + 3, y: u.y - 8, tx, ty, t: 0.5, h: 0, trail: { c: '#ffe14a', w: 0.6, a: 0.5, len: 6 }, draw: (ctx, v, p) => D.sprite(ctx, v, P5.firework(), p.x, p.y, {}), onLand: () => { sfx('boom', 0.5); B.fx.sparks(tx, ty, 22, { ramp, min: 30, max: 90, g: 40 }); B.fx.light(tx, ty, 22, ramp[2] || '#fff', 0.8); B.damage(u, u.atk * 0.8, { elem: 'fire', power: 0.3, skill: true, noFx: true }); for (let j = 0; j < 6; j++) B.fx.debris(tx + R.range(-6, 6), ty, 1, { ramp: RAMP.pink, max: 30 }); } }); });
    },
  },

  // 180 물놀이 좀비 — 튜브 박치기, 물놀이(보스 젖음 + 아군 회복)
  180: {
    mod: { hp: 1.1 },
    attack(u, B) {
      u.act([[0, { sx: 1.15, sy: 0.88, ox: -2 }, 300, 10], [0.25, { sx: 0.88, sy: 1.12, ox: 6, lean: 0.2 }, 600, 12, () => { u.hit(1, { elem: 'water', power: 0.35 }); sfx('goo', 0.5); }], [0.4, {}, 100, 8]]);
    },
    skill(u, B) {
      u.act([[0, { rot: -0.4, sy: 1.1 }, 200, 12], [0.3, { rot: 0.4, lean: 0.25 }, 700, 20], [0.55, {}, 140, 10]]);
      B.after(0.3, () => { sfx('splash'); const bs = BS(B); B.status('wet', { t: 7, v: 1 }); B.damage(u, u.atk * 1.5, { elem: 'water', power: 0.4, skill: true });
        B.fx.sparks(bs.frontX, bs.y - 14, 18, { ramp: RAMP.water, min: 30, max: 100 });
        for (const a of B.allies(u.x, u.y, 80)) { a.heal(a.maxHp * 0.15); B.fx.sparks(a.x, a.y - 12, 4, { ramp: RAMP.water, min: 10, max: 30 }); } });
    },
  },

  // 181 잠옷 좀비 — 베개 던지기, 자장가(보스 공격 속도 감소)
  181: {
    range: 60,
    attack(u, B) {
      u.act([[0, { rot: -0.4, sy: 1.06 }, 200, 12], [0.26, { rot: 0.35, lean: 0.2 }, 600, 20, () => { sfx('throw'); u.shoot({ speed: 100, h: 14, oy: 10, draw: (ctx, v, p) => D.sprite(ctx, v, P5.pillow(), p.x, p.y, { rot: p.age * 6 }), onHit: () => { B.damage(u, u.atk * 1, { power: 0.2 }); B.fx.puff(C(u).x, C(u).y, 3, { color: '#e8e0f4', hi: '#ffffff', speed: 10, size: 1.2 }); } }); }], [0.4, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = BS(B), dur = 6; u.mem.hold = true;
      const k = []; for (let i = 0; i < 4; i++) k.push([i * 0.5, { rot: 0.15, ox: -1 }, 200, 10], [i * 0.5 + 0.25, { rot: -0.15, ox: 1 }, 200, 10]);
      k.push([2, {}, 140, 10, () => { u.mem.hold = false; }]); u.act(k);
      sfx('heal'); B.status('slow', { v: 0.45, t: dur }); B.status('weak', { v: 0.15, t: dur });
      B.effect({ dur, draw(ctx, v, t) { const a = 1 - clamp((t - dur + 0.5) / 0.5); for (let i = 0; i < 3; i++) { const q = (t * 0.6 + i / 3) % 1; D.text(ctx, v, 'z', bs.x + 8 + q * 10, bs.y - bs.top - 6 - q * 16, '#c8c0f4', { a: (1 - q) * a }); } if (t < 2) for (let i = 0; i < 2; i++) D.text(ctx, v, '♪', u.x + 6 + Math.sin(t * 3 + i * 2) * 5, u.y - 14 - ((t * 8 + i * 6) % 14), '#c8c0f4', { a: 0.8 }); } });
    },
  },

  // 182 우비 아이 — 웅덩이 첨벙, 비 오는 날(작은 비구름)
  182: {
    range: 30,
    attack(u, B) {
      u.act([[0, { oy: 5, sy: 0.9 }, 400, 14], [0.18, { oy: 0, sy: 1.15, sx: 0.9 }, 900, 14, () => { sfx('splash', 0.5); B.fx.sparks(u.x + 6, u.y, 6, { ramp: RAMP.water, dir: -0.5, spread: 0.8, min: 30, max: 70 }); B.damage(u, u.atk * 1, { elem: 'water', power: 0.15 }); }], [0.3, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = BS(B), dur = 6;
      u.act([[0, { rot: -0.15, sy: 1.08 }, 200, 12], [0.5, {}, 140, 10]]);
      sfx('splash'); B.status('wet', { t: dur + 2, v: 1 });
      B.effect({ dur, update(e, dt) { e.k = (e.k || 0) + dt; if (e.k > 0.6) { e.k = 0; B.damage(u, u.atk * 0.35, { elem: 'water', power: 0.05, skill: true, noFx: true }); } },
        draw(ctx, v, t) { const a = Math.min(1, t / 0.4) * (1 - clamp((t - dur + 0.4) / 0.4)), cy = bs.y - bs.top - 20; D.sprite(ctx, v, P5.cloud(), bs.x, cy, { sx: 3, sy: 3, a }); for (let i = 0; i < 6; i++) { const q = (t * 2.2 + i / 6) % 1, x = bs.x - 8 + i * 3; D.line(ctx, v, x, cy + 6 + q * (bs.top + 12), x - 1, cy + 9 + q * (bs.top + 12), '#8fc8ff', 0.6, a * 0.8); } } });
    },
  },

  // 183 졸업생 — 졸업장 휘두르기, 학사모 비
  183: {
    range: 60,
    attack(u, B) {
      u.act([[0, { rot: -0.35 }, 200, 12], [0.22, { rot: 0.35, lean: 0.15, ox: 3 }, 800, 24, () => { B.damage(u, u.atk * 1, { power: 0.25 }); B.fx.flashStar(C(u).x, C(u).y, 2); sfx('hit', 0.4); }], [0.36, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = BS(B);
      u.act([[0, { sy: 0.85, oy: -1 }, 200, 12], [0.3, { sy: 1.2, oy: 4, rot: -0.2 }, 600, 12, () => sfx('throw')], [0.6, {}, 140, 10]]);
      B.effect({ dur: 0.6, draw(ctx, v, t) { if (t < 0.3) return; const k = (t - 0.3) / 0.3; D.sprite(ctx, v, P5.cap(), u.x, u.y - 16 - k * 60, { rot: k * 10 }); } });
      for (let i = 0; i < 12; i++) B.after(0.8 + i * 0.08, () => { const tx = bs.x + R.range(-18, 18), ty = bs.y - R.range(0, 30); B.lob({ x: tx - 6, y: -10, tx, ty, t: 0.35, h: 0, draw: (ctx, v, p) => D.sprite(ctx, v, P5.cap(), p.x, p.y, { rot: Math.sin(p.age * 12) * 0.5 }), onLand: () => { B.damage(u, u.atk * 0.45, { power: 0.15, skill: true, x: tx, y: ty, noFx: i % 2 === 1 }); if (i === 11) B.fx.number(bs.x, bs.y - 50, '졸업 축하!', { color: '#ffe14a' }); } }); });
    },
  },

  // 184 이불 유령 — 이불 덮치기, 사라지기(이불만 남고 회피)
  184: {
    attack(u, B) {
      u.act([[0, { sy: 1.15, sx: 0.85, oy: 4 }, 300, 12], [0.25, { sy: 0.8, sx: 1.3, ox: 6, lean: 0.3 }, 700, 18, () => { u.hit(1, { elem: 'dark', power: 0.3 }); B.status('blind', { v: 0.06, t: 2 }); }], [0.42, {}, 140, 10]]);
    },
    skill(u, B) {
      const dur = 3.5, x = u.x, y = u.y; u.invuln = dur; u.body.alpha = 0.15; u.taunt = 0; sfx('reveal');
      B.fx.number(u.x, u.y - 22, '우우~?', { color: '#e8e8f4' });
      B.effect({ dur, update(e) { if (e.t > dur - 0.05 && !e.done) { e.done = true; u.body.alpha = 1; u.act([[0, { sy: 0.8, sx: 1.25 }, 300, 10], [0.2, {}, 140, 10]]); B.damage(u, u.atk * 2.2, { elem: 'dark', power: 0.8, skill: true, stagger: 15 }); B.status('fear', { v: 0.3, t: 2 }); B.fx.number(u.x, u.y - 22, '왁!', { color: '#ffffff', big: true }); sfx('roar', 0.5); } },
        draw(ctx, v, t) { const a = 1 - clamp((t - dur + 0.3) / 0.3); D.sprite(ctx, v, P5.sheet(), x, y - 3, { sx: 2, sy: 1.4 - Math.min(0.6, t * 2), a }); } });
    },
  },

  // 185 망자의 날 — 해골 분장 눈빛, 망자의 날(쓰러진 아군 영혼이 잠시 돌아옴)
  185: {
    range: 64,
    attack(u, B) {
      const h = head(u);
      u.act([[0, { rot: -0.05, sy: 1.04 }, 300, 14], [0.3, { rot: 0.05, lean: 0.1 }, 600, 18, () => { const c = C(u); B.effect({ dur: 0.2, draw(ctx, v, t) { const a = 1 - t / 0.2; D.line(ctx, v, h.x + 2, h.y + 3, c.x, c.y, '#ff8a3a', 0.6, a); D.line(ctx, v, h.x + 4, h.y + 3, c.x, c.y + 1, '#ff8a3a', 0.6, a); } }); B.damage(u, u.atk * 1, { elem: 'dark', power: 0.2 }); B.status('fear', { v: 0.1, t: 1.5 }); }], [0.45, {}, 140, 10]]);
    },
    skill(u, B) {
      const cards = B.fallen.slice(-4), dur = 8;
      u.act([[0, { sy: 1.15, rot: -0.15, oy: 2 }, 200, 10], [0.8, {}, 140, 10]]);
      sfx('candle'); B.fx.number(u.x, u.y - 28, '망자의 날', { color: '#ff8a3a', big: true });
      for (let i = 0; i < 10; i++) B.fx.sparks(R.range(40, 200), R.range(110, 166), 1, { ramp: RAMP.fire, min: 5, max: 15, up: 20 });
      if (!cards.length) { for (const a of B.allies(u.x, u.y, 80)) a.buff({ id: 'muertos', t: dur, atk: 1.2 }); return; }
      cards.forEach((card, i) => B.after(0.3 + i * 0.2, () => { if (B.units.filter((a) => !a.dead).length >= 12) return; const g = ghost(B, card, u.x + 8 + (i % 2) * 8, u.y + (i - 1.5) * 8, dur); B.fx.puff(g.x, g.y - 6, 5, { color: '#2a1838', hi: '#ffae3a' }); B.effect({ dur, draw(ctx, v) { if (!g.dead) { D.disc(ctx, v, g.x - 2, g.y - 14, 0.8, '#ff8a3a'); D.glow(ctx, v, g.x, g.y - 8, 7, '#ffae3a', 0.2); } } }); }));
    },
  },

  // 186 비대한 팔 — 거대 팔 강타, 팔 폭주
  186: {
    attack(u, B) {
      u.act([[0, { rot: -0.6, sy: 1.12, ox: -2, lean: -0.2 }, 90, 10], [0.45, { rot: 0.6, sy: 0.82, sx: 1.25, ox: 5, lean: 0.35 }, 900, 28, () => { u.hit(1.35, { power: 0.8, heavy: true }); B.shake(1.2); B.fx.debris(C(u).x, u.y, 3, { ramp: RAMP.blood }); }], [0.62, {}, 120, 9]]);
    },
    skill(u, B) {
      const n = 7, k = []; u.mem.hold = true;
      for (let i = 0; i < n; i++) { const t0 = 0.4 + i * (0.36 - i * 0.025); k.push([t0, { rot: -0.6, sy: 1.15, sx: 1 + i * 0.05 }, 600, 14], [t0 + 0.12, { rot: 0.6, sy: 0.8, sx: 1.25 + i * 0.05, lean: 0.4, ox: 5 }, 1100, 28, () => { sfx('heavy', 0.6); B.shake(1 + i * 0.3); B.damage(u, u.atk * (0.6 + i * 0.1), { power: 0.4 + i * 0.05, skill: true, stagger: 4 }); B.fx.flashStar(C(u).x, C(u).y, 2 + i * 0.4); }]); }
      k.push([0, { sx: 1.2, sy: 1.1 }, 200, 6]); k.sort((a, b) => a[0] - b[0]);
      k.push([2.6, { sx: 1.6, sy: 0.7 }, 900, 12, () => { sfx('goo'); B.fx.debris(u.x + 4, u.y - 8, 10, { ramp: RAMP.blood }); u.hp = Math.max(1, u.hp - u.maxHp * 0.1); B.damage(u, u.atk * 2, { power: 1, skill: true, heavy: true, stagger: 20 }); }], [2.9, {}, 120, 9, () => { u.mem.hold = false; }]);
      u.act(k);
    },
  },

  // 187 기생충 숙주 — 촉수 찌르기, 기생(보스 피해 일부가 아군 회복으로)
  187: {
    attack(u, B) {
      const h = head(u);
      u.act([[0, { sy: 1.1, rot: -0.1 }, 300, 12], [0.22, { sy: 0.95, lean: 0.2 }, 900, 24, () => { const c = C(u); B.effect({ dur: 0.25, draw(ctx, v, t) { const k = Math.sin(Math.min(1, t / 0.25) * Math.PI), x = lerp(h.x, c.x, k), y = lerp(h.y, c.y, k) - Math.sin(k * 3) * 3; D.line(ctx, v, h.x, h.y, x, y, '#c87ad0', 1.2); D.disc(ctx, v, x, y, 1.2, '#f0b0f8'); } }); B.damage(u, u.atk * 1, { elem: 'poison', power: 0.25 }); B.status('poison', { n: 1, t: 4 }); }], [0.42, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = BS(B), dur = 8, h = head(u);
      u.act([[0, { sy: 1.2, sx: 0.85, oy: 2 }, 200, 10], [0.5, { sy: 0.9, lean: 0.25 }, 700, 18], [0.8, {}, 140, 10]]);
      sfx('goo');
      B.lob({ x: h.x, y: h.y, tx: bs.x, ty: bs.y - bs.top * 0.6, t: 0.5, h: 20, draw: (ctx, v, p) => { D.disc(ctx, v, p.x, p.y, 1.8, '#c87ad0'); D.line(ctx, v, p.x, p.y, p.x - 3, p.y + Math.sin(p.age * 30) * 2, '#c87ad0', 0.8); }, onLand: () => {
        B.fx.number(bs.x, bs.y - 50, '기생', { color: '#c87ad0', big: true }); B.status('poison', { n: 2, t: dur });
        let last = B.stats.damage;
        B.effect({ dur, update(e, dt) { e.k = (e.k || 0) + dt; if (e.k < 0.5) return; e.k = 0; const got = B.stats.damage - last; last = B.stats.damage; const heal = got * 0.08; const al = B.units.filter((a) => !a.dead); if (!al.length || heal < 1) return; for (const a of al) a.heal(heal / al.length, true); B.effect({ dur: 0.5, draw(ctx, v, t) { const k = t / 0.5; for (const a of al.slice(0, 4)) D.disc(ctx, v, lerp(bs.x, a.x, k), lerp(bs.y - 20, a.y - 8, k) - Math.sin(k * Math.PI) * 8, 0.9, '#f0b0f8', 1 - k * 0.5); } }); },
          draw(ctx, v, t) { const a = 1 - clamp((t - dur + 0.4) / 0.4), y = bs.y - bs.top * 0.6; for (let i = 0; i < 3; i++) { const an = t * 3 + i * 2.1; D.line(ctx, v, bs.x, y, bs.x + Math.cos(an) * 5, y + Math.sin(an) * 4, '#c87ad0', 0.8, a * 0.8); } D.disc(ctx, v, bs.x, y, 1.5, '#c87ad0', a); } });
      } });
    },
  },

  // 188 살덩이 — 굴러 덮치기, 흡수(쓰러진 아군을 흡수해 비대해짐)
  188: {
    mod: { hp: 1.2 },
    attack(u, B) {
      u.act([[0, { rot: -0.6, sx: 1.15, sy: 0.85 }, 200, 10], [0.3, { rot: 1.4, ox: 6, sx: 1.2, sy: 0.85 }, 500, 12, () => { u.hit(1.1, { power: 0.5 }); sfx('goo'); }], [0.5, { rot: 0 }, 200, 10], [0.6, {}, 120, 9]]);
    },
    skill(u, B) {
      const n = Math.min(4, B.fallen.length); const take = B.fallen.splice(-n, n);
      u.act([[0, { sx: 1.3, sy: 0.75 }, 200, 8], [0.4, { sx: 0.85, sy: 1.25 }, 400, 8], [0.8, { sx: 1.15, sy: 0.92 }, 300, 10], [1.1, {}, 140, 10]]);
      sfx('goo'); sfx('groan', 0.5);
      for (let i = 0; i < Math.max(1, n); i++) B.after(i * 0.12, () => B.fx.puff(u.x + R.range(-6, 6), u.y - 6, 3, { color: '#7a2a2a', hi: '#c86a5a', speed: 10 }));
      const gain = u.maxHp * (0.15 + 0.15 * n); u.maxHp += gain; u.heal(gain + u.maxHp * 0.1);
      u.buff({ id: 'absorb', t: 999, atk: 1 + 0.1 * n }); u.taunt = 4;
      u.body.ch.sx.set(1 + 0.05 * n); B.fx.number(u.x, u.y - 26, n ? `흡수 ×${n}` : '흡수', { color: '#c86a5a', big: true });
      if (!take.length) B.damage(u, u.atk * 1.5, { power: 0.5, skill: true });
    },
  },

  // 189 심연의 사제 — 촉수 휘두르기, 심연의 노래
  189: {
    range: 52,
    attack(u, B) {
      const h = head(u);
      u.act([[0, { rot: -0.2, sy: 1.06 }, 200, 12], [0.25, { rot: 0.15, lean: 0.15 }, 700, 22, () => { const c = C(u); B.effect({ dur: 0.3, draw(ctx, v, t) { const k = Math.sin(Math.min(1, t / 0.3) * Math.PI); for (let i = 0; i < 3; i++) { const pts = []; for (let j = 0; j <= 6; j++) { const q = (j / 6) * k; pts.push([lerp(h.x + 2, c.x, q), lerp(h.y + 5, c.y + (i - 1) * 3, q) + Math.sin(q * 8 + i) * 2]); } D.poly(ctx, v, pts, '#3a6a7a', 0.9); } } }); B.damage(u, u.atk * 1.1, { elem: 'dark', power: 0.3 }); }], [0.45, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = BS(B), dur = 7; u.mem.hold = true;
      u.act([[0, { sy: 1.2, sx: 0.88, oy: 3, rot: -0.1 }, 200, 10], [dur * 0.5, { sy: 1.15 }, 200, 10], [dur * 0.5 + 0.2, {}, 140, 10, () => { u.mem.hold = false; }]]);
      sfx('groan');
      B.effect({ dur, layer: 'back', update(e, dt) { e.k = (e.k || 0) + dt; if (e.k > 0.4) { e.k = 0; B.damage(u, u.atk * 0.55, { elem: 'dark', power: 0.15, skill: true, noFx: true }); B.status('weak', { v: 0.12, t: 1 }); } },
        draw(ctx, v, t) { const a = Math.min(1, t / 0.6) * (1 - clamp((t - dur + 0.6) / 0.6)), r = Math.min(1, t / 0.8) * 46; D.ellipse(ctx, v, bs.x, bs.y, r, r * 0.3, '#0a1a28', 0.6 * a); D.ellipse(ctx, v, bs.x, bs.y, r, r * 0.3, '#3a6a7a', 0.6 * a, 1); for (let i = 0; i < 6; i++) { const an = i * TAU / 6 + t * 0.4, bx = bs.x + Math.cos(an) * r * 0.8, by = bs.y + Math.sin(an) * r * 0.24, hh = 8 + Math.sin(t * 3 + i) * 4; const pts = []; for (let j = 0; j <= 5; j++) pts.push([bx + Math.sin(j * 0.9 + t * 4 + i) * 2, by - (j / 5) * hh]); D.poly(ctx, v, pts, '#3a6a7a', 1.4, a); } if (t < dur * 0.5) for (let i = 0; i < 2; i++) D.text(ctx, v, '♪', u.x + 5 + Math.sin(t * 2 + i * 3) * 6, u.y - 16 - ((t * 7 + i * 7) % 14), '#6ac8d8', { a: 0.7 }); } });
    },
  },

  // 190 배 입 — 배 입으로 덥석, 포식(살점 뜯어 회복)
  190: {
    attack(u, B) {
      u.act([[0, { sx: 1.2, sy: 0.9, ox: -2 }, 300, 12], [0.3, { sx: 0.85, sy: 1.1, ox: 6, lean: 0.25 }, 900, 22, () => { u.hit(1.15, { elem: 'dark', power: 0.4 }); u.heal(u.atk * 0.2, true); sfx('goo', 0.5); }], [0.45, {}, 140, 10]]);
      B.effect({ dur: 0.45, draw(ctx, v, t) { const o = t < 0.3 ? t / 0.3 : 1 - (t - 0.3) / 0.15; D.ellipse(ctx, v, u.x + 3, u.y - 6, 2.5, 1 + o * 2, '#1a0808'); for (let i = 0; i < 3; i++) D.rect(ctx, v, u.x + 1.5 + i * 1.2, u.y - 6 - o * 2, 0.8, 1, '#f4ecd8'); } });
    },
    skill(u, B) {
      const bs = BS(B);
      u.act([[0, { sx: 1.35, sy: 0.78, lean: -0.2, ox: -2 }, 150, 10], [0.6, { sx: 0.8, sy: 1.25, ox: 9, lean: 0.45 }, 1000, 22], [0.75, { sx: 1.1, ox: 4 }, 600, 18], [0.95, { sx: 0.85, ox: 9 }, 1000, 22], [1.3, {}, 140, 10]]);
      [0.6, 0.95].forEach((t0, i) => B.after(t0, () => { sfx('goo'); sfx('heavy', 0.5); B.shake(2); const d = B.damage(u, u.atk * 1.9, { elem: 'dark', power: 0.8, skill: true, heavy: i === 1, stagger: 15 }) || u.atk * 1.9; u.heal(d * 0.5); B.fx.debris(bs.frontX, u.y - 8, 6, { ramp: RAMP.blood }); B.fx.number(u.x, u.y - 24, '냠', { color: '#c86a5a' }); }));
    },
  },

  // 191 그림자 인간 — 긴 팔 할퀴기, 그림자 늘이기(사방에서 붙잡기)
  191: {
    range: 50,
    attack(u, B) {
      u.act([[0, { lean: -0.15, rot: -0.2 }, 300, 14], [0.25, { lean: 0.3, rot: 0.2 }, 900, 26, () => { const c = C(u); B.effect({ dur: 0.25, draw(ctx, v, t) { const k = Math.sin(Math.min(1, t / 0.25) * Math.PI); D.line(ctx, v, u.x + 3, u.y - 8, lerp(u.x + 3, c.x, k), lerp(u.y - 8, c.y, k), '#100818', 1.6); for (let i = 0; i < 3; i++) D.line(ctx, v, lerp(u.x + 3, c.x, k), lerp(u.y - 8, c.y, k), lerp(u.x + 3, c.x, k) + 2, lerp(u.y - 8, c.y, k) - 2 + i * 2, '#100818', 0.6); } }); B.damage(u, u.atk * 1.1, { elem: 'dark', power: 0.3 }); B.status('bleed', { n: 1, t: 3 }); }], [0.42, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = BS(B), dur = 3.5; u.mem.hold = true;
      u.act([[0, { sy: 1.3, sx: 0.8, oy: 3 }, 200, 10], [dur, { sy: 1.2 }, 200, 10], [dur + 0.2, {}, 140, 10, () => { u.mem.hold = false; }]]);
      sfx('groan'); B.after(0.4, () => { bs.stun(dur - 0.4, false); B.fx.number(bs.x, bs.y - 50, '붙잡혔다', { color: '#8a6aa8' }); });
      const anchors = [[bs.x - 40, 30], [bs.x + 30, 20], [bs.x - 20, 180], [bs.x + 40, 176], [u.x + 3, u.y - 10]];
      B.effect({ dur, update(e, dt) { e.k = (e.k || 0) + dt; if (e.k > 0.35 && e.t > 0.4) { e.k = 0; B.damage(u, u.atk * 0.55, { elem: 'dark', power: 0.2, skill: true, noFx: true }); bs.ch.ox.kick(R.range(-4, 4)); } },
        draw(ctx, v, t) { const a = 1 - clamp((t - dur + 0.3) / 0.3), k = ease.outQuad ? ease.outQuad(Math.min(1, t / 0.4)) : Math.min(1, t / 0.4); for (let i = 0; i < anchors.length; i++) { const [ax, ay] = anchors[i], tx = bs.x + (i % 2 ? 6 : -6), ty = bs.y - bs.top * (0.3 + (i % 3) * 0.2); const pts = []; for (let j = 0; j <= 8; j++) { const q = (j / 8) * k; pts.push([lerp(ax, tx, q) + Math.sin(q * 6 + t * 5 + i) * 2, lerp(ay, ty, q)]); } D.poly(ctx, v, pts, '#100818', 2, a); D.poly(ctx, v, pts, '#3a2450', 0.6, a); } } });
    },
  },

  // 192 제3의 눈 — 이마 광선, 각성(거대 광선)
  192: {
    range: 84,
    attack(u, B) {
      const h = head(u);
      u.act([[0, { rot: -0.05, sy: 1.04 }, 300, 14], [0.3, { rot: 0.05, ox: -1 }, 700, 18, () => { const c = C(u); sfx('zap', 0.6); B.effect({ dur: 0.18, draw(ctx, v, t) { const a = 1 - t / 0.18; D.line(ctx, v, h.x + 1, h.y + 1, c.x, c.y, '#fff6c0', 1.2, a); D.line(ctx, v, h.x + 1, h.y + 1, c.x, c.y, '#ffffff', 0.5, a); D.glow(ctx, v, h.x + 1, h.y + 1, 4, '#fff6c0', a); } }); B.damage(u, u.atk * 1.15, { elem: 'holy', power: 0.3 }); }], [0.45, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = BS(B), dur = 2.4; u.mem.hold = true;
      u.act([[0, { sy: 1.15, rot: -0.15, oy: 2 }, 120, 10], [0.9, { sy: 0.95, rot: 0.08, ox: -3, lean: -0.15 }, 400, 16], [0.9 + dur, { sy: 1 }, 200, 10], [1.1 + dur, {}, 140, 10, () => { u.mem.hold = false; }]]);
      sfx('bigreveal'); B.slowT = Math.max(B.slowT || 0, 0.3);
      B.effect({ dur: 0.9 + dur, update(e, dt) { if (e.t < 0.9) return; if (!e.on) { e.on = true; sfx('thunder'); B.shake(3); B.flashScreen('#fff6c0', 0.08, 0.5); } e.k = (e.k || 0) + dt; if (e.k > 0.15) { e.k = 0; B.damage(u, u.atk * 0.85, { elem: 'holy', power: 0.25, skill: true, noFx: true, stagger: 2 }); B.fx.sparks(bs.frontX, u.y - 14 + R.range(-6, 6), 3, { ramp: RAMP.holy, min: 40, max: 120 }); } if (Math.random() < 0.3) B.shake(0.8); },
        draw(ctx, v, t) { const h = head(u); if (t < 0.9) { const k = t / 0.9; D.ellipse(ctx, v, h.x + 1, h.y + 1, 1 + k * 1.5, k * 2, '#fff6c0'); D.glow(ctx, v, h.x + 1, h.y + 1, 4 + k * 10, '#fff6c0', 0.3 + k * 0.4); return; } const k = Math.min(1, (t - 0.9) / 0.15) * (1 - clamp((t - 0.9 - dur + 0.3) / 0.3)), w = 6 * k + Math.sin(t * 40) * 0.8; D.rect(ctx, v, h.x + 1, h.y + 1 - w / 2, 330, w, '#ffd25a', 0.6 * k); D.rect(ctx, v, h.x + 1, h.y + 1 - w / 4, 330, w / 2, '#fffbe0', 0.9 * k); D.glow(ctx, v, h.x + 1, h.y + 1, 12, '#fff6c0', 0.6 * k); } });
    },
  },

  // 193 뼈 가시 — 뼈 가시 박치기, 뼈 가시 지옥(줄지어 솟음)
  193: {
    mod: { hp: 1.15 },
    onHurt(u, d, o) { if (R.chance(0.2)) { u.B.damage(u, d * 0.5, { power: 0.05, noNumber: true, noFx: true }); u.B.fx.sparks(u.x + 4, u.y - 8, 2, { ramp: RAMP.bone }); } return d; },
    attack(u, B) {
      u.act([[0, { ox: -3, lean: -0.3, sy: 0.9 }, 200, 12], [0.32, { ox: 7, lean: 0.45, sx: 1.2, sy: 0.88 }, 900, 26, () => { u.hit(1.15, { power: 0.55 }); B.status('bleed', { n: 1, t: 3 }); B.fx.sparks(C(u).x, C(u).y, 4, { ramp: RAMP.bone }); }], [0.48, {}, 130, 10]]);
    },
    skill(u, B) {
      const bs = BS(B), x0 = u.x + 8, n = 9;
      u.act([[0, { sy: 1.2, sx: 0.85, oy: 3, lean: -0.2 }, 160, 10], [0.4, { sy: 0.8, sx: 1.2, lean: 0.3 }, 900, 24], [0.6, {}, 140, 10]]);
      for (let i = 0; i < n; i++) B.after(0.4 + i * 0.06, () => {
        const x = lerp(x0, bs.x + 6, i / (n - 1)), y = bs.y + R.range(-3, 3), big = i >= n - 3; sfx('dig', 0.5);
        if (big) { B.damage(u, u.atk * 1.3, { power: 0.8, skill: true, heavy: i === n - 1, stagger: 12, x, y: y - 14 }); B.status('bleed', { n: 1, t: 5 }); B.shake(1.5); }
        B.effect({ dur: 1.2, layer: 'back', draw(ctx, v, t) { const k = t < 0.1 ? t / 0.1 : 1 - clamp((t - 0.9) / 0.3), h = (big ? 22 : 10) * k; D.poly(ctx, v, [[x - 3, y], [x, y - h], [x + 3, y]], '#e8e0cc', 1.4); D.line(ctx, v, x, y, x, y - h, '#b9a99a', 0.6); } });
      });
    },
  },

  // 194 외팔이 — 외팔 휘두르기, 마지막 한 팔(체력 낮을수록 강함)
  194: {
    atkScale: (u) => 1 + (1 - hp01(u)) * 0.5,
    attack(u, B) {
      u.act([[0, { rot: -0.55, lean: -0.2 }, 120, 11], [0.32, { rot: 0.5, lean: 0.3, ox: 4, sx: 1.12 }, 900, 26, () => { u.hit(1, { power: 0.4 }); }], [0.45, {}, 130, 10]]);
    },
    skill(u, B) {
      const low = 1 - hp01(u);
      u.act([[0, { rot: -1.2, lean: -0.35, sy: 1.15, oy: 2 }, 80, 9], [0.6 - low * 0.2, { rot: -1.25 }, 300, 10], [0.65 - low * 0.2, { rot: 0.8, lean: 0.5, ox: 7, sx: 1.3, sy: 0.82 }, 1100, 30, () => {
        sfx('heavy'); B.shake(2 + low * 3); B.freeze(0.05 + low * 0.08); slashArc(B, u, 12, -2.2, 0.9, low > 0.5 ? '#ff5a5a' : '#e6f0f4', 2.4 + low * 2, 0.2);
        B.damage(u, u.atk * (2 + low * 4), { power: 0.8 + low, skill: true, heavy: true, crit: low > 0.6, stagger: 15 + low * 30 });
      }], [0.9, {}, 120, 9]]);
    },
  },

  // 195 도자기 가면 — 가면 박치기, 가면 깨짐(공포)
  195: {
    attack(u, B) {
      u.act([[0, { ox: -3, lean: -0.3, rot: 0.2 }, 200, 12], [0.3, { ox: 6, lean: 0.4, rot: -0.2, sx: 1.1 }, 900, 26, () => { u.hit(1.05, { power: 0.4 }); sfx('metal', 0.5); B.fx.sparks(C(u).x, C(u).y, 3, { ramp: RAMP.bone }); }], [0.45, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = BS(B), h = head(u);
      if (u.mem.broken) { B.damage(u, u.atk * 2.5, { elem: 'dark', power: 0.8, skill: true }); B.status('fear', { v: 0.3, t: 3 }); u.act([[0, { sy: 1.15, lean: 0.3 }, 300, 12], [0.4, {}, 140, 10]]); return; }
      u.mem.broken = true; u.buff({ id: 'unmasked', t: 999, atk: 1.25 });
      u.act([[0, { rot: -0.3, sy: 0.9 }, 200, 10], [0.6, { rot: 0.4, sy: 1.2, lean: 0.3 }, 600, 10], [1.2, {}, 140, 10]]);
      B.effect({ dur: 0.6, draw(ctx, v, t) { D.sprite(ctx, v, P5.mask(), h.x + 1, h.y + 2, { rot: Math.sin(t * 40) * 0.1 * t }); } });
      B.after(0.6, () => { sfx('metal'); sfx('roar'); B.shake(3); B.flashScreen('#1a0010', 0.12, 0.5); bs.stun(1.6, false); B.status('fear', { v: 0.4, t: 5 }); B.status('vuln', { v: 0.15, t: 5 });
        B.fx.number(bs.x, bs.y - 50, '공포', { color: '#c8283a', big: true });
        for (let i = 0; i < 6; i++) { const vx = R.range(-40, 40), vy = R.range(-60, -20); B.effect({ dur: 0.8, draw(ctx, v, t) { const x = h.x + vx * t, y = h.y + vy * t + 90 * t * t; D.rect(ctx, v, x, y, 2, 1.5, '#f4ecd8', 1 - t / 0.8); } }); }
        B.effect({ dur: 1.2, draw(ctx, v, t) { const a = 1 - t / 1.2; D.disc(ctx, v, h.x, h.y + 3, 1, '#ff2a3a', a); D.disc(ctx, v, h.x + 3, h.y + 3, 1, '#ff2a3a', a); D.glow(ctx, v, h.x + 1.5, h.y + 3, 8, '#ff2a3a', 0.4 * a); } }); });
    },
  },

  // 196 사이보그 — 기계 팔 캐논, 오버클럭(레이저 쓸기 + 미사일)
  196: {
    range: 86,
    attack(u, B) {
      u.act([[0, { rot: 0.02, sx: 0.95 }, 300, 16], [0.3, { rot: -0.15, ox: -3, sx: 1.08 }, 900, 20, () => { sfx('zap'); u.shoot({ speed: 200, oy: 9, trail: { c: '#8fdcff', w: 1.2, a: 0.6, len: 8 }, draw: (ctx, v, p) => { D.disc(ctx, v, p.x, p.y, 1.6, '#e8faff'); D.glow(ctx, v, p.x, p.y, 5, '#8fdcff', 0.6); }, onHit: () => { B.damage(u, u.atk * 1.2, { elem: 'shock', power: 0.4 }); B.fx.sparks(C(u).x, C(u).y, 5, { ramp: RAMP.volt }); } }); }], [0.48, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = BS(B); u.mem.hold = true;
      u.act([[0, { sy: 1.1, sx: 0.9, rot: -0.1 }, 200, 10], [0.6, { rot: -0.2, ox: -2 }, 300, 14], [2.2, { rot: 0.15 }, 300, 14], [2.4, { rot: -0.1, sy: 1.05 }, 300, 14], [3.6, {}, 140, 10, () => { u.mem.hold = false; }]]);
      sfx('warn'); B.fx.number(u.x, u.y - 28, 'OVERCLOCK', { color: '#8fdcff', big: true });
      B.effect({ dur: 2.2, update(e, dt) { if (e.t < 0.6) return; if (!e.on) { e.on = true; sfx('thunder'); } e.k = (e.k || 0) + dt; if (e.k > 0.12) { e.k = 0; B.damage(u, u.atk * 0.6, { elem: 'shock', power: 0.2, skill: true, noFx: true }); } },
        draw(ctx, v, t) { const h = { x: u.x + 5, y: u.y - 9 }; if (t < 0.6) { D.glow(ctx, v, h.x, h.y, 3 + t * 12, '#8fdcff', 0.5); return; } const k = (t - 0.6) / 1.6, ty = bs.y - bs.top * (0.1 + 0.8 * (0.5 + Math.sin(k * Math.PI * 2) * 0.5)); D.line(ctx, v, h.x, h.y, bs.frontX + 2, ty, '#8fdcff', 2.4, 0.6); D.line(ctx, v, h.x, h.y, bs.frontX + 2, ty, '#ffffff', 0.8); D.glow(ctx, v, bs.frontX + 2, ty, 8, '#8fdcff', 0.6); if (Math.random() < 0.5) B.fx.sparks(bs.frontX + 2, ty, 2, { ramp: RAMP.volt }); } });
      for (let i = 0; i < 8; i++) B.after(2.4 + i * 0.12, () => { sfx('shoot', 0.5); const tx = bs.x + R.range(-14, 14), ty = bs.y - R.range(4, 30); B.lob({ x: u.x + 2, y: u.y - 12, tx, ty, t: 0.5, h: 34, trail: { c: '#c4bcaa', w: 0.8, a: 0.5, len: 8 }, draw: (ctx, v, p) => D.sprite(ctx, v, P5.missile(), p.x, p.y, { rot: Math.atan2(p.vy || 0, p.vx || 1) }), onLand: () => { sfx('boom', 0.5); B.shake(1.2); B.damage(u, u.atk * 0.8, { elem: 'fire', power: 0.4, skill: true, x: tx, y: ty }); B.fx.puff(tx, ty, 3, { color: '#423a48', hi: '#ffae3a', speed: 14 }); } }); });
    },
  },

  // 197 쥐잡이 — 쥐 던지기, 쥐들의 왕(쥐 떼)
  197: {
    range: 60,
    attack(u, B) {
      u.act([[0, { rot: -0.4 }, 200, 12], [0.24, { rot: 0.35, lean: 0.2 }, 600, 20, () => { sfx('throw'); u.shoot({ speed: 110, h: 14, oy: 10, draw: (ctx, v, p) => D.sprite(ctx, v, P5.rat(), p.x, p.y, { rot: p.age * 12 }), onHit: () => { B.damage(u, u.atk * 0.9, { elem: 'poison', power: 0.2 }); B.status('poison', { n: 1, t: 4 }); } }); }], [0.38, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = BS(B), rats = B.units.filter((a) => !a.dead && /쥐/.test(a.name) && a.no !== 197), n = 14 + rats.length * 6, dur = 3;
      u.act([[0, { sy: 1.1, rot: -0.1 }, 200, 12], [0.3, { rot: 0.1, sy: 0.95 }, 500, 14], [0.5, {}, 140, 10]]);
      sfx('groan', 0.4); u.say(rats.length ? `쥐들아! (+${rats.length})` : '쥐들아!', '#c4bcaa');
      for (const r of rats) r.skillT = Math.max(r.skillT, r.skillCd * 0.6);
      const pack = []; for (let i = 0; i < n; i++) pack.push({ y: R.range(116, 166), d: R.range(0, 0.8), s: R.range(0.8, 1.2) });
      B.effect({ dur: dur + 0.8, update(e, dt) { e.k = (e.k || 0) + dt; if (e.t > 0.8 && e.k > 0.2) { e.k = 0; B.damage(u, u.atk * 0.12 * n / 4, { elem: 'poison', power: 0.1, skill: true, noFx: true }); B.status('poison', { n: 1, t: 4 }); } },
        draw(ctx, v, t) { for (const p of pack) { const k = clamp((t - p.d) / 0.8 * p.s); if (k <= 0) continue; const x = k < 1 ? lerp(-10, bs.x - bs.hw + 4, k) : bs.x + Math.sin(t * 8 + p.y) * bs.hw * 0.8, y = k < 1 ? p.y : bs.y - ((t * 30 + p.y) % (bs.top * 0.8)); D.sprite(ctx, v, P5.rat(), x, y + (Math.floor(t * 16 + p.y) % 2), { a: 1 - clamp((t - dur) / 0.8) }); } } });
    },
  },

  // 198 검은 고양이 — 할퀴기, 아홉 목숨(쓰러질 때 다시 일어남)
  198: {
    mod: { spd: 1.3 },
    onFatal(u, B) {
      u.mem.lives = u.mem.lives ?? 1; if (u.mem.lives <= 0) return false;
      u.mem.lives--; u.hp = u.maxHp * 0.5; u.invuln = 1.2; sfx('reveal');
      u.body.act([[0, { sy: 0.4, sx: 1.3, rot: -0.5 }, 300, 12], [0.6, { sy: 1.2, oy: 6 }, 600, 14], [0.9, {}, 140, 10]]);
      B.fx.number(u.x, u.y - 24, '야옹!', { color: '#ffe14a', big: true }); B.fx.puff(u.x, u.y - 4, 6, { color: '#1a1a22', hi: '#4a4258' });
      return true;
    },
    attack(u, B) {
      const k = []; for (let i = 0; i < 3; i++) k.push([i * 0.1, { ox: 4, lean: 0.3, rot: i % 2 ? 0.3 : -0.3 }, 1300, 34, () => { u.hit(0.38, { power: 0.1 }); for (let j = 0; j < 3; j++) B.fx.arc(C(u).x - 1, C(u).y - 3 + j * 2, 4, -0.8, 0.4, '#e6f0f4', 0.08, 0.6); }], [i * 0.1 + 0.05, { ox: 1 }, 900, 30]);
      k.push([0.38, {}, 140, 10]); u.act(k);
    },
    skill(u, B) {
      u.mem.lives = (u.mem.lives ?? 1) + 1; sfx('ui');
      u.act([[0, { sy: 0.7, sx: 1.2, oy: -1 }, 300, 10], [0.25, { oy: 14, sy: 1.15, rot: 1 }, 600, 14], [0.45, { oy: 0, rot: TAU }, 600, 14, () => { B.damage(u, u.atk * 2, { power: 0.6, skill: true, crit: true }); B.fx.arc(C(u).x, C(u).y, 7, -1.5, 1.5, '#e6f0f4', 0.14, 1.2); }], [0.6, { rot: 0 }, 140, 10]]);
      B.fx.number(u.x, u.y - 24, `목숨 ${u.mem.lives}`, { color: '#ffe14a' });
    },
  },

  // 199 동면곰 — 곰 발바닥, 동면에서 깨어나다(일어서서 연타 + 포효 버프)
  199: {
    mod: { hp: 1.2 },
    attack(u, B) {
      u.act([[0, { rot: -0.5, sy: 1.15, oy: 1, ox: -2 }, 100, 10], [0.42, { rot: 0.5, sy: 0.82, sx: 1.25, lean: 0.35, ox: 5 }, 900, 26, () => { u.hit(1.8, { power: 0.9, heavy: true }); B.shake(1.5); for (let i = 0; i < 3; i++) B.fx.arc(C(u).x - 2, C(u).y - 3 + i * 3, 7, -1, 0.7, '#e6f0f4', 0.14, 1); }], [0.6, {}, 120, 9]]);
    },
    skill(u, B) {
      const bs = BS(B); u.mem.hold = true;
      const k = [[0, { sy: 0.7, sx: 1.25, oy: -1 }, 200, 10], [0.4, { sy: 1.45, sx: 0.85, oy: 4, rot: -0.15 }, 300, 8, () => { sfx('roar'); B.shake(4); B.flashScreen('#3a2010', 0.12, 0.3); soundRings(B, head(u).x, head(u).y, '#e8d4a8', 3); for (const a of B.units) if (!a.dead) { a.buff({ id: 'bearroar', t: 8, atk: 1.25, dr: 0.85 }); a.body.kick('oy', 10); } }]];
      for (let i = 0; i < 5; i++) { const t0 = 1.1 + i * 0.32; k.push([t0, { rot: i % 2 ? 0.5 : -0.5, sy: 1.3, ox: 3 }, 700, 16], [t0 + 0.14, { rot: i % 2 ? -0.5 : 0.5, sy: 1.2, ox: 8, lean: 0.4 }, 1100, 28, () => { sfx('heavy', 0.7); B.shake(2 + i * 0.4); B.freeze(0.04); B.damage(u, u.atk * (1.4 + (i === 4 ? 2 : 0)), { power: 0.6, skill: true, heavy: i === 4, stagger: i === 4 ? 30 : 6 }); for (let j = 0; j < 3; j++) B.fx.arc(bs.frontX, bs.y - 18 - j * 3, 8, i % 2 ? 2.2 : -1, i % 2 ? 4 : 0.8, '#e6f0f4', 0.14, 1.2); }]); }
      k.push([3, { sy: 0.85, sx: 1.15 }, 300, 10], [3.3, {}, 140, 10, () => { u.mem.hold = false; }]);
      u.act(k);
    },
  },

  // 200 독사 — 독니, 똬리 조르기(감는 동안 독 누적)
  200: {
    mod: { crit: 0.15 },
    attack(u, B) {
      u.act([[0, { ox: -3, lean: -0.3, sy: 0.85, sx: 1.2 }, 300, 12], [0.3, { ox: 8, lean: 0.5, sx: 1.3, sy: 0.85 }, 1400, 36, () => { u.hit(0.9, { elem: 'poison', power: 0.3 }); B.status('poison', { n: 1, t: 5 }); B.fx.sparks(C(u).x, C(u).y, 3, { ramp: RAMP.poison }); }], [0.45, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = BS(B), dur = 3.5, hx = u.x, hy = u.y; u.mem.hold = true; u.body.alpha = 0;
      bs.stun(dur, false); sfx('goo'); B.fx.number(bs.x, bs.y - 50, '똬리', { color: '#7ae020', big: true });
      B.effect({ dur, update(e, dt) { if (u.dead) { e.t = dur; return; } e.k = (e.k || 0) + dt; if (e.k > 0.4) { e.k = 0; B.status('poison', { n: 1, t: 6 }); B.damage(u, u.atk * 0.4, { elem: 'poison', power: 0.1, skill: true, noFx: true }); bs.ch.sx && bs.ch.sx.kick(-2); } if (e.t >= dur - 0.05 && !e.done) { e.done = true; u.body.alpha = 1; u.x = hx; u.y = hy; u.body.lastX = hx; u.mem.hold = false; B.damage(u, u.atk * 1.2, { elem: 'poison', power: 0.8, skill: true, stagger: 20 }); sfx('heavy', 0.6); } },
        draw(ctx, v, t) { const k = Math.min(1, t / 0.4), tight = 1 + Math.sin(t * 8) * 0.06, a = 1 - clamp((t - dur + 0.2) / 0.2); for (let i = 0; i < 4; i++) { const y = bs.y - 4 - i * (bs.top * 0.2) * k, rx = (bs.hw + 2 - i) * tight; D.ellipse(ctx, v, bs.x, y, rx, 3, '#3a6a1a', a, 2.4); D.ellipse(ctx, v, bs.x, y, rx, 3, '#7ae020', a * 0.7, 0.8); } const hy2 = bs.y - 4 - 4 * (bs.top * 0.2) * k; D.disc(ctx, v, bs.x - bs.hw + 2, hy2, 2.2, '#3a6a1a', a); D.disc(ctx, v, bs.x - bs.hw + 1, hy2 - 0.5, 0.6, '#ffe14a', a); if (Math.floor(t * 4) % 2) D.line(ctx, v, bs.x - bs.hw, hy2 + 1, bs.x - bs.hw - 3, hy2 + 2, '#ff3a3a', 0.6, a); } });
    },
  },
};

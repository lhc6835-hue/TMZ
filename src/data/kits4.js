// 좀비 121~160: 직업(121~150)과 역사·판타지(151~160).
import { R, clamp, lerp, TAU, ease } from '../core/math.js';
import { RAMP } from '../core/color.js';
import { sfx } from '../core/audio.js';
import * as D from '../core/draw.js';
import { Unit } from '../game/unit.js';
import { KITS } from './kits.js'; // 순환 참조지만 실행 중에만 읽는다
import { PM, hp01, head, slashArc, lowest, soundRings, healFx } from './kitlib.js';

const px = (rows, pal) => () => D.pixmap(rows, pal);
const P4 = {
  board: px(['.rrrrr.', 'o.....o'], { r: '#c8283a', o: '#2a2a32' }),
  surf: px(['.wwwwwwb', 'wbbbbbbw'], { w: '#ffffff', b: '#4aa0e8' }),
  tube: px(['.rwr.', 'w...w', 'r...r', '.wrw.'], { r: '#e8402a', w: '#ffffff' }),
  plane: px(['..b..', 'bbbbb', '.wbw.', '..b..'], { b: '#8a5a34', w: '#c4bcaa' }),
  bomb: px(['.d.', 'ddd', '.d.'], { d: '#2a2a32' }),
  cup: px(['ww', 'bw'], { w: '#f4ecd8', b: '#c8283a' }),
  shears: px(['m.m', '.m.', 'r.r'], { m: '#b4c0cc', r: '#c8283a' }),
  honey: px(['.b.', 'yyy', 'yYy', 'yyy'], { b: '#8a5a34', y: '#e0a020', Y: '#ffe48a' }),
  plank: px(['bbbbbb', 'BbBbBb'], { b: '#8a5a34', B: '#6a4428' }),
  parcel: px(['bbbbb', 'bytbb', 'bbbbb'], { b: '#b08a54', y: '#f4ecd8', t: '#7a5a3a' }),
  anchor: px(['.m.', 'mmm', '.m.', 'm.m', '.m.'], { m: '#7a8898' }),
  trap: px(['m.m.m.m', 'mmmmmmm'], { m: '#7a8898' }),
  pick: px(['mmm.', '..mb', '...b', '...b'], { m: '#b4c0cc', b: '#8a5a34' }),
  mic: px(['d', 'd', 'g'], { d: '#2a2a32', g: '#a2a2a8' }),
  heart: px(['p.p', 'ppp', '.p.'], { p: '#ff5a8a' }),
  balloon: px(['.r.', 'rrr', 'rwr', '.r.', '.w.'], { r: '#e8402a', w: '#ffffff' }),
  icecream: px(['.p.', 'ppp', '.y.', '.y.'], { p: '#ff8ab0', y: '#e0b060' }),
  dumbbell: px(['d.....d', 'ddmmmdd', 'd.....d'], { d: '#2a2a32', m: '#a2a2a8' }),
  arrow: px(['b....', '.bbbw', 'b....'], { b: '#8a5a34', w: '#e6f0f4' }),
  potion: px(['.w.', 'yyy', 'yYy'], { w: '#e8f4ff', y: '#e0c050', Y: '#fffbe0' }),
  tree: px(['..gg..', '.gGgg.', 'gGggGg', '.gggg.', '..bb..', '..bb..'], { g: '#346a22', G: '#90d450', b: '#6a4428' }),
  skull: px(['.ww.', 'wbbw', 'wwww', '.w.w'], { w: '#e8e0cc', b: '#1a1018' }),
};
const C = (u) => u.cp();
const BS = (B) => B.boss;
// 쓰러진 아군 되살리기(바이올린 진혼곡, 공주의 키스, 흑마법사 사령술 공용 부품)
function revive(B, card, x, y, hpk, tag) {
  if (!card || B.units.filter((a) => !a.dead).length >= 12) return null;
  const p = B.clampSummon(x, y), z = new Unit(B, card.no, p.x, p.y, card, KITS[card.no] || {});
  z.hp = z.maxHp * hpk; B.units.push(z);
  const b = z.body; b.ch.sy.set(0.2); b.ch.sx.set(1.35); b.pose({}, 160, 9); b.kick('sy', 8);
  B.fx.debris(p.x, p.y, 8, { ramp: RAMP.earth }); if (tag) B.fx.number(p.x, p.y - 20, tag, { color: '#fff2b0' });
  return z;
}

export const K4 = {
  // 121 스케이터 — 보드 후려치기, 킥플립
  121: {
    attack(u, B) {
      u.act([[0, { rot: -0.4, lean: -0.1 }, 200, 12], [0.2, { rot: 0.45, lean: 0.25, ox: 4 }, 850, 24, () => { u.hit(1, { power: 0.35 }); sfx('slash'); }], [0.32, {}, 140, 10]]);
      B.effect({ dur: 0.32, draw(ctx, v, t) { const a = lerp(-2, 0.7, ease.inQuad(clamp(t / 0.2))); D.sprite(ctx, v, P4.board(), u.x + 3 + Math.cos(a) * 6, u.y - 7 + Math.sin(a) * 6, { rot: a + 1.57 }); } });
    },
    skill(u, B) {
      const bs = BS(B), home = u.x; u.mem.hold = true;
      u.act([[0, { lean: 0.3, sy: 0.9 }, 300, 12]]);
      B.effect({ dur: 1.4, update(e, dt) {
        if (u.dead) { e.t = e.dur; u.mem.hold = false; return; }
        if (e.t < 0.5) { u.x = lerp(home, bs.frontX - 6, ease.inQuad(e.t / 0.5)); u.body.lastX = u.x; }
        else if (e.t < 0.85) { const k = (e.t - 0.5) / 0.35; u.body.ch.oy.set(Math.sin(k * Math.PI) * 22); u.body.ch.rot.set(k * TAU); }
        else if (!e.hit) { e.hit = true; u.body.ch.oy.set(0); u.body.ch.rot.set(0); sfx('heavy'); B.shake(2.5); B.damage(u, u.atk * 2.8, { power: 1.1, skill: true, heavy: true, stagger: 25 }); B.fx.ring(bs.frontX, u.y, 14, '#fff2c8'); }
        else { u.x = lerp(u.x, home, dt * 4); u.body.lastX = u.x; }
        if (e.t > 1.38) u.mem.hold = false;
      }, draw(ctx, v, t) { if (t < 0.85) D.sprite(ctx, v, P4.board(), u.x, u.y - (t > 0.5 ? Math.sin(((t - 0.5) / 0.35) * Math.PI) * 22 : 0), { rot: t > 0.5 ? ((t - 0.5) / 0.35) * TAU * 1.5 : 0 }); } });
    },
  },

  // 122 서퍼 — 서핑보드 치기, 파도 타기
  122: {
    attack(u, B) {
      u.act([[0, { rot: -0.3, ox: -2, sy: 1.04 }, 180, 12], [0.25, { rot: 0.3, ox: 5, lean: 0.25, sx: 1.12 }, 800, 24, () => { u.hit(1, { elem: 'water', power: 0.4 }); B.fx.sparks(C(u).x, C(u).y, 5, { ramp: RAMP.water }); }], [0.38, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = BS(B), y = u.y;
      u.act([[0, { sy: 0.85, lean: 0.2 }, 300, 12], [1.2, { sy: 0.85, lean: 0.3, oy: 10 }, 120, 8], [1.4, {}, 140, 10]]);
      sfx('splash');
      B.effect({ dur: 1.5, update(e) { if (e.t > 1.15 && !e.hit) { e.hit = true; sfx('splash'); sfx('heavy'); B.shake(3); B.damage(u, u.atk * 3, { elem: 'water', power: 1.2, skill: true, heavy: true, stagger: 25 }); B.status('wet', { t: 6, v: 1 }); B.fx.sparks(bs.frontX, y - 10, 24, { ramp: RAMP.water, min: 40, max: 140 }); } },
        draw(ctx, v, t) { if (t > 1.25) return; const k = ease.inQuad(clamp(t / 1.15)), x = lerp(u.x - 20, bs.frontX, k), h = 10 + Math.sin(k * Math.PI) * 14; for (let i = 0; i < 14; i++) { const q = i / 13; D.rect(ctx, v, x - 28 + q * 30, y - h * Math.sin(q * Math.PI * 0.9), 2.5, h * Math.sin(q * Math.PI * 0.9) + 1, q > 0.8 ? '#e6f8ff' : '#2a66b8', 0.85); } D.sprite(ctx, v, P4.surf(), x - 2, y - h - 2, { rot: -0.2 }); } });
    },
  },

  // 123 구조대원 — 호루라기(보스 움찔), 구명 튜브(빈사 아군 구조)
  123: {
    range: 50,
    attack(u, B) {
      const h = head(u);
      u.act([[0, { sy: 1.08, rot: -0.1 }, 200, 10], [0.25, { sy: 0.95, rot: 0.05 }, 500, 14, () => { sfx('ui'); soundRings(B, h.x + 4, h.y + 4, '#ffffff', 2); B.damage(u, u.atk * 0.9, { power: 0.15, stagger: 3 }); B.boss.ch.ox.kick(4); }], [0.45, {}, 140, 10]]);
    },
    skill(u, B) {
      const t = lowest(B, 1, u)[0]; if (!t) return;
      u.act([[0, { rot: -0.4, lean: -0.15 }, 150, 12], [0.3, { rot: 0.3, lean: 0.2 }, 600, 20], [0.5, {}, 120, 10]]);
      sfx('throw');
      B.lob({ x: u.x + 4, y: u.y - 8, tx: t.x, ty: t.y - 6, t: 0.45, h: 16, draw: (ctx, v, p) => D.sprite(ctx, v, P4.tube(), p.x, p.y, { rot: p.age * 8 }), onLand: () => {
        if (t.dead) return; t.heal(t.maxHp * 0.25); t.shield += t.maxHp * 0.15; t.mem.shieldColor = '#e8402a';
        t.mem.guard = (a) => { a.hp = a.maxHp * 0.2; B.fx.number(a.x, a.y - 22, '구조!', { color: '#e8402a', big: true }); return true; };
        B.effect({ dur: 6, draw(ctx, v) { if (!t.dead) D.sprite(ctx, v, P4.tube(), t.x, t.y - 4, { a: 0.8 }); } });
      } });
    },
  },

  // 124 조종사 — 고글 조준 권총, 공습 요청(복엽기 폭격)
  124: {
    range: 92,
    mod: { crit: 0.2 },
    attack(u, B) {
      const h = head(u);
      u.act([[0, { rot: 0.02, lean: -0.02 }, 400, 20], [0.35, { rot: -0.1, ox: -1.5 }, 900, 22, () => { sfx('gun'); const c = C(u); B.fx.flashStar(h.x + 6, h.y + 6, 2.5); B.effect({ dur: 0.07, draw(ctx, v) { D.line(ctx, v, h.x + 6, h.y + 6, c.x, c.y, '#fff2c8', 0.8); } }); B.damage(u, u.atk * 1.1, { power: 0.3 }); }], [0.5, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = BS(B);
      u.act([[0, { rot: -0.2, oy: 1, sy: 1.06 }, 200, 12], [0.3, { rot: 0.1 }, 300, 12], [0.6, {}, 120, 10]]);
      sfx('warn'); B.fx.number(u.x, u.y - 26, '공습 요청!', { color: '#c4bcaa' });
      B.effect({ dur: 2.4, update(e) { const x = lerp(-30, 360, e.t / 2.4); e.d = (e.d || 0); if (x > bs.x - 30 && x < bs.x + 20 && e.t - e.d > 0.14) { e.d = e.t; const bx = x; B.lob({ x: bx, y: 40, tx: bx + 6, ty: bs.y - R.range(2, 20), t: 0.45, h: -6, draw: (ctx, v, p) => D.sprite(ctx, v, P4.bomb(), p.x, p.y, {}), onLand: () => { sfx('boom'); B.shake(1.5); B.damage(u, u.atk * 1.1, { power: 0.6, skill: true, x: bx + 6, y: bs.y - 10 }); B.fx.puff(bx + 6, bs.y - 10, 4, { color: '#423a48', hi: '#ffae3a', speed: 16 }); } }); } },
        draw(ctx, v, t) { const x = lerp(-30, 360, t / 2.4), y = 40 + Math.sin(t * 3) * 2; D.sprite(ctx, v, P4.plane(), x, y, { sx: 2, sy: 2 }); D.line(ctx, v, x - 14, y, x - 40, y + 1, '#c4bcaa', 0.5, 0.5); } });
    },
  },

  // 125 승무원 — 카트 밀기, 기내 서비스(모두 조금씩 회복)
  125: {
    attack(u, B) {
      u.act([[0, { ox: -3, lean: 0.1 }, 200, 14], [0.3, { ox: 6, lean: 0.25, sx: 1.1 }, 700, 22, () => { u.hit(0.95, { power: 0.4 }); sfx('metal'); }], [0.45, {}, 140, 10]]);
      B.effect({ dur: 0.45, draw(ctx, v, t) { const x = u.x + 6 + (t > 0.3 ? 3 : 0); D.rect(ctx, v, x - 3, u.y - 6, 7, 5, '#b4c0cc'); D.rect(ctx, v, x - 3, u.y - 4, 7, 1, '#7a8898'); D.disc(ctx, v, x - 2, u.y, 0.8, '#2a2a32'); D.disc(ctx, v, x + 3, u.y, 0.8, '#2a2a32'); } });
    },
    skill(u, B) {
      sfx('heal'); u.say('음료 드릴까요?', '#f4ecd8');
      u.act([[0, { rot: 0.2, lean: 0.15 }, 300, 12], [0.6, { rot: -0.1 }, 300, 12], [0.9, {}, 120, 10]]);
      B.units.filter((a) => !a.dead && a !== u).forEach((a, i) => B.after(i * 0.08, () => { B.lob({ x: u.x, y: u.y - 8, tx: a.x, ty: a.y - 8, t: 0.4, h: 10, draw: (ctx, v, p) => D.sprite(ctx, v, P4.cup(), p.x, p.y, {}), onLand: () => { if (!a.dead) a.buff({ id: 'drink', t: 6, hot: a.maxHp * 0.025 }); } }); }));
      u.buff({ id: 'drink', t: 6, hot: u.maxHp * 0.025 });
    },
  },

  // 126 열차 차장 — 개찰 가위, 유령 열차
  126: {
    range: 28,
    attack(u, B) {
      u.act([[0, { rot: -0.1, ox: 1 }, 300, 14], [0.18, { rot: 0.15, ox: 4, lean: 0.2 }, 1000, 30, () => { B.damage(u, u.atk * 1, { power: 0.25 }); B.fx.flashStar(C(u).x, C(u).y, 2); sfx('ui'); }], [0.3, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = BS(B), y = bs.y - 2;
      u.act([[0, { rot: -0.2, sy: 1.1 }, 200, 10], [0.3, {}, 140, 10]]);
      sfx('warn'); B.fx.number(u.x, u.y - 26, '뿌우우-', { color: '#a0ffe8' });
      B.effect({ dur: 1.6, update(e) { if (e.t > 0.9 && !e.hit) { e.hit = true; sfx('boom'); B.shake(4); B.damage(u, u.atk * 4, { elem: 'dark', power: 1.3, skill: true, heavy: true, stagger: 35 }); } },
        draw(ctx, v, t) { const x = lerp(-60, 400, t / 1.6), a = 0.7; for (let c = 0; c < 3; c++) { const cx = x - c * 34; D.rect(ctx, v, cx - 15, y - 22, 30, 18, '#2a7a8a', a * 0.6); D.rect(ctx, v, cx - 15, y - 22, 30, 2, '#a0ffe8', a); for (let w = 0; w < 3; w++) D.rect(ctx, v, cx - 11 + w * 8, y - 18, 5, 5, '#f0fffa', a * 0.8); D.disc(ctx, v, cx - 8, y - 3, 3, '#1a3a50', a); D.disc(ctx, v, cx + 8, y - 3, 3, '#1a3a50', a); } D.glow(ctx, v, x + 14, y - 14, 14, '#a0ffe8', 0.5); for (let i = 0; i < 4; i++) D.disc(ctx, v, x + 8 - i * 6, y - 26 - i * 3, 2 + i, '#c8f0e8', 0.4 - i * 0.08); } });
    },
  },

  // 127 경비원 — 손전등(암흑 보스 움찔), 수색(다음 공격들 치명타)
  127: {
    range: 64,
    attack(u, B) {
      const h = head(u), dark = (B.region.resist || []).includes('dark') || B.region.weak.includes('holy');
      u.act([[0, { rot: -0.05 }, 300, 14], [0.25, { rot: 0.05, lean: 0.06 }, 500, 18, () => {
        const c = C(u); B.effect({ dur: 0.35, draw(ctx, v, t) { const a = 1 - t / 0.35; D.line(ctx, v, h.x + 5, h.y + 6, c.x, c.y - 4, '#fff6c0', 0.6, a * 0.6); D.line(ctx, v, h.x + 5, h.y + 6, c.x, c.y + 4, '#fff6c0', 0.6, a * 0.6); D.glow(ctx, v, c.x, c.y, 10, '#fff6c0', a * 0.5); } });
        B.damage(u, u.atk * (dark ? 1.3 : 0.95), { elem: 'holy', power: dark ? 0.5 : 0.2 });
      }], [0.42, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = BS(B);
      u.act([[0, { rot: -0.15, sy: 1.06 }, 200, 12], [1.2, {}, 140, 10]]);
      B.critAllT = Math.max(B.critAllT, 2.5); sfx('reveal'); B.fx.number(bs.x, bs.y - 50, '약점 포착', { color: '#fff6c0' });
      B.effect({ dur: 2.5, draw(ctx, v, t) { const h = head(u), x = bs.x + Math.sin(t * 2) * 8, y = bs.y - 20 + Math.cos(t * 3) * 6; D.line(ctx, v, h.x + 5, h.y + 6, x, y, '#fff6c0', 0.5, 0.4); D.ellipse(ctx, v, x, y, 6, 4, '#fff6c0', 0.25); D.ellipse(ctx, v, x, y, 6, 4, '#ffffff', 0.6, 0.6); } });
    },
  },

  // 128 정원사 — 전지가위 싹둑, 가지치기(보스 강화 제거)
  128: {
    attack(u, B) {
      u.act([[0, { lean: -0.05, ox: 1 }, 300, 14], [0.12, { ox: 4, lean: 0.2 }, 900, 26, () => { u.hit(0.55, { elem: 'earth', power: 0.2 }); sfx('slash'); }], [0.2, { ox: 2 }, 500, 20], [0.28, { ox: 4, lean: 0.2 }, 900, 26, () => { u.hit(0.55, { elem: 'earth', power: 0.2 }); }], [0.4, {}, 140, 10]]);
      B.effect({ dur: 0.4, draw(ctx, v, t) { const o = Math.abs(Math.sin(t * 22)) * 0.5; D.sprite(ctx, v, P4.shears(), u.x + 6, u.y - 7, { rot: -o }); } });
    },
    skill(u, B) {
      const bs = BS(B); let cut = [];
      if (bs.shield > 0) { bs.shield = 0; cut.push('보호막'); }
      if (bs.coreT <= 0 && bs.stgMul > 1) { bs.stgMul = 1; }
      if (bs.st.frozenImm) { delete bs.st.frozenImm; cut.push('빙결 면역'); }
      if (bs.phase === 2 && bs.defense > 0.05) { bs.defense = Math.max(0, bs.defense - 0.05); cut.push('갑옷'); }
      u.act([[0, { lean: 0.3, ox: 4 }, 600, 20], [0.15, { ox: 6 }, 900, 26], [0.35, {}, 140, 10]]);
      sfx('slash'); B.fx.arc(bs.x, bs.y - 20, 18, -1, 1, '#90d450', 0.25, 2);
      B.damage(u, u.atk * (1.5 + cut.length * 0.8), { elem: 'earth', power: 0.6, skill: true });
      B.fx.number(bs.x, bs.y - 50, cut.length ? `싹둑: ${cut.join('·')}` : '싹둑', { color: '#90d450' });
    },
  },

  // 129 양봉업자 — 훈연기, 꿀단지(회복, 벌집 좀비가 있으면 벌 떼 지휘)
  129: {
    range: 40,
    attack(u, B) {
      u.act([[0, { rot: -0.1, sy: 1.04 }, 200, 12], [0.25, { rot: 0.15, lean: 0.12 }, 500, 16, () => { const c = C(u); for (let i = 0; i < 4; i++) B.fx.puff(lerp(u.x + 5, c.x, i / 3), lerp(u.y - 8, c.y, i / 3), 1, { color: '#8a8274', hi: '#c4bcaa', rise: 6, size: 2, alpha: 0.5 }); B.damage(u, u.atk * 0.9, { elem: 'poison', power: 0.15 }); B.status('blind', { v: 0.08, t: 2 }); }], [0.4, {}, 140, 10]]);
    },
    skill(u, B) {
      sfx('heal'); u.act([[0, { rot: 0.2 }, 200, 12], [0.5, {}, 120, 10]]);
      for (const a of lowest(B, 3)) B.lob({ x: u.x, y: u.y - 8, tx: a.x, ty: a.y - 8, t: 0.45, h: 12, draw: (ctx, v, p) => D.sprite(ctx, v, P4.honey(), p.x, p.y, {}), onLand: () => { a.heal(a.maxHp * 0.2); healFx(B, a, '#ffe48a'); } });
      const hive = B.units.find((a) => !a.dead && a.no === 106);
      if (hive) { hive.skillT = hive.skillCd; B.fx.number(hive.x, hive.y - 20, '벌 떼, 가라!', { color: '#ffe14a' }); }
    },
  },

  // 130 목수 — 망치질, 판자 포탑 제작
  130: {
    attack(u, B) {
      const k = []; for (let i = 0; i < 2; i++) k.push([i * 0.2, { rot: -0.5, oy: 1 }, 500, 16], [i * 0.2 + 0.1, { rot: 0.4, lean: 0.2, ox: 3 }, 1000, 28, () => { u.hit(0.55, { power: 0.25 }); sfx('metal'); }]);
      k.push([0.45, {}, 140, 10]); u.act(k);
    },
    skill(u, B) {
      const x = u.x + 10, y = u.y;
      u.act([[0, { rot: 0.5, lean: 0.3, oy: -1 }, 400, 14], [0.15, { rot: -0.3 }, 600, 16], [0.3, { rot: 0.5 }, 600, 16, () => sfx('metal')], [0.45, { rot: -0.3 }, 600, 16], [0.6, { rot: 0.5 }, 600, 16, () => sfx('metal')], [0.8, {}, 120, 10]]);
      B.after(0.8, () => {
        B.fx.debris(x, y, 5, { ramp: RAMP.earth });
        B.objects.push({ x, y, hp: u.maxHp * 0.6, max: u.maxHp * 0.6, absorb: false, t: 0, dur: 10, f: 0,
          update(o, dt) { o.f += dt; if (o.f > 0.9) { o.f = 0; sfx('shoot'); B.lob({ x: o.x + 3, y: o.y - 8, tx: B.boss.frontX + 2, ty: B.boss.y - 14, t: 0.35, h: 4, draw: (ctx, v, p) => D.rect(ctx, v, p.x, p.y, 2, 1, '#c8a468'), onLand: () => B.damage(u, u.atk * 0.5, { power: 0.15 }) }); } },
          draw(ctx, v, o) { const a = Math.min(1, (o.dur - o.t) / 0.4); D.sprite(ctx, v, P4.plank(), o.x, o.y - 2, { a }); D.rect(ctx, v, o.x - 1, o.y - 9, 2, 6, '#6a4428', a); D.rect(ctx, v, o.x - 2, o.y - 10, 7, 2, '#8a5a34', a); } });
      });
    },
  },

  // 131 용접공 — 토치로 계속 지지기, 용접 불꽃(화상+방어 녹임)
  131: {
    attack(u, B) {
      u.act([[0, { lean: 0.2, ox: 3 }, 400, 16], [0.6, { lean: 0.22, ox: 3 }, 400, 16], [0.7, {}, 140, 10]]);
      B.effect({ dur: 0.6, update(e, dt) { e.k = (e.k || 0) + dt; if (e.k > 0.15) { e.k = 0; B.damage(u, u.atk * 0.28, { elem: 'fire', power: 0.05, noFx: true }); } }, draw(ctx, v, t) { const c = C(u); D.line(ctx, v, u.x + 4, u.y - 7, c.x, c.y, '#8fdcff', 1, 0.8); D.glow(ctx, v, c.x, c.y, 5 + Math.random() * 2, '#ffffff', 0.7); if (Math.random() < 0.6) B.fx.sparks(c.x, c.y, 1, { ramp: RAMP.volt, min: 30, max: 70 }); } });
    },
    skill(u, B) {
      const c = C(u);
      u.act([[0, { lean: 0.25, ox: 4, sy: 0.95 }, 400, 16], [1.2, {}, 140, 10]]);
      sfx('fire');
      B.effect({ dur: 1.2, update(e, dt) { if (Math.random() < 0.9) B.fx.sparks(c.x, c.y, 2, { ramp: RAMP.fire, min: 40, max: 120 }); e.k = (e.k || 0) + dt; if (e.k > 0.3) { e.k = 0; B.damage(u, u.atk * 0.5, { elem: 'fire', power: 0.15, skill: true }); B.status('burn', { n: 1, t: 4 }); B.status('melt', { v: 0.12, t: 6 }); } }, draw(ctx, v) { D.glow(ctx, v, c.x, c.y, 10, '#ffffff', 0.8); } });
    },
  },

  // 132 전기 기사 — 피복 벗겨진 전선, 고압 연결(연결된 아군 수만큼)
  132: {
    range: 44,
    attack(u, B) {
      u.act([[0, { rot: -0.3 }, 200, 12], [0.2, { rot: 0.3, lean: 0.2 }, 800, 22, () => { const c = C(u); B.effect({ dur: 0.15, draw(ctx, v, t) { D.bolt(ctx, v, u.x + 4, u.y - 7, c.x, c.y, Math.floor(t * 50), '#fff6a0', 0.8, 3); } }); B.damage(u, u.atk * 1, { elem: 'shock', power: 0.25 }); }], [0.34, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = BS(B), us = B.allies(u.x, u.y, 70).slice(0, 5), n = us.length;
      u.act([[0, { sy: 1.15, sx: 0.9 }, 200, 10], [1.5, { sy: 1.1 }, 200, 10], [1.7, {}, 140, 10]]);
      sfx('zap');
      B.effect({ dur: 1.5, update(e, dt) { e.k = (e.k || 0) + dt; if (e.k > 0.25) { e.k = 0; B.damage(u, u.atk * 0.3 * n, { elem: 'shock', power: 0.2, skill: true }); } },
        draw(ctx, v, t) { for (const a of us) if (!a.dead) { const pts = [[a.x, a.y - 4], [lerp(a.x, bs.frontX, 0.5), Math.max(a.y, bs.y) + 2], [bs.frontX, bs.y - 6]]; D.poly(ctx, v, pts, '#2a2a32', 0.8); if (Math.floor(t * 20 + a.id) % 3 === 0) D.bolt(ctx, v, a.x, a.y - 8, bs.frontX, bs.y - 12, Math.floor(t * 30) + a.id, '#fff6a0', 0.6, 3); } } });
      B.fx.number(u.x, u.y - 26, `고압 ×${n}`, { color: '#fff6a0' });
    },
  },

  // 133 택배 기사 — 상자 투척(깨지기 쉬움), 익일 배송
  133: {
    range: 72,
    attack(u, B) {
      u.act([[0, { rot: -0.4, oy: 1, sy: 1.08 }, 150, 12], [0.25, { rot: 0.3, lean: 0.2 }, 600, 20, () => {
        sfx('throw'); u.shoot({ speed: 110, h: 16, oy: 10, draw: (ctx, v, p) => D.sprite(ctx, v, P4.parcel(), p.x, p.y, { rot: p.age * 5 }), onHit: () => { B.damage(u, u.atk * 1.05, { power: 0.3 }); if (R.chance(0.3)) { B.fx.debris(C(u).x, C(u).y, 4, { ramp: RAMP.paper }); B.fx.number(C(u).x, C(u).y - 10, '파손', { color: '#c4bcaa' }); } } });
      }], [0.4, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = BS(B);
      u.act([[0, { rot: -0.1, sy: 1.06 }, 200, 12], [0.4, {}, 140, 10]]);
      B.fx.number(bs.x, bs.y - 50, '배송 예정: 3초', { color: '#c4bcaa' }); sfx('ui');
      B.effect({ dur: 3.3, update(e) { if (e.t >= 3 && !e.hit) { e.hit = true; sfx('boom'); B.shake(4); B.freeze(0.08); B.damage(u, u.atk * 4.5, { power: 1.4, skill: true, heavy: true, stagger: 40 }); B.fx.debris(bs.x, bs.y - 10, 16, { ramp: RAMP.paper, max: 110 }); B.fx.number(bs.x, bs.y - 56, '배송 완료', { color: '#ffe14a', big: true }); } },
        draw(ctx, v, t) { if (t < 2.6) { const k = t / 2.6; D.ellipse(ctx, v, bs.x, bs.y, 6 + k * 10, (6 + k * 10) * 0.3, '#1a0e16', 0.2 + k * 0.3); return; } if (t > 3.05) return; const y = lerp(-30, bs.y - 16, ease.inQuad(clamp((t - 2.6) / 0.4))); D.sprite(ctx, v, P4.parcel(), bs.x, y, { sx: 5, sy: 5 }); } });
    },
  },

  // 134 수병 — 닻 휘두르기, 함포 사격
  134: {
    attack(u, B) {
      u.act([[0, { rot: -0.55, lean: -0.15 }, 120, 11], [0.32, { rot: 0.5, lean: 0.3, ox: 4, sx: 1.15 }, 850, 26, () => { u.hit(1.1, { elem: 'water', power: 0.5 }); sfx('metal'); }], [0.45, {}, 130, 10]]);
      B.effect({ dur: 0.45, draw(ctx, v, t) { const a = lerp(-2.4, 0.6, ease.inQuad(clamp(t / 0.32))); D.line(ctx, v, u.x + 3, u.y - 8, u.x + 3 + Math.cos(a) * 8, u.y - 8 + Math.sin(a) * 8, '#7a8898', 0.4); D.sprite(ctx, v, P4.anchor(), u.x + 3 + Math.cos(a) * 8, u.y - 8 + Math.sin(a) * 8, { rot: a + 1.57 }); } });
    },
    skill(u, B) {
      const bs = BS(B);
      u.act([[0, { rot: -0.2, sy: 1.08 }, 200, 12], [0.3, { rot: 0.1 }, 300, 12], [0.5, {}, 120, 10]]);
      sfx('warn'); u.say('함포 지원!', '#9ad6ff');
      for (let i = 0; i < 4; i++) B.after(0.7 + i * 0.3, () => {
        sfx('boom'); const tx = bs.x + R.range(-14, 14), ty = bs.y - R.range(4, 26);
        B.lob({ x: 340, y: 60, tx, ty, t: 0.4, h: 30, draw: (ctx, v, p) => { D.disc(ctx, v, p.x, p.y, 2, '#2a2a32'); D.glow(ctx, v, p.x, p.y, 4, '#ffae3a', 0.4); }, onLand: () => { B.shake(2.2); B.damage(u, u.atk * 1.3, { elem: 'water', power: 0.7, skill: true, x: tx, y: ty }); B.fx.puff(tx, ty, 6, { color: '#423a48', hi: '#ffae3a', speed: 20 }); B.fx.sparks(tx, bs.y, 8, { ramp: RAMP.water, dir: -Math.PI / 2, spread: 0.8 }); } });
      });
    },
  },

  // 135 사냥꾼 — 엽총(가까울수록 셈), 곰 덫
  135: {
    range: 60,
    attack(u, B) {
      const h = head(u), near = clamp(1.5 - (B.boss.frontX - u.x) / 90, 0.7, 1.5);
      u.act([[0, { rot: 0.03 }, 400, 18], [0.3, { rot: -0.18, ox: -3, lean: -0.1 }, 900, 18, () => {
        sfx('gun'); B.shake(0.8); const c = C(u);
        for (let i = 0; i < 5; i++) { const dy = R.range(-6, 6); B.effect({ dur: 0.08, draw(ctx, v) { D.line(ctx, v, h.x + 6, h.y + 6, c.x, c.y + dy, '#fff2c8', 0.5); } }); }
        B.fx.puff(h.x + 7, h.y + 6, 3, { color: '#7e7484', hi: '#c4b4a8', speed: 10 });
        B.damage(u, u.atk * 1.2 * near, { power: 0.5 * near });
      }], [0.5, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = BS(B), x = bs.frontX + 4, y = bs.y + 1;
      u.act([[0, { rot: 0.5, lean: 0.3, oy: -1 }, 300, 14], [0.4, {}, 140, 10]]);
      B.lob({ x: u.x + 4, y: u.y - 6, tx: x, ty: y, t: 0.5, h: 10, draw: (ctx, v, p) => D.sprite(ctx, v, P4.trap(), p.x, p.y, {}), onLand: () => {
        sfx('metal'); sfx('heavy'); B.shake(2); bs.stun(2.5, false); B.status('bleed', { n: 3, t: 6 }); B.damage(u, u.atk * 2, { power: 0.8, skill: true, heavy: true, stagger: 20 }); B.fx.number(bs.x, bs.y - 50, '덫에 걸렸다', { color: '#b4c0cc' });
        B.effect({ dur: 2.5, layer: 'back', draw(ctx, v, t) { const a = 1 - clamp((t - 2.2) / 0.3); D.rect(ctx, v, x - 4, y - 3, 9, 3, '#4a5664', a); for (let i = 0; i < 4; i++) D.rect(ctx, v, x - 3 + i * 2, y - 5, 1, 2, '#b4c0cc', a); } });
      } });
    },
  },

  // 136 등산가 — 피켈로 찍어 오르기, 정상 정복(머리까지 올라 내려찍기)
  136: {
    attack(u, B) {
      u.act([[0, { rot: -0.5, oy: 2, sy: 1.08 }, 150, 12], [0.24, { rot: 0.45, oy: -1, lean: 0.3, ox: 3 }, 900, 28, () => { u.hit(1, { elem: 'earth', power: 0.4 }); B.fx.debris(C(u).x, C(u).y, 2, { ramp: RAMP.stone }); }], [0.36, {}, 140, 10]]);
      B.effect({ dur: 0.36, draw(ctx, v, t) { D.sprite(ctx, v, P4.pick(), u.x + 4, u.y - 9 + (t > 0.24 ? 2 : -2), { rot: t > 0.24 ? 0.5 : -0.6 }); } });
    },
    skill(u, B) {
      const bs = BS(B), sx = u.x, sy = u.y; u.mem.hold = true;
      B.effect({ dur: 2.0, update(e) {
        if (u.dead) { e.t = e.dur; u.mem.hold = false; return; }
        const k = clamp(e.t / 1.2);
        if (e.t < 1.2) { u.x = lerp(sx, bs.frontX + 2, Math.min(1, k * 3)); u.body.ch.oy.set(k * bs.top * 0.9); u.body.lastX = u.x; if (Math.floor(e.t * 6) !== e.s) { e.s = Math.floor(e.t * 6); sfx('dig', 0.4); B.fx.debris(u.x + 2, bs.y - k * bs.top, 1, { ramp: RAMP.stone }); } }
        else if (!e.hit) { e.hit = true; u.act([[0, { rot: -0.7, sy: 1.15 }, 300, 12], [0.2, { rot: 0.6, lean: 0.4, sy: 0.85 }, 1000, 28, () => { sfx('heavy'); B.shake(3); B.damage(u, u.atk * 3.6, { elem: 'earth', power: 1.3, skill: true, heavy: true, stagger: 35, x: bs.x, y: bs.y - bs.top }); B.fx.number(bs.x, bs.y - bs.top - 14, '정상!', { color: '#ffe14a', big: true }); }], [0.5, {}, 120, 10]]); }
        if (e.t > 1.9) { u.body.ch.oy.set(0); u.x = sx; u.y = sy; u.body.lastX = sx; u.mem.hold = false; }
      } });
    },
  },

  // 137 스키어 — 폴 찌르기, 활강(눈보라 일으키며 가로지르기)
  137: {
    mod: { spd: 1.3 },
    attack(u, B) {
      u.act([[0, { lean: -0.1, ox: -1 }, 300, 16], [0.12, { lean: 0.3, ox: 5, sx: 1.12 }, 1000, 30, () => { u.hit(0.55, { elem: 'ice', power: 0.15 }); }], [0.2, { ox: 1 }, 600, 20], [0.3, { lean: 0.3, ox: 5 }, 1000, 30, () => { u.hit(0.55, { elem: 'ice', power: 0.15 }); B.status('chill', { n: 1, t: 3 }); }], [0.42, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = BS(B), sx = u.x; u.mem.hold = true; sfx('ice');
      u.act([[0, { lean: 0.45, sy: 0.85, sx: 1.15 }, 400, 14]]);
      B.effect({ dur: 1.0, update(e) {
        if (u.dead) { e.t = e.dur; u.mem.hold = false; return; }
        u.x = lerp(sx, bs.x + bs.hw + 20, ease.inOutQuad ? ease.inOutQuad(e.t) : e.t); u.body.lastX = u.x;
        B.fx.puff(u.x - 4, u.y, 1, { color: '#c8dcec', hi: '#ffffff', speed: 8, size: 2, alpha: 0.6 });
        if (!e.hit && u.x > bs.frontX) { e.hit = true; B.damage(u, u.atk * 2.8, { elem: 'ice', power: 1, skill: true, heavy: true }); B.status('chill', { n: 2, t: 5 }); }
        if (e.t > 0.98) { u.x = sx; u.body.lastX = sx; u.mem.hold = false; u.act([[0, {}, 120, 10]]); B.fx.puff(sx, u.y, 6, { color: '#c8dcec', hi: '#ffffff', speed: 14 }); }
      } });
    },
  },

  // 138 카레이서 — 드리프트 킥, 니트로 돌진
  138: {
    attack(u, B) {
      u.act([[0, { rot: -0.3, lean: -0.15, ox: -2 }, 300, 14], [0.18, { rot: 0.5, lean: 0.2, ox: 5, sx: 1.15 }, 900, 24, () => { u.hit(1, { elem: 'fire', power: 0.35 }); B.fx.puff(u.x - 2, u.y, 3, { speed: 12, size: 1.5 }); }], [0.32, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = BS(B), sx = u.x; u.mem.hold = true; sfx('fire');
      u.act([[0, { lean: -0.2, ox: -4, sx: 0.9 }, 300, 12], [0.4, { lean: 0.5, sx: 1.3, sy: 0.85 }, 600, 14]]);
      B.effect({ dur: 1.4, update(e) {
        if (u.dead) { e.t = e.dur; u.mem.hold = false; return; }
        if (e.t > 0.4 && e.t < 0.7) { u.x = lerp(sx, bs.frontX - 2, ease.inQuad((e.t - 0.4) / 0.3)); u.body.lastX = u.x; B.fx.puff(u.x - 5, u.y - 2, 2, { color: '#c2361a', hi: '#8fdcff', speed: 10, size: 2 }); }
        if (e.t >= 0.7 && !e.hit) { e.hit = true; sfx('boom'); B.shake(3.5); B.freeze(0.07); B.damage(u, u.atk * 2.7, { elem: 'fire', power: 1.3, skill: true, heavy: true, stagger: 30 }); B.status('burn', { n: 1, t: 4 }); B.fx.sparks(bs.frontX, u.y - 6, 18, { ramp: RAMP.fire }); }
        if (e.t > 0.9) { u.x = lerp(u.x, sx, 0.08); u.body.lastX = u.x; }
        if (e.t > 1.38) { u.mem.hold = false; u.act([[0, {}, 120, 10]]); }
      }, draw(ctx, v, t) { if (t > 0.4 && t < 0.75) for (let i = 1; i < 5; i++) D.line(ctx, v, u.x - 6 - i * 5, u.y - 2 - i, u.x - 12 - i * 5, u.y - 2 - i, i % 2 ? '#8fdcff' : '#ffae3a', 0.7, 0.7); } });
    },
  },

  // 139 자전거 배달원 — 치고 지나가기, 빠른 배달(마나 구슬)
  139: {
    mod: { spd: 1.5 },
    attack(u, B) {
      u.act([[0, { lean: 0.3 }, 300, 16]], () => { u.dash(9, 0.15); B.after(0.12, () => { u.hit(0.95, { power: 0.25 }); sfx('ui', 0.5); }); B.after(0.2, () => u.dash(-9, 0.35)); u.act([[0.2, { lean: 0 }, 200, 12], [0.4, {}, 140, 10]]); });
    },
    skill(u, B) {
      sfx('coin'); u.say('배달 왔습니다!', '#a0ffe8');
      for (let i = 0; i < 3; i++) B.after(i * 0.25, () => { const x = R.range(30, 110), y = R.range(120, 164); B.effect({ dur: 0.8, draw(ctx, v, t) { const k = t / 0.8, xx = lerp(x, B.necro.x, k * k), yy = lerp(y, B.necro.y - 14, k) - Math.sin(k * Math.PI) * 14; D.disc(ctx, v, xx, yy, 1.8, '#a0ffe8'); D.glow(ctx, v, xx, yy, 6, '#4ac8b8', 0.6); } }); B.after(0.8, () => { B.mana = Math.min(B.manaMax, B.mana + 0.7); }); });
      u.act([[0, { lean: 0.4, sx: 1.1 }, 400, 14], [0.8, {}, 140, 10]]);
    },
  },

  // 140 기자 — 마이크 찌르기, 특종(받는 피해↑, 카메라맨 있으면 두 배)
  140: {
    attack(u, B) {
      u.act([[0, { lean: -0.05 }, 300, 14], [0.15, { lean: 0.3, ox: 5 }, 1000, 30, () => { u.hit(0.95, { power: 0.25 }); }], [0.3, {}, 140, 10]]);
      B.effect({ dur: 0.3, draw(ctx, v, t) { D.sprite(ctx, v, P4.mic(), u.x + 5 + (t > 0.15 ? 3 : 0), u.y - 9, { rot: 1.4 }); } });
    },
    skill(u, B) {
      const bs = BS(B), cam = B.units.some((a) => !a.dead && a.no === 141), v0 = cam ? 0.4 : 0.2;
      u.act([[0, { sy: 1.1, rot: -0.1 }, 200, 12], [0.5, {}, 140, 10]]);
      sfx('reveal'); B.status('vuln', { v: v0, t: 7 }); B.fx.number(bs.x, bs.y - 50, cam ? '단독 특종!!' : '특종!', { color: '#ffffff', big: true });
      B.effect({ dur: 1.4, draw(ctx, v, t) { const a = 1 - t / 1.4; D.rect(ctx, v, bs.x - 26, bs.y - bs.top - 22 - t * 6, 52, 9, '#fffcf0', a); D.text(ctx, v, cam ? '단독 특종' : '특종', bs.x, bs.y - bs.top - 21 - t * 6, '#c8283a', { a }); } });
    },
  },

  // 141 카메라맨 — 무거운 카메라 강타, 생방송(아군 하나 주인공)
  141: {
    attack(u, B) {
      u.act([[0, { rot: -0.3, sy: 1.05 }, 120, 11], [0.35, { rot: 0.35, lean: 0.25, ox: 4, sx: 1.12 }, 800, 26, () => { u.hit(1.1, { power: 0.5 }); sfx('metal'); }], [0.48, {}, 130, 10]]);
    },
    skill(u, B) {
      const t = B.units.filter((a) => !a.dead && a !== u).sort((a, b) => b.atk - a.atk)[0]; if (!t) return;
      sfx('reveal'); t.buff({ id: 'star', t: 8, atk: 1.6, crit: 1.15 }); B.fx.number(t.x, t.y - 22, 'ON AIR', { color: '#ff3a3a', big: true });
      u.act([[0, { rot: -0.1 }, 300, 14], [0.5, {}, 140, 10]]);
      B.effect({ dur: 8, draw(ctx, v, tt) { if (t.dead) return; const a = (1 - clamp((tt - 7.5) / 0.5)) * 0.5; D.line(ctx, v, u.x + 3, u.y - 10, t.x - 5, t.y - 10, '#fffbd0', 0.5, a * 0.6); D.line(ctx, v, u.x + 3, u.y - 10, t.x + 5, t.y, '#fffbd0', 0.5, a * 0.6); D.ellipse(ctx, v, t.x, t.y, 9, 3, '#fffbd0', a); if (Math.floor(tt * 2) % 2) D.disc(ctx, v, u.x + 4, u.y - 13, 0.8, '#ff3a3a'); } });
    },
  },

  // 142 아이돌 — 손가락 하트, 앙코르 무대(모두 스킬 즉시 충전)
  142: {
    range: 66,
    attack(u, B) {
      u.act([[0, { rot: 0.1, oy: 1 }, 300, 14], [0.15, { rot: -0.1, lean: 0.1 }, 700, 20, () => { u.shoot({ speed: 120, h: 6, oy: 10, draw: (ctx, v, p) => D.sprite(ctx, v, P4.heart(), p.x, p.y, { sx: 1 + Math.sin(p.age * 20) * 0.2 }), onHit: () => { B.damage(u, u.atk * 1, { elem: 'holy', power: 0.2 }); B.fx.sparks(C(u).x, C(u).y, 3, { ramp: RAMP.pink }); } }); }], [0.3, {}, 140, 10]]);
    },
    skill(u, B) {
      const dur = 2; u.mem.hold = true; sfx('bigreveal'); B.flashScreen('#ff8ab0', 0.1, 0.25);
      const k = []; for (let i = 0; i < 6; i++) k.push([i * 0.33, { oy: i % 2 ? 0 : 5, rot: i % 2 ? 0.2 : -0.2, sy: i % 2 ? 0.9 : 1.1 }, 500, 12]);
      k.push([dur, {}, 140, 10, () => { u.mem.hold = false; for (const a of B.units) if (!a.dead && a !== u) { a.skillT = a.skillCd; B.fx.number(a.x, a.y - 18, '♥', { color: '#ff8ab0' }); } sfx('buff'); }]);
      u.act(k);
      B.effect({ dur, draw(ctx, v, t) { const a = Math.min(1, t / 0.2); for (let i = 0; i < 3; i++) { const x = u.x - 10 + i * 10; D.line(ctx, v, x, 20, u.x + (i - 1) * 4, u.y - 2, ['#ff8ab0', '#fff2b0', '#8fdcff'][i], 3, 0.15 * a); } D.rect(ctx, v, u.x - 10, u.y + 1, 20, 2, '#ff8ab0', 0.5 * a); D.sprite(ctx, v, P4.heart(), u.x + Math.sin(t * 5) * 6, u.y - 22 - t * 6, { a: 1 - t / dur }); } });
    },
  },

  // 143 발레리나 — 피루엣 킥, 백조의 호수(보스 주변 회전 베기)
  143: {
    attack(u, B) {
      u.act([[0, { oy: 3, sy: 1.1, sx: 0.9 }, 400, 14], [0.18, { oy: 2, rot: 1.5, lean: 0.2, ox: 4 }, 600, 16, () => { u.hit(1, { power: 0.3 }); B.fx.arc(C(u).x - 2, C(u).y, 5, -1.5, 1.5, '#ffd0e0', 0.14, 1.2); }], [0.36, { rot: 0 }, 300, 14], [0.45, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = BS(B), dur = 2.4, home = { x: u.x, y: u.y }; u.mem.hold = true;
      B.effect({ dur, update(e, dt) {
        if (u.dead) { e.t = dur; u.mem.hold = false; return; }
        const a = e.t * 4.5, x = bs.x + Math.cos(a) * (bs.hw + 8), y = bs.y + Math.sin(a) * 8;
        u.x = x; u.y = y; u.body.lastX = x; u.body.ch.rot.set(Math.sin(e.t * 30) * 0.5); u.body.ch.oy.set(3);
        e.k = (e.k || 0) + dt; if (e.k > 0.2) { e.k = 0; B.damage(u, u.atk * 0.45, { power: 0.15, skill: true, x, y: y - 8 }); B.fx.arc(x, y - 8, 6, 0, TAU, '#ffd0e0', 0.15, 1); }
        if (e.t >= dur - 0.02) { u.x = home.x; u.y = home.y; u.body.lastX = u.x; u.body.ch.oy.set(0); u.mem.hold = false; }
      }, draw(ctx, v, t) { for (let i = 0; i < 6; i++) { const a = t * 4.5 - i * 0.12; D.disc(ctx, v, bs.x + Math.cos(a) * (bs.hw + 8), bs.y + Math.sin(a) * 8 - 6, 0.7, '#ffd0e0', 0.5 - i * 0.07); } } });
    },
  },

  // 144 드러머 — 북 음파, 진군의 북(박자마다 아군 강화)
  144: {
    range: 58,
    attack(u, B) {
      const k = []; for (let i = 0; i < 2; i++) k.push([i * 0.16, { oy: 2, sy: 1.08 }, 500, 14], [i * 0.16 + 0.08, { oy: 0, sy: 0.92 }, 900, 18, () => { sfx('drum'); u.shoot({ speed: 130, oy: 6, draw: (ctx, v, p) => D.arcPx(ctx, v, p.x, p.y, 3, -0.8, 0.8, '#e8d4a8', 1), onHit: () => B.damage(u, u.atk * 0.5, { power: 0.2 }) }); }]);
      k.push([0.4, {}, 140, 10]); u.act(k);
    },
    skill(u, B) {
      const dur = 6, beat = 0.5; u.mem.hold = true;
      const k = []; for (let i = 0; i < dur / beat; i++) k.push([i * beat, { oy: 3, sy: 1.1 }, 600, 14], [i * beat + 0.1, { oy: 0, sy: 0.92 }, 900, 18]);
      k.push([dur, {}, 140, 10, () => { u.mem.hold = false; }]); u.act(k);
      B.effect({ dur, update(e) { const b = Math.floor(e.t / beat); if (b !== e.b) { e.b = b; sfx('drum'); for (const a of B.allies(u.x, u.y, 90)) { a.buff({ id: 'march', t: beat + 0.05, atk: 1 + Math.min(0.5, b * 0.05), aspd: 1.15 }); a.body.kick('oy', 8); } } },
        draw(ctx, v, t) { const k = (t % beat) / beat; D.ellipse(ctx, v, u.x, u.y, 10 + k * 40, (10 + k * 40) * 0.35, '#e8d4a8', 0.4 * (1 - k), 1); } });
    },
  },

  // 145 바이올리니스트 — 음표 화살, 진혼곡(쓰러진 아군 부활)
  145: {
    range: 78,
    attack(u, B) {
      u.act([[0, { rot: 0.1, lean: -0.05 }, 300, 14], [0.12, { rot: -0.1, lean: 0.1 }, 600, 18], [0.24, { rot: 0.1 }, 600, 18, () => { u.shoot({ speed: 150, oy: 11, h: 6, trail: { c: '#fff2b0', w: 0.6, a: 0.5, len: 6 }, draw: (ctx, v, p) => D.text(ctx, v, '♪', p.x, p.y - 3, '#fff2b0'), onHit: () => B.damage(u, u.atk * 1.05, { elem: 'holy', power: 0.25 }) }); }], [0.38, {}, 140, 10]]);
    },
    skill(u, B) {
      const card = B.fallen.pop();
      const dur = 1.6; u.mem.hold = true;
      u.act([[0, { rot: 0.25, sy: 0.95, oy: -1 }, 200, 10], [dur, { rot: 0.2 }, 200, 10], [dur + 0.2, {}, 140, 10, () => { u.mem.hold = false; }]]);
      sfx('heal');
      B.effect({ dur, draw(ctx, v, t) { for (let i = 0; i < 3; i++) D.text(ctx, v, '♪', u.x + 6 + Math.sin(t * 3 + i * 2) * 6, u.y - 14 - ((t * 10 + i * 6) % 18), '#fff2b0', { a: 0.8 }); } });
      if (!card) { for (const a of B.allies(u.x, u.y, 80)) a.heal(a.maxHp * 0.15); return; }
      B.after(dur, () => { const z = revive(B, card, u.x + 14, u.y, 0.5, '진혼곡'); if (z) B.fx.light(z.x, z.y - 6, 18, '#fff2b0', 0.9); });
    },
  },

  // 146 풍선 장수 — 풍선 터뜨리기, 둥실둥실(아군 하나 띄워 회피)
  146: {
    range: 40,
    attack(u, B) {
      u.act([[0, { rot: -0.15, oy: 1 }, 300, 14], [0.2, { rot: 0.15, lean: 0.12 }, 700, 20, () => { sfx('ui'); const c = C(u); B.fx.sparks(c.x, c.y, 6, { ramp: R.pick([RAMP.blood, RAMP.petal, RAMP.volt]), min: 20, max: 60 }); B.damage(u, u.atk * 1, { power: 0.2, stagger: 3 }); }], [0.35, {}, 140, 10]]);
    },
    skill(u, B) {
      const t = B.units.filter((a) => !a.dead && a !== u).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0] || u, dur = 5;
      t.buff({ id: 'float', t: dur, evade: 0.85, evadeC: '#ff8ab0' }); sfx('reveal');
      u.act([[0, { rot: 0.3 }, 300, 14], [0.4, {}, 140, 10]]);
      B.effect({ dur, update(e) { if (!t.dead) t.body.ch.oy.set(Math.min(1, e.t * 3) * 10 * (1 - clamp((e.t - dur + 0.3) / 0.3)) + Math.sin(e.t * 3) * 1.5); }, draw(ctx, v, tt) { if (t.dead) return; const y = t.y - t.body.ch.oy.v - t.body.s.frameHeight; for (let i = 0; i < 3; i++) { const bx = t.x - 3 + i * 3, by = y - 8 - (i % 2) * 2; D.line(ctx, v, t.x, y, bx, by + 2, '#ffffff', 0.4); D.sprite(ctx, v, P4.balloon(), bx, by - 2, {}); } } });
    },
  },

  // 147 아이스크림 장수 — 아이스크림 던지기, 딸기맛 한 스쿱(회복)
  147: {
    range: 64,
    attack(u, B) {
      u.act([[0, { rot: -0.3 }, 200, 12], [0.22, { rot: 0.3, lean: 0.15 }, 600, 20, () => { sfx('throw'); u.shoot({ speed: 110, h: 12, oy: 10, draw: (ctx, v, p) => D.sprite(ctx, v, P4.icecream(), p.x, p.y, { rot: p.age * 10 }), onHit: () => { B.damage(u, u.atk * 1, { elem: 'ice', power: 0.2 }); B.status('chill', { n: 1, t: 3 }); B.fx.puff(C(u).x, C(u).y, 3, { color: '#ff8ab0', hi: '#ffd0e0', speed: 10 }); } }); }], [0.36, {}, 140, 10]]);
    },
    skill(u, B) {
      sfx('heal'); u.act([[0, { rot: 0.2, sy: 1.05 }, 200, 12], [0.5, {}, 140, 10]]);
      for (const a of lowest(B, 3)) B.lob({ x: u.x, y: u.y - 8, tx: a.x, ty: a.y - 10, t: 0.4, h: 10, draw: (ctx, v, p) => D.sprite(ctx, v, P4.icecream(), p.x, p.y, {}), onLand: () => { a.heal(a.maxHp * 0.22); healFx(B, a, '#ff8ab0'); } });
    },
  },

  // 148 인형탈 — 솜주먹(받는 피해 감소), 프리허그
  148: {
    mod: { hp: 1.15 },
    onHurt: (u, d) => d * 0.8,
    attack(u, B) {
      u.act([[0, { sx: 1.1, sy: 0.92, ox: -2 }, 200, 10], [0.3, { sx: 0.9, sy: 1.1, ox: 5, lean: 0.2 }, 500, 10, () => { u.hit(0.9, { power: 0.2 }); B.fx.puff(C(u).x, C(u).y, 2, { color: '#ffd0e0', hi: '#ffffff', speed: 6, size: 1.4 }); }], [0.48, {}, 100, 7]]);
    },
    skill(u, B) {
      const bs = BS(B), dur = 3; u.mem.hold = true; u.taunt = dur;
      bs.stun(dur, false); bs.pose({ sx: 0.9, sy: 1.04 }, 200, 10); sfx('goo'); B.fx.number(bs.x, bs.y - 50, '프리허그', { color: '#ffd0e0', big: true });
      u.act([[0, { ox: 8, lean: 0.4, sx: 1.25, sy: 0.9 }, 400, 12], [dur, { ox: 8, sx: 1.2 }, 300, 12], [dur + 0.2, {}, 140, 10, () => { u.mem.hold = false; }]]);
      B.effect({ dur, draw(ctx, v, t) { const a = 0.4 + Math.sin(t * 4) * 0.15; D.sprite(ctx, v, P4.heart(), bs.frontX + 2, bs.y - 30 - (t * 6) % 10, { a }); } });
    },
  },

  // 149 레슬러 — 촙, 파일드라이버(링 줄이 생겼다 사라짐)
  149: {
    attack(u, B) {
      u.act([[0, { rot: -0.5, oy: 2, sy: 1.12 }, 200, 12], [0.22, { rot: 0.5, sy: 0.85, lean: 0.25, ox: 4 }, 1000, 28, () => { u.hit(1.1, { power: 0.5 }); B.fx.flashStar(C(u).x, C(u).y - 4, 4); }], [0.34, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = BS(B), dur = 1.8; u.mem.hold = true; bs.stun(dur, false); sfx('roar');
      B.effect({ dur: dur + 0.4, draw(ctx, v, t) { const a = Math.min(1, t / 0.2) * (1 - clamp((t - dur) / 0.4)), x0 = bs.x - 50, x1 = bs.x + 30; for (let i = 0; i < 3; i++) { const y = bs.y - 6 - i * 6; D.line(ctx, v, x0, y, x1, y, ['#c8283a', '#ffffff', '#2a66b8'][i], 0.8, a); } D.rect(ctx, v, x0 - 1, bs.y - 22, 2, 22, '#a2a2a8', a); D.rect(ctx, v, x1 - 1, bs.y - 22, 2, 22, '#a2a2a8', a); } });
      u.act([[0, { ox: 6, lean: 0.3 }, 500, 14], [0.4, { oy: 10, sy: 1.25, rot: -0.4 }, 300, 10, () => bs.pose({ oy: 30, 'torso.r': 3, ox: -6 }, 160, 9)], [1.1, { oy: 0, sy: 0.8, rot: 0.5, lean: 0.4 }, 1000, 26, () => {
        bs.pose({ oy: -4, 'torso.r': 0.4, 'head.y': 3, sy: 0.75, sx: 1.2 }, 900, 18); sfx('boom'); B.shake(5); B.freeze(0.12);
        B.damage(u, u.atk * 4.2, { power: 1.5, skill: true, heavy: true, stagger: 50 }); B.fx.debris(bs.x, bs.y, 18, { ramp: RAMP.stone }); B.fx.number(bs.x, bs.y - 50, '원! 투! 쓰리!', { color: '#ffe14a', big: true });
      }], [dur, {}, 140, 10, () => { u.mem.hold = false; }]]);
    },
  },

  // 150 역도 선수 — 아령 내려찍기, 인상(바벨 던지기)
  150: {
    mod: { hp: 1.1 },
    attack(u, B) {
      u.act([[0, { oy: 2, sy: 1.15, rot: -0.2 }, 100, 11], [0.4, { sy: 0.82, sx: 1.18, rot: 0.4, lean: 0.25, ox: 3 }, 900, 28, () => { u.hit(1.15, { power: 0.6 }); B.shake(1); }], [0.55, {}, 120, 9]]);
    },
    skill(u, B) {
      const bs = BS(B);
      u.act([[0, { sy: 0.8, sx: 1.2, oy: -1 }, 200, 10], [0.6, { sy: 1.3, sx: 0.85, oy: 3 }, 300, 8], [1.2, { sy: 1.25 }, 200, 8], [1.4, { sy: 0.9, lean: 0.3, sx: 1.15 }, 900, 22], [1.6, {}, 130, 10]]);
      B.effect({ dur: 1.4, draw(ctx, v, t) { const y = u.y - (t < 0.6 ? 6 : 18 + Math.sin(t * 30) * 0.5); D.sprite(ctx, v, P4.dumbbell(), u.x + 1, y, { sx: 2, sy: 2 }); } });
      B.after(1.4, () => { sfx('throw'); B.lob({ x: u.x, y: u.y - 18, tx: bs.x - 4, ty: bs.y - 20, t: 0.4, h: 20, draw: (ctx, v, p) => D.sprite(ctx, v, P4.dumbbell(), p.x, p.y, { sx: 2, sy: 2, rot: p.age * 8 }), onLand: () => { sfx('boom'); sfx('metal'); B.shake(4); B.damage(u, u.atk * 3.6, { power: 1.4, skill: true, heavy: true, stagger: 40 }); B.fx.debris(bs.x - 4, bs.y - 10, 10, { ramp: RAMP.metal }); } }); });
    },
  },

  // 151 검투사 — 삼지창 연타, 그물과 창(관중 함성)
  151: {
    attack(u, B) {
      const k = []; for (let i = 0; i < 3; i++) k.push([i * 0.14, { ox: 6, lean: 0.25, sx: 1.12 }, 1000, 30, () => { u.hit(0.42, { power: 0.2 }); B.status('bleed', { n: 1, t: 3 }); }], [i * 0.14 + 0.07, { ox: 1, lean: 0 }, 700, 22]);
      k.push([0.5, {}, 140, 10]); u.act(k);
    },
    skill(u, B) {
      const bs = BS(B);
      u.act([[0, { rot: -0.4, lean: -0.1 }, 150, 12], [0.3, { rot: 0.35, lean: 0.2 }, 600, 20, () => { sfx('throw'); bs.stun(1.5, false); B.status('slow', { v: 0.3, t: 4 }); }], [1.0, { ox: -4, lean: -0.2 }, 200, 12], [1.3, { ox: 9, lean: 0.5, sx: 1.25, sy: 0.85 }, 1100, 32, () => {
        sfx('heavy'); B.shake(3); B.freeze(0.08); B.damage(u, u.atk * 4, { power: 1.4, skill: true, heavy: true, crit: true, stagger: 35 }); B.status('bleed', { n: 3, t: 6 });
        sfx('roar'); B.fx.number(160, 30, '와아아아!', { color: '#ffe48a', big: true });
      }], [1.5, {}, 140, 10]]);
      B.after(0.3, () => B.effect({ dur: 1.5, draw(ctx, v, t) { const a = 1 - clamp((t - 1.2) / 0.3); for (let i = 0; i <= 5; i++) { D.line(ctx, v, bs.x - 14 + i * 6, bs.y - bs.top, bs.x - 16 + i * 6, bs.y, '#d8cfa8', 0.5, a); D.line(ctx, v, bs.x - 16, bs.y - (i * bs.top) / 5, bs.x + 16, bs.y - (i * bs.top) / 5, '#d8cfa8', 0.5, a); } } }));
    },
  },

  // 152 궁수 — 정확한 화살, 화살비
  152: {
    range: 96,
    attack(u, B) {
      u.act([[0, { lean: -0.1, rot: -0.05 }, 200, 14], [0.4, { lean: -0.12, rot: -0.08, sx: 0.95 }, 300, 16], [0.45, { lean: 0.05, rot: 0.05 }, 900, 22, () => { sfx('shoot'); u.shoot({ speed: 240, oy: 9, trail: { c: '#e6f0f4', w: 0.5, a: 0.4, len: 4 }, draw: (ctx, v, p) => D.sprite(ctx, v, P4.arrow(), p.x, p.y, {}), onHit: () => B.damage(u, u.atk * 1.15, { power: 0.3 }) }); }], [0.58, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = BS(B);
      u.act([[0, { lean: -0.4, rot: -0.6 }, 200, 12], [0.4, { lean: -0.35, rot: -0.65 }, 400, 14, () => { sfx('shoot'); for (let i = 0; i < 5; i++) B.lob({ x: u.x + 3, y: u.y - 10, tx: u.x + 8 + i * 3, ty: -20, t: 0.4, h: 0, draw: (ctx, v, p) => D.sprite(ctx, v, P4.arrow(), p.x, p.y, { rot: -1.5 }) }); }], [0.7, {}, 140, 10]]);
      for (let i = 0; i < 18; i++) B.after(1.0 + i * 0.05, () => { const tx = bs.x + R.range(-16, 16), ty = bs.y - R.range(0, 30); B.lob({ x: tx - 10, y: -10, tx, ty, t: 0.25, h: 0, draw: (ctx, v, p) => D.sprite(ctx, v, P4.arrow(), p.x, p.y, { rot: 1.3 }), onLand: () => { B.damage(u, u.atk * 0.35, { power: 0.1, skill: true, x: tx, y: ty, noFx: i % 3 !== 0 }); } }); });
    },
  },

  // 153 수도사 — 밧줄 띠 채찍, 금식 기도(아군 하나 서서히 회복)
  153: {
    range: 40,
    attack(u, B) {
      u.act([[0, { rot: -0.3 }, 200, 12], [0.22, { rot: 0.35, lean: 0.2 }, 750, 22, () => { const c = C(u); B.effect({ dur: 0.2, draw(ctx, v, t) { D.arcPx(ctx, v, lerp(u.x, c.x, 0.6), c.y, 8, -1.2, 0.6, '#c8a468', 1, 1 - t / 0.2); } }); B.damage(u, u.atk * 1, { elem: 'holy', power: 0.25 }); }], [0.36, {}, 140, 10]]);
    },
    skill(u, B) {
      const t = lowest(B, 1)[0]; if (!t) return;
      const dur = 6; u.mem.hold = true; sfx('heal');
      u.act([[0, { rot: 0.35, sy: 0.88, oy: -1 }, 200, 12], [dur, { rot: 0.3 }, 200, 12], [dur + 0.2, {}, 140, 10, () => { u.mem.hold = false; }]]);
      t.buff({ id: 'fast', t: dur, hot: t.maxHp * 0.07, dr: 0.85 });
      B.effect({ dur, update() { if (u.dead) u.mem.hold = false; }, draw(ctx, v, tt) { if (t.dead) return; const a = 0.4 + Math.sin(tt * 3) * 0.2; D.glow(ctx, v, t.x, t.y - 6, 10, '#fff2b0', a * 0.5); D.line(ctx, v, u.x, u.y - 10, t.x, t.y - 10, '#fff2b0', 0.4, a * 0.4); } });
    },
  },

  // 154 연금술사 — 반짝이는 물약, 현자의 돌(보스를 황금으로 → 공속 크게 감소)
  154: {
    range: 72,
    attack(u, B) {
      u.act([[0, { rot: -0.3 }, 200, 12], [0.22, { rot: 0.3, lean: 0.15 }, 600, 20, () => { sfx('throw'); u.shoot({ speed: 110, h: 16, oy: 10, draw: (ctx, v, p) => { D.sprite(ctx, v, P4.potion(), p.x, p.y, { rot: p.age * 10 }); D.glow(ctx, v, p.x, p.y, 4, '#ffe27a', 0.4); }, onHit: () => { B.damage(u, u.atk * 1.05, { elem: 'earth', power: 0.3 }); B.fx.sparks(C(u).x, C(u).y, 6, { ramp: RAMP.gold }); } }); }], [0.36, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = BS(B), dur = 6;
      u.act([[0, { sy: 1.15, sx: 0.9, oy: 2 }, 200, 10], [0.6, { sy: 0.9, lean: 0.2 }, 600, 14], [0.9, {}, 140, 10]]);
      B.after(0.6, () => { sfx('bigreveal'); B.status('slow', { v: 0.5, t: dur }); B.status('vuln', { v: 0.15, t: dur }); B.fx.number(bs.x, bs.y - 50, '황금화', { color: '#ffe27a', big: true });
        B.effect({ dur, draw(ctx, v, t) { const a = 1 - clamp((t - dur + 0.5) / 0.5), h = Math.min(1, t / 0.6) * bs.top * 0.6; for (let x = -bs.hw; x <= bs.hw; x += 2) { const hh = h * (0.7 + 0.3 * Math.sin(x * 1.7)); D.rect(ctx, v, bs.x + x, bs.y - hh, 2, hh, x % 4 ? '#e8b83a' : '#ffe27a', 0.55 * a); } D.glow(ctx, v, bs.x, bs.y - h / 2, 20, '#ffe27a', 0.25 * a); } }); });
    },
  },

  // 155 음유시인 — 류트 음파, 영웅담(가장 강한 아군을 영웅으로)
  155: {
    range: 70,
    attack(u, B) {
      u.act([[0, { rot: 0.1 }, 300, 14], [0.2, { rot: -0.08, lean: 0.08 }, 600, 18, () => { u.shoot({ speed: 120, oy: 8, h: 8, draw: (ctx, v, p) => { D.text(ctx, v, '♫', p.x, p.y - 3, '#fff2b0'); }, onHit: () => B.damage(u, u.atk * 1, { elem: 'holy', power: 0.2 }) }); }], [0.36, {}, 140, 10]]);
    },
    skill(u, B) {
      const t = B.units.filter((a) => !a.dead && a !== u).sort((a, b) => b.atk * b.maxHp - a.atk * a.maxHp)[0]; if (!t) return;
      const dur = 10; sfx('bigreveal');
      t.buff({ id: 'hero', t: dur, atk: 1.4, aspd: 1.2, dr: 0.75 }); t.maxHp *= 1.2; t.heal(t.maxHp * 0.3);
      B.fx.number(t.x, t.y - 24, `영웅 ${t.name}`, { color: '#ffe27a', big: true });
      u.act([[0, { rot: 0.2, sy: 1.05 }, 300, 12], [0.5, { rot: -0.1 }, 300, 12], [1, {}, 140, 10]]);
      B.effect({ dur, draw(ctx, v, tt) { if (t.dead) return; const a = (1 - clamp((tt - dur + 0.5) / 0.5)) * (0.6 + Math.sin(tt * 4) * 0.2), y = t.y - t.body.s.frameHeight - 6; D.sprite(ctx, v, PM.coin(), t.x, y, { a }); D.glow(ctx, v, t.x, t.y - 6, 10, '#ffe27a', a * 0.4); } });
    },
  },

  // 156 용병 — 대검 크게 베기, 전장의 흉터(받은 피해를 모아 되돌림)
  156: {
    onHurt(u, d) { u.mem.scar = (u.mem.scar || 0) + d; return d; },
    attack(u, B) {
      u.act([[0, { rot: -0.6, lean: -0.2, ox: -1, sy: 1.08 }, 90, 10], [0.4, { rot: 0.55, lean: 0.35, ox: 5, sx: 1.2, sy: 0.88 }, 900, 30, () => { slashArc(B, u, 9, -2, 1.1, '#e6f0f4', 2.4, 0.18); u.hit(1.6, { power: 0.7, heavy: true }); }], [0.55, {}, 120, 9]]);
    },
    skill(u, B) {
      const s = u.mem.scar || 0; u.mem.scar = 0;
      u.act([[0, { rot: -0.8, lean: -0.3, sy: 1.15, oy: 2 }, 120, 10], [0.5, { rot: 0.7, lean: 0.45, ox: 6, sx: 1.3, sy: 0.82 }, 1000, 30, () => {
        sfx('heavy'); B.shake(3.5); B.freeze(0.08); slashArc(B, u, 14, -2.2, 1.3, '#ff5a5a', 3.4, 0.25);
        B.damage(u, u.atk * 2 + s * 2, { power: 1.4, skill: true, heavy: true, stagger: 30 }); B.fx.number(u.x, u.y - 26, `흉터 ${Math.round(s)}`, { color: '#ff5a5a' });
      }], [0.7, {}, 120, 9]]);
    },
  },

  // 157 총사 — 레이피어 연속 찌르기, 하나를 위한 모두(근접 아군 동시 찌르기)
  157: {
    mod: { crit: 0.2 },
    attack(u, B) {
      const k = []; for (let i = 0; i < 3; i++) k.push([i * 0.1, { ox: 6, lean: 0.3, sx: 1.12 }, 1200, 34, () => { u.hit(0.38, { power: 0.15 }); const c = C(u); B.effect({ dur: 0.06, draw(ctx, v) { D.line(ctx, v, u.x + 4, u.y - 7, c.x + 2, c.y + (i - 1) * 2, '#e6f0f4', 0.6); } }); }], [i * 0.1 + 0.05, { ox: 2 }, 900, 30]);
      k.push([0.4, {}, 140, 10]); u.act(k);
    },
    skill(u, B) {
      const mates = B.units.filter((a) => !a.dead && a.range <= 0 && a !== u).slice(0, 5);
      sfx('slash'); u.say('하나를 위한 모두!', '#e6f0f4');
      for (const a of [u, ...mates]) a.body.act([[0, { ox: -3, lean: -0.2 }, 300, 14], [0.4, { ox: 8, lean: 0.45, sx: 1.25 }, 1200, 32], [0.6, {}, 140, 10]]);
      B.after(0.4, () => { B.flashScreen('#ffffff', 0.05, 0.4); B.damage(u, u.atk * (1.5 + mates.length * 0.8), { power: 1, skill: true, heavy: true, crit: true, stagger: 10 + mates.length * 5 }); for (const a of [u, ...mates]) B.fx.flashStar(a.cp().x, a.cp().y, 4); });
    },
  },

  // 158 공주 — 부채 바람, 공주의 키스(전투당 2회 부활)
  158: {
    range: 46,
    attack(u, B) {
      u.act([[0, { rot: -0.2 }, 200, 12], [0.2, { rot: 0.25, lean: 0.12 }, 600, 18, () => { const c = C(u); for (let i = 0; i < 3; i++) B.effect({ dur: 0.3, draw(ctx, v, t) { const k = t / 0.3; D.arcPx(ctx, v, lerp(u.x + 5, c.x, k), c.y - 3 + i * 3, 3, -0.8, 0.8, '#e6f8ff', 0.6, 1 - k); } }); B.damage(u, u.atk * 1, { elem: 'holy', power: 0.2 }); B.boss.ch.ox.kick(3); }], [0.36, {}, 140, 10]]);
    },
    skill(u, B) {
      u.mem.kisses = u.mem.kisses ?? 2;
      if (u.mem.kisses <= 0 || !B.fallen.length) { for (const a of B.allies(u.x, u.y, 60)) a.heal(a.maxHp * 0.12); healFx(B, u, '#ff8ab0'); return; }
      u.mem.kisses--; const card = B.fallen.pop(); sfx('heal');
      u.act([[0, { lean: 0.3, rot: 0.2 }, 300, 12], [0.6, {}, 140, 10]]);
      B.effect({ dur: 0.8, draw(ctx, v, t) { D.sprite(ctx, v, P4.heart(), u.x + 6 + t * 10, u.y - 12 - t * 6, { a: 1 - t / 0.8, sx: 1 + t, sy: 1 + t }); } });
      B.after(0.6, () => revive(B, card, u.x + 12, u.y, 0.7, '키스로 깨어남'));
    },
  },

  // 159 드루이드 — 가시 덩굴, 숲의 부름(나무: 계속 치유 + 보스 묶기)
  159: {
    range: 70,
    attack(u, B) {
      u.act([[0, { sy: 1.08, rot: -0.1 }, 200, 12], [0.3, { sy: 0.92, rot: 0.15, lean: 0.12 }, 600, 16, () => {
        const bs = BS(B), x = bs.frontX + 2; sfx('dig');
        B.effect({ dur: 0.5, draw(ctx, v, t) { const h = Math.sin(Math.min(1, t / 0.5) * Math.PI) * 14; D.line(ctx, v, x, bs.y, x + 2, bs.y - h, '#346a22', 2); D.line(ctx, v, x + 1, bs.y - h * 0.3, x + 3, bs.y - h * 0.4, '#c8e0a0', 0.6); D.line(ctx, v, x, bs.y - h * 0.7, x - 2, bs.y - h * 0.8, '#c8e0a0', 0.6); } });
        B.damage(u, u.atk * 1, { elem: 'earth', power: 0.3, x, y: bs.y - 6 }); B.status('bleed', { n: 1, t: 3 });
      }], [0.45, {}, 140, 10]]);
    },
    skill(u, B) {
      const bs = BS(B), tx = u.x + 16, ty = u.y - 2, dur = 10;
      u.act([[0, { sy: 1.2, sx: 0.88, oy: 3 }, 200, 10], [0.8, {}, 140, 10]]);
      sfx('heal'); B.status('slow', { v: 0.35, t: dur });
      B.effect({ dur, layer: 'back', update(e, dt) { for (const a of B.allies(tx, ty, 60)) a.heal(a.maxHp * 0.02 * dt, true); e.k = (e.k || 0) + dt; if (e.k > 1) { e.k = 0; B.damage(u, u.atk * 0.5, { elem: 'earth', power: 0.15, skill: true, noFx: true }); } if (Math.random() < 0.1) B.fx.sparks(tx + R.range(-6, 6), ty - 10, 1, { ramp: RAMP.leaf, min: 5, max: 15, up: 10 }); },
        draw(ctx, v, t) { const a = Math.min(1, t / 0.5) * (1 - clamp((t - dur + 0.5) / 0.5)), g = Math.min(1, t / 0.8); D.ellipse(ctx, v, tx, ty, 60 * g, 22 * g, '#56a034', 0.07 * a); D.sprite(ctx, v, P4.tree(), tx, ty - 6 * g, { a, sx: 2 * g, sy: 2 * g }); for (let i = 0; i < 4; i++) { const x = bs.x - bs.hw + i * (bs.hw * 2 / 3), pts = []; for (let j = 0; j <= 6; j++) { const q = j / 6; pts.push([x + Math.sin(q * 5 + i + t) * 2, bs.y - q * 12 * g]); } D.poly(ctx, v, pts, '#346a22', 1.2, a); } } });
    },
  },

  // 160 흑마법사 — 해골 지팡이 녹색 화염, 사령술(쓰러진 아군을 모두 해골 병사로)
  160: {
    range: 80,
    attack(u, B) {
      const h = head(u);
      u.act([[0, { rot: -0.15, sy: 1.06 }, 200, 13], [0.22, { rot: 0.18, lean: 0.12 }, 700, 22, () => {
        sfx('fire'); u.shoot({ speed: 130, oy: 12, h: 4, trail: { c: '#7ae020', w: 1.4, a: 0.6, len: 7 }, draw: (ctx, v, p) => { D.sprite(ctx, v, P4.skull(), p.x, p.y, {}); D.glow(ctx, v, p.x, p.y, 6, '#7ae020', 0.6); }, onHit: () => { B.damage(u, u.atk * 1.1, { elem: 'dark', power: 0.35 }); B.fx.puff(C(u).x, C(u).y, 4, { color: '#1e4a10', hi: '#c8ff40', rise: 14 }); } });
        B.fx.light(h.x + 4, h.y, 8, '#7ae020', 0.8);
      }], [0.36, {}, 140, 10]]);
    },
    skill(u, B) {
      const cards = B.fallen.splice(0, B.fallen.length);
      u.act([[0, { sy: 1.25, sx: 0.85, oy: 4, rot: -0.2 }, 200, 9], [1.2, { sy: 1.1 }, 200, 10], [1.5, {}, 140, 10]]);
      sfx('groan'); B.flashScreen('#1e4a10', 0.2, 0.35); B.fx.number(u.x, u.y - 28, '사령술', { color: '#c8ff40', big: true });
      if (!cards.length) { B.damage(u, u.atk * 2.5, { elem: 'dark', power: 0.8, skill: true }); return; }
      cards.slice(0, 6).forEach((card, i) => B.after(0.4 + i * 0.15, () => {
        const z = revive(B, card, u.x + 10 + (i % 3) * 10, u.y + (i < 3 ? -10 : 10), 0.5);
        if (!z) return; z.buff({ id: 'skel', t: 999, atk: 1.2 }); z.mem.skel = true;
        B.fx.light(z.x, z.y - 4, 14, '#7ae020', 0.8);
        B.effect({ dur: 999, update(e) { if (z.dead) e.t = e.dur; }, draw(ctx, v) { if (!z.dead) D.glow(ctx, v, z.x, z.y - 8, 6, '#7ae020', 0.25); } });
      }));
    },
  },
};

// 전장의 좀비 한 마리. 몸 움직임은 Body(스프링 리그), 판단은 여기, 고유 기술은 kits.
import { Body } from './body.js';
import { ROSTER, GRADES } from '../data/roster.js';
import { R, clamp, lerp, ease } from '../core/math.js';
import { sfx } from '../core/audio.js';
import * as D from '../core/draw.js';

export const ROLE_BASE = {
  tank: { hp: 260, atk: 12, aspd: 1.25, spd: 34, range: 0 },
  brawler: { hp: 170, atk: 15, aspd: 1.0, spd: 40, range: 0 },
  ranged: { hp: 110, atk: 13, aspd: 1.15, spd: 36, range: 82 },
  caster: { hp: 105, atk: 15, aspd: 1.4, spd: 34, range: 74 },
  support: { hp: 120, atk: 9, aspd: 1.3, spd: 36, range: 58 },
  assassin: { hp: 120, atk: 18, aspd: 0.85, spd: 55, range: 0 },
  special: { hp: 130, atk: 11, aspd: 1.2, spd: 40, range: 40 },
};

export function unitStats(no, lv = 1, star = 1, kit = {}) {
  const r = ROSTER[no], base = ROLE_BASE[r[1]], g = GRADES[r[0]], m = kit.mod || {};
  const grow = (1 + 0.08 * (lv - 1)) * (1 + 0.15 * (star - 1));
  return {
    hp: Math.round(base.hp * g.mult * grow * (m.hp ?? 1)),
    atk: base.atk * g.mult * grow * (m.atk ?? 1),
    aspd: base.aspd / (m.aspd ?? 1),
    spd: base.spd * (m.spd ?? 1),
    range: kit.range ?? base.range,
    skillCd: (kit.skillCd ?? 9) * g.skillCd,
    crit: m.crit ?? 0.08,
  };
}

let UID = 1;
export class Unit {
  constructor(B, no, x, y, info = {}, kit = {}) {
    this.card = info.no ? info : null;
    this.id = UID++; this.B = B; this.no = no; this.kit = kit;
    this.row = ROSTER[no]; this.grade = this.row[0]; this.role = this.row[1]; this.elem = this.row[2];
    this.cat = B.catalog ? B.catalog[no - 1].category : '';
    this.name = B.catalog ? B.catalog[no - 1].name : '#' + no;
    this.body = new Body(B.sprites ? B.sprites.byNo[no] : fakeSprite(), x, y);
    const s = unitStats(no, info.lv || 1, info.star || 1, kit);
    Object.assign(this, { maxHp: s.hp, hp: s.hp, baseAtk: s.atk, aspd: s.aspd, spd: s.spd, range: s.range, skillCd: s.skillCd, baseCrit: s.crit });
    this.star = info.star || 1;
    this.state = 'spawn'; this.spawnT = 0.55;
    this.atkT = 0.4 + R.range(0, 0.3); this.skillT = this.skillCd * 0.35;
    this.buffs = []; this.shield = 0; this.taunt = 0; this.invuln = 0; this.frozenT = 0; this.held = false;
    this.dead = false; this.deathT = 0; this.tween = null; this.mem = {}; // kit 전용 기억
    this.slotX = R.range(0, 9); this.laneY = y;
    this.stack = 0; // 벼락치기 같은 누적
    if (kit.onSpawn) kit.onSpawn(this, B);
  }
  get x() { return this.body.x; } set x(v) { this.body.x = v; }
  get y() { return this.body.y; } set y(v) { this.body.y = v; }
  get busy() { return this.body.busy || !!this.tween || !!this.mem.hold; }

  // ── 능력치 (버프·시너지 반영) ──
  mul(key) { let m = 1; for (const b of this.buffs) if (b[key]) m *= b[key]; return m; }
  get atk() {
    let a = this.baseAtk * this.mul('atk') * (1 + this.stack * 0.1);
    if (this.kit.atkScale) a *= this.kit.atkScale(this);
    return a;
  }
  get crit() { return this.baseCrit + (this.B.syn['역사·판타지'] ? 0.15 : 0) + (this.mul('crit') - 1); }
  get interval() { return this.aspd / (this.mul('aspd') * (this.B.syn['직업'] ? 1.15 : 1)); }
  get dr() { let d = 1; for (const b of this.buffs) if (b.dr) d *= b.dr; if (this.B.syn['기본']) d *= 0.87; return d; }
  buff(b) {
    const old = this.buffs.find((x) => x.id === b.id);
    if (old) Object.assign(old, b); else this.buffs.push({ ...b });
  }

  // ── 기술에서 쓰는 도구 ──
  act(keys, onEnd) { this.body.act(keys, onEnd); }
  cancelAct() { this.body.keys = null; this.body.pose({}, 150, 13); this.tween = null; }
  cp() { return this.B.boss.contact(this.y); }
  // 근접 타격: 보스 표면에 닿는 순간. 때린 쪽도 함께 멈춘다(국소 히트스톱).
  hit(mult = 1, o = {}) {
    const c = this.cp();
    const dmg = this.B.damage(this, this.atk * mult, { elem: this.elem, x: c.x, y: c.y, ...o });
    this.body.stop(0.025 + (o.power ?? 0.4) * 0.05);
    if (this.B.syn['변이체']) this.heal(dmg * 0.08, true);
    return dmg;
  }
  shoot(o) { return this.B.shoot(this, o); }
  dash(dx, dur, fn = ease.outCubic) { this.tween = { x0: this.x, x1: this.x + dx, t: 0, dur, fn }; }
  say(txt, color = '#fff') { this.B.fx.number(this.x, this.y - (this.body.s.frameHeight + 6), txt, { color, life: 1.0 }); }
  heal(v, quiet) {
    if (this.dead || v <= 0) return;
    const n = Math.min(this.maxHp - this.hp, v); this.hp += n;
    if (!quiet && n >= 1) { this.B.fx.number(this.x, this.y - 14, '+' + Math.round(n), { color: '#7ee07a' }); }
  }
  flash() { this.body.flash(); }

  takeHit(dmg, o = {}) {
    if (this.dead) return 0;
    if (this.invuln > 0) { this.B.fx.number(this.x, this.y - 14, '무적', { color: '#bfe8ff' }); return 0; }
    const bl = this.B.boss.st.blind;
    if (bl && R.chance(bl.v)) { this.B.fx.number(this.x, this.y - 14, 'MISS', { color: '#c8c0a8' }); return 0; }
    for (const b of this.buffs) if (b.evade && R.chance(b.evade)) { this.B.fx.number(this.x, this.y - 14, '회피', { color: b.evadeC || '#c8d8e8' }); this.body.kick('ox', -20); if (b.onEvade) b.onEvade(this); return 0; }
    if (this.kit.onHurt) dmg = this.kit.onHurt(this, dmg, o) ?? dmg;
    const sh = this.mem.share;
    if (sh && sh.t > 0 && !o.shared && !sh.to.dead && sh.to !== this) { const s = dmg * sh.k; dmg -= s; sh.to.takeHit(s, { ...o, shared: true, knock: 0.2 }); if (sh.onShare) sh.onShare(s); }
    dmg *= this.dr;
    if (this.shield > 0) {
      const s = Math.min(this.shield, dmg); this.shield -= s; dmg -= s;
      if (this.shield <= 0 && this.mem.onShieldBreak) { const f = this.mem.onShieldBreak; this.mem.onShieldBreak = null; f(this); }
    }
    this.hp -= dmg;
    this.body.flash(); this.body.stop(0.07);
    const k = o.knock ?? 0.8;
    this.body.kick('ox', -45 * k); this.body.kick('sx', 2.5 * k); this.body.kick('sy', -2.5 * k); this.body.kick('rot', -1.5 * k);
    if (o.freeze) { this.frozenT = Math.max(this.frozenT, o.freeze); this.cancelAct(); }
    if (dmg >= 1) this.B.fx.number(this.x, this.y - 14, Math.round(dmg), { color: '#ff7a7a' });
    sfx('hit', 0.3);
    if (this.hp <= 0) this.B.killUnit(this);
    return dmg;
  }
  takeDot(v, color) {
    if (this.dead || this.invuln > 0) return;
    this.hp -= v * this.dr;
    this.mem.dotAcc = (this.mem.dotAcc || 0) + v;
    if (this.mem.dotAcc > 6) { this.B.fx.number(this.x, this.y - 12, Math.round(this.mem.dotAcc), { color }); this.mem.dotAcc = 0; }
    if (this.hp <= 0) this.B.killUnit(this);
  }

  update(dt) {
    const B = this.B, b = this.body;
    if (this.dead) { this.deathT += dt; b.update(dt); return; }
    for (const x of this.buffs) {
      x.t -= dt;
      if (x.hot) this.heal(x.hot * dt, true);
      if (x.drain) this.hp = Math.max(1, this.hp - this.maxHp * x.drain * dt);
    }
    this.buffs = this.buffs.filter((x) => x.t > 0);
    if (this.invuln > 0) this.invuln -= dt;
    if (this.mem.share) { this.mem.share.t -= dt; if (this.mem.share.t <= 0) this.mem.share = null; }
    if (this.taunt > 0) this.taunt -= dt;
    if (this.kit.passive) this.kit.passive(this, dt, B);
    if (this.frozenT > 0) { this.frozenT -= dt; return; } // 얼어붙음: 몸까지 정지
    if (this.mem.stunT > 0) { this.mem.stunT -= dt; if (Math.random() < dt * 12) b.kick('ox', R.range(-8, 8)); b.update(dt); return; } // 공포: 몸은 떨지만 아무것도 못 한다
    b.update(dt);
    if (b.freezeT > 0) return;
    if (this.state === 'spawn') { this.spawnT -= dt; if (this.spawnT <= 0) this.state = 'move'; return; }
    if (this.held || this.mem.hold) return;
    if (this.tween) {
      const t = this.tween; t.t += dt; const u = clamp(t.t / t.dur);
      this.x = lerp(t.x0, t.x1, t.fn(u));
      if (u >= 1) this.tween = null;
    }
    const boss = B.boss; if (!boss || boss.dead) return;
    // 원하는 자리: 근접은 보스 바로 앞, 원거리는 사거리만큼 뒤
    const melee = this.range <= 0;
    let gx = melee ? boss.frontX - 3 - this.slotX : boss.frontX - this.range - this.slotX;
    if (this.mem.behind) gx = boss.x + boss.hw - 2; // 그림자 도약처럼 보스 뒤에 선 경우
    let gy = melee ? clamp(this.laneY, boss.y - 22, boss.y + 14) : this.laneY;
    if (!this.busy) {
      const dx = gx - this.x, dy = gy - this.y;
      const sp = this.spd * this.mul('spd') * (B.syn['동물'] ? 1.3 : 1);
      if (Math.abs(dx) > 1.5) this.x += Math.sign(dx) * Math.min(Math.abs(dx), sp * dt);
      if (Math.abs(dy) > 1) this.y += Math.sign(dy) * Math.min(Math.abs(dy), sp * 0.6 * dt);
      this.state = Math.abs(dx) < 3 && Math.abs(dy) < 3 ? 'fight' : this.state === 'fight' && Math.abs(dx) < 10 ? 'fight' : 'move';
    }
    // 서로 겹치지 않게 살짝 밀어내기
    for (const o of B.units) {
      if (o === this || o.dead) continue;
      const ddx = this.x - o.x, ddy = this.y - o.y;
      if (Math.abs(ddx) < 5 && Math.abs(ddy) < 3) { this.y += (ddy >= 0 ? 1 : -1) * dt * 10; this.laneY += (ddy >= 0 ? 1 : -1) * dt * 6; }
    }
    this.laneY = clamp(this.laneY, 114, 168);
    if (this.state !== 'fight') return;
    this.atkT -= dt; this.skillT += dt;
    if (this.busy) return;
    if (this.skillT >= this.skillCd && this.kit.skill) {
      this.skillT = 0; B.stats.skills++;
      const nm = this.row[7];
      this.say(nm, B.gradeColor(this.grade));
      this.kit.skill(this, B);
    } else if (this.atkT <= 0 && this.kit.attack) {
      this.atkT = this.interval;
      this.kit.attack(this, B);
    }
  }

  draw(ctx, v) {
    const b = this.body;
    if (this.dead) {
      const u = clamp(this.deathT / 0.7); b.alpha = 1 - u;
      if (b.alpha <= 0) return;
    } else if (this.state === 'spawn') {
      // 땅 위로 솟는 동안 발밑 흙 아래쪽을 잘라 땅을 뚫고 나오는 느낌
      const u = 1 - this.spawnT / 0.55;
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, 99999, (this.y - v.cy + 0.5) * v.S); ctx.clip();
      b.draw(ctx, v); ctx.restore();
      D.ellipse(ctx, v, this.x, this.y, 7 * (1 - u * 0.5), 2, '#1a0e12', 0.6 * (1 - u));
      return;
    }
    b.draw(ctx, v);
    if (this.shield > 0) D.ellipse(ctx, v, this.x, this.y - 6, 8, 9, this.mem.shieldColor || '#d6a8ff', 0.5 + Math.sin(this.B.time * 6) * 0.15, 0.8);
    if (this.frozenT > 0) { D.rect(ctx, v, this.x - 7, this.y - 13, 14, 13, '#b3e6f6', 0.45); D.rect(ctx, v, this.x - 6, this.y - 12, 2, 10, '#eafcff', 0.6); }
    if (this.mem.stunT > 0) { const t = this.B.time * 6, hy = this.y - b.s.frameHeight - 4; for (let i = 0; i < 3; i++) { const a = t + (i * Math.PI * 2) / 3; D.rect(ctx, v, this.x + Math.cos(a) * 5 - 0.5, hy + Math.sin(a) * 1.5, 1, 1, this.mem.stunC || '#a65ae0'); } }
    if (this.taunt > 0) D.ellipse(ctx, v, this.x, this.y, 9, 3, '#ff5a5a', 0.5 + Math.sin(this.B.time * 8) * 0.2, 0.7);
    // 체력 바 (닳았을 때만)
    if (this.hp < this.maxHp) {
      const w = 12, k = clamp(this.hp / this.maxHp), yy = this.y - b.s.frameHeight - 3;
      D.rect(ctx, v, this.x - w / 2, yy, w, 1.4, '#1a0c14', 0.8);
      D.rect(ctx, v, this.x - w / 2, yy, w * k, 1.4, k > 0.5 ? '#7ee07a' : k > 0.25 ? '#ffd24a' : '#ff5a5a');
      if (this.shield > 0) D.rect(ctx, v, this.x - w / 2, yy - 1.4, w * clamp(this.shield / this.maxHp), 1, '#d6a8ff');
    }
  }
}

function fakeSprite() {
  return { frames: [{}], animations: { idle: { frames: [0], ms: [500] }, walk: { frames: [0], ms: [100] }, hit: { frames: [0], ms: [70] } }, frameWidth: 16, frameHeight: 12, ax: 8, ay: 11 };
}

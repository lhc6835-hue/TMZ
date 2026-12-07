// 전투 한 판. 로직(update)과 그리기(render)를 분리해 Node에서도 시뮬레이션할 수 있다.
import { Boss } from './boss.js';
import { Horde } from './horde.js';
import { STAGES } from '../data/stages.js';
import { Unit } from './unit.js';
import { Body } from './body.js';
import { KITS } from '../data/kits.js';
import { REGIONS, diffScale, BOSS_BAL } from '../data/bosses.js';
import { GRADES, ROSTER } from '../data/roster.js';
import { Fx } from '../core/fx.js';
import { R, clamp, lerp, TAU, noise1, hash2 } from '../core/math.js';
import { RAMP, GRADE_HEX } from '../core/color.js';
import { sfx } from '../core/audio.js';
import * as D from '../core/draw.js';
import { NECRO_STAGES, necroStage, necroPower } from '../data/necro.js';

export const FIELD = { y0: 114, y1: 168, W: 320, H: 180 };
export const NECRO = { x: 38, y: 142, r: 48 };
const ELEM_RAMP = { phys: RAMP.bone, fire: RAMP.fire, ice: RAMP.ice, poison: RAMP.poison, shock: RAMP.shock, dark: RAMP.dark, holy: RAMP.holy, earth: RAMP.earth, water: RAMP.water };
const ELEM_NUM = { phys: '#ffffff', fire: '#ffb070', ice: '#bfe8ff', poison: '#a8e64a', shock: '#fff27a', dark: '#d6a8ff', holy: '#fff6c0', earth: '#e8c890', water: '#9ad6ff' };
export const MAX_UNITS = 12;
export const GUARD = { per: 0.2, max: 0.8, taken: 1 }; // 묘지 수호 비율

export class Battle {
  constructor(o) {
    this.o = o;
    this.region = REGIONS.find((r) => r.id === o.region);
    this.diff = o.diff || 0;
    this.scale = diffScale(this.diff);
    this.sprites = o.sprites; this.catalog = o.catalog;
    this.time = 0; this.freezeT = 0; this.slowT = 0; this.speed = 1;
    // 묘지기: 레벨에 따라 모습(단계)과 술법이 바뀐다
    this.necroLv = o.necroLv || o.acctLv || 1; this.necroStage = necroStage(this.necroLv); this.np = necroPower(this.necroLv);
    // 묘지기 강화(뼛가루로 산 것): 마나 최대치·회복·시작 마나·체력
    const up = this.up = { mana: 0, regen: 0, start: 0, hp: 0, ...(o.up || {}) };
    this.manaMax = 10 + up.mana; this.mana = Math.min(this.manaMax, 5 + up.start);
    this.manaRegen = 0.7 * this.np.regen * (this.necroStage >= 1 ? 1.05 : 1) * (1 + 0.06 * up.regen);
    this.np.hp = Math.round(this.np.hp * (1 + 0.08 * up.hp));
    this.units = []; this.projs = []; this.effects = []; this.warns = []; this.hazards = []; this.objects = []; this.timers = [];
    this.fx = new Fx(11);
    this.shakeAmp = 0; this.shakeT = 0; this.screenFlash = null;
    this.critAllT = 0; this.syn = {}; this.synT = 0; this.dotT = 0;
    this.stats = { damage: 0, summons: 0, skills: 0, deaths: 0, maxHit: 0, groggy: 0 };
    const nsp = o.necroSprites ? o.necroSprites[this.necroStage] : o.necroSprite;
    this.necro = { x: NECRO.x, y: NECRO.y, hp: this.np.hp, maxHp: this.np.hp, body: nsp ? new Body(nsp, NECRO.x, NECRO.y) : null, sp: nsp, stage: NECRO_STAGES[this.necroStage] };
    this.spell = { spark: 3, wave: 8, raise: 20, wraithT: 1 }; this.fallen = [];
    this.deck = (o.deck || []).map((d) => {
      const r = ROSTER[d.no];
      return { ...d, cost: r[3], cdMax: r[4], cd: 0 };
    });
    // 구역: 0~4는 잡몹 무리, 그 뒤(기본값)는 보스
    this.stage = o.stage ?? STAGES;
    this.boss = this.stage < STAGES ? new Horde(this.region, this.stage, this) : new Boss(this.region, this.diff, this, o.bossSprite);
    this.state = 'intro'; this.introT = 1.6; this.endT = 0; this.result = null;
    this.selected = -1;
    this.bg = o.bgCanvas || null;
  }

  gradeColor(g) { return GRADE_HEX[g]; }
  after(t, fn) { this.timers.push({ t, fn }); }
  shake(a) { this.shakeAmp = Math.min(5, this.shakeAmp + a); }
  freeze(t) { this.freezeT = Math.max(this.freezeT, t); }
  flashScreen(color = '#ffffff', t = 0.12, a = 0.8) { this.screenFlash = { color, t, max: t, a }; }
  effect(e) { e.t = 0; this.effects.push(e); return e; }
  allies(x, y, r) { return this.units.filter((u) => !u.dead && Math.hypot(u.x - x, (u.y - y) * 1.6) <= r); }

  // ── 소환 ──
  canSummon(i) {
    const c = this.deck[i]; if (!c) return false;
    return this.state === 'fight' && c.cd <= 0 && this.mana >= c.cost && this.units.filter((u) => !u.dead).length < MAX_UNITS;
  }
  clampSummon(x, y) {
    let dx = x - NECRO.x, dy = (y - NECRO.y) * 1.6; const d = Math.hypot(dx, dy);
    if (d > NECRO.r) { dx *= NECRO.r / d; dy *= NECRO.r / d; }
    return { x: clamp(NECRO.x + dx, 8, 120), y: clamp(NECRO.y + dy / 1.6, FIELD.y0, FIELD.y1) };
  }
  summon(i, x, y) {
    if (!this.canSummon(i)) { sfx('deny'); return null; }
    const c = this.deck[i]; const p = this.clampSummon(x, y);
    this.mana -= c.cost; c.cd = c.cdMax;
    const kit = KITS[c.no] || {};
    const u = new Unit(this, c.no, p.x, p.y, c, kit);
    this.units.push(u); this.stats.summons++;
    // 흙을 뚫고 솟아오른다: 납작하게 시작해서 길게 늘어났다 착지
    const b = u.body; b.ch.sy.set(0.2); b.ch.sx.set(1.35); b.ch.oy.set(-6); b.pose({}, 160, 9); b.kick('sy', 8); b.kick('oy', 40);
    this.fx.debris(p.x, p.y, 9, { ramp: RAMP.earth, max: 70 }); this.fx.puff(p.x, p.y, 6, { speed: 14, color: '#5a4848', hi: '#8a7470' });
    this.fx.light(p.x, p.y - 4, 16, GRADE_HEX[u.grade], 0.6);
    this.fx.ring(p.x, p.y, 12, GRADE_HEX[u.grade], 0.4, 1);
    if (this.necro.body) { const nb = this.necro.body; nb.act([[0, { sy: 1.12, sx: 0.92, lean: 0.12, oy: 1 }, 300, 14], [0.18, {}, 120, 10]]); }
    sfx('summon');
    return u;
  }

  // ── 피해 ──
  damage(src, amount, o = {}) {
    const bs = this.boss; if (!bs || bs.dead) return 0;
    const elem = o.elem || 'phys';
    let dmg = amount * (o.mult ?? 1), tag = '';
    if (this.region.weak?.includes(elem)) { dmg *= 1.5; tag = '!'; }
    if (this.region.resist?.includes(elem)) dmg *= 0.5;
    const st = bs.st;
    if (elem === 'shock' && st.wet) { dmg *= 2; tag = '!!'; }
    let def = bs.defense - (st.rot ? st.rot.n * 0.02 : 0) - (st.armor ? st.armor.n * 0.04 : 0) - (st.melt ? st.melt.v : 0);
    dmg *= 1 - clamp(def, -0.3, 0.8);
    if (st.vuln) dmg *= 1 + st.vuln.v;
    if (bs.groggyT > 0) dmg *= 1.5;
    if (bs.coreT > 0) dmg *= 1.5;
    if (src && o.skill && this.syn['원소']) dmg *= 1.2;
    let crit = !!o.crit;
    if (src && !o.dot && !crit) crit = R.chance(src.crit + (this.critAllT > 0 ? 1 : 0));
    if (crit) dmg *= 1.75;
    if (bs.shield > 0) {
      const sh = dmg * (elem === 'fire' ? 2 : 1);
      bs.shield -= sh;
      if (bs.shield <= 0) { dmg = (-bs.shield / (elem === 'fire' ? 2 : 1)) * 0.6; bs.shield = 0; this.fx.number(bs.x, bs.y - 50, '갑주 파괴!', { color: '#bfe8ff', big: true }); sfx('ice'); bs.addStagger(30); this.fx.debris(bs.x, bs.y - 20, 18, { ramp: RAMP.ice }); }
      else dmg *= 0.0;
    }
    const x = o.x ?? bs.frontX + 2, y = o.y ?? bs.y - (bs.horde ? 8 : 16);
    if (bs.horde) bs.hurt(dmg, o, o.x ?? null, o.y ?? null); else bs.hp -= dmg;
    if (bs.heldUnit) bs.held.dmg += dmg;
    this.stats.damage += dmg; this.stats.maxHit = Math.max(this.stats.maxHit, dmg);
    if (!o.dot) {
      const power = clamp(o.power ?? 0.4, 0, 1.5) * (crit ? 1.3 : 1);
      bs.hit(power);
      if (!o.noFx) {
        const ramp = ELEM_RAMP[elem] || RAMP.fire;
        this.fx.sparks(x, y, Math.round(4 + power * 8), { dir: Math.PI + (src ? 0 : 0), spread: 1.3, ramp, fy: bs.y + 2 });
        this.fx.flashStar(x, y, 3 + power * 5);
        this.fx.light(x, y, 10 + power * 12, ramp[ramp.length - 2], 0.6);
      }
      if (o.heavy || crit) this.freeze(o.heavy ? 0.06 + power * 0.05 : 0.035);
      this.shake(power * (crit ? 1.6 : 1));
      sfx(power > 0.9 ? 'heavy' : 'hit', power);
      bs.addStagger(o.stagger ?? power * 5);
    }
    if (!o.noNumber && (dmg >= 1 || bs.shield > 0)) {
      const txt = bs.shield > 0 && dmg === 0 ? '흡수' : Math.round(dmg) + tag;
      this.fx.number(x, y - 6, txt, { color: crit ? '#ffe14a' : o.dot ? (o.color || '#c8c8c8') : ELEM_NUM[elem], big: crit || dmg > 120, life: o.dot ? 0.6 : 0.8 });
    }
    if (bs.hp <= 0.5 && !bs.dead) this.bossDie();
    return dmg;
  }
  status(name, o = {}) {
    const st = this.boss.st, s = st[name];
    const MAX = { burn: 3, poison: 10, bleed: 5, chill: 5, rot: 10, armor: 5 };
    if (name === 'burn' && st.wet) return;
    if (name === 'wet') delete st.burn;
    if (MAX[name]) {
      const add = (o.n ?? 1) * (name === 'chill' && st.wet ? 2 : 1);
      if (s) { s.n = Math.min(MAX[name], s.n + add); s.t = Math.max(s.t, o.t ?? 4); s.dps = Math.max(s.dps || 0, o.dps || 0); }
      else st[name] = { n: Math.min(MAX[name], add), t: o.t ?? 4, dps: o.dps || 0 };
      if (name === 'chill' && st.chill.n >= 5 && !st.frozenImm) {
        st.frozen = { t: o.freeze ?? 1.5 }; st.frozenImm = { t: 4.5 }; delete st.chill;
        this.fx.number(this.boss.x, this.boss.y - 48, '빙결!', { color: '#bfe8ff', big: true }); sfx('ice'); this.boss.addStagger(20);
      }
    } else {
      st[name] = { v: Math.max(s?.v || 0, o.v ?? 0.2), t: Math.max(s?.t || 0, o.t ?? 4) };
    }
  }

  // ── 투사체 ──
  shoot(u, o) {
    const c = this.boss.contact(u.y);
    const sx = u.x + (o.ox ?? 5), sy = u.y - (o.oy ?? 8);
    const d = Math.hypot(c.x - sx, c.y - sy);
    return this.lob({ x: sx, y: sy, tx: c.x + (o.dx ?? 0), ty: c.y + (o.dy ?? 0), t: o.t ?? d / (o.speed ?? 160), h: o.h ?? 0, draw: o.draw, trail: o.trail, spin: o.spin, onLand: o.onHit, owner: u });
  }
  lob(o) { const p = { ...o, age: 0, px: o.x, py: o.y, hist: [] }; p.x0 = o.x; p.y0 = o.y; this.projs.push(p); return p; }

  // ── 보스 공격 처리 ──
  warn(owner, z) { const w = { ...z, owner, t: 0 }; this.warns.push(w); return w; }
  cancelWarns(owner) { this.warns = this.warns.filter((w) => w.owner !== owner); }
  hazard(h) { h.t = 0; this.hazards.push(h); return h; }
  inZone(z, x, y) {
    if (z.shape === 'circle') { const dx = (x - z.x) / z.r, dy = (y - z.y) / (z.r * 0.5); return dx * dx + dy * dy <= 1; }
    return x >= z.x0 && x <= z.x1 && y >= z.y0 && y <= z.y1;
  }
  zoneHit(z, dmg, o = {}) {
    dmg *= this.boss.atkMult;
    // 바리케이드가 장판 안에 있으면 대신 맞는다
    const wall = this.objects.find((ob) => ob.absorb && !ob.dead && this.inZone(z, ob.x, ob.y));
    if (wall) { wall.hp -= dmg; wall.hitT = 0.12; this.fx.number(wall.x, wall.y - 14, Math.round(dmg), { color: '#ffb070' }); if (wall.hp <= 0) wall.dead = true; return; }
    const guard = this.units.find((u) => !u.dead && u.mem.wallT > 0);
    for (const u of this.units) {
      if (u.dead || !this.inZone(z, u.x, u.y)) continue;
      let d = dmg;
      if (guard && guard !== u && u.x < guard.x && Math.abs(u.y - guard.y) < 22) d *= 0.5;
      u.takeHit(d, o);
    }
    if (o.necro !== false && this.inZone(z, this.necro.x, this.necro.y) && o.necro) this.necroHit(dmg, o);
  }
  // 묘지 수호: 살아 있는 좀비 한 마리당 20%씩(최대 80%) 묘지기 대신 몸으로 막는다.
  // 막은 몫은 묘지기와 가장 가까운 좀비가 고스란히 맞는다 → 경호 좀비를 어디에 두느냐가 곧 전략.
  guardShare() { return Math.min(GUARD.max, this.units.filter((u) => !u.dead).length * GUARD.per); }
  necroHit(dmg, o = {}) {
    const n = this.necro, share = this.guardShare();
    if (share > 0) {
      const g = this.units.filter((u) => !u.dead).sort((a, b) => Math.hypot(a.x - n.x, a.y - n.y) - Math.hypot(b.x - n.x, b.y - n.y))[0];
      g.takeHit(dmg * share * GUARD.taken, o);
      const gx = g.x, gy = g.y - 8;
      this.effect({ dur: 0.35, draw: (ctx, v, t) => { const a = 1 - t / 0.35; D.line(ctx, v, n.x + 4, n.y - 12, gx, gy, '#9ae64a', 2, a * 0.8); D.ellipse(ctx, v, gx, gy, 7, 9, '#d8ffb0', a * 0.7, 1); } });
      this.fx.number(gx, gy - 10, '막음', { color: '#b8f070' });
    }
    if (share < 1) this.hurtNecro(n.maxHp * BOSS_BAL.necro * (1 + 0.12 * this.diff) * (dmg / Math.max(1, this.boss.atk)) * (1 - share), share); // 보스 공격력이 아니라 묘지기 체력 비율로
  }
  hurtNecro(d, guarded = 0) {
    const n = this.necro; n.hp = Math.max(0, n.hp - d); n.hurtT = 0.5;
    if (n.body) { n.body.flash(); n.body.stop(0.08); n.body.kick('ox', -40 * (1 - guarded * 0.7)); n.body.kick('sx', 2); }
    this.fx.number(n.x, n.y - 20, Math.max(1, Math.round(d)), { color: '#ff5a5a', big: guarded < 0.5 });
    this.flashScreen('#ff3040', 0.12, 0.08 + 0.17 * (1 - guarded)); this.shake(0.8 + 1.2 * (1 - guarded));
    if (n.hp <= 0) this.end(false);
  }
  killUnit(u, eaten) {
    if (u.dead) return;
    if (u.kit.onFatal && u.kit.onFatal(u, this)) return; // 죽음을 버티는 기술
    if (u.mem.guard) { const g = u.mem.guard; u.mem.guard = null; if (g(u, this)) return; } // 다른 좀비가 걸어 준 보호(축복 등)
    u.dead = true; u.hp = 0; u.cancelAct(); this.stats.deaths++;
    if (u.card) this.fallen.push(u.card);
    const b = u.body; b.pose({ sy: 0.45, sx: 1.25, rot: -0.35, lean: -0.2 }, 90, 9);
    sfx('death');
    if (!eaten) {
      // 혼불이 묘지기에게 돌아가 마나 0.5
      const sx = u.x, sy = u.y - 6;
      this.effect({ dur: 0.9, draw: (ctx, v, t) => {
        const k = t / 0.9, x = lerp(sx, this.necro.x, k * k), y = lerp(sy, this.necro.y - 14, k) - Math.sin(k * Math.PI) * 24;
        D.disc(ctx, v, x, y, 1.6, '#a0ffe8'); D.glow(ctx, v, x, y, 7, '#4ac8b8', 0.7);
        D.disc(ctx, v, lerp(sx, this.necro.x, Math.max(0, k - 0.08) ** 2), lerp(sy, this.necro.y - 14, k - 0.08) - Math.sin(Math.max(0, k - 0.08) * Math.PI) * 24, 1, '#4ac8b8', 0.6);
      } });
      this.after(0.9, () => { this.mana = Math.min(this.manaMax, this.mana + 0.5); });
      this.fx.puff(u.x, u.y - 4, 5, { color: '#3a2c38', hi: '#6a5a68', rise: 10 });
    }
  }
  onGroggy() {
    this.stats.groggy++;
    this.freeze(0.18); this.shake(4); this.flashScreen('#ffffff', 0.1, 0.5);
    this.mana = Math.min(this.manaMax, this.mana + 2);
    this.fx.number(this.boss.x, this.boss.y - 52, '경직!', { color: '#a0ffe8', big: true });
    sfx('stagger');
  }
  bossDie() {
    const bs = this.boss;
    if (bs.horde) {
      // 무리 소탕: 짧고 가볍게
      bs.dead = true; this.freeze(0.12); this.slowT = 0.8; this.flashScreen('#ffffff', 0.1, 0.4); sfx('stagger');
      this.fx.number(bs.last.x, bs.last.y - 30, '소탕!', { color: '#ffe27a', big: true });
      this.after(1.4, () => this.end(true));
      return;
    }
    bs.dead = true; bs.hp = 0; bs.cancel?.();
    this.freeze(0.3); this.slowT = 1.4; this.shake(5); this.flashScreen('#ffffff', 0.18, 0.9);
    sfx('boom');
    for (let i = 0; i < 6; i++) this.after(0.2 + i * 0.22, () => {
      const x = bs.x + R.range(-14, 14), y = bs.y - R.range(4, bs.top);
      this.fx.sparks(x, y, 14, { ramp: RAMP.holy }); this.fx.light(x, y, 26, '#fff0a0', 0.9); sfx('boom'); this.shake(2);
    });
    this.after(1.6, () => {
      // 해 조각이 떠오른다
      this.effect({ dur: 1.4, draw: (ctx, v, t) => { const y = bs.y - 30 - t * 20; D.disc(ctx, v, bs.x, y, 3, '#fffde8'); D.glow(ctx, v, bs.x, y, 30, '#ffe27a', 0.9 - t * 0.4); } });
    });
    this.after(3.0, () => this.end(true));
  }
  end(win) {
    if (this.result) return;
    const n = this.necro;
    const stars = win ? 1 + (this.time <= 90 ? 1 : 0) + (n.hp >= n.maxHp * 0.5 ? 1 : 0) : 0;
    this.result = { win, stars, time: this.time, stats: this.stats, region: this.region.id, diff: this.diff, stage: this.stage };
    this.state = 'end';
    if (this.o.onEnd) this.o.onEnd(this.result);
  }

  // ── 묘지기 술법(단계 누적) ──
  necroTip() { const sp = this.necro.sp, b = this.necro.body; const t = sp && sp.tip ? sp.tip : [6, -12]; return [this.necro.x + t[0], this.necro.y + t[1] - (b ? b.z : 0)]; }
  necroCastPose() { const nb = this.necro.body; if (nb) nb.act([[0, { sy: 1.1, sx: 0.94, lean: -0.1, oy: 1 }, 260, 13], [0.16, { sy: 0.95, sx: 1.05, lean: 0.12 }, 400, 16], [0.34, {}, 110, 11]]); }
  updateNecro(dt) {
    if (this.boss.dead) return;
    const st = this.necroStage, sp = this.spell, np = this.np;
    // 1단계~: 영혼 불씨 → 2단계부터 영혼탄 두 발
    sp.spark -= dt;
    if (sp.spark <= 0) {
      sp.spark = st >= 1 ? 4.5 : 6;
      this.necroCastPose();
      const shots = st >= 1 ? 2 : 1;
      for (let i = 0; i < shots; i++) this.after(0.16 + i * 0.14, () => this.soulBolt(st >= 1 ? np.bolt : np.spark, st >= 1));
    }
    // 3단계~: 맴도는 망령
    if (st >= 2) {
      sp.wraithT -= dt;
      if (sp.wraithT <= 0) {
        sp.wraithT = 1;
        this.damage(null, np.wraith * 2, { elem: 'dark', color: '#d6a8ff', dot: true, necroSpell: true });
      }
    }
    // 4단계~: 죽음의 파동
    if (st >= 3) {
      sp.wave -= dt;
      if (sp.wave <= 0) { sp.wave = 12; this.deathWave(); }
    }
    // 5단계: 군단 기상
    if (st >= 4) {
      sp.raise -= dt;
      if (sp.raise <= 0) { sp.raise = 30; this.raiseLegion(); }
    }
    const nb = this.necro.body;
    if (nb && this.necro.stage.float) nb.z = 3 + Math.sin(this.time * 2.2) * 1.2;
  }
  soulBolt(dmg, big) {
    const [x, y] = this.necroTip(), bs = this.boss, col = this.necro.stage.glow;
    const ty = bs.y - 18 + R.range(-6, 6);
    sfx('zap');
    this.lob({ x, y, tx: bs.frontX + 4, ty, t: 0.42, h: big ? 10 : 6, trail: { c: col, w: 1, a: 0.6, len: 5 },
      draw: (ctx, v, p) => { D.disc(ctx, v, p.x, p.y, big ? 2 : 1.4, col); D.rect(ctx, v, p.x - 0.5, p.y - 0.5, 1, 1, '#ffffff'); D.glow(ctx, v, p.x, p.y, big ? 9 : 6, col, 0.55); },
      onLand: () => {
        this.damage(null, dmg, { elem: 'dark', color: col, necroSpell: true });
        this.fx.sparks(bs.frontX + 4, ty, big ? 7 : 4, { ramp: RAMP.soul || RAMP.heal, min: 30, max: 90 }); this.fx.light(bs.frontX + 4, ty, 12, col, 0.6);
      } });
    this.fx.light(x, y, 10, col, 0.8, 0.15);
  }
  deathWave() {
    const n = this.necro, bs = this.boss, col = n.stage.glow;
    this.necroCastPose(); sfx('roar'); this.shake(1.5);
    this.effect({ dur: 0.7, draw: (ctx, v, t) => {
      const u = t / 0.7, r = 8 + u * (bs.x - n.x);
      D.ellipse(ctx, v, n.x, n.y, r, r * 0.32, col, 1 - u, 2); D.ellipse(ctx, v, n.x, n.y, r * 0.92, r * 0.29, '#ffffff', (1 - u) * 0.6, 1);
    } });
    this.after(0.55, () => {
      this.damage(null, this.np.wave, { elem: 'dark', color: col, necroSpell: true });
      bs.addStagger(18); bs.hit(1); this.shake(2);
      this.fx.number(bs.x, bs.y - 50, '죽음의 파동', { color: col, big: true });
    });
  }
  raiseLegion() {
    const picks = this.fallen.splice(-2);
    this.mana = Math.min(this.manaMax, this.mana + 2);
    this.necroCastPose(); sfx('groan'); this.flashScreen('#9ae64a', 0.15, 0.2);
    this.fx.number(this.necro.x, this.necro.y - 26, '군단 기상', { color: this.necro.stage.glow, big: true });
    picks.forEach((card, i) => {
      if (this.units.filter((u) => !u.dead).length >= MAX_UNITS) return;
      const p = this.clampSummon(this.necro.x + 18 + i * 12, this.necro.y + (i ? 10 : -8));
      const u = new Unit(this, card.no, p.x, p.y, card, KITS[card.no] || {});
      u.hp = u.maxHp * 0.6; this.units.push(u);
      const b = u.body; b.ch.sy.set(0.2); b.ch.sx.set(1.35); b.pose({}, 160, 9); b.kick('sy', 8);
      this.fx.debris(p.x, p.y, 8, { ramp: RAMP.earth }); this.fx.light(p.x, p.y - 4, 16, this.necro.stage.glow, 0.7); this.fx.ring(p.x, p.y, 12, this.necro.stage.glow, 0.4, 1);
    });
  }

  // ── 진행 ──
  update(rdt) {
    let dt = rdt * this.speed;
    this.shakeT += rdt; this.shakeAmp = Math.max(0, this.shakeAmp - rdt * 8);
    if (this.screenFlash) { this.screenFlash.t -= rdt; if (this.screenFlash.t <= 0) this.screenFlash = null; }
    if (this.freezeT > 0) { this.freezeT -= rdt; return; }
    if (this.slowT > 0) { this.slowT -= rdt; dt *= 0.3; }
    if (this.state === 'intro') {
      this.introT -= dt; this.boss.t += dt;
      for (const n in this.boss.ch) this.boss.ch[n].update(dt);
      if (this.necro.body) this.necro.body.update(dt);
      if (this.introT <= 0) this.state = 'fight';
      return;
    }
    if (this.state === 'fight') {
      this.time += dt;
      this.mana = Math.min(this.manaMax, this.mana + this.manaRegen * dt);
      for (const c of this.deck) c.cd = Math.max(0, c.cd - dt);
      this.updateNecro(dt);
      if (this.time >= 180 && !this.boss.dead) this.end(false);
    }
    if (this.critAllT > 0) this.critAllT -= dt;
    // 시너지 (같은 계열 3마리 이상)
    this.synT -= dt;
    if (this.synT <= 0) {
      this.synT = 0.5; const cnt = {};
      for (const u of this.units) if (!u.dead && u.state !== 'spawn') cnt[u.cat] = (cnt[u.cat] || 0) + 1;
      this.syn = {}; for (const k in cnt) if (cnt[k] >= 3) this.syn[k] = cnt[k];
    }
    // 지속 피해 틱
    this.dotT -= dt;
    if (this.dotT <= 0 && !this.boss.dead) {
      this.dotT = 0.5; const st = this.boss.st, base = 6 * this.scale.atk;
      if (st.burn) this.damage(null, st.burn.n * (st.burn.dps || base) * 0.5, { dot: true, elem: 'fire', color: '#ff9a50' });
      if (st.poison) this.damage(null, st.poison.n * (st.poison.dps || base * 0.5) * 0.5, { dot: true, elem: 'poison', color: '#a8e64a' });
      if (st.bleed) this.damage(null, st.bleed.n * (st.bleed.dps || base * 0.6) * 0.5 * (this.boss.keys ? 2 : 1), { dot: true, elem: 'phys', color: '#ff5a6a' });
      if (st.burn && Math.random() < 0.8) this.fx.puff(this.boss.x + R.range(-10, 10), this.boss.y - R.range(8, 30), 1, { color: '#c2361a', hi: '#ffae3a', rise: 20, alpha: 0.6, size: 2 });
      if (st.poison) this.fx.puff(this.boss.x + R.range(-12, 12), this.boss.y - R.range(4, 26), 1, { color: '#3f7a1c', hi: '#a8e64a', rise: 8, alpha: 0.5, size: 1.6 });
      if (st.wet) this.fx.sparks(this.boss.x + R.range(-12, 12), this.boss.y - R.range(10, 30), 1, { ramp: RAMP.water, dir: Math.PI / 2, spread: 0.2, min: 5, max: 20, up: 0, fy: this.boss.y });
    }
    for (const tm of this.timers) tm.t -= dt;
    const due = this.timers.filter((t) => t.t <= 0); this.timers = this.timers.filter((t) => t.t > 0);
    for (const t of due) t.fn();
    this.boss.update(dt);
    for (const u of this.units) u.update(dt);
    this.units = this.units.filter((u) => !(u.dead && u.deathT > 0.8));
    if (this.necro.body) this.necro.body.update(dt);
    for (const p of this.projs) {
      p.age += dt; const u = clamp(p.age / p.t);
      p.px = p.x; p.py = p.y;
      p.x = lerp(p.x0, p.tx, u); p.y = lerp(p.y0, p.ty, u) - Math.sin(u * Math.PI) * (p.h || 0);
      if (p.trail) { p.hist.push([p.x, p.y]); if (p.hist.length > (p.trail.len || 6)) p.hist.shift(); }
      if (u >= 1 && !p.done) { p.done = true; if (p.onLand) p.onLand(p); }
    }
    this.projs = this.projs.filter((p) => !p.done);
    for (const w of this.warns) { w.t += dt; if (w.t >= w.dur) { w.done = true; if (w.onFire) w.onFire(w); } }
    this.warns = this.warns.filter((w) => !w.done);
    for (const h of this.hazards) {
      h.t += dt;
      if (h.tick) for (const u of this.units) if (!u.dead && this.inZone(h, u.x, u.y)) h.tick(u, dt);
      if (h.ally) h.ally(dt, h);
    }
    this.hazards = this.hazards.filter((h) => h.t < h.dur);
    for (const e of this.effects) { e.t += dt; if (e.update) e.update(e, dt); }
    this.effects = this.effects.filter((e) => e.t < e.dur);
    for (const ob of this.objects) { ob.t = (ob.t || 0) + dt; ob.hitT = Math.max(0, (ob.hitT || 0) - dt); if (ob.t >= ob.dur) ob.dead = true; if (ob.update) ob.update(ob, dt); }
    this.objects = this.objects.filter((o) => !o.dead);
    this.fx.update(dt);
  }

  // ── 그리기 ──
  render(ctx, v) {
    const S = v.S;
    if (this.bg) { ctx.drawImage(this.bg, 0, 0, FIELD.W * S, FIELD.H * S); }
    drawFog(ctx, v, this.region, this.shakeT);
    // 소환진
    const sel = this.selected >= 0 && this.deck[this.selected];
    const pulse = 0.5 + Math.sin(this.shakeT * 4) * 0.2;
    D.ellipse(ctx, v, NECRO.x, NECRO.y, NECRO.r, NECRO.r / 1.6, sel ? '#a0ffe8' : '#4ac8b8', sel ? 0.55 * pulse + 0.2 : 0.18, 0.8);
    if (sel) D.ellipse(ctx, v, NECRO.x, NECRO.y, NECRO.r, NECRO.r / 1.6, '#4ac8b8', 0.08);
    for (const h of this.hazards) drawHazard(ctx, v, h, this.time);
    for (const w of this.warns) drawWarn(ctx, v, w, this);
    for (const e of this.effects) if (e.layer === 'back' && e.draw) e.draw(ctx, v, e.t, e);
    const ents = [];
    for (const u of this.units) ents.push({ y: u.y, d: () => u.draw(ctx, v) });
    for (const ob of this.objects) if (ob.draw) ents.push({ y: ob.y, d: () => ob.draw(ctx, v, ob) });
    if (this.boss.horde) for (const e of this.boss.ents()) ents.push({ y: e.y, d: () => e.d(ctx, v) }); else ents.push({ y: this.boss.y, d: () => this.boss.draw(ctx, v) });
    if (this.necro.body) ents.push({ y: this.necro.y, d: () => { this.necro.body.draw(ctx, v); drawLantern(ctx, v, this, this.shakeT); } });
    if (this.necroStage >= 2 && !this.boss.dead) drawWraiths(ctx, v, this);
    ents.sort((a, b) => a.y - b.y);
    for (const e of ents) e.d();
    for (const p of this.projs) {
      if (p.trail && p.hist.length > 1) D.poly(ctx, v, p.hist, p.trail.c || '#fff', p.trail.w || 1, p.trail.a ?? 0.5);
      if (p.draw) p.draw(ctx, v, p);
    }
    for (const e of this.effects) if (e.layer !== 'back' && e.draw) e.draw(ctx, v, e.t, e);
    this.fx.draw(ctx, v);
    drawNecroHp(ctx, v, this);
    if (this.screenFlash) { const f = this.screenFlash; ctx.globalAlpha = f.a * (f.t / f.max); ctx.fillStyle = f.color; ctx.fillRect(0, 0, FIELD.W * S, FIELD.H * S); ctx.globalAlpha = 1; }
  }
  shakeOffset() {
    return { x: noise1(this.shakeT * 28, 3) * this.shakeAmp, y: noise1(this.shakeT * 28, 7) * this.shakeAmp * 0.7 };
  }
}

// 묘지기 발밑 체력바 + 수호 칸(좀비가 막아 주는 정도)
function drawNecroHp(ctx, v, B) {
  const n = B.necro; if (B.state === 'end' && n.hp <= 0) return;
  const W = 26, x = Math.round(n.x - W / 2), y = Math.round(n.y + 5), k = clamp(n.hp / n.maxHp);
  if (n.hurtT > 0) n.hurtT -= 1 / 60;
  n.ghost = n.ghost == null ? k : Math.max(k, n.ghost - 0.004);
  D.rect(ctx, v, x - 1, y - 1, W + 2, 5, '#08050a', 0.9);
  D.rect(ctx, v, x, y, W * n.ghost, 3, '#fff3d8');
  const low = k < 0.35, col = low ? (Math.sin(B.time * 12) > 0 ? '#ff5a5a' : '#d83a48') : '#9ae64a';
  D.rect(ctx, v, x, y, W * k, 3, col); D.rect(ctx, v, x, y, W * k, 1, low ? '#ffb0a0' : '#d8ffb0');
  if (B.boss.horde) return; // 잡몹 구역은 수호와 무관(잡몹이 직접 걸어와 때린다)
  const share = B.guardShare(), pips = Math.round(share / GUARD.per), max = Math.round(GUARD.max / GUARD.per);
  for (let i = 0; i < max; i++) D.rect(ctx, v, x + i * 4, y + 5, 3, 2, i < pips ? '#d8ffb0' : '#3a2c38', i < pips ? 0.95 : 0.8);
}

function drawWarn(ctx, v, w, B) {
  const u = clamp(w.t / w.dur), blink = 0.55 + Math.sin(w.t * (10 + u * 18)) * 0.25;
  const col = w.faint ? '#ff9a50' : '#ff4a4a';
  if (w.shape === 'circle') {
    D.ellipse(ctx, v, w.x, w.y, w.r, w.r * 0.5, col, blink, 0.9);
    D.ellipse(ctx, v, w.x, w.y, w.r * u, w.r * 0.5 * u, col, w.faint ? 0.1 : 0.22);
  } else {
    const wd = w.x1 - w.x0, ht = w.y1 - w.y0;
    D.frame(ctx, v, w.x0, w.y0, wd, ht, col, blink);
    D.rect(ctx, v, w.x1 - wd * u, w.y0, wd * u, ht, col, w.faint ? 0.08 : 0.2);
  }
}
function drawHazard(ctx, v, h, time) {
  const fade = Math.min(1, h.t / 0.2) * Math.min(1, (h.dur - h.t) / 0.5);
  if (h.draw) { h.draw(ctx, v, h, fade); return; }
  if (h.shape === 'circle') {
    D.ellipse(ctx, v, h.x, h.y, h.r, h.r * 0.5, h.color, 0.35 * fade);
    D.ellipse(ctx, v, h.x, h.y, h.r * 0.7, h.r * 0.35, h.color, 0.3 * fade);
    if (h.fire) D.glow(ctx, v, h.x, h.y, h.r * 1.4, h.color, 0.3 * fade);
    for (let i = 0; i < 3; i++) { const a = time * 2 + i * 2.1; D.disc(ctx, v, h.x + Math.cos(a) * h.r * 0.5, h.y + Math.sin(a) * h.r * 0.2, 0.8, '#ffffff', 0.4 * fade); }
  } else {
    D.rect(ctx, v, h.x0, h.y0, h.x1 - h.x0, h.y1 - h.y0, h.color, 0.32 * fade);
    if (h.fire) for (let x = h.x0; x < h.x1; x += 8) D.glow(ctx, v, x + 4, (h.y0 + h.y1) / 2, 7, h.color, 0.25 * fade * (0.7 + Math.sin(time * 6 + x) * 0.3));
  }
}
function drawFog(ctx, v, rg, t) {
  // 천천히 흘러가는 반투명 안개 띠
  for (let i = 0; i < 7; i++) {
    const x = ((i * 61 + t * (4 + i)) % 380) - 30, y = 112 + (i % 3) * 22 + Math.sin(t * 0.4 + i) * 3;
    D.ellipse(ctx, v, x, y, 34, 4, rg.fog, 0.06);
  }
}
function drawLantern(ctx, v, B, t) {
  const fl = 0.75 + noise1(t * 6, 9) * 0.2, [x, y] = B.necroTip(), c = B.necro.stage.glow;
  D.glow(ctx, v, x, y, (14 + B.necroStage * 4) * fl, c, 0.3);
  D.glow(ctx, v, x, y, 4, '#ffffff', 0.5);
}
// 3단계부터 보스 주위를 맴도는 망령 둘: 작은 해골 머리 + 꼬리
function drawWraiths(ctx, v, B) {
  const bs = B.boss, t = B.shakeT, c = B.necro.stage.glow;
  for (let i = 0; i < 2; i++) {
    const a = t * 2.1 + i * Math.PI, x = bs.x + Math.cos(a) * (bs.hw + 6), y = bs.y - 20 + Math.sin(a) * 5 + Math.sin(t * 5 + i) * 2;
    for (let k = 1; k <= 4; k++) { const b = a - k * 0.16; D.rect(ctx, v, bs.x + Math.cos(b) * (bs.hw + 6) - 0.5, bs.y - 20 + Math.sin(b) * 5 - 0.5 + Math.sin(t * 5 + i) * 2, 1, 1, c, 0.7 - k * 0.15); }
    D.rect(ctx, v, x - 1.5, y - 1.5, 3, 3, '#e8f0d8'); D.rect(ctx, v, x - 1, y - 0.5, 1, 1, '#1a1018'); D.rect(ctx, v, x + 0.5, y - 0.5, 1, 1, '#1a1018');
    D.glow(ctx, v, x, y, 6, c, 0.35);
  }
}

// 배경을 월드 해상도로 한 번 그려 둔다(정적).
export function paintBackground(rg, seed = 1) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = FIELD.W; c.height = FIELD.H;
  const g = c.getContext('2d');
  const sky = rg.sky, gr = rg.ground;
  const bands = [0, 30, 58, 82, 100];
  sky.forEach((col, i) => { g.fillStyle = col; g.fillRect(0, bands[i], 320, bands[i + 1] - bands[i]); });
  // 지평선에 걸린 해 (영원한 황혼)
  const pv = { S: 1, cx: 0, cy: 0 };
  D.disc(g, pv, 200, 104, 34, '#ffcf7a', 0.25); D.disc(g, pv, 200, 104, 18, '#ffcf7a', 0.6); D.disc(g, pv, 200, 104, 10, '#fff2c8');
  // 먼 실루엣
  g.fillStyle = shade(sky[1], 0.7);
  for (let x = 0; x < 320; x += 1) { const h = 8 + noise1(x * 0.04, seed) * 6 + noise1(x * 0.13, seed + 4) * 2; g.fillRect(x, 100 - h, 1, h + 2); }
  g.fillStyle = shade(sky[0], 0.8);
  for (let x = 0; x < 320; x += 1) { const h = 4 + noise1(x * 0.07, seed + 9) * 4; g.fillRect(x, 106 - h, 1, h); }
  // 땅
  for (let y = 104; y < 180; y++) {
    const k = (y - 104) / 76; g.fillStyle = gr[Math.min(gr.length - 1, Math.floor(k * gr.length))]; g.fillRect(0, y, 320, 1);
  }
  for (let i = 0; i < 260; i++) {
    const x = Math.floor(hash2(i, 1, seed) * 320), y = 106 + Math.floor(hash2(i, 2, seed) ** 0.7 * 74);
    g.fillStyle = hash2(i, 3, seed) < 0.5 ? shade(gr[1], 1.12) : shade(gr[2], 0.85);
    g.fillRect(x, y, 1 + Math.floor(hash2(i, 4, seed) * 3), 1);
  }
  // 지역 소품
  const P = { grave: drawGrave, reed: drawReed, rock: drawRockProp, ruin: drawRuin, brazier: drawBrazier, coral: drawCoral, crate: drawCrate, pillar: drawPillar };
  for (let i = 0; i < 6; i++) { const x = 20 + i * 52 + hash2(i, 5, seed) * 20; P[rg.prop]?.(g, x, 106 + hash2(i, 6, seed) * 6, gr, sky); }
  return c;
}
function shade(hexs, k) {
  const n = parseInt(hexs.slice(1), 16), r = Math.min(255, ((n >> 16) & 255) * k), gg = Math.min(255, ((n >> 8) & 255) * k), b = Math.min(255, (n & 255) * k);
  return `rgb(${r | 0},${gg | 0},${b | 0})`;
}
function drawGrave(g, x, y, gr) { g.fillStyle = '#5a6478'; g.fillRect(x, y - 9, 6, 9); g.fillRect(x + 1, y - 10, 4, 1); g.fillStyle = '#8a94a8'; g.fillRect(x, y - 9, 1, 9); g.fillStyle = '#e8f0f8'; g.fillRect(x, y - 10, 6, 1); }
function drawReed(g, x, y) { g.fillStyle = '#2a3a1c'; for (let i = 0; i < 5; i++) g.fillRect(x + i * 2, y - 6 - (i % 3) * 3, 1, 6 + (i % 3) * 3); g.fillStyle = '#6a5a2a'; g.fillRect(x + 4, y - 13, 1, 3); }
function drawRockProp(g, x, y) { g.fillStyle = '#2a1e1c'; g.fillRect(x, y - 5, 9, 5); g.fillRect(x + 2, y - 7, 5, 2); g.fillStyle = '#ff7a2a'; g.fillRect(x + 3, y - 4, 1, 3); }
function drawRuin(g, x, y) { g.fillStyle = '#2a2430'; g.fillRect(x, y - 14, 5, 14); g.fillRect(x + 5, y - 9, 2, 9); g.fillStyle = '#4a4458'; g.fillRect(x, y - 14, 1, 14); g.fillStyle = '#5a1a2a'; g.fillRect(x + 1, y - 13, 3, 5); g.fillRect(x + 2, y - 8, 1, 2); }
function drawBrazier(g, x, y) { g.fillStyle = '#2a1810'; g.fillRect(x + 2, y - 6, 1, 6); g.fillRect(x + 5, y - 6, 1, 6); g.fillRect(x, y - 8, 8, 2); g.fillStyle = '#d23226'; g.fillRect(x + 1, y - 10, 6, 2); g.fillStyle = '#fe9f30'; g.fillRect(x + 2, y - 12, 4, 2); g.fillStyle = '#fefd83'; g.fillRect(x + 3, y - 13, 2, 1); }
function drawCoral(g, x, y) { g.fillStyle = '#4f1675'; g.fillRect(x + 3, y - 9, 2, 9); g.fillRect(x, y - 6, 3, 1); g.fillRect(x, y - 9, 1, 3); g.fillRect(x + 5, y - 5, 3, 1); g.fillRect(x + 7, y - 8, 1, 3); g.fillStyle = '#cb69e6'; g.fillRect(x + 3, y - 10, 1, 1); g.fillRect(x, y - 10, 1, 1); g.fillRect(x + 7, y - 9, 1, 1); }
function drawCrate(g, x, y) { g.fillStyle = '#3a3026'; g.fillRect(x, y - 7, 8, 7); g.fillStyle = '#5a4a36'; g.fillRect(x, y - 7, 8, 1); g.fillRect(x, y - 4, 8, 1); g.fillStyle = '#1283a8'; g.fillRect(x + 10, y - 12, 2, 12); g.fillRect(x + 8, y - 12, 6, 1); g.fillStyle = '#7a4a2a'; g.fillRect(x + 10, y - 6, 2, 1); }
function drawPillar(g, x, y) { g.fillStyle = '#7b5703'; g.fillRect(x + 1, y - 16, 5, 16); g.fillStyle = '#b4800f'; g.fillRect(x, y - 17, 7, 2); g.fillRect(x, y - 2, 7, 2); g.fillStyle = '#e6b02d'; g.fillRect(x + 1, y - 16, 1, 14); }

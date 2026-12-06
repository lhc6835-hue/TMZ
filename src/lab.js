// 모션 테스트 장면: 좀비 몇 종이 소환되어 걸어가 보스를 때리고, 보스의 내려찍기에 맞는다.
// 목적은 "부드럽고 쫀득한가"를 눈으로 확인하는 것. 느리게 보기(0.25x)로 프레임 사이가 끊기지 않는지 본다.
import { loadZombies, loadBoss } from './core/sprites.js';
import { Body } from './game/body.js';
import { Fx } from './core/fx.js';
import { Spring, TAU, clamp, noise1 } from './core/math.js';
import { RAMP } from './core/color.js';

const cv = document.getElementById('view');
const ctx = cv.getContext('2d');
const W = 320, H = 180;
const view = { S: 4, cx: 0, cy: 0 };
let timeScale = 1, paused = false;

function resize() {
  const dpr = window.devicePixelRatio || 1;
  cv.width = Math.floor(innerWidth * dpr); cv.height = Math.floor(innerHeight * dpr);
  view.S = Math.max(2, Math.floor(Math.min(cv.width / W, cv.height / H)));
  view.ox = (cv.width - W * view.S) / 2; view.oy = (cv.height - H * view.S) / 2;
}
addEventListener('resize', resize); resize();

const fx = new Fx(3);
const shake = { amp: 0, t: 0 };
const addShake = (a) => { shake.amp = Math.min(4, shake.amp + a); };

// ── 보스(임시 더미: 얼음 골렘, 숨쉬기·피격·내려찍기만) ──
const boss = {
  x: 250, y: 150, sp: null, flashT: 0, freezeT: 0, t: 0,
  rot: new Spring(0, 90, 11), sx: new Spring(1, 120, 10), sy: new Spring(1, 120, 10), ox: new Spring(0, 140, 12),
  atkT: 3.5, phase: 'idle',
  hit(power) {
    this.flashT = 0.12; this.freezeT = Math.max(this.freezeT, 0.03 + power * 0.05);
    this.ox.kick(18 * power); this.rot.kick(0.6 * power); this.sx.kick(-0.5 * power); this.sy.kick(0.5 * power);
  },
};

const zs = [];
const plan = [
  // [번호, 레인 y, 공격 타입]
  [1, 128, 'bite'], [22, 140, 'baton'], [28, 152, 'chop'], [40, 134, 'tackle'], [29, 160, 'cleave'], [7, 146, 'punch'],
];

function contact(z, power, sparkRamp = RAMP.fire) {
  const hx = boss.x - 16 + Math.random() * 4, hy = z.y - 7;
  boss.hit(power);
  z.stop(0.03 + power * 0.05);
  fx.sparks(hx, hy, 6 + power * 8, { dir: Math.PI, spread: 1.2, ramp: sparkRamp, fy: z.y + 2 });
  fx.flashStar(hx, hy, 5 + power * 5);
  fx.light(hx, hy, 14 + power * 10, '#ffd28a', 0.7);
  fx.number(hx, hy - 6, Math.round(12 + power * 30 + Math.random() * 6), { color: power > 0.7 ? '#ffe14a' : '#fff', big: power > 0.7 });
  addShake(power * 2.2);
}

// 좀비마다 다른 몸놀림. 윈드업(반대로 젖힘) → 릴리스(크게 바뀌는 실루엣) → 접촉 → 회복(스프링).
const ATTACKS = {
  bite: (z) => z.act([
    [0, { lean: -0.18, sx: 0.92, sy: 1.08, ox: -1.5 }, 90, 12],
    [0.22, { lean: 0.32, sx: 1.22, sy: 0.86, ox: 6 }, 520, 26],
    [0.3, null, 0, 0, () => contact(z, 0.35)],
    [0.34, { lean: 0.08, sx: 0.96, sy: 1.04, ox: 2 }, 160, 11],
  ]),
  baton: (z) => z.act([
    [0, { rot: -0.32, oy: 1.5, sx: 0.94, sy: 1.1, lean: -0.1 }, 110, 13],
    [0.26, { rot: 0.38, oy: 0, sx: 1.18, sy: 0.88, lean: 0.25, ox: 4 }, 600, 28, (b) => fx.arc(b.x + 4, b.y - 9, 7, -2.2, 0.3, '#c9d6ff')],
    [0.32, null, 0, 0, () => contact(z, 0.5, RAMP.shock)],
    [0.36, { rot: 0.08, sy: 1, ox: 1 }, 140, 10],
  ]),
  chop: (z) => {
    const k = [];
    for (let i = 0; i < 3; i++) {
      const t = i * 0.16;
      k.push([t, { rot: -0.2, oy: 0.8, lean: -0.05, sy: 1.06 }, 420, 22]);
      k.push([t + 0.07, { rot: 0.3, oy: 0, lean: 0.18, sx: 1.1, sy: 0.92, ox: 3 }, 700, 30, (b) => fx.arc(b.x + 5, b.y - 7, 5, -1.6, 0.5, '#e8eef4', 0.12, 1.8)]);
      k.push([t + 0.1, null, 0, 0, () => contact(z, 0.18)]);
    }
    k.push([0.52, {}, 160, 12]);
    z.act(k);
  },
  tackle: (z) => z.act([
    [0, { ox: -7, lean: -0.15, sx: 0.88, sy: 1.1 }, 70, 11],
    [0.38, { ox: 12, lean: 0.4, sx: 1.35, sy: 0.8 }, 700, 30, (b) => fx.puff(b.x - 4, b.y, 5, { speed: 18 })],
    [0.46, null, 0, 0, (b) => { contact(z, 1); fx.ring(boss.x - 14, b.y, 22, '#ffe8b0'); }],
    [0.5, { ox: 4, lean: -0.1, sx: 0.9, sy: 1.08 }, 120, 9],
  ]),
  cleave: (z) => z.act([
    [0, { rot: -0.5, oy: 2, sx: 0.88, sy: 1.22, lean: -0.22 }, 55, 10],        // 천천히 크게 들어 올리고
    [0.55, { rot: 0.55, oy: -0.5, sx: 1.3, sy: 0.74, lean: 0.35, ox: 5 }, 900, 34, (b) => fx.arc(b.x + 3, b.y - 8, 10, -2.6, 0.6, '#ff8a8a', 0.22, 3)],
    [0.6, null, 0, 0, (b) => { contact(z, 0.95, RAMP.blood); fx.debris(boss.x - 14, b.y, 8, { ramp: RAMP.ice }); fx.puff(boss.x - 14, b.y, 6); }],
    [0.68, { rot: 0.25, sy: 0.95, ox: 3 }, 90, 9],
  ]),
  punch: (z) => z.act([
    [0, { ox: -2, lean: -0.12, sx: 0.9, sy: 1.08 }, 140, 14],
    [0.2, { ox: 5, lean: 0.25, sx: 1.2, sy: 0.88 }, 650, 28],
    [0.26, null, 0, 0, (b) => { contact(z, 0.45, RAMP.fire); fx.puff(boss.x - 16, b.y - 7, 4, { color: '#c2361a', hi: '#ffae3a', rise: 14, alpha: 0.7 }); }],
    [0.3, { ox: 1.5, lean: 0.05 }, 150, 11],
  ]),
};

function spawn(no, y, atk, delay) {
  const z = new Body(sprites.byNo[no], 40 + Math.random() * 20, y);
  z.atk = atk; z.state = 'spawn'; z.cd = 0.6 + Math.random(); z.wait = delay; z.alpha = 0;
  z.slot = boss.x - 34 - (atk === 'tackle' ? 6 : 0) + (y - 145) * 0.25;
  zs.push(z);
}
function rise(z) {
  // 흙을 뚫고 솟아오름: 납작 → 길게 늘어남 → 착지 스쿼시
  z.alpha = 1; z.ch.sy.set(0.15); z.ch.sx.set(1.3); z.ch.oy.set(-3);
  z.pose({}, 170, 9);
  z.kick('sy', 9);
  fx.debris(z.x, z.y, 8); fx.puff(z.x, z.y, 6, { speed: 16 });
}

function update(dt) {
  boss.t += dt;
  boss.flashT = Math.max(0, boss.flashT - dt);
  if (boss.freezeT > 0) boss.freezeT -= dt;
  else {
    for (const s of [boss.rot, boss.sx, boss.sy, boss.ox]) s.update(dt);
    boss.atkT -= dt;
    if (boss.phase === 'idle' && boss.atkT <= 0) {
      boss.phase = 'wind'; boss.pt = 0;
      boss.rot.t = -0.12; boss.sy.t = 1.08; boss.sx.t = 0.95; boss.rot.k = 40; boss.sy.k = 40;
    } else if (boss.phase === 'wind') {
      boss.pt += dt;
      if (boss.pt > 0.8) {
        boss.phase = 'slam'; boss.rot.t = 0.16; boss.sy.t = 0.86; boss.sx.t = 1.1; boss.rot.k = 500; boss.sy.k = 500; boss.sx.k = 500; boss.pt = 0;
      }
    } else if (boss.phase === 'slam') {
      boss.pt += dt;
      if (boss.pt > 0.08 && !boss.slammed) {
        boss.slammed = true; addShake(3.5); boss.freezeT = 0.08;
        fx.ring(boss.x - 22, 148, 40, '#bfe8ff', 0.45, 2); fx.debris(boss.x - 22, 148, 14, { ramp: RAMP.ice, max: 110 }); fx.puff(boss.x - 22, 148, 10, { color: '#7a90a8', hi: '#cfe4f0', speed: 30 });
        for (const z of zs) if (z.state === 'fight' && Math.random() < 0.6) {
          z.flash(); z.stop(0.08); z.kick('ox', -60); z.kick('sy', -3); z.kick('sx', 3); z.kick('rot', -2);
          fx.number(z.x, z.y - 14, Math.round(20 + Math.random() * 10), { color: '#ff7a7a' });
        }
      }
      if (boss.pt > 0.5) {
        boss.phase = 'idle'; boss.slammed = false; boss.atkT = 3.6 + Math.random() * 1.5;
        for (const s of [boss.rot, boss.sx, boss.sy]) { s.t = s === boss.rot ? 0 : 1; s.k = 70; s.d = 9; }
      }
    }
  }
  for (const z of zs) {
    if (z.wait > 0) { z.wait -= dt; if (z.wait <= 0) { rise(z); z.state = 'move'; z.cd = 0.5; } continue; }
    if (z.state === 'move' && z.freezeT <= 0) {
      z.cd -= dt;
      if (z.cd <= 0) { const sp = z.atk === 'tackle' ? 24 : 16; z.x = Math.min(z.slot, z.x + sp * dt); if (z.x >= z.slot) { z.state = 'fight'; z.cd = 0.3; } }
    } else if (z.state === 'fight' && !z.busy && z.freezeT <= 0) {
      z.cd -= dt;
      if (z.cd <= 0) { ATTACKS[z.atk](z); z.cd = 1.1 + Math.random() * 0.8; }
    }
    z.update(dt);
  }
  fx.update(dt);
  shake.t += dt; shake.amp = Math.max(0, shake.amp - dt * 9);
}

function drawGround() {
  const S = view.S;
  const g = ctx.createLinearGradient(0, 0, 0, H * S);
  g.addColorStop(0, '#2a1e30'); g.addColorStop(0.55, '#5a3e4c'); g.addColorStop(0.6, '#3e2c34'); g.addColorStop(1, '#2a1e24');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W * S, H * S);
  ctx.fillStyle = '#f4dcae'; ctx.globalAlpha = 0.9; ctx.beginPath(); ctx.arc(70 * S, 40 * S, 12 * S, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
  ctx.fillStyle = '#4a3440'; ctx.fillRect(0, 108 * S, W * S, 2 * S);
}

function drawBoss() {
  const S = view.S, b = boss, sp = b.sp;
  const br = Math.sin(b.t * 1.7) * 0.012;
  let jx = 0; if (b.freezeT > 0) jx = (Math.random() - 0.5) * 1.2;
  ctx.globalAlpha = 0.35; ctx.fillStyle = '#2a1c24';
  ctx.beginPath(); ctx.ellipse((b.x + b.ox.v - view.cx) * S, (b.y - view.cy) * S, 20 * S * b.sx.v, 3 * S, 0, 0, TAU); ctx.fill();
  ctx.globalAlpha = 1;
  ctx.save();
  ctx.translate((b.x + b.ox.v + jx - view.cx) * S, (b.y - view.cy) * S);
  ctx.rotate(b.rot.v * 0.5); ctx.transform(1, 0, b.rot.v * 0.6, 1, 0, 0);
  ctx.scale(-b.sx.v * (1 - br) * S, b.sy.v * (1 + br) * S); // 왼쪽(좀비 쪽)을 본다
  ctx.drawImage(sp.img, -sp.ax, -sp.ay);
  if (b.flashT > 0) { ctx.globalAlpha = b.flashT > 0.08 ? 1 : b.flashT / 0.08; ctx.drawImage(sp.white, -sp.ax, -sp.ay); }
  ctx.restore(); ctx.globalAlpha = 1;
}

function render() {
  const S = view.S;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#120a10'; ctx.fillRect(0, 0, cv.width, cv.height);
  // 흔들림은 노이즈로 부드럽게 (프레임마다 튀는 랜덤이 아니라)
  const sx = noise1(shake.t * 30, 1) * shake.amp, sy = noise1(shake.t * 30, 2) * shake.amp * 0.7;
  ctx.setTransform(1, 0, 0, 1, Math.round(view.ox + sx * S), Math.round(view.oy + sy * S));
  ctx.imageSmoothingEnabled = false;
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W * S, H * S); ctx.clip();
  drawGround();
  const all = [...zs.filter((z) => z.wait <= 0), { y: boss.y, boss: true }].sort((a, b) => a.y - b.y);
  for (const e of all) e.boss ? drawBoss() : e.draw(ctx, view);
  fx.draw(ctx, view);
  ctx.restore();
}

let sprites, last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (!paused) update(dt * timeScale);
  render();
  requestAnimationFrame(loop);
}

(async () => {
  sprites = await loadZombies();
  boss.sp = await loadBoss('assets/bosses/01_ice_golem.png');
  plan.forEach(([no, y, atk], i) => spawn(no, y, atk, 0.3 + i * 0.45));
  document.getElementById('slow').onclick = (e) => { timeScale = timeScale === 1 ? 0.25 : 1; e.target.textContent = timeScale === 1 ? '느리게 보기' : '보통 속도'; };
  document.getElementById('pause').onclick = (e) => { paused = !paused; e.target.textContent = paused ? '재생' : '일시정지'; };
  document.getElementById('again').onclick = () => { zs.length = 0; plan.forEach(([no, y, atk], i) => spawn(no, y, atk, 0.2 + i * 0.4)); };
  window.__lab = { step: (n = 1, dt = 1 / 60) => { for (let i = 0; i < n; i++) update(dt); render(); } };
  requestAnimationFrame(loop);
})();

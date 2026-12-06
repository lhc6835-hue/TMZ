export const TAU = Math.PI * 2;
export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const inv = (a, b, v) => clamp((v - a) / (b - a));
// 0 → 1 → 0 bump over [a, b]
export const bump = (t, a = 0, b = 1) => { const u = inv(a, b, t); return Math.sin(u * Math.PI); };
export const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);

export const ease = {
  linear: (t) => t,
  inQuad: (t) => t * t,
  outQuad: (t) => 1 - (1 - t) * (1 - t),
  inOutQuad: (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2),
  outCubic: (t) => 1 - (1 - t) ** 3,
  inCubic: (t) => t * t * t,
  outQuart: (t) => 1 - (1 - t) ** 4,
  outExpo: (t) => (t >= 1 ? 1 : 1 - 2 ** (-10 * t)),
  inExpo: (t) => (t <= 0 ? 0 : 2 ** (10 * t - 10)),
  outBack: (t, s = 1.70158) => 1 + (s + 1) * (t - 1) ** 3 + s * (t - 1) ** 2,
  inBack: (t, s = 1.70158) => (s + 1) * t * t * t - s * t * t,
  outElastic: (t) => (t <= 0 ? 0 : t >= 1 ? 1 : 2 ** (-10 * t) * Math.sin((t * 10 - 0.75) * (TAU / 3)) + 1),
};

// 시드 난수 (mulberry32). 이펙트 안에서는 Math.random 대신 이걸 쓴다.
export class Rng {
  constructor(seed = 1) { this.s = (seed >>> 0) || 1; }
  next() {
    let t = (this.s += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a, b) { return a + (b - a) * this.next(); }
  int(a, b) { return Math.floor(this.range(a, b + 1)); }
  pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
  chance(p) { return this.next() < p; }
  sign() { return this.next() < 0.5 ? -1 : 1; }
}
// 게임 진행(뽑기, 전투 판정)용 전역 난수. 시드는 시간에서.
export const R = new Rng((Date.now() ^ 0x9e3779b9) >>> 0);

// 감쇠 스프링: 값을 튕기면 출렁이다 목표로 돌아온다. 몸의 쫀득함은 전부 이것.
export class Spring {
  constructor(v = 0, k = 260, d = 16) { this.v = v; this.t = v; this.vel = 0; this.k = k; this.d = d; }
  kick(impulse) { this.vel += impulse; return this; }
  set(v) { this.v = v; this.vel = 0; return this; }
  update(dt) {
    // 반암시적 오일러를 잘게 나눠 안정적으로
    const n = Math.max(1, Math.ceil(dt / (1 / 240)));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      const a = -this.k * (this.v - this.t) - this.d * this.vel;
      this.vel += a * h;
      this.v += this.vel * h;
    }
    return this.v;
  }
}

// 값 노이즈 (부드러운 흔들림용)
export function noise1(x, seed = 0) {
  const i = Math.floor(x), f = x - i;
  const h = (n) => { let t = Math.imul((n + seed * 374761393) | 0, 668265263); t = (t ^ (t >>> 13)) * 1274126177; return ((t ^ (t >>> 16)) >>> 0) / 4294967296; };
  const u = f * f * (3 - 2 * f);
  return lerp(h(i), h(i + 1), u) * 2 - 1;
}
export function hash2(x, y, s = 0) {
  let t = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1442695041);
  t = Math.imul(t ^ (t >>> 13), 1274126177);
  return ((t ^ (t >>> 16)) >>> 0) / 4294967296;
}

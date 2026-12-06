// 화면 전환: 4×4 베이어 디더로 밤이 번지듯 덮었다가 걷힌다. 번지는 앞자락은 혼불 초록으로 빛난다.
// 위에서 아래로 살짝 기울어 내려와서, 막 한 장이 덮이는 게 아니라 안개가 흘러내리는 느낌.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
const CELL = 6; // 화면 픽셀 기준 디더 칸 크기

export class Fade {
  constructor(cv) { this.cv = cv; this.g = cv.getContext('2d'); this.t = 0; this.dir = 0; this.mid = null; this.done = null; this.dur = 0.42; }
  get busy() { return this.dir !== 0; }
  // 덮기 → mid() → 걷기 → done()
  go(mid, done) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { mid && mid(); done && done(); return; }
    this.mid = mid; this.done = done; this.dir = 1; this.t = 0; this.cv.hidden = false;
  }
  update(dt) {
    if (!this.dir) return;
    this.t += (dt / this.dur) * this.dir;
    if (this.dir > 0 && this.t >= 1.12) { this.t = 1.12; const m = this.mid; this.mid = null; if (m) m(); this.dir = -1; }
    else if (this.dir < 0 && this.t <= -0.15) { this.dir = 0; this.cv.hidden = true; const d = this.done; this.done = null; if (d) d(); return; }
    this.draw();
  }
  draw() {
    const cv = this.cv, dpr = window.devicePixelRatio || 1;
    const W = Math.ceil(innerWidth / CELL), H = Math.ceil(innerHeight / CELL);
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const g = this.g, img = g.createImageData(W, H), d = img.data, t = this.t;
    for (let y = 0; y < H; y++) {
      const slope = (y / H) * 0.55; // 위가 먼저 덮인다
      for (let x = 0; x < W; x++) {
        const th = BAYER[(y & 3) * 4 + (x & 3)] * 0.5 + slope + Math.sin(x * 0.21) * 0.02;
        const k = t * 1.1 - th, o = (y * W + x) * 4;
        if (k > 0.035) { d[o] = 13; d[o + 1] = 8; d[o + 2] = 16; d[o + 3] = 255; }
        else if (k > 0) { const hi = (x + y) % 3 === 0; d[o] = hi ? 154 : 63; d[o + 1] = hi ? 230 : 122; d[o + 2] = hi ? 74 : 28; d[o + 3] = 255; }
      }
    }
    g.putImageData(img, 0, 0);
    void dpr;
  }
}

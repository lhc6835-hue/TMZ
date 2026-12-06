// 화면 전환: 픽셀 아이리스. 누른 자리를 향해 밤이 동그랗게 닫히고, 다 닫힌 순간 가운데에 혼불이 한 번 깜빡인 뒤,
// 새 화면 가운데에서 다시 열린다. 경계는 흐림 없이 또렷한 계단(픽셀) 원이고, 테두리에만 혼불빛이 한 줄 돈다.
const CELL = 3;                       // 화면 픽셀 기준 한 칸 크기(작을수록 원이 매끈)
const DARK = [13, 8, 16];             // 덮는 색: 게임 바탕과 같은 밤색
const RIM = [154, 230, 74], RIM2 = [63, 122, 28];
const T_CLOSE = 0.34, T_HOLD = 0.12, T_OPEN = 0.4;
const inOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const outCubic = (t) => 1 - (1 - t) ** 3;

export class Fade {
  constructor(cv) {
    this.cv = cv; this.g = cv.getContext('2d'); this.phase = 0; this.t = 0; this.mid = null; this.done = null;
    this.from = null; // 닫히는 중심(마지막으로 누른 자리, 화면 비율 0~1)
    addEventListener('pointerdown', (e) => { this.from = { x: e.clientX / innerWidth, y: e.clientY / innerHeight, at: performance.now() }; }, true);
  }
  get busy() { return this.phase !== 0; }
  // 닫기 → mid() → (혼불) → 열기 → done()
  go(mid, done) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { mid && mid(); done && done(); return; }
    this.mid = mid; this.done = done; this.phase = 1; this.t = 0; this.cv.hidden = false;
    const f = this.from && performance.now() - this.from.at < 1500 ? this.from : { x: 0.5, y: 0.5 };
    this.c = { x: f.x, y: f.y };
  }
  update(dt) {
    if (!this.phase) return;
    this.t += Math.min(dt, 1 / 30);
    if (this.phase === 1 && this.t >= T_CLOSE) { this.phase = 2; this.t = 0; const m = this.mid; this.mid = null; if (m) m(); }
    else if (this.phase === 2 && this.t >= T_HOLD) { this.phase = 3; this.t = 0; this.c = { x: 0.5, y: 0.5 }; }
    else if (this.phase === 3 && this.t >= T_OPEN) { this.phase = 0; this.cv.hidden = true; const d = this.done; this.done = null; if (d) d(); return; }
    this.draw();
  }
  draw() {
    const cv = this.cv, W = Math.ceil(innerWidth / CELL), H = Math.ceil(innerHeight / CELL);
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; this.img = null; }
    const img = this.img || (this.img = this.g.createImageData(W, H)), d = img.data;
    const cx = this.c.x * W, cy = this.c.y * H;
    const far = Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy)) + 3;
    let R;
    if (this.phase === 1) R = far * (1 - inOut(this.t / T_CLOSE));
    else if (this.phase === 2) R = 0;
    else R = far * outCubic(this.t / T_OPEN);
    const rim = this.phase === 3 ? Math.max(0, 1 - this.t / T_OPEN) : 1; // 열릴수록 테두리가 옅어진다
    const spin = performance.now() / 120;
    for (let y = 0; y < H; y++) {
      const dy = y + 0.5 - cy;
      for (let x = 0; x < W; x++) {
        const dx = x + 0.5 - cx, dist = Math.sqrt(dx * dx + dy * dy), o = (y * W + x) * 4;
        if (dist < R) { d[o + 3] = 0; continue; }
        let c = DARK;
        if (dist < R + 1.2 && rim > 0.05) {
          // 테두리: 혼불빛 한 줄. 각도를 따라 밝은 점과 어두운 점이 번갈아 돌아간다
          const seg = Math.floor((Math.atan2(dy, dx) * 8) / Math.PI + spin) & 1;
          c = seg ? RIM : RIM2;
        }
        d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255;
      }
    }
    // 다 닫힌 순간: 가운데 혼불이 커졌다 작아진다
    if (this.phase === 2 || (this.phase === 1 && R < 2)) {
      const k = this.phase === 2 ? Math.sin((this.t / T_HOLD) * Math.PI) : 0.3, r = 1 + k * 2.2;
      for (let y = Math.floor(cy - 5); y <= cy + 5; y++) for (let x = Math.floor(cx - 4); x <= cx + 4; x++) {
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        const dx = x + 0.5 - cx, dy = (y + 0.5 - cy) * (y < cy ? 0.6 : 1), dist = Math.sqrt(dx * dx + dy * dy), o = (y * W + x) * 4;
        if (dist < r * 0.55) { d[o] = 216; d[o + 1] = 255; d[o + 2] = 176; }
        else if (dist < r) { d[o] = RIM[0]; d[o + 1] = RIM[1]; d[o + 2] = RIM[2]; }
      }
    }
    this.g.putImageData(img, 0, 0);
  }
}

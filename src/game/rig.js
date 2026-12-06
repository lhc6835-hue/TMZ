// 보스 스키닝 리그.
// 그림을 사각형 파츠로 자르지 않는다. 원본 픽셀의 '모서리 격자'를 메쉬로 삼아, 모서리마다 여러 뼈의 영향을
// 부드럽게 나눠 받는다(선형 블렌드 스키닝). 이웃 픽셀은 모서리를 공유하므로 늘어나도 틈이 생기지 않고,
// 겹치지도 않는다. 그리기는 변형된 픽셀 사각형을 화면 픽셀 단위로 직접 래스터화한다(선명한 픽셀 + 연속 움직임).
//
// 뼈 정의: { parent, pivot:[x,y], cap:[[x1,y1],[x2,y2]], r, soft, z, mirror, gain, blend }
//  - 몸통 무리(def.core, 기본 root·torso·head·base)는 거리 기반으로 섞이고, 나머지(팔다리·촉수)는 부모와 관절(pivot) 반경 blend 안에서만 섞인다.
//  - pivot: 회전 중심(원본 픽셀 좌표). 정의 순서 = 계층 순서(부모가 먼저).
//  - cap: 이 뼈가 잡는 영역(캡슐). r 안쪽은 가중치 1, 바깥은 soft 거리만큼 부드럽게 줄어든다.
//  - z: 그리는 순서. 큰 값이 앞.
//  - mirror: 오른쪽 팔다리. 'armL.r'과 'armR.r' 모두 양수면 팔을 바깥·위로 든다(좌우 대칭).

const mul = (A, B) => [A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1], A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3], A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5]];

function segDist(px, py, [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
  const t = L ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L)) : 0;
  return Math.hypot(px - ax - dx * t, py - ay - dy * t);
}

export class Rig {
  constructor(sp, def) {
    // flip: 뒤집힌 그림에 맞춰 뼈 좌표를 좌우 반전하고 L/R 이름을 화면 기준으로 바꾼다
    this.flipW = def.flip && sp ? sp.w : 0;
    const fx = (x) => (this.flipW ? this.flipW - x : x);
    const rename = (n) => (this.flipW ? n.replace(/(L|R)$/, (m) => (m === 'L' ? 'R' : 'L')) : n);
    this.def = def;
    this.bones = Object.keys(def.bones).map((n) => {
      const b = def.bones[n], name = rename(n);
      return { ...b, name, pivot: [fx(b.pivot[0]), b.pivot[1]], cap: b.cap.map(([x, y]) => [fx(x), y]), mirror: this.flipW ? /R$/.test(name) : b.mirror };
    });
    this.names = this.bones.map((b) => b.name);
    this.idx = Object.fromEntries(this.names.map((n, i) => [n, i]));
    this.ax = sp ? sp.ax : 0; this.ay = sp ? sp.ay : 0;
    this.n = 0; this.M = this.bones.map(() => [1, 0, 0, 1, 0, 0]);
    if (!sp || !sp.data) return;
    const { w, h, data } = sp, p = data.data, nb = this.bones.length;
    // 몸통 무리(core)는 거리 기반으로 부드럽게 섞고, 팔다리(limb)는 '부모 뼈와 관절 근처에서만' 섞는다.
    // 서로 관계없는 부위(팔-다리, 촉수-촉수)는 메쉬 모서리를 공유하지 않으므로 서로 끌려가며 늘어나지 않는다.
    const CORE = new Set(def.core || ['root', 'torso', 'head', 'base']);
    const isCore = (k) => CORE.has(this.bones[k].name);
    const smooth = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
    const share = (b, x, y) => 0.5 * (1 - smooth(Math.hypot(x - b.pivot[0], y - b.pivot[1]) / (b.blend || 4)));
    const nearest = (x, y) => { let best = 0, bs = 1e9; this.bones.forEach((b, k) => { if ((b.gain ?? 1) === 0) return; const sc = segDist(x, y, b.cap[0], b.cap[1]) - b.r; if (sc < bs) { bs = sc; best = k; } }); return best; };
    const weigh = (x, y, prim) => {
      const wt = new Float32Array(nb);
      if (!isCore(prim)) {
        const b = this.bones[prim], s = share(b, x, y); wt[prim] = 1 - s; wt[this.idx[b.parent]] += s; return wt;
      }
      let tot = 0;
      this.bones.forEach((b, k) => {
        if (!isCore(k)) return;
        const d = segDist(x, y, b.cap[0], b.cap[1]);
        let v = (d <= b.r ? 1 : Math.exp(-(((d - b.r) / (b.soft || 2.2)) ** 2))) * (b.gain ?? 1);
        if (v < 0.004) v = 0; wt[k] = v; tot += v;
      });
      if (tot < 1e-4) { wt[this.idx[def.fallback]] = 1; tot = 1; }
      for (let k = 0; k < nb; k++) wt[k] /= tot;
      // 몸통 쪽에서도 어깨 근처는 팔을 조금 따라가 관절 틈이 벌어지지 않게
      this.bones.forEach((b, k) => {
        if (isCore(k) || !isCore(this.idx[b.parent])) return;
        const s = share(b, x, y); if (s <= 0) return;
        for (let j = 0; j < nb; j++) wt[j] *= 1 - s; wt[k] += s;
      });
      return wt;
    };
    const cornerIdx = new Map(), cxs = [], cys = [], cws = [];
    const corner = (x, y, prim) => {
      const g = isCore(prim) ? -1 : prim, key = (g + 1) * 16777216 + y * 4096 + x; let i = cornerIdx.get(key);
      if (i === undefined) { i = cxs.length; cornerIdx.set(key, i); cxs.push(x); cys.push(y); cws.push(weigh(x, y, prim)); }
      return i;
    };
    const pix = [];
    const le = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;
    // 1) 픽셀마다 가장 가까운 뼈  2) 같은 뼈끼리 이어진 덩어리가 너무 작으면(떨어진 몇 픽셀) 주변 다수의 뼈로 옮긴다
    const prim = new Int16Array(w * h).fill(-1);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (p[(y * w + x) * 4 + 3] >= 8) prim[y * w + x] = nearest(x + 0.5, y + 0.5);
    for (let pass = 0; pass < 3; pass++) {
      const seen = new Uint8Array(w * h);
      for (let s0 = 0; s0 < w * h; s0++) {
        if (prim[s0] < 0 || seen[s0]) continue;
        const comp = [s0], k0 = prim[s0]; seen[s0] = 1;
        for (let q = 0; q < comp.length; q++) {
          const c = comp[q], cx = c % w, cy = (c / w) | 0;
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nx = cx + dx, ny = cy + dy, ni = ny * w + nx;
            if (nx >= 0 && ny >= 0 && nx < w && ny < h && !seen[ni] && prim[ni] === k0) { seen[ni] = 1; comp.push(ni); }
          }
        }
        if (comp.length >= 7) continue;
        const votes = new Map();
        for (const c of comp) {
          const cx = c % w, cy = (c / w) | 0;
          for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
            const nx = cx + dx, ny = cy + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
            const v = prim[ny * w + nx]; if (v >= 0 && v !== k0) votes.set(v, (votes.get(v) || 0) + 1);
          }
        }
        let bestV = -1, bestN = 0; for (const [v, n] of votes) if (n > bestN) { bestN = n; bestV = v; }
        if (bestV >= 0) for (const c of comp) prim[c] = bestV;
      }
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4; if (p[i + 3] < 8) continue;
      const top = prim[y * w + x];
      const col = le ? ((255 << 24) | (p[i + 2] << 16) | (p[i + 1] << 8) | p[i]) >>> 0 : ((p[i] << 24) | (p[i + 1] << 16) | (p[i + 2] << 8) | 255) >>> 0;
      pix.push({ z: this.bones[top].z || 0, col, rgb: [p[i], p[i + 1], p[i + 2]], prim: top, c: [corner(x, y, top), corner(x + 1, y, top), corner(x + 1, y + 1, top), corner(x, y + 1, top)] });
    }
    pix.sort((a, b) => a.z - b.z); // 뒤에 있는 뼈의 픽셀부터
    this.n = pix.length; this.pix = pix; this.le = le;
    this.cx = Float32Array.from(cxs); this.cy = Float32Array.from(cys); this.cw = cws; this.nc = cxs.length;
    this.ox = new Float32Array(this.nc); this.oy = new Float32Array(this.nc);
    this.sx = new Float32Array(this.nc); this.sy = new Float32Array(this.nc);
    this.buf = null; this.cv = null;
  }

  // get(bone, 'r'|'x'|'y') → 값
  solve(get) {
    this.bones.forEach((b, k) => {
      const r = get(b.name, 'r') * (b.mirror ? -1 : 1), tx = get(b.name, 'x'), ty = get(b.name, 'y');
      const [px, py] = b.pivot, c = Math.cos(r), s = Math.sin(r);
      const L = [c, s, -s, c, px + tx - (c * px - s * py), py + ty - (s * px + c * py)];
      const P = b.parent != null ? this.M[this.idx[b.parent]] : null;
      this.M[k] = P ? mul(P, L) : L;
    });
  }
  bone(name) { return this.bones[this.idx[name]]; }
  // 원본 그림 좌표 → 리그 좌표(뒤집힌 경우 반전)
  src(x) { return this.flipW ? this.flipW - x : x; }
  // 뼈에 붙은 점의 현재 위치(앵커 기준, 루트 변형 전). x, y는 리그 좌표.
  point(bone, x, y) {
    const m = this.M[this.idx[bone]]; return [m[0] * x + m[2] * y + m[4] - this.ax, m[1] * x + m[3] * y + m[5] - this.ay];
  }
  skin() {
    const nb = this.bones.length, M = this.M;
    for (let i = 0; i < this.nc; i++) {
      const x = this.cx[i], y = this.cy[i], wt = this.cw[i];
      let X = 0, Y = 0;
      for (let k = 0; k < nb; k++) {
        const v = wt[k]; if (!v) continue; const m = M[k];
        X += v * (m[0] * x + m[2] * y + m[4]); Y += v * (m[1] * x + m[3] * y + m[5]);
      }
      this.ox[i] = X - this.ax; this.oy[i] = Y - this.ay;
    }
  }
  // root: { x, y (화면 px), S, sx, sy, skew }. 발밑(앵커) 기준 눌림·늘어남·기울기.
  // o.mix: 0~1 흰색(또는 o.tint) 섞기 — 피격 플래시·빙결 표현.
  draw(ctx, root, o = {}) {
    if (!this.n || typeof document === 'undefined') return;
    const { x: X0, y: Y0, S, sx, sy, skew = 0 } = root, SX = this.sx, SY = this.sy;
    let minx = 1e9, miny = 1e9, maxx = -1e9, maxy = -1e9;
    for (let i = 0; i < this.nc; i++) {
      const lx = this.ox[i], ly = this.oy[i], X = X0 + (lx * sx - ly * sy * skew) * S, Y = Y0 + ly * sy * S;
      SX[i] = X; SY[i] = Y;
      if (X < minx) minx = X; if (X > maxx) maxx = X; if (Y < miny) miny = Y; if (Y > maxy) maxy = Y;
    }
    const bx = Math.floor(minx), by = Math.floor(miny), bw = Math.ceil(maxx) - bx + 1, bh = Math.ceil(maxy) - by + 1;
    if (bw <= 0 || bh <= 0 || bw > 4096 || bh > 4096) return;
    if (!this.cv || this.cv.width < bw || this.cv.height < bh) {
      const nw = Math.max(bw, this.cv ? this.cv.width : 0), nh = Math.max(bh, this.cv ? this.cv.height : 0);
      this.cv = document.createElement('canvas'); this.cv.width = nw; this.cv.height = nh;
      this.g = this.cv.getContext('2d'); this.img = this.g.createImageData(nw, nh); this.buf = new Uint32Array(this.img.data.buffer);
    }
    const W = this.cv.width, buf = this.buf;
    for (let y = 0; y < bh; y++) buf.fill(0, y * W, y * W + bw);
    const mix = o.mix || 0, tint = o.tint || [255, 255, 255];
    const tri = (ax, ay, bx2, by2, cx, cy, col) => {
      const area = (bx2 - ax) * (cy - ay) - (by2 - ay) * (cx - ax); if (Math.abs(area) < 1e-6) return;
      const sg = area > 0 ? 1 : -1;
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx2, cx) - bx)), x1 = Math.min(bw - 1, Math.ceil(Math.max(ax, bx2, cx) - bx));
      const y0 = Math.max(0, Math.floor(Math.min(ay, by2, cy) - by)), y1 = Math.min(bh - 1, Math.ceil(Math.max(ay, by2, cy) - by));
      for (let yy = y0; yy <= y1; yy++) {
        const py = by + yy + 0.5;
        for (let xx = x0; xx <= x1; xx++) {
          const px = bx + xx + 0.5;
          if (((bx2 - ax) * (py - ay) - (by2 - ay) * (px - ax)) * sg < 0) continue;
          if (((cx - bx2) * (py - by2) - (cy - by2) * (px - bx2)) * sg < 0) continue;
          if (((ax - cx) * (py - cy) - (ay - cy) * (px - cx)) * sg < 0) continue;
          buf[yy * W + xx] = col;
        }
      }
    };
    const le = this.le;
    for (const q of this.pix) {
      let col = q.col;
      if (mix > 0) {
        const r = Math.round(q.rgb[0] + (tint[0] - q.rgb[0]) * mix), g = Math.round(q.rgb[1] + (tint[1] - q.rgb[1]) * mix), b = Math.round(q.rgb[2] + (tint[2] - q.rgb[2]) * mix);
        col = le ? ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0 : ((r << 24) | (g << 16) | (b << 8) | 255) >>> 0;
      }
      const [a, b2, c, d] = q.c;
      tri(SX[a], SY[a], SX[b2], SY[b2], SX[c], SY[c], col);
      tri(SX[a], SY[a], SX[c], SY[c], SX[d], SY[d], col);
    }
    this.g.putImageData(this.img, 0, 0, 0, 0, bw, bh);
    ctx.drawImage(this.cv, 0, 0, bw, bh, bx, by, bw, bh);
  }
}

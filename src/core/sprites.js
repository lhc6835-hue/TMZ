// 스프라이트 로더. 프레임마다 원본 캔버스와 흰색 실루엣(피격 플래시용) 캔버스를 만든다.
// 원본에 박힌 바닥 그림자(#5d4249)는 지우고, 움직임에 맞춰 늘고 주는 그림자를 따로 그린다.
const SHADOW = [93, 66, 73];

export function loadImage(src) {
  return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src; });
}

function cut(img, x, y, w, h, stripRows = 3) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); g.drawImage(img, x, y, w, h, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h); const p = d.data;
  for (let yy = h - stripRows; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
    const i = (yy * w + xx) * 4;
    if (p[i + 3] && p[i] === SHADOW[0] && p[i + 1] === SHADOW[1] && p[i + 2] === SHADOW[2]) p[i + 3] = 0;
  }
  g.putImageData(d, 0, 0);
  const wc = document.createElement('canvas'); wc.width = w; wc.height = h;
  const wg = wc.getContext('2d'); const wd = wg.createImageData(w, h);
  for (let i = 0; i < p.length; i += 4) if (p[i + 3]) { wd.data[i] = wd.data[i + 1] = wd.data[i + 2] = 255; wd.data[i + 3] = 255; }
  wg.putImageData(wd, 0, 0);
  return { img: c, white: wc, w, h, data: d };
}

export async function loadZombies(base = 'assets/zombies/') {
  const [cat, atlas] = await Promise.all([fetch(base + 'catalog.json').then((r) => r.json()), loadImage(base + 'zombies_atlas.png')]);
  const byNo = {}, byId = {};
  for (const z of cat) {
    const frames = z.rects.map(([x, y, w, h]) => cut(atlas, x, y, w, h));
    const s = { ...z, frames, ax: z.anchor.x, ay: z.anchor.y + 1 };
    byNo[z.no] = s; byId[z.id] = s;
  }
  return { list: cat.map((z) => byNo[z.no]), byNo, byId };
}

export async function loadBoss(file, anchorY = 0.965, flip = false) {
  let img = await loadImage(file);
  if (flip) { // 보스가 왼쪽(좀비 쪽)을 보도록 그림을 좌우로 뒤집는다
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d'); g.translate(img.width, 0); g.scale(-1, 1); g.drawImage(img, 0, 0); img = c;
  }
  const f = cut(img, 0, 0, img.width, img.height, 3);
  return { ...f, ax: img.width / 2, ay: Math.round(img.height * anchorY) + 1 };
}

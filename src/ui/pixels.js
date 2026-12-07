// UI 픽셀아트 생성기. 테두리(9-slice), 아이콘, 커서를 코드로 그려 CSS 변수(data URL)로 꽂는다.
// 이미지 파일 없이 같은 팔레트로 그려서 화면 전체가 한 벌의 그림처럼 보이게 한다.

// ── 팔레트: 밤보라 바탕, 차가운 보랏빛 돌, 뼈색 글씨, 혼불 초록, 금박 ──
export const PAL = {
  night: '#0d0810', ink: '#120a12', stone0: '#1d1520', stone1: '#2b2230', stone2: '#3d3242', stone3: '#56495c', stone4: '#7a6c80',
  bone: '#efe3cc', bone2: '#b9a99a', soul: '#9ae64a', soul2: '#d8ffb0', soulDk: '#3f7a1c', gold: '#f2c14e', gold2: '#ffe9a0', goldDk: '#8c5f18', blood: '#e8475a', bloodDk: '#7a1626',
};

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function px(g, x, y, c, w = 1, h = 1) { if (!c) return; g.fillStyle = c; g.fillRect(x, y, w, h); }

// 계단 모서리 판: n은 모서리 계단 수. 바깥 1px 외곽선, 위·왼쪽 밝은 결, 아래·오른쪽 그늘, 안쪽 새김선(rim).
// arch를 주면 윗모서리가 둥근 비석 머리가 된다.
function slab(o) {
  const W = o.w, H = o.h, c = canvas(W, H), g = c.getContext('2d');
  const inside = (x, y) => {
    if (o.arch) { // 위 둥근 비석
      const r = o.arch;
      if (y < r) { const cx = x < W / 2 ? r : W - 1 - r; if ((x < r || x > W - 1 - r) && (x - cx) ** 2 + (y - r) ** 2 > (r + 0.3) ** 2) return false; }
      const n = o.n ?? 1; if (y > H - 1 - n) { const k = y - (H - 1 - n); if (x < k || x > W - 1 - k) return false; }
      return true;
    }
    const n = o.n ?? 2;
    const cut = (a, b) => a + b < n; // 계단: 모서리에서 n칸 안쪽 대각
    if (cut(x, y) || cut(W - 1 - x, y) || cut(x, H - 1 - y) || cut(W - 1 - x, H - 1 - y)) return false;
    return true;
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!inside(x, y)) continue;
    const edge = !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1);
    if (edge) { px(g, x, y, o.line); continue; }
    const e2 = !inside(x - 2, y) || !inside(x, y - 2), d2 = !inside(x + 2, y) || !inside(x, y + 2);
    let col = o.fill;
    if (e2) col = o.light; else if (d2) col = o.dark;
    if (o.rim) { const r = o.rimAt ?? 3; const e3 = !inside(x - r, y) || !inside(x + r, y) || !inside(x, y - r) || !inside(x, y + r); const e4 = !inside(x - r - 1, y) || !inside(x + r + 1, y) || !inside(x, y - r - 1) || !inside(x, y + r + 1); if (e3 && !(!inside(x - r + 1, y) || !inside(x + r - 1, y) || !inside(x, y - r + 1) || !inside(x, y + r - 1))) col = o.rim; else if (o.rim2 && e4 && !e3) col = o.rim2; }
    px(g, x, y, col);
  }
  if (o.studs) for (const [sx, sy] of [[3, 3], [W - 4, 3], [3, H - 4], [W - 4, H - 4]]) { px(g, sx, sy, o.studs); }
  return c.toDataURL();
}

// 12×12 아이콘. 글자 하나가 한 칸, 팔레트는 글자 → 색.
const ICONS = {
  gem: [['....aaaa....', '...abbcca...', '..abbbccca..', '.abbbbbccca.', 'aaaaaaaaaaaa', '.adbbbbbbea.', '..adbbbbea..', '...adbbea...', '....adea....', '.....aa.....'], { a: '#0e2a3a', b: '#7ae0ff', c: '#d8f8ff', d: '#3aa0d0', e: '#2a6a90' }],
  bone: [['.aa......aa.', 'abba....abba', 'abbaaaaaabba', '.abbbbbbbbc.', '.abbbbbbbbc.', 'abbaaaaaabca', 'abca....abca', '.aa......aa.'], { a: '#2a1c1a', b: '#efe3cc', c: '#a8977e' }],
  sword: [['..........aa', '.........abb', '........abba', '.......abba.', '..a...abba..', '..aa.abba...', '...aabba....', '...acaa.....', '..acaa......', '.acc.aa.....', 'acc...a.....', 'aa..........'], { a: '#1a1016', b: '#e8f0f4', c: '#c89a4a' }],
  cards: [['..aaaaaa....', '..abbbba....', 'aaaaaaba....', 'acccca.ba...', 'acdddcaba...', 'acdedca.a...', 'acdddca.....', 'acccca......', 'aaaaaa......'], { a: '#1a1016', b: '#7a6c80', c: '#efe3cc', d: '#9ae64a', e: '#3f7a1c' }],
  book: [['.aaaaaaaaaa.', 'abbbbbabbbba', 'abccccabcccc', 'abcddcabcddc', 'abccccabcccc', 'abcddcabcddc', 'abccccabcccc', 'abbbbbabbbba', '.aaaaaaaaaa.'], { a: '#1a1016', b: '#7a2a3a', c: '#efe3cc', d: '#b9a99a' }],
  grave: [['...aaaaaa...', '..abbbbbba..', '.abbbccbbba.', '.abbbccbbba.', '.abccccccba.', '.abbbccbbba.', '.abbbccbbba.', '.abbbbbbbba.', 'aeeeeeeeeeea', 'aeffeeeffeea', '.aaaaaaaaaa.'], { a: '#1a1016', b: '#7a6c80', c: '#3d3242', e: '#4e3a34', f: '#9ae64a' }],
  lantern: [['....aaaa....', '...a....a...', '..aaaaaaaa..', '..abbbbbba..', '..abcddcba..', '..abdeedba..', '..abcddcba..', '..abbbbbba..', '..aaaaaaaa..', '....aaaa....'], { a: '#1a1016', b: '#56495c', c: '#3f7a1c', d: '#9ae64a', e: '#f0ffd8' }],
  sun: [['.....a.....', '..a..a..a..', '...abbba...', '..abccbba..', 'aabcccccbaa', '..abccbba..', '...abbba...', '..a..a..a..', '.....a.....'], { a: '#f2c14e', b: '#ffe9a0', c: '#fffbe0' }],
  sunOff: [['.....a.....', '..a..a..a..', '...abbba...', '..abbbbba..', 'aabbbbbbbaa', '..abbbbba..', '...abbba...', '..a..a..a..', '.....a.....'], { a: '#3d3242', b: '#2b2230' }],
  x: [['aa....aa', 'aba..aba', '.abaaba.', '..abba..', '..abba..', '.abaaba.', 'aba..aba', 'aa....aa'], { a: '#1a1016', b: '#efe3cc' }],
  note: [['....aaaa', '....abba', '....a..a', '....a..a', '.aaaa.aa', 'abbba.aa', 'abbba...', '.aaa....'], { a: '#1a1016', b: '#9ae64a' }],
  mute: [['....aaaa', '....abba', '....a..a', '.c..a.c.', '.aca.ca.', 'abcbcba.', 'abbcbba.', '.acaca..'], { a: '#1a1016', b: '#56495c', c: '#e8475a' }],
  skull: [['..aaaaaa..', '.abbbbbba.', 'abbbbbbbba', 'abccbbccba', 'abccbbccba', 'abbbaabbba', '.abbbbbba.', '..ababab..', '..aaaaaa..'], { a: '#1a1016', b: '#efe3cc', c: '#3f7a1c' }],
  flask: [['...aaa..', '...aba..', '..abbba.', '.abcccba', 'abccdcca', 'abcccdca', '.abcccba', '..aaaaa.'], { a: '#1a1016', b: '#56495c', c: '#3f7a1c', d: '#9ae64a' }],
  full: [['aaa..aaa', 'abb..bba', 'ab....ba', '........', '........', 'ab....ba', 'abb..bba', 'aaa..aaa'], { a: '#1a1016', b: '#9ae64a' }],
  win: [['.ab..ba.', 'aab..baa', 'bbb..bbb', '........', '........', 'bbb..bbb', 'aab..baa', '.ab..ba.'], { a: '#1a1016', b: '#efe3cc' }],
  star: [['....a....', '...aba...', 'aaabbbaaa', '.abbbbba.', '..abbba..', '.abbabba.', '.aa...aa.'], { a: '#8c5f18', b: '#f2c14e' }],
};
export function icon(name, scale = 1) {
  const [rows, pal] = ICONS[name], w = Math.max(...rows.map((r) => r.length)), h = rows.length;
  const c = canvas(w * scale, h * scale), g = c.getContext('2d');
  rows.forEach((r, y) => [...r].forEach((ch, x) => px(g, x * scale, y * scale, pal[ch], scale, scale)));
  return c.toDataURL();
}

// 뼈 손가락 커서(2배). 끝이 혼불처럼 빛난다.
function cursor(hot) {
  const rows = ['a.........', 'aba.......', 'abba......', 'abbba.....', 'abbbba....', 'abbbbba...', 'abbbbbba..', 'abbbbbbba.', 'abbbbaaaaa', 'abaabba...', 'aa.abba...', '....abba..', '....aaa...'];
  const pal = { a: '#120a12', b: hot ? '#d8ffb0' : '#efe3cc' };
  const s = 2, c = canvas(10 * s, 13 * s), g = c.getContext('2d');
  rows.forEach((r, y) => [...r].forEach((ch, x) => px(g, x * s, y * s, pal[ch], s, s)));
  if (hot) px(g, 0, 0, '#9ae64a', s, s);
  return c.toDataURL();
}

// 문서 루트에 CSS 변수로 꽂는다. CSS는 var(--fr-*)와 var(--i-*)만 안다.
export function installPixels() {
  const P = PAL, r = document.documentElement.style;
  const set = (k, url) => r.setProperty(k, `url("${url}")`);
  // 패널: 깎은 돌판, 안쪽에 새긴 선
  set('--fr-stone', slab({ w: 24, h: 24, n: 3, line: P.ink, fill: P.stone1, light: P.stone2, dark: P.stone0, rim: P.stone0, rim2: P.stone2, rimAt: 4, studs: P.stone3 }));
  // 버튼: 두툼한 돌, 누르면 그늘이 바뀐다(눌림은 CSS로)
  set('--fr-btn', slab({ w: 12, h: 12, n: 2, line: P.ink, fill: P.stone2, light: P.stone3, dark: P.stone1 }));
  set('--fr-btn-hi', slab({ w: 12, h: 12, n: 2, line: P.ink, fill: P.stone3, light: P.stone4, dark: P.stone2 }));
  set('--fr-lit', slab({ w: 12, h: 12, n: 2, line: P.ink, fill: '#2e4a1c', light: P.soul, dark: '#1c3010', rim: '#4f8a24', rimAt: 2 }));
  set('--fr-lit-hi', slab({ w: 12, h: 12, n: 2, line: P.ink, fill: '#3a5e22', light: P.soul2, dark: '#24401a', rim: P.soul, rimAt: 2 }));
  set('--fr-gold', slab({ w: 12, h: 12, n: 2, line: P.ink, fill: '#3a2a10', light: P.gold2, dark: '#24180a', rim: P.gold, rimAt: 2 }));
  set('--fr-blood', slab({ w: 12, h: 12, n: 2, line: P.ink, fill: '#3a1218', light: P.blood, dark: '#24080e', rim: P.bloodDk, rimAt: 2 }));
  // 반투명 명판(전투 HUD)
  set('--fr-plate', slab({ w: 12, h: 12, n: 2, line: 'rgba(10,6,10,.95)', fill: 'rgba(29,21,32,.86)', light: 'rgba(86,73,92,.9)', dark: 'rgba(18,10,18,.9)' }));
  // 비석 머리(로비 메뉴, 카드)
  set('--fr-grave', slab({ w: 24, h: 24, arch: 8, n: 1, line: P.ink, fill: P.stone1, light: P.stone3, dark: P.stone0, rim: P.stone0, rimAt: 3 }));
  set('--fr-grave-hi', slab({ w: 24, h: 24, arch: 8, n: 1, line: P.ink, fill: P.stone2, light: P.soul2, dark: P.stone1, rim: P.soulDk, rimAt: 3 }));
  set('--fr-grave-lit', slab({ w: 24, h: 24, arch: 8, n: 1, line: P.ink, fill: '#24361a', light: P.soul, dark: '#16220e', rim: '#3f7a1c', rimAt: 3 }));
  // 칸(도감·덱): 등급색은 CSS outline으로 덧입힌다
  set('--fr-cell', slab({ w: 9, h: 9, n: 1, line: P.ink, fill: P.stone0, light: P.stone2, dark: '#150e17' }));
  set('--fr-well', slab({ w: 9, h: 9, n: 1, line: P.ink, fill: '#100a12', light: '#08050a', dark: P.stone1 }));
  for (const k of Object.keys(ICONS)) set('--i-' + k, icon(k, 1));
  r.setProperty('--cur', `url("${cursor(false)}") 0 0, default`);
  r.setProperty('--cur-hot', `url("${cursor(true)}") 0 0, pointer`);
}

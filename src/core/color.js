// 색은 ImageData에 바로 쓰는 0xAABBGGRR 정수.
export const rgb = (r, g, b, a = 255) => (((a & 255) << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255)) >>> 0;
export function hex(h) {
  if (typeof h === 'number') return h;
  let s = h.replace('#', '');
  if (s.length === 3) s = s.split('').map((c) => c + c).join('');
  const n = parseInt(s, 16);
  return rgb((n >> 16) & 255, (n >> 8) & 255, n & 255);
}
export const R_ = (c) => c & 255;
export const G_ = (c) => (c >>> 8) & 255;
export const B_ = (c) => (c >>> 16) & 255;
export function mix(a, b, t) {
  return rgb(R_(a) + (R_(b) - R_(a)) * t, G_(a) + (G_(b) - G_(a)) * t, B_(a) + (B_(b) - B_(a)) * t);
}
export const scale = (c, k) => rgb(Math.min(255, R_(c) * k), Math.min(255, G_(c) * k), Math.min(255, B_(c) * k));
export const luma = (c) => (R_(c) * 0.299 + G_(c) * 0.587 + B_(c) * 0.114) / 255;
export const WHITE = rgb(255, 255, 255);
export const BLACK = rgb(0, 0, 0);
export const toCss = (c) => `rgb(${R_(c)},${G_(c)},${B_(c)})`;

// 이 게임의 램프. 어두움 → 밝음. 단단한 계단으로 쓴다(부드러움은 빛과 연기에만).
const ramp = (...hs) => hs.map(hex);
export const RAMP = {
  fire: ramp('#3a0e12', '#7a1c14', '#c2361a', '#ee6a1e', '#ffae3a', '#ffe48a', '#fffbe0'),
  ember: ramp('#2a0a0c', '#6e1a12', '#b8401a', '#f08a2a', '#ffd36a'),
  lava: ramp('#1c0a0a', '#4a1210', '#a0260e', '#e8541a', '#ffa030', '#ffe070'),
  ice: ramp('#13243e', '#24507c', '#3f86b8', '#71bde0', '#b3e6f6', '#eafcff'),
  water: ramp('#0e1a3a', '#1a3a78', '#2a66b8', '#4aa0e8', '#9ad6ff', '#e6f8ff'),
  poison: ramp('#10200e', '#244a14', '#3f7a1c', '#6cb42a', '#a8e64a', '#e8ffa0'),
  acid: ramp('#14200a', '#2e5010', '#5a9418', '#9adc2c', '#dcff7a'),
  shock: ramp('#1a1640', '#3a3aa0', '#5a8aff', '#a8d8ff', '#fff6a0', '#ffffff'),
  volt: ramp('#2a2008', '#7a5a10', '#d8a81c', '#ffe048', '#fffbd0'),
  dark: ramp('#08040e', '#1c0c2c', '#3a1858', '#6a2c96', '#a65ae0', '#e2b8ff'),
  shadow: ramp('#020104', '#100818', '#26123a', '#4a2470', '#8a4ac8'),
  holy: ramp('#4a3010', '#a07a28', '#e0c050', '#fff0a0', '#fffde8'),
  heal: ramp('#0c2a1a', '#1a5a32', '#2e9a4a', '#62d86a', '#b8ffb0', '#f0fff0'),
  blood: ramp('#1a0408', '#4a0a12', '#8a1420', '#c8283a', '#f05a5a'),
  earth: ramp('#1e140c', '#3e2a18', '#6a4a28', '#9a7444', '#c8a468', '#ecd8a0'),
  stone: ramp('#16161c', '#2e2e38', '#4c4c58', '#74747e', '#a2a2a8', '#d4d4d6'),
  dust: ramp('#2a2026', '#4a3c40', '#6e5e5c', '#988680', '#c4b4a8'),
  gold: ramp('#2e1a06', '#6a4410', '#b07e1c', '#e8b83a', '#ffe27a', '#fffbe0'),
  crystal: ramp('#1a0c2e', '#3c1c66', '#6a36a8', '#a064e0', '#d6a8ff', '#fbefff'),
  leaf: ramp('#0e1e0c', '#1e3e16', '#346a22', '#56a034', '#90d450', '#d8ff98'),
  petal: ramp('#3a0c24', '#7a1a48', '#c03a7a', '#f070a8', '#ffb8d8', '#fff0f6'),
  rad: ramp('#0a1a08', '#1e4a10', '#3a8a10', '#7ae020', '#c8ff40', '#f8ffd0'),
  metal: ramp('#141820', '#2a323e', '#4a5664', '#7a8898', '#b4c0cc', '#eef4f8'),
  bone: ramp('#2a2420', '#5a4e42', '#8e8070', '#c0b4a0', '#e8e0cc', '#fffcf0'),
  smoke: ramp('#141018', '#2a2430', '#423a48', '#5e5464', '#7e7484'),
  soul: ramp('#0a1420', '#1a3a50', '#2a7a8a', '#4ac8b8', '#a0ffe8', '#f0fffa'),
  paper: ramp('#4a443c', '#8a8274', '#c4bcaa', '#ece6d6', '#ffffff'),
  pink: ramp('#3a1020', '#8a2a4a', '#d0507a', '#ff8ab0', '#ffd0e0'),
};

// 등급 색 (CSS 문자열과 정수 둘 다)
export const GRADE_HEX = { N: '#a8b09a', R: '#5fa8e8', E: '#b77cf0', L: '#f2c14e', M: '#ff5a5a' };
export const GRADE_RAMP = {
  N: ramp('#1e2218', '#3e4634', '#6a7458', '#a8b09a', '#e4ecd4'),
  R: ramp('#0e1e36', '#1e4a7e', '#3a7ec4', '#7ec4ff', '#e0f4ff'),
  E: ramp('#1e0c34', '#4a2080', '#8a4ad4', '#c494ff', '#f4e4ff'),
  L: ramp('#2e1a06', '#7a4e10', '#d09a28', '#ffd666', '#fffae0'),
  M: ramp('#2a0610', '#701424', '#d02a3a', '#ff7a6a', '#fff0e0'),
};

// 램프 샘플: t ∈ [0,1] → 계단 색
export function at(rampArr, t) {
  const i = Math.max(0, Math.min(rampArr.length - 1, Math.floor(t * rampArr.length)));
  return rampArr[i];
}

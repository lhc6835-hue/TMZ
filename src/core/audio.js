// 효과음·배경음악. 외부 CC0 에셋(assets/audio, 출처는 CREDITS.md)을 WebAudio 버퍼로 재생한다.
// 같은 이름에 여러 변형이 있으면 무작위로 고르고 음높이를 살짝 흔들어 반복감이 없게 한다.
// 파일을 아직 못 불러왔으면 예전 절차적 합성음으로 대신한다. 타격감의 절반은 소리.
let ac = null, master = null, noiseBuf = null;
export const audio = { on: true, vol: 0.5, music: 0.35 };
let sfxBus = null, musicBus = null;

function init() {
  if (ac || typeof window === 'undefined') return !!ac;
  const C = window.AudioContext || window.webkitAudioContext; if (!C) return false;
  ac = new C(); master = ac.createGain(); master.gain.value = 1; master.connect(ac.destination);
  sfxBus = ac.createGain(); sfxBus.gain.value = audio.vol; sfxBus.connect(master);
  musicBus = ac.createGain(); musicBus.gain.value = audio.music; musicBus.connect(master);
  loadAll();
  noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return true;
}
export function unlockAudio() { if (init() && ac.state === 'suspended') ac.resume(); }
export function setVolume(v) { audio.vol = v; if (sfxBus) sfxBus.gain.value = v; }
export function setMusicVolume(v) { audio.music = v; if (musicBus) musicBus.gain.value = v; }

// ── 파일 에셋 ──
const BASE = 'assets/audio/';
const bufs = {}; // 이름 → [AudioBuffer]
// 이름별 기본 음량(소스마다 크기가 달라 귀로 맞춘 값)과 음높이 흔들림
const MIX = { hit: 0.55, heavy: 0.8, slash: 0.5, shoot: 0.45, gun: 0.5, throw: 0.4, boom: 0.75, zap: 0.4, thunder: 0.8, fire: 0.45, ice: 0.4, splash: 0.45, goo: 0.5, heal: 0.45, buff: 0.45, coin: 0.5, groan: 0.45, summon: 0.6, death: 0.45, roar: 0.8, warn: 0.3, stagger: 0.7, ui: 0.4, deny: 0.45, drum: 0.7, candle: 0.4, reveal: 0.6, bigreveal: 0.8, dig: 0.55, metal: 0.45 };
async function loadAll() {
  try {
    const list = await fetch(BASE + 'sfx.json').then((r) => r.json());
    await Promise.all(Object.entries(list).map(async ([name, files]) => {
      bufs[name] = (await Promise.all(files.map((f) => fetch(BASE + f).then((r) => r.arrayBuffer()).then((b) => ac.decodeAudioData(b)).catch(() => null)))).filter(Boolean);
    }));
  } catch (e) { /* 파일이 없으면 합성음으로 */ }
}
function playBuf(name, power) {
  const list = bufs[name]; if (!list || !list.length) return false;
  const b = list[(Math.random() * list.length) | 0], s = ac.createBufferSource(), g = ac.createGain();
  s.buffer = b; s.playbackRate.value = 0.93 + Math.random() * 0.14 - (name === 'heavy' && power > 1 ? 0.08 : 0);
  g.gain.value = (MIX[name] ?? 0.5) * (name === 'hit' && power != null ? 0.6 + Math.min(1, power) * 0.5 : 1);
  s.connect(g); g.connect(sfxBus); s.start();
  return true;
}

// ── 배경음악: 끊김 없이 반복, 바꿀 때는 엇갈려 페이드 ──
const music = { name: null, src: null, gain: null, cache: {} };
export async function bgm(name) {
  if (!init() || music.name === name) return;
  music.name = name;
  const old = music;
  if (old.src) { const g = old.gain, s = old.src, t = ac.currentTime; g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + 1.2); s.stop(t + 1.3); music.src = null; }
  if (!name) return;
  try {
    const buf = music.cache[name] || (music.cache[name] = await fetch(BASE + 'bgm/' + name + '.mp3').then((r) => r.arrayBuffer()).then((b) => ac.decodeAudioData(b)));
    if (music.name !== name) return;
    const s = ac.createBufferSource(), g = ac.createGain(), t = ac.currentTime;
    s.buffer = buf; s.loop = true; s.loopStart = 0.05; s.loopEnd = buf.duration - 0.03; // mp3 앞뒤 무음 패딩을 건너뛰어 이음매 없이
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + 1.5);
    s.connect(g); g.connect(musicBus); s.start(t, 0.05);
    music.src = s; music.gain = g;
  } catch (e) { /* 음악 실패는 무시 */ }
}

const last = {};
function gate(name, gap) { const t = performance.now(); if (last[name] && t - last[name] < gap) return false; last[name] = t; return true; }

function tone({ type = 'square', f0 = 440, f1 = f0, dur = 0.1, vol = 0.3, at = 0, attack = 0.002 }) {
  const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(sfxBus); o.start(t); o.stop(t + dur + 0.02);
}
function noise({ dur = 0.1, vol = 0.3, f = 2000, q = 1, type = 'lowpass', at = 0, f1 }) {
  const t = ac.currentTime + at, s = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noiseBuf; fl.type = type; fl.frequency.setValueAtTime(f, t); if (f1) fl.frequency.exponentialRampToValueAtTime(f1, t + dur); fl.Q.value = q;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(fl); fl.connect(g); g.connect(sfxBus); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
}

const SFX = {
  hit: (p = 0.5) => { noise({ dur: 0.07, vol: 0.25 + p * 0.2, f: 1800 - p * 800 }); tone({ type: 'triangle', f0: 180 - p * 60, f1: 60, dur: 0.09, vol: 0.35 }); },
  heavy: () => { noise({ dur: 0.22, vol: 0.5, f: 900, f1: 120 }); tone({ type: 'sine', f0: 110, f1: 35, dur: 0.28, vol: 0.6 }); },
  slash: () => noise({ dur: 0.09, vol: 0.22, f: 5000, f1: 1500, type: 'bandpass', q: 2 }),
  shoot: () => { noise({ dur: 0.05, vol: 0.2, f: 3000 }); tone({ type: 'square', f0: 900, f1: 300, dur: 0.05, vol: 0.06 }); },
  gun: () => { noise({ dur: 0.08, vol: 0.35, f: 2500, f1: 400 }); tone({ type: 'square', f0: 160, f1: 50, dur: 0.06, vol: 0.15 }); },
  throw: () => noise({ dur: 0.12, vol: 0.12, f: 1200, f1: 3000, type: 'bandpass', q: 1.5 }),
  boom: () => { noise({ dur: 0.5, vol: 0.6, f: 1400, f1: 80 }); tone({ type: 'sine', f0: 90, f1: 30, dur: 0.5, vol: 0.7 }); },
  zap: () => { tone({ type: 'sawtooth', f0: 1600, f1: 200, dur: 0.12, vol: 0.12 }); noise({ dur: 0.12, vol: 0.2, f: 6000, type: 'highpass' }); },
  thunder: () => { noise({ dur: 0.9, vol: 0.7, f: 3000, f1: 60 }); tone({ type: 'sawtooth', f0: 220, f1: 40, dur: 0.3, vol: 0.2 }); },
  fire: () => noise({ dur: 0.35, vol: 0.3, f: 700, f1: 2400, type: 'bandpass', q: 0.8 }),
  ice: () => { tone({ type: 'triangle', f0: 2400, f1: 1800, dur: 0.15, vol: 0.12 }); tone({ type: 'triangle', f0: 3200, f1: 2600, dur: 0.2, vol: 0.08, at: 0.04 }); },
  splash: () => noise({ dur: 0.25, vol: 0.3, f: 1200, f1: 400, type: 'bandpass', q: 0.7 }),
  goo: () => tone({ type: 'sine', f0: 300, f1: 90, dur: 0.18, vol: 0.3 }),
  heal: () => { tone({ type: 'sine', f0: 660, dur: 0.12, vol: 0.12 }); tone({ type: 'sine', f0: 990, dur: 0.18, vol: 0.1, at: 0.08 }); },
  coin: () => { tone({ type: 'square', f0: 1320, dur: 0.06, vol: 0.08 }); tone({ type: 'square', f0: 1760, dur: 0.12, vol: 0.08, at: 0.06 }); },
  buff: () => { tone({ type: 'triangle', f0: 440, f1: 880, dur: 0.25, vol: 0.12 }); },
  groan: () => { tone({ type: 'sawtooth', f0: 140, f1: 90, dur: 0.45, vol: 0.12, attack: 0.05 }); noise({ dur: 0.4, vol: 0.08, f: 500 }); },
  summon: () => { noise({ dur: 0.3, vol: 0.25, f: 300, f1: 1200, type: 'bandpass', q: 1 }); tone({ type: 'triangle', f0: 220, f1: 440, dur: 0.25, vol: 0.12 }); },
  death: () => { tone({ type: 'sawtooth', f0: 200, f1: 50, dur: 0.4, vol: 0.12 }); },
  roar: () => { tone({ type: 'sawtooth', f0: 90, f1: 60, dur: 0.9, vol: 0.25, attack: 0.08 }); noise({ dur: 0.9, vol: 0.25, f: 600, f1: 300 }); },
  warn: () => tone({ type: 'square', f0: 520, f1: 520, dur: 0.08, vol: 0.06 }),
  stagger: () => { tone({ type: 'square', f0: 880, f1: 220, dur: 0.4, vol: 0.15 }); noise({ dur: 0.4, vol: 0.4, f: 1500, f1: 200 }); },
  ui: () => tone({ type: 'square', f0: 660, f1: 880, dur: 0.05, vol: 0.06 }),
  deny: () => tone({ type: 'square', f0: 180, f1: 140, dur: 0.12, vol: 0.08 }),
  drum: () => { tone({ type: 'sine', f0: 80, f1: 40, dur: 0.35, vol: 0.6 }); noise({ dur: 0.1, vol: 0.2, f: 400 }); },
  candle: () => { noise({ dur: 0.2, vol: 0.15, f: 2000, f1: 600, type: 'bandpass', q: 2 }); tone({ type: 'sine', f0: 520, dur: 0.3, vol: 0.06 }); },
  reveal: () => { tone({ type: 'triangle', f0: 523, dur: 0.5, vol: 0.12 }); tone({ type: 'triangle', f0: 659, dur: 0.5, vol: 0.1, at: 0.05 }); tone({ type: 'triangle', f0: 784, dur: 0.7, vol: 0.1, at: 0.1 }); },
  bigreveal: () => { SFX.thunder(); tone({ type: 'triangle', f0: 392, dur: 1.2, vol: 0.12, at: 0.1 }); tone({ type: 'triangle', f0: 523, dur: 1.2, vol: 0.1, at: 0.2 }); tone({ type: 'triangle', f0: 784, dur: 1.4, vol: 0.1, at: 0.3 }); },
  dig: () => noise({ dur: 0.18, vol: 0.3, f: 500, f1: 150 }),
};

export function sfx(name, arg) {
  if (!audio.on || !ac || (!SFX[name] && !bufs[name])) return;
  if (!gate(name, name === 'hit' ? 35 : 25)) return;
  try { if (!playBuf(name, arg) && SFX[name]) SFX[name](arg); } catch (e) { /* 소리 실패는 게임을 멈추지 않는다 */ }
}

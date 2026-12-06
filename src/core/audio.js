// 절차적 효과음. 파일 없이 WebAudio로 즉석 합성한다. 타격감의 절반은 소리.
let ac = null, master = null, noiseBuf = null;
export const audio = { on: true, vol: 0.5 };

function init() {
  if (ac || typeof window === 'undefined') return !!ac;
  const C = window.AudioContext || window.webkitAudioContext; if (!C) return false;
  ac = new C(); master = ac.createGain(); master.gain.value = audio.vol; master.connect(ac.destination);
  noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return true;
}
export function unlockAudio() { if (init() && ac.state === 'suspended') ac.resume(); }
export function setVolume(v) { audio.vol = v; if (master) master.gain.value = v; }

const last = {};
function gate(name, gap) { const t = performance.now(); if (last[name] && t - last[name] < gap) return false; last[name] = t; return true; }

function tone({ type = 'square', f0 = 440, f1 = f0, dur = 0.1, vol = 0.3, at = 0, attack = 0.002 }) {
  const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
}
function noise({ dur = 0.1, vol = 0.3, f = 2000, q = 1, type = 'lowpass', at = 0, f1 }) {
  const t = ac.currentTime + at, s = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noiseBuf; fl.type = type; fl.frequency.setValueAtTime(f, t); if (f1) fl.frequency.exponentialRampToValueAtTime(f1, t + dur); fl.Q.value = q;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(fl); fl.connect(g); g.connect(master); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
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
  if (!audio.on || !ac || !SFX[name]) return;
  if (!gate(name, name === 'hit' ? 35 : 25)) return;
  try { SFX[name](arg); } catch (e) { /* 소리 실패는 게임을 멈추지 않는다 */ }
}

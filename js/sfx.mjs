// Pure WebAudio synthesis — zero audio files, zero 404s, zero decode warnings.
// The AudioContext is created (and resumed) ONLY on the first user gesture, which is
// also what unlocks audio on iOS and keeps Chrome's console clean.

let ctx = null;
let master = null;
let enabled = true;

// The context is ONLY ever created/resumed inside a real pointer gesture — before the
// first tap, sfx silently no-op (this is what keeps the console warning-free AND
// unlocks iOS audio naturally on the wizard's first touch).
export function unlockOnFirstGesture() {
  const unlock = () => {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
  };
  window.addEventListener('pointerdown', unlock, { passive: true });
}

export function setSoundEnabled(on) {
  enabled = on;
}

function tone({ type = 'triangle', from = 440, to = from, at = 0, durMs = 100, gain = 0.5 }) {
  if (!ctx) return;
  const t0 = ctx.currentTime + at;
  const t1 = t0 + durMs / 1000;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t0);
  if (to !== from) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t1);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + 0.008);
  g.gain.exponentialRampToValueAtTime(0.001, t1);
  osc.connect(g).connect(master);
  osc.start(t0);
  osc.stop(t1 + 0.02);
}

function noiseSweep({ at = 0, durMs = 350, from = 400, peak = 2400, gain = 0.25 }) {
  if (!ctx) return;
  const t0 = ctx.currentTime + at;
  const t1 = t0 + durMs / 1000;
  const len = Math.ceil(ctx.sampleRate * (durMs / 1000));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 1.2;
  bp.frequency.setValueAtTime(from, t0);
  bp.frequency.exponentialRampToValueAtTime(peak, t0 + durMs / 2000);
  bp.frequency.exponentialRampToValueAtTime(from, t1);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + durMs / 4000);
  g.gain.linearRampToValueAtTime(0, t1);
  src.connect(bp).connect(g).connect(master);
  src.start(t0);
  src.stop(t1 + 0.02);
}

function play(fn) {
  if (!enabled) return;
  if (!ctx || ctx.state !== 'running') return; // not unlocked yet: stay silent, never warn
  fn();
}

// C5 E5 G5 C6
const C5 = 523.25, E5 = 659.25, G5 = 783.99, C6 = 1046.5;

export const sfx = {
  tap: () => play(() => tone({ type: 'triangle', from: 620, durMs: 45, gain: 0.25 })),
  tickUp: () => play(() => {
    tone({ type: 'triangle', from: 660, durMs: 70, gain: 0.3 });
    tone({ type: 'triangle', from: 880, at: 0.07, durMs: 80, gain: 0.3 });
  }),
  levelUp: () => play(() => {
    [C5, E5, G5].forEach((f, i) =>
      tone({ type: 'sine', from: f, at: i * 0.09, durMs: 140, gain: 0.32 }));
    tone({ type: 'triangle', from: G5, at: 0.27, durMs: 300, gain: 0.22 });
  }),
  campFanfare: () => play(() => {
    tone({ type: 'sine', from: 90, to: 50, durMs: 150, gain: 0.6 }); // flag-plant thump
    [C5, E5, G5, C6].forEach((f, i) =>
      tone({ type: 'triangle', from: f, at: 0.12 + i * 0.11, durMs: 160, gain: 0.3 }));
    noiseSweep({ at: 0.1, durMs: 400, from: 600, peak: 1600, gain: 0.12 });
  }),
  summitFanfare: () => play(() => {
    tone({ type: 'sine', from: 120, to: 60, durMs: 300, gain: 0.65 });
    noiseSweep({ at: 0.1, durMs: 700, from: 300, peak: 4000, gain: 0.18 });
    [C5, E5, G5, C6].forEach((f, i) => {
      tone({ type: 'triangle', from: f, at: 0.35 + i * 0.13, durMs: 220, gain: 0.3 });
      tone({ type: 'sine', from: f, at: 1.0, durMs: 1100, gain: 0.14 }); // held chord
    });
    for (let i = 0; i < 6; i++) {
      tone({ type: 'sine', from: 1500 + i * 300, at: 1.2 + i * 0.14, durMs: 70, gain: 0.12 });
    }
  }),
  timerDone: () => play(() => {
    [0, 0.5].forEach((at) => {
      tone({ type: 'sine', from: 880, at, durMs: 200, gain: 0.3 });
      tone({ type: 'sine', from: 660, at: at + 0.2, durMs: 220, gain: 0.3 });
    });
  }),
  whoosh: () => play(() => noiseSweep({ durMs: 320, from: 400, peak: 2400, gain: 0.2 })),
};

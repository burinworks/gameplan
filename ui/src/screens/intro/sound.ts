export type Cue = 'swell' | 'tick' | 'key' | 'whoosh' | 'catch' | 'connect' | 'finale';

const MUTED_KEY = 'gp.intro.muted';
const VOLUME = 0.5;
const REVERB = 0.32;
const REVERB_S = 2.8;
const LEAD_S = 0.03;
const STALE_MS = 400;

const D2 = 73.42;
const D3 = 146.83;
const A3 = 220;
const D4 = 293.66;
const FS4 = 369.99;
const A4 = 440;
const D5 = 587.33;
const FS5 = 739.99;
const A5 = 880;
const D6 = 1174.66;

interface Rig {
  ctx: AudioContext;
  master: GainNode;
  wet: GainNode;
}

type Ctor = new () => AudioContext;

let rig: Rig | null = null;
let muted: boolean | null = null;

function ctor(): Ctor | undefined {
  const w = window as unknown as { AudioContext?: Ctor; webkitAudioContext?: Ctor };
  return w.AudioContext ?? w.webkitAudioContext;
}

function readMuted(): boolean {
  try {
    return window.localStorage.getItem(MUTED_KEY) === '1';
  } catch {
    return false;
  }
}

function build(): Rig | null {
  const C = ctor();
  if (!C) return null;
  const ctx = new C();
  const master = ctx.createGain();
  master.gain.value = VOLUME;
  const comp = ctx.createDynamicsCompressor();
  master.connect(comp);
  comp.connect(ctx.destination);
  const len = Math.floor(ctx.sampleRate * REVERB_S);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
  }
  const conv = ctx.createConvolver();
  conv.buffer = buf;
  const wet = ctx.createGain();
  wet.gain.value = REVERB;
  wet.connect(conv);
  conv.connect(master);
  return { ctx, master, wet };
}

function send(r: Rig, g: GainNode, rev: boolean): void {
  g.connect(r.master);
  if (rev) g.connect(r.wet);
}

function swellGain(r: Rig, t: number, attack: number, decay: number, peak: number): GainNode {
  const g = r.ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  return g;
}

function tone(r: Rig, type: OscillatorType, freq: number, t: number, attack: number, decay: number, peak: number, rev: boolean, glideTo?: number): void {
  const o = r.ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, t + attack + decay);
  const g = swellGain(r, t, attack, decay, peak);
  o.connect(g);
  send(r, g, rev);
  o.start(t);
  o.stop(t + attack + decay + 0.05);
}

function pad(r: Rig, notes: number[], t: number, attack: number, decay: number, peak: number, closed: number, open: number): void {
  const lp = r.ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 0.7;
  lp.frequency.setValueAtTime(closed, t);
  lp.frequency.exponentialRampToValueAtTime(open, t + attack);
  lp.frequency.exponentialRampToValueAtTime(closed * 1.5, t + attack + decay);
  const g = swellGain(r, t, attack, decay, peak);
  for (const n of notes) {
    for (const detune of [-7, 7]) {
      const o = r.ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = n;
      o.detune.value = detune;
      o.connect(lp);
      o.start(t);
      o.stop(t + attack + decay + 0.1);
    }
  }
  lp.connect(g);
  send(r, g, true);
}

function noise(r: Rig, t: number, dur: number, peak: number, from: number, mid: number, to: number, q: number): void {
  const n = Math.floor(r.ctx.sampleRate * dur);
  const b = r.ctx.createBuffer(1, n, r.ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  const s = r.ctx.createBufferSource();
  s.buffer = b;
  const bp = r.ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = q;
  bp.frequency.setValueAtTime(from, t);
  bp.frequency.exponentialRampToValueAtTime(mid, t + dur * 0.55);
  bp.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = r.ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + dur * 0.5);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(bp);
  bp.connect(g);
  send(r, g, true);
  s.start(t);
}

const CUES: Record<Cue, (r: Rig, t: number) => void> = {
  swell(r, t) {
    tone(r, 'sine', D2, t, 1.6, 1.8, 0.5, false);
    pad(r, [D3, A3, D4], t, 1.7, 1.9, 0.05, 180, 2600);
    noise(r, t, 2.0, 0.05, 300, 4000, 1200, 0.8);
    tone(r, 'sine', D6, t + 1.6, 0.01, 1.6, 0.06, true);
  },
  tick(r, t) {
    tone(r, 'sine', 1500, t, 0.003, 0.05, 0.12, false, 700);
    noise(r, t, 0.03, 0.05, 3000, 5000, 2500, 2);
  },
  key(r, t) {
    const lift = 0.85 + Math.random() * 0.3;
    tone(r, 'triangle', 2100 * lift, t, 0.001, 0.018, 0.035, false, 900 * lift);
    noise(r, t, 0.022, 0.07, 2600 * lift, 4200 * lift, 1800 * lift, 1.6);
  },
  whoosh(r, t) {
    noise(r, t, 0.5, 0.22, 300, 3200, 700, 1.4);
  },
  catch(r, t) {
    tone(r, 'triangle', D5, t, 0.005, 0.25, 0.14, true);
    tone(r, 'triangle', A5, t + 0.09, 0.005, 0.45, 0.14, true);
  },
  connect(r, t) {
    [A4, D5, FS5].forEach((f, i) => {
      const held = i === 2;
      tone(r, 'sine', f, t + i * 0.11, 0.008, held ? 1.1 : 0.3, 0.16, true);
      tone(r, 'triangle', f * 2, t + i * 0.11, 0.008, held ? 0.8 : 0.2, 0.04, true);
    });
    pad(r, [D3, A3], t + 0.2, 0.4, 1.0, 0.025, 300, 1600);
  },
  finale(r, t) {
    tone(r, 'sine', D2, t, 0.05, 3.2, 0.5, false);
    pad(r, [D3, A3, D4, FS4, A4], t, 0.5, 3.2, 0.045, 400, 5200);
    [D5, A5, D6].forEach((f, i) => tone(r, 'sine', f, t + 0.05 + i * 0.07, 0.005, 2.6, 0.09, true));
    noise(r, t, 0.7, 0.07, 6000, 2500, 800, 0.7);
  },
};

function fire(r: Rig, name: Cue): void {
  try {
    CUES[name](r, r.ctx.currentTime + LEAD_S);
  } catch {
    return;
  }
}

export const introSound = {
  muted(): boolean {
    if (muted === null) muted = readMuted();
    return muted;
  },
  setMuted(on: boolean): void {
    muted = on;
    try {
      if (on) window.localStorage.setItem(MUTED_KEY, '1');
      else window.localStorage.removeItem(MUTED_KEY);
    } catch {
      return;
    } finally {
      if (rig) rig.master.gain.value = on ? 0 : VOLUME;
    }
  },
  cue(name: Cue): void {
    if (introSound.muted()) return;
    try {
      rig ??= build();
    } catch {
      rig = null;
    }
    const r = rig;
    if (!r) return;
    if (r.ctx.state === 'running') return fire(r, name);
    const asked = Date.now();
    void Promise.resolve(r.ctx.resume?.())
      .then(() => {
        if (r === rig && r.ctx.state === 'running' && Date.now() - asked < STALE_MS && !introSound.muted()) fire(r, name);
      })
      .catch(() => undefined);
  },
  close(): void {
    const r = rig;
    rig = null;
    if (r) void Promise.resolve(r.ctx.close?.()).catch(() => undefined);
  },
  reset(): void {
    introSound.close();
    muted = null;
  },
};

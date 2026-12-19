// Code-made sound effects (design doc 15.2, 15.3). Every sound varies slightly each time.
// Hot Boy = crackly, warm, punchy. Cool Girl = soft, glassy, airy.
import { audioContext } from './device';
import { music } from './music';
import type { DeathCause, Elem, Liquid } from '../game/level';

let master: GainNode | null = null;
let noise: AudioBuffer | null = null;
let enabled = true;
let volume = 0.7;

export function configure(on: boolean, vol: number): void {
  enabled = on;
  volume = vol;
  if (master) master.gain.value = vol;
}

function ctx(): AudioContext | null {
  const ac = audioContext();
  if (!enabled || !ac || ac.state !== 'running') return null;
  if (!master) {
    master = ac.createGain();
    master.gain.value = volume;
    // Gentle limiter so stacked sounds never clip on phone speakers.
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -10;
    comp.ratio.value = 6;
    master.connect(comp).connect(ac.destination);
  }
  if (!noise) {
    noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return ac;
}

const vary = (v: number, amt = 0.08) => v * (1 - amt + Math.random() * amt * 2);

/** Panned output node: sounds come from where they happen (15.6). pan -1..1; gain < 1 for the partner's sounds. */
function out(ac: AudioContext, pan: number, gain: number): AudioNode {
  const p = ac.createStereoPanner();
  p.pan.value = Math.max(-1, Math.min(1, pan));
  if (gain === 1) {
    p.connect(master!);
    return p;
  }
  const g = ac.createGain();
  g.gain.value = gain;
  p.connect(g).connect(master!);
  return p;
}

function tone(ac: AudioContext, dest: AudioNode, type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0, attack = 0.005): void {
  const t = ac.currentTime + delay;
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(dest);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function hiss(ac: AudioContext, dest: AudioNode, filter: BiquadFilterType, f0: number, f1: number, q: number, dur: number, vol: number, delay = 0, attack = 0.005): void {
  const t = ac.currentTime + delay;
  const src = ac.createBufferSource();
  src.buffer = noise;
  src.playbackRate.value = vary(1, 0.2);
  const f = ac.createBiquadFilter();
  f.type = filter;
  f.Q.value = q;
  f.frequency.setValueAtTime(f0, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(f1, 20), t + dur);
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(dest);
  src.start(t, Math.random() * 0.5);
  src.stop(t + dur + 0.02);
}

export function jump(e: Elem, pan: number, gain = 1): void {
  const ac = ctx();
  if (!ac) return;
  const o = out(ac, pan, gain);
  if (e === 'fire') {
    hiss(ac, o, 'bandpass', vary(900), vary(2600), 1.2, 0.16, 0.35); // whoosh
    tone(ac, o, 'sawtooth', vary(140), vary(260), 0.09, 0.07); // punch
    for (let i = 0; i < 3; i++) hiss(ac, o, 'highpass', 4000, 6000, 1, 0.02, 0.12, 0.02 + Math.random() * 0.08); // sparks
  } else {
    tone(ac, o, 'sine', vary(520), vary(980), 0.14, 0.16); // airy swish up
    hiss(ac, o, 'bandpass', vary(1800), vary(3200), 2, 0.12, 0.12);
  }
}

export function land(e: Elem, strength: number, pan: number, gain = 1): void {
  const ac = ctx();
  if (!ac) return;
  const o = out(ac, pan, gain);
  const v = Math.min(1, 0.3 + strength);
  if (e === 'fire') {
    tone(ac, o, 'triangle', vary(150), 55, 0.14, 0.32 * v); // heavy thump
    hiss(ac, o, 'highpass', 3000, 5000, 1, 0.12 * v + 0.04, 0.12 * v, 0.01); // sizzle
  } else {
    tone(ac, o, 'sine', vary(330), vary(220), 0.12, 0.14 * v); // soft ripple
    hiss(ac, o, 'lowpass', 1400, 400, 1, 0.1, 0.1 * v);
  }
}

export function step(e: Elem, pan: number, gain = 1): void {
  const ac = ctx();
  if (!ac) return;
  const o = out(ac, pan, gain);
  if (e === 'fire') hiss(ac, o, 'bandpass', vary(2500, 0.3), 1800, 3, 0.035, 0.07); // crackly tap
  else hiss(ac, o, 'lowpass', vary(900, 0.3), 300, 1, 0.05, 0.06); // wet pat
}

export function turn(e: Elem, pan: number, gain = 1): void {
  const ac = ctx();
  if (!ac) return;
  hiss(ac, out(ac, pan, gain), 'bandpass', vary(e === 'fire' ? 1500 : 2200), 900, 2, 0.06, 0.06);
}

export function nudge(pan: number, gain = 1): void {
  const ac = ctx();
  if (!ac) return;
  tone(ac, out(ac, pan, gain), 'sine', vary(700), vary(900), 0.05, 0.05);
}

export function splash(kind: Liquid, pan: number, gain = 1): void {
  const ac = ctx();
  if (!ac) return;
  const o = out(ac, pan, gain);
  if (kind === 'water') {
    hiss(ac, o, 'bandpass', vary(1600), 600, 1.5, 0.18, 0.18);
    tone(ac, o, 'sine', vary(800), 400, 0.08, 0.06, 0.03);
  } else {
    hiss(ac, o, 'lowpass', vary(700), 200, 1, 0.22, 0.22); // heavy gloop
    tone(ac, o, 'sine', vary(180), 90, 0.12, 0.1, 0.02);
  }
}

export function death(e: Elem, cause: DeathCause, pan: number, gain = 1): void {
  const ac = ctx();
  if (!ac) return;
  const o = out(ac, pan, gain);
  if (cause === 'steam') {
    // fire met water (16.7, T1): a big burst of steam, the same for both
    hiss(ac, o, 'highpass', 3000, 1200, 0.6, 0.8, 0.5, 0, 0.01);
    hiss(ac, o, 'lowpass', 1200, 300, 1, 0.5, 0.3);
    tone(ac, o, e === 'fire' ? 'sawtooth' : 'sine', e === 'fire' ? 240 : 560, e === 'fire' ? 70 : 200, 0.3, 0.06, 0.05); // a yelp in their own voice
  } else if (cause === 'crush') {
    tone(ac, o, 'sine', 110, 38, 0.35, 0.22); // heavy stone thud
    hiss(ac, o, 'lowpass', 1400, 200, 1, 0.3, 0.3); // crunch
    tone(ac, o, e === 'fire' ? 'sawtooth' : 'sine', e === 'fire' ? 260 : 620, e === 'fire' ? 90 : 220, 0.2, 0.06, 0.04); // a squeak in their own voice
  } else if (cause === 'poison') {
    hiss(ac, o, 'bandpass', 1200, 300, 4, 0.4, 0.3);
    tone(ac, o, 'square', 300, 70, 0.35, 0.08);
  } else if (e === 'fire') {
    hiss(ac, o, 'highpass', 5000, 2500, 0.7, 0.55, 0.4, 0, 0.01); // steam hiss
    tone(ac, o, 'sawtooth', 220, 60, 0.18, 0.08, 0.35); // angry "pfft"
    hiss(ac, o, 'lowpass', 900, 200, 1, 0.12, 0.25, 0.35);
  } else {
    for (let i = 0; i < 5; i++) tone(ac, o, 'sine', vary(300 + i * 90), vary(700 + i * 120), 0.06, 0.12, i * 0.05); // boiling bubbles
    tone(ac, o, 'sine', 520, 180, 0.5, 0.08, 0.28, 0.08); // evaporating sigh
  }
}

/** Don't touch (16.7, T3): a short hiss between the two, louder the closer they are (n 0..1). */
export function sizzle(n: number, pan: number): void {
  const ac = ctx();
  if (!ac) return;
  hiss(ac, out(ac, pan, 1), 'highpass', vary(4500), 3000, 0.7, 0.18, 0.02 + 0.1 * n * n);
}

// Gem notes are in the music's key (15.4): each chapter's tune has its own scale (9.3).
export function gem(e: Elem, combo: number, pan: number, gain = 1): void {
  const ac = ctx();
  if (!ac) return;
  const o = out(ac, pan, gain);
  const f = music.gemNote(Math.min(combo, 7));
  if (e === 'fire') {
    tone(ac, o, 'triangle', f, f, 0.22, 0.2); // warm
    tone(ac, o, 'sine', f * 2, f * 2, 0.12, 0.06);
  } else {
    tone(ac, o, 'sine', f * 2, f * 2, 0.3, 0.16); // glassy
    tone(ac, o, 'sine', f * 3, f * 3, 0.2, 0.05, 0.01);
  }
}

export function respawn(e: Elem, pan: number, gain = 1): void {
  const ac = ctx();
  if (!ac) return;
  tone(ac, out(ac, pan, gain), e === 'fire' ? 'triangle' : 'sine', 300, 600, 0.18, 0.08);
}

export function victory(e: Elem, pan: number, gain = 1): void {
  const ac = ctx();
  if (!ac) return;
  const o = out(ac, pan, gain);
  if (e === 'fire') {
    // little firework pops
    for (let i = 0; i < 4; i++) {
      hiss(ac, o, 'bandpass', vary(2500), 800, 1.5, 0.12, 0.2, 0.15 + i * 0.13);
      tone(ac, o, 'triangle', vary(392 * (1 + i * 0.25)), 200, 0.12, 0.08, 0.15 + i * 0.13);
    }
  } else {
    tone(ac, o, 'sine', 1318.5, 1318.5, 0.5, 0.12, 0.1); // glassy chime
    tone(ac, o, 'sine', 1975.5, 1975.5, 0.4, 0.06, 0.12);
    hiss(ac, o, 'highpass', 6000, 6000, 1, 0.02, 0.15, 0.45); // sunglasses click
  }
}

export function chime(notes: number[], gap = 0.09, vol = 0.12): void {
  const ac = ctx();
  if (!ac) return;
  const o = out(ac, 0, 1);
  notes.forEach((f, i) => tone(ac, o, 'sine', f, f, 0.35, vol, i * gap));
}

// ---- mechanisms (15.5): brass clicks, stone rumbles ----

export function button(down: boolean, pan: number): void {
  const ac = ctx();
  if (!ac) return;
  const o = out(ac, pan, 1);
  tone(ac, o, 'square', down ? 1200 : 900, down ? 700 : 600, 0.03, 0.06); // click
  if (down) hiss(ac, o, 'lowpass', 300, 120, 1, 0.25, 0.16, 0.02); // stone rumble
}

export function lever(pan: number): void {
  const ac = ctx();
  if (!ac) return;
  const o = out(ac, pan, 1);
  tone(ac, o, 'triangle', 220, 110, 0.12, 0.18); // clunk
  tone(ac, o, 'square', 1500, 900, 0.025, 0.05, 0.08);
}

export function grind(start: boolean, pan: number): void {
  const ac = ctx();
  if (!ac) return;
  const o = out(ac, pan, 1);
  hiss(ac, o, 'bandpass', start ? 180 : 260, start ? 260 : 140, 3, start ? 0.35 : 0.2, 0.14);
  tone(ac, o, 'sawtooth', start ? 55 : 70, start ? 70 : 50, 0.25, 0.04);
}

export function gate(opening: boolean, pan: number): void {
  const ac = ctx();
  if (!ac) return;
  const o = out(ac, pan, 1);
  hiss(ac, o, 'bandpass', opening ? 400 : 600, opening ? 900 : 300, 2, 0.4, 0.12);
  tone(ac, o, 'triangle', opening ? 90 : 120, opening ? 130 : 70, 0.4, 0.06);
}

// ---- crumbling stones (16.7, K4) ----

/** A crumbling block: a dry crackle as it starts to shake, a rumble as it falls, a soft knock when it grows back. */
export function crumble(what: 'shake' | 'fall' | 'back', pan: number): void {
  const ac = ctx();
  if (!ac) return;
  const o = out(ac, pan, 1);
  if (what === 'shake') {
    for (let i = 0; i < 4; i++) tone(ac, o, 'square', vary(900, 0.3), 300, 0.02, 0.035, i * 0.11 + Math.random() * 0.04);
    hiss(ac, o, 'bandpass', 900, 500, 2, 0.5, 0.06);
  } else if (what === 'fall') {
    hiss(ac, o, 'lowpass', 500, 90, 1, 0.45, 0.2);
    tone(ac, o, 'triangle', vary(110), 45, 0.35, 0.16);
  } else {
    tone(ac, o, 'triangle', vary(150), 190, 0.12, 0.08);
    hiss(ac, o, 'lowpass', 260, 160, 1, 0.15, 0.06);
  }
}

// ---- push boxes (16.7, B1) ----

/** A push box: a dry stone scrape while it slides, a heavy thud when it lands (`v`: how fast it fell), a knock when a push runs into something. */
export function box(what: 'scrape' | 'land' | 'bump', v: number, pan: number): void {
  const ac = ctx();
  if (!ac) return;
  const o = out(ac, pan, 1);
  if (what === 'bump') {
    tone(ac, o, 'triangle', vary(170), 90, 0.12, 0.13);
    hiss(ac, o, 'lowpass', 900, 250, 1, 0.1, 0.07);
  } else if (what === 'scrape') {
    hiss(ac, o, 'bandpass', vary(520, 0.2), 380, 2.5, 0.16, 0.07);
    tone(ac, o, 'sawtooth', vary(70, 0.15), 55, 0.12, 0.025);
  } else {
    const k = Math.min(1, v / 15);
    tone(ac, o, 'triangle', vary(95), 40, 0.22, 0.12 + 0.12 * k);
    hiss(ac, o, 'lowpass', 600, 120, 1, 0.25, 0.08 + 0.1 * k);
  }
}

// ---- the rising tide (16.7, V2) ----

/** The poison wakes up and starts to rise: a deep, slow rumble with a few thick bubbles. */
export function tide(): void {
  const ac = ctx();
  if (!ac) return;
  const o = out(ac, 0, 1);
  hiss(ac, o, 'lowpass', 140, 320, 1, 1.6, 0.22, 0, 0.3);
  tone(ac, o, 'sine', 48, 62, 1.4, 0.2, 0, 0.3);
  for (let i = 0; i < 4; i++) tone(ac, o, 'sine', vary(170, 0.3), 320, 0.09, 0.07, 0.3 + i * 0.28 + Math.random() * 0.1);
}

// ---- timed switches (16.7, S3) ----

/** A timed switch: a click going down, a wind-up as its clock starts, ticks (higher near the end), a clunk when it runs out. */
export function timer(what: 'down' | 'up' | 'tick' | 'out', left: number, pan: number): void {
  const ac = ctx();
  if (!ac) return;
  const o = out(ac, pan, 1);
  if (what === 'down') {
    tone(ac, o, 'square', 1200, 700, 0.03, 0.06);
    hiss(ac, o, 'lowpass', 300, 120, 1, 0.2, 0.12, 0.02);
  } else if (what === 'up') {
    tone(ac, o, 'triangle', 330, 660, 0.14, 0.07);
  } else if (what === 'tick') {
    const f = left < 1.5 ? 1900 : 1400;
    tone(ac, o, 'square', f, f * 0.8, 0.018, left < 1.5 ? 0.05 : 0.035);
  } else {
    tone(ac, o, 'triangle', 200, 90, 0.18, 0.16);
    tone(ac, o, 'square', 700, 400, 0.03, 0.04, 0.02);
  }
}

// ---- password gates (16.7): carvings and symbol stones ----

/** A wall carving lights up as someone walks past (G9): a soft two-note chime. */
export function carving(pan: number): void {
  const ac = ctx();
  if (!ac) return;
  const o = out(ac, pan, 1);
  tone(ac, o, 'sine', vary(659.25, 0.01), 659.25, 0.5, 0.06, 0, 0.02);
  tone(ac, o, 'sine', 987.77, 987.77, 0.7, 0.045, 0.12, 0.02);
}

/** A symbol stone sinks under a foot. Right: a stone thunk plus a note that rises with each animal entered (n). Wrong: a low thud (G7). */
export function stone(ok: boolean, n: number, pan: number): void {
  const ac = ctx();
  if (!ac) return;
  const o = out(ac, pan, 1);
  hiss(ac, o, 'lowpass', 400, 140, 1, 0.18, 0.14, 0.005);
  if (ok) {
    tone(ac, o, 'triangle', vary(180), 120, 0.1, 0.12);
    const f = music.gemNote(Math.min(7, 1 + Math.max(0, n - 1) * 2)); // in the chapter's key, like gems
    if (n > 0) tone(ac, o, 'sine', f, f, 0.45, 0.1, 0.05, 0.01);
  } else {
    tone(ac, o, 'triangle', 95, 48, 0.45, 0.3);
    tone(ac, o, 'sawtooth', 70, 40, 0.3, 0.05, 0.02);
  }
}

/** The whole pattern is entered: a rising chord over a stone rumble. */
export function solved(pan: number): void {
  const ac = ctx();
  if (!ac) return;
  const o = out(ac, pan, 1);
  [392, 523.25, 659.25, 783.99].forEach((f, i) => tone(ac, o, 'sine', f, f, 0.9, 0.08, i * 0.08, 0.01));
  hiss(ac, o, 'lowpass', 220, 90, 1, 0.9, 0.12, 0.05);
}

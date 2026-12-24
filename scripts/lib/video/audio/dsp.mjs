import { RATE } from './wav.mjs';

// Small building blocks shared by the effects, the music and the mixer. Everything random takes a
// seeded generator, so rendering the same script twice gives the same file.

export function mulberry32(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const db = (x) => 20 * Math.log10(Math.max(x, 1e-9));
export const fromDb = (d) => 10 ** (d / 20);
export const midi = (n) => 440 * 2 ** ((n - 69) / 12);
export const lerp = (a, b, x) => a + (b - a) * Math.min(1, Math.max(0, x));
// Pitch is heard in ratios, so glides move exponentially between two frequencies.
export const glide = (a, b, x) => a * (b / a) ** Math.min(1, Math.max(0, x));

export function peakOf(x) {
  let p = 0;
  for (let i = 0; i < x.length; i++) { const v = Math.abs(x[i]); if (v > p) p = v; }
  return p;
}

export function rmsOf(x) {
  let sum = 0;
  for (let i = 0; i < x.length; i++) sum += x[i] * x[i];
  return x.length ? Math.sqrt(sum / x.length) : 0;
}

// Loudness of the parts where something is happening. Plain RMS would call a line with a long
// pause in it "quiet" and the mixer would then turn its words up. 0 for silence.
export function activeRms(x, sampleRate = RATE, dropDb = 30) {
  const n = Math.max(1, Math.round(sampleRate * 0.02));
  const frames = [];
  for (let at = 0; at < x.length; at += n) {
    const end = Math.min(x.length, at + n);
    let sum = 0;
    for (let i = at; i < end; i++) sum += x[i] * x[i];
    frames.push(sum / (end - at));
  }
  const limit = frames.reduce((m, p) => Math.max(m, p), 0) * 10 ** (-dropDb / 10);
  if (limit < 1e-12) return 0;
  const on = frames.filter((p) => p >= limit);
  return Math.sqrt(on.reduce((s, p) => s + p, 0) / on.length);
}

export function gainTo(x, peak) {
  const p = peakOf(x);
  if (p > 0) for (let i = 0; i < x.length; i++) x[i] *= peak / p;
  return x;
}

export const buffer = (seconds) => new Float32Array(Math.round(seconds * RATE));

export function add(into, from, at = 0, gain = 1) {
  const start = Math.round(at * RATE);
  const end = Math.min(from.length, into.length - start);
  for (let i = Math.max(0, -start); i < end; i++) into[start + i] += from[i] * gain;
  return into;
}

export function noise(seconds, rand) {
  const x = buffer(seconds);
  for (let i = 0; i < x.length; i++) x[i] = rand() * 2 - 1;
  return x;
}

// An oscillator whose frequency can move. Phase is accumulated, not computed from t, or every
// glide would click and land on the wrong pitch. `partials` are amplitudes of harmonics 1, 2, 3...
// and any that would pass half the sample rate are dropped so they cannot fold back as buzz.
export function tone(seconds, freq, { partials = [1], amp = () => 1 } = {}) {
  const x = buffer(seconds);
  const f = typeof freq === 'function' ? freq : () => freq;
  let phase = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / RATE;
    const hz = f(t);
    phase += hz / RATE;
    let v = 0;
    for (let k = 0; k < partials.length; k++) if (partials[k] && hz * (k + 1) < RATE * 0.45) v += partials[k] * Math.sin(2 * Math.PI * phase * (k + 1));
    x[i] = v * amp(t);
  }
  return x;
}

export const saw = (n) => Array.from({ length: n }, (_, k) => 1 / (k + 1));
export const square = (n) => Array.from({ length: n }, (_, k) => (k % 2 ? 0 : 1 / (k + 1)));

export function shape(x, env) {
  for (let i = 0; i < x.length; i++) x[i] *= env(i / RATE);
  return x;
}

// Attack then exponential decay to -60 dB at `decay` seconds.
export const strike = (decay, attack = 0.001) => (t) => (t < attack ? t / attack : 10 ** (-3 * (t - attack) / decay));

// Topology-preserving state-variable filter. Chosen over a biquad because its cutoff may be swept
// every sample without blowing up, and most cartoon noises are a swept filter.
export function filter(x, type, freq, q = 0.707) {
  const f = typeof freq === 'function' ? freq : null;
  const k = 1 / q;
  let g = 0, a1 = 0, a2 = 0, a3 = 0, s1 = 0, s2 = 0;
  const tune = (hz) => {
    g = Math.tan(Math.PI * Math.min(RATE * 0.45, Math.max(10, hz)) / RATE);
    a1 = 1 / (1 + g * (g + k)); a2 = g * a1; a3 = g * a2;
  };
  if (!f) tune(freq);
  const out = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) {
    if (f && i % 16 === 0) tune(f(i / RATE));
    const v3 = x[i] - s2;
    const v1 = a1 * s1 + a2 * v3;
    const v2 = s2 + a2 * s1 + a3 * v3;
    s1 = 2 * v1 - s1; s2 = 2 * v2 - s2;
    out[i] = type === 'low' ? v2 : type === 'band' ? v1 * k : x[i] - k * v1 - v2;
  }
  return out;
}

// A decaying sine by recurrence: two multiplies a sample instead of a sin() and a power. A crash
// or a dropped piano is a hundred of these, and would otherwise take seconds to render.
function ring(out, f, a, decay) {
  if (f > RATE * 0.45) return;
  const w = 2 * Math.PI * f / RATE, r = 10 ** (-3 / (decay * RATE));
  const c1 = 2 * r * Math.cos(w), c2 = -r * r, soft = Math.round(0.001 * RATE);
  for (let i = 0, y1 = -Math.sin(w) / r, y2 = -Math.sin(2 * w) / (r * r); i < out.length; i++) {
    const y = c1 * y1 + c2 * y2;
    y2 = y1; y1 = y;
    out[i] += a * y * (i < soft ? i / soft : 1);
  }
}

// Struck-object sound: a few decaying modes. Real objects ring at non-harmonic ratios, and those
// ratios are most of what makes a cup sound like a cup and a bell like a bell.
export function modes(seconds, list) {
  const out = buffer(seconds);
  for (const { f, a = 1, decay, to = f } of list) {
    if (to === f) { ring(out, f, a, decay); continue; }
    add(out, tone(seconds, (t) => glide(f, to, t / decay), { amp: ((e) => (t) => a * e(t))(strike(decay)) }));
  }
  return out;
}

export function mixOf(seconds, ...layers) {
  const out = buffer(seconds);
  for (const [x, at = 0, gain = 1] of layers) add(out, x, at, gain);
  return out;
}

export function fadeEnds(x, inS, outS) {
  const a = Math.min(x.length, Math.round(inS * RATE)), b = Math.min(x.length, Math.round(outS * RATE));
  for (let i = 0; i < a; i++) x[i] *= i / a;
  for (let i = 0; i < b; i++) x[x.length - 1 - i] *= i / b;
  return x;
}

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

// The whole mix runs at one rate so effects, music and speech can be summed sample by sample.
// 48 kHz because that is what video containers and ffmpeg's aac encoder expect.
export const RATE = 48000;

const PCM = 1, FLOAT = 3, EXTENSIBLE = 0xfffe;

function decoder(buf, format, bits) {
  if (format === FLOAT && bits === 32) return (o) => buf.readFloatLE(o);
  if (format === FLOAT && bits === 64) return (o) => buf.readDoubleLE(o);
  if (format === PCM && bits === 8) return (o) => (buf[o] - 128) / 128;
  if (format === PCM && bits === 16) return (o) => buf.readInt16LE(o) / 32768;
  if (format === PCM && bits === 24) return (o) => buf.readIntLE(o, 3) / 8388608;
  if (format === PCM && bits === 32) return (o) => buf.readInt32LE(o) / 2147483648;
  throw new Error(`unsupported WAV encoding (format ${format}, ${bits}-bit)`);
}

export function isRiff(buf) {
  return buf.length >= 12 && /^(RIFF|RF64)$/.test(buf.toString('latin1', 0, 4)) && buf.toString('latin1', 8, 12) === 'WAVE';
}

export function readWav(pathOrBuffer) {
  const buf = typeof pathOrBuffer === 'string' ? readFileSync(pathOrBuffer) : Buffer.from(pathOrBuffer.buffer ?? pathOrBuffer, pathOrBuffer.byteOffset ?? 0, pathOrBuffer.byteLength);
  if (!isRiff(buf)) throw new Error('not a WAV file (no RIFF/WAVE header)');
  let fmt = null;
  for (let at = 12; at + 8 <= buf.length;) {
    const id = buf.toString('latin1', at, at + 4);
    const size = buf.readUInt32LE(at + 4);
    const body = at + 8;
    if (id === 'fmt ') {
      fmt = { format: buf.readUInt16LE(body), channels: buf.readUInt16LE(body + 2), sampleRate: buf.readUInt32LE(body + 4), bits: buf.readUInt16LE(body + 14) };
      // Extensible headers keep the real format tag in the first bytes of the sub-format GUID.
      if (fmt.format === EXTENSIBLE && size >= 26) fmt.format = buf.readUInt16LE(body + 24);
    }
    if (id === 'data') {
      if (!fmt) throw new Error('WAV has a data chunk before its fmt chunk');
      // A server that streams a WAV cannot know the length when it writes the header, so it leaves
      // 0 or 0xFFFFFFFF there. The bytes that actually arrived are the only trustworthy length.
      const left = buf.length - body, known = size > 0 && size < 0x7ffff000;
      if (known && left < size * 0.98) throw new Error(`the audio stops early: ${left} of ${size} bytes`);
      return { sampleRate: fmt.sampleRate, channels: fmt.channels, samples: downmix(buf.subarray(body, body + (known ? Math.min(size, left) : left)), fmt) };
    }
    at = body + size + (size & 1);
  }
  throw new Error('WAV has no data chunk');
}

function downmix(data, { format, channels, bits }) {
  const at = decoder(data, format, bits);
  const step = bits / 8;
  const frames = Math.floor(data.length / (step * channels));
  const samples = new Float32Array(frames);
  for (let i = 0, o = 0; i < frames; i++) {
    let sum = 0;
    for (let c = 0; c < channels; c++, o += step) sum += at(o);
    samples[i] = sum / channels;
  }
  return samples;
}

export function decodePcm16(bytes) {
  const samples = new Float32Array(bytes.length >> 1);
  for (let i = 0; i < samples.length; i++) samples[i] = bytes.readInt16LE(i * 2) / 32768;
  return samples;
}

export function encodeWav(samples, sampleRate = RATE) {
  const channels = Array.isArray(samples) ? samples : [samples];
  const frames = channels[0].length;
  const bytes = frames * channels.length * 2;
  const buf = Buffer.alloc(44 + bytes);
  buf.write('RIFF', 0, 'latin1'); buf.writeUInt32LE(36 + bytes, 4); buf.write('WAVEfmt ', 8, 'latin1');
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(PCM, 20); buf.writeUInt16LE(channels.length, 22);
  buf.writeUInt32LE(sampleRate, 24); buf.writeUInt32LE(sampleRate * channels.length * 2, 28);
  buf.writeUInt16LE(channels.length * 2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36, 'latin1'); buf.writeUInt32LE(bytes, 40);
  for (let i = 0, o = 44; i < frames; i++) {
    for (const ch of channels) {
      const v = ch[i] || 0;
      buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), o);
      o += 2;
    }
  }
  return buf;
}

export function writeWav(path, samples, sampleRate = RATE) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, encodeWav(samples, sampleRate));
}

const gcd = (a, b) => (b ? gcd(b, a % b) : a);

// Windowed-sinc, one kernel per output phase. The ratios we meet (24k->48k has 2 phases,
// 22050->48k has 320) repeat, so precomputing the phases costs little and avoids calling sin()
// for every tap of every sample. Linear interpolation would be simpler but leaves the speech's
// mirror image above 12 kHz, which is audible as a metallic edge on "s".
export function resample(samples, from, to) {
  if (from === to || !samples.length) return Float32Array.from(samples);
  const g = gcd(from, to);
  const up = to / g, down = from / g;
  const cutoff = Math.min(1, to / from) * 0.94;
  const half = Math.ceil(16 / cutoff);
  const taps = half * 2;
  const kernels = new Float64Array(up * taps);
  for (let p = 0; p < up; p++) {
    let sum = 0;
    for (let k = 0; k < taps; k++) {
      const x = k - half + 1 - p / up;
      const px = Math.PI * x * cutoff;
      const window = 0.42 + 0.5 * Math.cos(Math.PI * x / half) + 0.08 * Math.cos(2 * Math.PI * x / half);
      const v = Math.abs(x) >= half ? 0 : (x === 0 ? 1 : Math.sin(px) / px) * window;
      kernels[p * taps + k] = v;
      sum += v;
    }
    for (let k = 0; k < taps; k++) kernels[p * taps + k] /= sum;
  }
  const out = new Float32Array(Math.round(samples.length * to / from));
  const last = samples.length - 1;
  for (let i = 0; i < out.length; i++) {
    const pos = i * down;
    const base = Math.floor(pos / up) - half + 1;
    const row = (pos % up) * taps;
    let sum = 0;
    for (let k = Math.max(0, -base); k < taps && base + k <= last; k++) sum += samples[base + k] * kernels[row + k];
    out[i] = sum;
  }
  return out;
}

// leadMs/tailMs are how much was cut from each end. A clip that never crosses the threshold is
// returned whole: the `silent` backend's silence is there on purpose, and trimming it to nothing
// would collapse the timeline that is built from clip lengths.
export function trimSilence(samples, sampleRate, { thresholdDb = -45, padMs = 40 } = {}) {
  const frame = Math.max(1, Math.round(sampleRate * 0.005));
  const limit = 10 ** (thresholdDb / 10);
  let first = -1, last = -1;
  for (let at = 0; at < samples.length; at += frame) {
    const end = Math.min(samples.length, at + frame);
    let power = 0;
    for (let i = at; i < end; i++) power += samples[i] * samples[i];
    if (power / (end - at) < limit) continue;
    if (first < 0) first = at;
    last = end;
  }
  if (first < 0) return { samples, leadMs: 0, tailMs: 0 };
  const pad = Math.round(sampleRate * padMs / 1000);
  const start = Math.max(0, first - pad), stop = Math.min(samples.length, last + pad);
  return { samples: samples.slice(start, stop), leadMs: start * 1000 / sampleRate, tailMs: (samples.length - stop) * 1000 / sampleRate };
}

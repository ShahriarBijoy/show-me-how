import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RATE, readWav, writeWav, encodeWav, resample, trimSilence } from '../scripts/lib/video/audio/wav.mjs';
import { alignWords, removeBreaths, tightenPauses, wordTime } from '../scripts/lib/video/audio/align.mjs';
import { estimateSeconds, plainText } from '../scripts/lib/video/audio/text.mjs';
import { SFX, sfx } from '../scripts/lib/video/audio/sfx.mjs';
import { filter } from '../scripts/lib/video/audio/dsp.mjs';
import { MOODS, renderMusic } from '../scripts/lib/video/audio/music.mjs';
import { limit, mixdown } from '../scripts/lib/video/audio/mix.mjs';
import { TONES, VOICES, resolveTone, resolveVoice } from '../scripts/lib/video/audio/voices.mjs';

const sine = (seconds, hz, amp = 0.5, rate = RATE) => Float32Array.from({ length: Math.round(seconds * rate) }, (_, i) => amp * Math.sin(2 * Math.PI * hz * i / rate));
const peak = (x) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const rms = (x) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);
const db = (v) => 20 * Math.log10(v);
const slice = (x, t0, t1) => x.subarray(Math.round(t0 * RATE), Math.round(t1 * RATE));
const finite = (x) => x.every(Number.isFinite);

function chunk(id, body) {
  const head = Buffer.alloc(8);
  head.write(id, 0, 'latin1'); head.writeUInt32LE(body.length, 4);
  return Buffer.concat([head, body, Buffer.alloc(body.length & 1)]);
}
function wavOf({ format, channels = 1, rate = 24000, bits, data, extra = [], dataSize, extensible = false }) {
  const fmt = Buffer.alloc(extensible ? 40 : 16);
  fmt.writeUInt16LE(extensible ? 0xfffe : format, 0); fmt.writeUInt16LE(channels, 2); fmt.writeUInt32LE(rate, 4);
  fmt.writeUInt32LE(rate * channels * bits / 8, 8); fmt.writeUInt16LE(channels * bits / 8, 12); fmt.writeUInt16LE(bits, 14);
  if (extensible) { fmt.writeUInt16LE(22, 16); fmt.writeUInt16LE(format, 24); }
  const body = chunk('data', data);
  if (dataSize !== undefined) body.writeUInt32LE(dataSize, 4);
  const inner = Buffer.concat([Buffer.from('WAVE'), chunk('fmt ', fmt), ...extra, body]);
  const head = Buffer.alloc(8); head.write('RIFF'); head.writeUInt32LE(inner.length, 4);
  return Buffer.concat([head, inner]);
}
const pcm16 = (values) => { const b = Buffer.alloc(values.length * 2); values.forEach((v, i) => b.writeInt16LE(v, i * 2)); return b; };

test('writeWav then readWav returns the same mono samples, and stereo is downmixed', () => {
  const path = join(mkdtempSync(join(tmpdir(), 'smh-wav-')), 'deep', 'a.wav');
  const x = sine(0.05, 440);
  writeWav(path, x, 24000);
  const back = readWav(path);
  assert.equal(back.sampleRate, 24000);
  assert.equal(back.channels, 1);
  assert.equal(back.samples.length, x.length);
  assert.ok(back.samples.every((v, i) => Math.abs(v - x[i]) < 1e-3));
  const stereo = readWav(encodeWav([Float32Array.of(0.5, 0.5), Float32Array.of(-0.5, 0.25)], RATE));
  assert.equal(stereo.channels, 2);
  assert.ok(Math.abs(stereo.samples[0]) < 1e-3 && Math.abs(stereo.samples[1] - 0.375) < 1e-3);
});

test('readWav handles 24-bit, 32-bit float, extensible headers and odd-sized chunks before data', () => {
  const i24 = Buffer.alloc(6); i24.writeIntLE(4194304, 0, 3); i24.writeIntLE(-4194304, 3, 3);
  assert.deepEqual([...readWav(wavOf({ format: 1, bits: 24, data: i24, extra: [chunk('LIST', Buffer.from('odd'))] })).samples], [0.5, -0.5]);
  const f32 = Buffer.alloc(8); f32.writeFloatLE(0.25, 0); f32.writeFloatLE(-0.75, 4);
  assert.deepEqual([...readWav(wavOf({ format: 3, bits: 32, data: f32 })).samples], [0.25, -0.75]);
  assert.deepEqual([...readWav(wavOf({ format: 3, bits: 32, data: f32, extensible: true })).samples], [0.25, -0.75]);
});

test('readWav uses the bytes that arrived when a streamed header gives no data size, and refuses half a file', () => {
  const data = pcm16([16384, -16384, 8192]);
  for (const dataSize of [0, 0xffffffff, 0x7fffffff]) assert.deepEqual([...readWav(wavOf({ format: 1, bits: 16, data, dataSize })).samples], [0.5, -0.5, 0.25]);
  assert.throws(() => readWav(wavOf({ format: 1, bits: 16, data, dataSize: 5000 })), /stops early: 6 of 5000 bytes/);
  assert.throws(() => readWav(Buffer.from('{"error":"nope"}')), /not a WAV/);
});

test('resample keeps length, pitch and level, and leaves no mirror image above the old limit', () => {
  for (const from of [24000, 22050]) {
    const y = resample(sine(0.5, 1000, 0.5, from), from, RATE);
    assert.equal(y.length, RATE / 2);
    const want = sine(0.5, 1000, 0.5);
    const mid = y.subarray(2000, -2000);
    assert.ok(mid.every((v, i) => Math.abs(v - want[i + 2000]) < 2e-3), `1 kHz tone from ${from}`);
  }
  // 9 kHz at 24k would alias to 15 kHz with naive interpolation; what is left must be that tone.
  const y = resample(sine(0.5, 9000, 0.5, 24000), 24000, RATE).subarray(2000, -2000);
  const want = sine(0.5, 9000).subarray(2000);
  assert.ok(rms(y.map((v, i) => v - want[i])) < 0.004);
  assert.ok(rms(resample(sine(0.3, 15000), RATE, 24000).subarray(500, -500)) < 0.005, 'content above the new limit is removed when going down');
});

test('trimSilence cuts both ends to the padding, reports what it cut, and leaves silence alone', () => {
  const x = new Float32Array(RATE * 2);
  x.set(sine(0.5, 300), RATE * 0.6);
  const { samples, leadMs, tailMs } = trimSilence(x, RATE);
  assert.ok(Math.abs(leadMs - 560) < 12, `lead ${leadMs}`);
  assert.ok(Math.abs(tailMs - 860) < 12, `tail ${tailMs}`);
  assert.ok(Math.abs(samples.length / RATE - 0.58) < 0.02);
  assert.equal(trimSilence(new Float32Array(500), RATE).samples.length, 500);
});

test('plainText drops voice tags and aside markers but keeps every spoken word', () => {
  assert.equal(plainText('Well <sigh>, it works. <short pause> |uh-huh| Mostly.'), 'Well, it works. uh-huh Mostly.');
  assert.equal(plainText('<long pause>Is a < b || c > d?'), 'Is a < b || c > d?');
  assert.equal(plainText('Edit the .env file ...'), 'Edit the .env file ...');
  assert.ok(estimateSeconds('One two. <long pause> Three.') > estimateSeconds('One two. Three.') + 0.9);
  assert.equal(estimateSeconds(''), 0);
});

// Speech stand-in: a tone burst per phrase at the given [start, end] seconds.
function bursts(total, spans) {
  const x = new Float32Array(Math.round(total * RATE));
  for (const [a, b] of spans) x.set(sine(b - a, 180, 0.4), Math.round(a * RATE));
  return x;
}
function wellFormed(words, text, duration) {
  assert.deepEqual(words.map((w) => w.word), plainText(text).split(' '));
  let last = 0;
  for (const { word, t0, t1 } of words) {
    assert.ok(t0 >= last && t1 >= t0 && t1 <= duration + 1e-6, `${word} ${t0}-${t1} after ${last}`);
    last = t1;
  }
}

test('alignWords pins phrases to the real pauses, even when speaking speed varies', () => {
  const text = 'Meet the blob. It has one job, and it is <short pause> already behind.';
  const x = bursts(6, [[0.1, 0.9], [1.6, 3.2], [3.45, 4.0], [4.6, 5.8]]);
  const words = alignWords(text, x, RATE);
  wellFormed(words, text, 6);
  const at = (q) => wordTime(words, q);
  assert.ok(Math.abs(at('Meet') - 0.1) < 0.05);
  assert.ok(Math.abs(at('It') - 1.6) < 0.05, `It ${at('It')}`);
  assert.ok(Math.abs(at('and') - 3.45) < 0.05, `and ${at('and')}`);
  assert.ok(Math.abs(at('already') - 4.6) < 0.05, `already ${at('already')}`);
});

test('alignWords is not fooled by a pause without punctuation or a comma without a pause', () => {
  const text = 'So, the server fell over again. Nobody noticed.';
  const x = bursts(5, [[0.05, 1.3], [1.42, 2.6], [3.3, 4.6]]);
  const words = alignWords(text, x, RATE);
  wellFormed(words, text, 5);
  assert.ok(Math.abs(wordTime(words, 'Nobody') - 3.3) < 0.05);
});

test('alignWords spreads words over silence, survives no words, and stays in order for long text', () => {
  const text = 'Nothing is said here, at all.';
  const words = alignWords(text, new Float32Array(RATE * 3), RATE);
  wellFormed(words, text, 3);
  assert.ok(words[0].t0 < 0.01 && words.at(-1).t1 > 2.95);
  assert.deepEqual(alignWords('<sigh>', new Float32Array(100), RATE), []);
  const long = Array.from({ length: 40 }, (_, i) => `Part ${i}, which goes on, and ends.`).join(' ');
  wellFormed(alignWords(long, bursts(60, Array.from({ length: 80 }, (_, i) => [i * 0.75, i * 0.75 + 0.6])), RATE), long, 60);
});

test('wordTime ignores case and punctuation, matches phrases, picks occurrences, and returns null when absent', () => {
  const words = 'The cache. The "cache" is mother-in-law — approved, PR #2'.split(' ').map((word, i) => ({ word, t0: i, t1: i + 1 }));
  assert.equal(wordTime(words, 'CACHE'), 1);
  assert.equal(wordTime(words, 'cache#2'), 3);
  assert.equal(wordTime(words, 'cache#3'), null);
  assert.equal(wordTime(words, 'the cache is'), 2);
  assert.equal(wordTime(words, 'mother in law approved'), 5);
  assert.equal(wordTime(words, 'PR #2'), 8);
  assert.equal(wordTime(words, 'database'), null);
  assert.equal(wordTime(words, ' — '), null);
});

test('every sound effect is finite, audible, under full scale, under 3 s, and repeatable', () => {
  const names = 'pop boing thud bonk whoosh whoosh-down slide-up squeak step tick ding buzzer poof splat crash snap click type stamp drumroll rimshot sad-trombone record-scratch cricket heartbeat zap bubble spring alarm tada gulp paper creak fizz glug piano-crash whoosh-light ticking bell clank vibrate'.split(' ');
  assert.deepEqual(Object.keys(SFX).sort(), names.sort());
  for (const name of names) {
    const x = sfx(name, 2);
    assert.ok(finite(x), `${name} finite`);
    assert.ok(peak(x) > 0.05 && peak(x) < 0.95, `${name} peak ${peak(x)}`);
    assert.ok(rms(x) > 0.004, `${name} rms ${rms(x)}`);
    assert.ok(x.length > 0.03 * RATE && x.length < 3 * RATE, `${name} length`);
    assert.ok(Math.abs(x[0]) < 0.02 && Math.abs(x.at(-1)) < 0.02, `${name} starts and ends without a click`);
  }
  assert.ok(peak(sfx('step')) * 5 < peak(sfx('crash')));
  assert.ok(rms(sfx('whoosh-light')) * 2 < rms(sfx('whoosh')));
  assert.equal(sfx('pop', 4), sfx('pop', 4), 'cached');
  assert.notDeepEqual(sfx('crash', 1).slice(0, 2000), sfx('crash', 2).slice(0, 2000));
  assert.throws(() => sfx('kaboom'), /Unknown sound effect "kaboom"\. Use pop \| boing/);
});

test('glides go the way their names say', () => {
  const crossings = (x) => { let n = 0; for (let i = 1; i < x.length; i++) if ((x[i] >= 0) !== (x[i - 1] >= 0)) n++; return n; };
  const ends = (name) => { const x = sfx(name), n = x.length >> 2; return [crossings(x.subarray(0, n)), crossings(x.subarray(-n))]; };
  for (const name of ['whoosh-down', 'zap', 'gulp']) { const [a, b] = ends(name); assert.ok(a > b * 1.5, `${name} falls: ${a} -> ${b}`); }
  const [a, b] = ends('slide-up');
  assert.ok(b > a * 1.5, `slide-up rises: ${a} -> ${b}`);
});

test('music renders every mood at one level, varies between bars, and fades at both ends', () => {
  for (const mood of MOODS.filter((m) => m !== 'none')) {
    const x = renderMusic({ mood, seconds: 12, seed: 5 });
    assert.equal(x.length, 12 * RATE);
    assert.ok(finite(x) && peak(x) <= 1, mood);
    const level = db(rms(slice(x, 1, 10)));
    assert.ok(level > -20 && level < -11, `${mood} level ${level}`);
    assert.ok(peak(slice(x, 11.98, 12)) < 0.02, `${mood} fades out`);
  }
  assert.deepEqual(renderMusic({ mood: 'sneaky', seconds: 3, seed: 5 }), renderMusic({ mood: 'sneaky', seconds: 3, seed: 5 }));
  assert.notDeepEqual(renderMusic({ mood: 'sneaky', seconds: 3, seed: 5 }), renderMusic({ mood: 'sneaky', seconds: 3, seed: 6 }));
  assert.equal(peak(renderMusic({ mood: 'none', seconds: 1 })), 0);
  assert.throws(() => renderMusic({ mood: 'polka', seconds: 1 }), /Unknown music mood "polka"\. Use sneaky \|/);
});

test('the default bed never goes empty and does not repeat itself within 80 seconds', () => {
  const x = renderMusic({ mood: 'sneaky', seconds: 84, seed: 3 });
  const beat = 60 / 92, phrase = beat * 16;
  // Loudness of every beat, as a fingerprint of each four-bar phrase.
  const prints = Array.from({ length: Math.floor(84 / phrase) }, (_, p) => Array.from({ length: 16 }, (_, b) => rms(slice(x, p * phrase + b * beat, p * phrase + (b + 0.9) * beat))));
  const beats = prints.flat().slice(2, -4), loud = Math.max(...beats); // without the fades at both ends
  assert.ok(Math.min(...beats) > loud / 20, `the emptiest beat is ${db(Math.min(...beats) / loud)} dB from the loudest`);
  // how alike the ups and downs are: the steady part underneath is the same in every phrase
  const same = (p, q) => { const [a, b] = [p, q].map((v) => { const mean = v.reduce((s, x) => s + x, 0) / v.length; return v.map((x) => x - mean); }); return a.reduce((s, v, i) => s + v * b[i], 0) / Math.hypot(...a) / Math.hypot(...b); };
  // The introduction fades in, so compare from the second phrase on.
  for (let p = 2; p < prints.length - 1; p++) assert.ok(same(prints[p], prints[p - 1]) < 0.97, `phrase ${p} repeats the one before it`);
});

test('removeBreaths silences a gasp and leaves speech, quiet consonants and a requested sigh alone', () => {
  const speech = (s, hz = 140) => Float32Array.from({ length: s * RATE }, (_, i) => 0.4 * (Math.sin((2 * Math.PI * hz * i) / RATE) + 0.5 * Math.sin((4 * Math.PI * hz * i) / RATE)));
  let seed = 7; const hiss = (s, db) => Float32Array.from({ length: s * RATE }, () => { seed = (seed * 16807) % 2147483647; return 0.45 * 10 ** (db / 20) * (seed / 1073741824 - 1) * 1.7; });
  const join = (...parts) => { const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };
  const level = (x, a, b) => rms(x.subarray(a * RATE, b * RATE));
  const creak = (s, db) => { let v = 0; const x = hiss(s, db + 14); return x.map((q) => (v += 0.08 * (q - v))); }; // a quiet, tired, pitchless word: mostly low
  const x = join(speech(1), hiss(0.8, -24), speech(1), hiss(0.3, -10), speech(1), creak(0.5, -24), new Float32Array(0.3 * RATE), hiss(0.5, -24), speech(0.5));
  const y = removeBreaths('One. Two shh three.', x, RATE); // gasps at 1.0 and 4.9, an "sh" at 2.8, a creak at 4.1
  assert.equal(y.length, x.length, 'nothing moves in time');
  for (const [a, b] of [[1.25, 1.65], [4.95, 5.2]]) assert.ok(level(y, a, b) < 1e-4, `the gasp at ${a} is gone: ${level(y, a, b)}`);
  for (const [a, b, what] of [[0.1, 0.9, 'speech'], [2.85, 3.05, 'the "sh"'], [1.0, 1.13, 'the last sound of a word'], [1.75, 1.8, 'the first sound of a word'], [4.15, 4.55, 'the creak']]) assert.ok(level(x, a, b) > 0.005 && level(y, a, b) > 0.99 * level(x, a, b), `${what} is untouched: ${level(x, a, b)} -> ${level(y, a, b)}`);
  assert.equal(removeBreaths('One. <sigh> Two.', x, RATE), x);
});

test('tightenPauses shortens ordinary silences and leaves room for the ones the script asked for', () => {
  const text = 'It works. Nobody knows why. <long pause> Ship it.';
  const x = bursts(7.5, [[0, 0.8], [1.9, 3.1], [5.2, 6.0]]);
  const y = tightenPauses(text, x, RATE);
  const gaps = [];
  for (let i = 0, quiet = 0; i < y.length; i += 480) { if (peak(y.subarray(i, i + 480)) > 0.01) { if (quiet > 5) gaps.push(quiet / 100); quiet = 0; } else quiet++; }
  assert.equal(gaps.length, 2);
  assert.ok(Math.abs(gaps[0] - 0.45) < 0.04, `between sentences ${gaps[0]}`);
  assert.ok(Math.abs(gaps[1] - 1.45) < 0.04, `asked for ${gaps[1]}`);
  const tight = bursts(3, [[0, 0.8], [1.1, 2.9]]);
  assert.equal(tightenPauses('One. Two.', tight, RATE), tight);
});

test('mixdown ducks music and effects under speech, cuts it dead in a stop, and lets it return', () => {
  const narration = [{ t: 3, samples: bursts(2, [[0, 2]]), sampleRate: RATE }];
  const base = { seconds: 11, narration };
  const speech = mixdown(base).samples;
  const only = (extra) => mixdown({ ...base, ...extra }).samples.map((v, i) => v - speech[i]);
  // Loop-free reference: the same bed with nobody talking shows how much was taken away.
  const music = { mood: 'muzak', seed: 2 };
  const free = mixdown({ seconds: 11, music }).samples;
  const bed = only({ music, stops: [{ t0: 7, t1: 8 }] });
  const change = (a, b) => db(rms(slice(bed, a, b)) / rms(slice(free, a, b)));
  assert.ok(Math.abs(change(1, 2.8)) < 0.5, `before speech ${change(1, 2.8)}`);
  assert.ok(change(3.1, 4.9) < -6.5 && change(3.1, 4.9) > -9.5, `under speech ${change(3.1, 4.9)}`);
  assert.ok(change(3, 3.05) < -5, 'already down when the first word lands');
  assert.ok(Math.abs(change(5.6, 6.9)) < 0.5, 'back after the release');
  assert.ok(peak(slice(bed, 7.001, 7.999)) < 1e-6, 'stop is silent');
  assert.ok(Math.abs(change(8.2, 9)) < 0.5, 'music returns after the stop');
  const quiet = only({ sfx: [{ t: 3.5, name: 'ding' }] }), loud = only({ sfx: [{ t: 6, name: 'ding' }] });
  assert.ok(db(peak(slice(quiet, 3.4, 4.8)) / peak(slice(loud, 5.9, 7.3))) < -2);
});

test('under a voice every tune is quiet but really there', () => {
  const narration = [{ t: 0, samples: bursts(30, [[0, 30]]), sampleRate: RATE }], speech = mixdown({ seconds: 30, narration }).samples;
  for (const mood of MOODS.filter((m) => m !== 'none')) {
    const bed = mixdown({ seconds: 30, narration, music: { mood, seed: 1 } }).samples.map((v, i) => v - speech[i]);
    // counting only what a laptop or a phone can play: a bed that is all bass is no bed there
    const small = (x) => filter(filter(x, 'high', 300), 'high', 300), below = db(rms(slice(small(bed), 1, 28)) / rms(slice(speech, 1, 28)));
    assert.ok(below > -27 && below < -20, `${mood} is ${below.toFixed(1)} dB from the voice on a small speaker`);
    // a tune that is mostly rests sounds as if there was none: every two seconds need something in them
    for (let t = 1; t < 27; t += 2) assert.ok(db(rms(slice(bed, t, t + 2)) / rms(slice(speech, 1, 28))) > -28, `${mood} falls silent at ${t} s`);
  }
});

test('a scene can bring its own tune, and it starts on that moment', () => {
  const from = mixdown({ seconds: 12, music: { mood: 'sneaky', changes: [{ t: 6, mood: 'bright' }] } }).samples;
  const first = mixdown({ seconds: 6, music: { mood: 'sneaky' } }).samples, second = mixdown({ seconds: 6, music: { mood: 'bright' } }).samples;
  assert.deepEqual(slice(from, 0, 4), slice(first, 0, 4)); assert.deepEqual(slice(from, 7, 10), slice(second, 1, 4));
  assert.ok(peak(slice(from, 6, 6.15)) > 0.3 * peak(slice(from, 6, 8)), 'its first beat is not faded away');
  const off = mixdown({ seconds: 12, music: { mood: 'sneaky', changes: [{ t: 6, mood: 'none' }] } }).samples;
  assert.equal(peak(slice(off, 6.01, 12)), 0);
});

test('with nobody talking the music is louder, because it is the show', () => {
  const quiet = mixdown({ seconds: 6, music: { mood: 'sneaky' } }), alone = mixdown({ seconds: 6, music: { mood: 'sneaky', alone: true } });
  assert.ok(Math.abs(alone.rmsDb - quiet.rmsDb - 6) < 0.5, `${quiet.rmsDb} -> ${alone.rmsDb}`);
  assert.ok(alone.peakDb <= -1.4);
});

test('music stays down through a short breath between lines and comes back in a real gap', () => {
  const line = (t) => ({ t, samples: bursts(1, [[0, 1]]), sampleRate: RATE });
  const narration = [line(1), line(2.7), line(6.5)];
  const music = { mood: 'muzak', seed: 2 };
  const free = mixdown({ seconds: 9, music }).samples, speech = mixdown({ seconds: 9, narration }).samples;
  const bed = mixdown({ seconds: 9, narration, music }).samples.map((v, i) => v - speech[i]);
  const change = (a, b) => db(rms(slice(bed, a, b)) / rms(slice(free, a, b)));
  assert.ok(change(2.2, 2.5) < -6.5, `0.7 s breath ${change(2.2, 2.5)}`);
  assert.ok(Math.abs(change(4.4, 6.2)) < 0.5, `2.8 s gap ${change(4.4, 6.2)}`);
});

test('mixdown brings quiet and loud clips to one loudness and never exceeds -1 dBFS', () => {
  const clip = (amp, rate) => ({ samples: sine(1.5, 200, amp, rate), sampleRate: rate });
  const { samples, peakDb, rmsDb } = mixdown({ seconds: 6, narration: [{ t: 0.5, ...clip(0.02, 24000) }, { t: 3, ...clip(0.9, 22050) }], sfx: [0.6, 0.6, 0.6, 3.2].map((t) => ({ t, name: 'crash', gain: 2 })), music: { mood: 'hype', gain: 3 } });
  assert.ok(finite(samples));
  assert.ok(peakDb <= -1 && peak(samples) <= 0.8913, `peak ${peakDb}`);
  assert.ok(rmsDb > -30 && rmsDb < 0);
  const plain = mixdown({ seconds: 6, narration: [{ t: 0.5, ...clip(0.02, 24000) }, { t: 3, ...clip(0.9, 22050) }] }).samples;
  assert.ok(Math.abs(db(rms(slice(plain, 0.7, 1.8)) / rms(slice(plain, 3.2, 4.3)))) < 0.3);
});

test('limit leaves quiet audio untouched and holds loud audio at the ceiling without squaring it off', () => {
  const soft = sine(0.2, 300, 0.4);
  assert.deepEqual(limit(Float32Array.from(soft), 0.8), soft);
  const hot = limit(sine(0.5, 300, 2), 0.8);
  assert.ok(peak(hot) <= 0.8 + 1e-6);
  const flat = hot.filter((v) => Math.abs(v) > 0.7999).length / hot.length;
  assert.ok(flat < 0.12, `share of samples on the ceiling ${flat}`);
});

test('a silent narration still gives a timeline: silence survives trimming, aligns, and mixes to finite numbers', () => {
  const text = 'Captions only, today.';
  const quiet = new Float32Array(Math.round(estimateSeconds(text) * 24000));
  const { samples } = trimSilence(quiet, 24000);
  assert.equal(samples.length, quiet.length);
  wellFormed(alignWords(text, samples, 24000), text, samples.length / 24000);
  const mix = mixdown({ seconds: 2, narration: [{ t: 0.2, samples, sampleRate: 24000 }], sfx: [{ t: 1.9, name: 'crash' }, { t: 5, name: 'pop' }], music: { mood: 'none' } });
  assert.ok(finite(mix.samples) && Number.isFinite(mix.peakDb) && Number.isFinite(mix.rmsDb));
  assert.equal(mix.samples.length, 2 * RATE);
});

test('tones name a real voice and a real mood, and lookups fail with the list of valid names', () => {
  assert.equal(VOICES.length, 30);
  assert.deepEqual(Object.keys(TONES), ['sarcastic', 'documentary', 'noir', 'hype', 'corporate', 'bedtime', 'plain']);
  for (const [id, tone] of Object.entries(TONES)) {
    assert.equal(tone.id, id);
    assert.ok(VOICES.some((v) => v.name === tone.voice), tone.voice);
    assert.ok(MOODS.includes(tone.music), tone.music);
    assert.ok(tone.label && tone.blurb && tone.style.length <= 100);
  }
  assert.equal(resolveTone().id, 'sarcastic');
  assert.equal(resolveTone('Noir').id, 'noir');
  assert.throws(() => resolveTone('grumpy'), /Unknown tone "grumpy"\. Use sarcastic \| documentary/);
  assert.equal(resolveVoice('', 'noir'), TONES.noir.voice);
  assert.equal(resolveVoice('puck', 'noir'), 'Puck');
  assert.throws(() => resolveVoice('Bob', 'noir'), /Unknown voice "Bob"\. Use Zephyr \(Bright\)/);
  assert.equal(resolveVoice('Microsoft David Desktop', 'noir', { backend: 'system' }), 'Microsoft David Desktop');
});

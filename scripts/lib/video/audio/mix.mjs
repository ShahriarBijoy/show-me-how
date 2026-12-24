import { activeRms, add, buffer, db, filter, fromDb, peakOf, rmsOf } from './dsp.mjs';
import { renderMusic, MUSIC_RMS_DB } from './music.mjs';
import { sfx } from './sfx.mjs';
import { RATE, resample } from './wav.mjs';

// Levels are fixed relative to the voice instead of normalising the finished mix: a scene with no
// narration would otherwise have its music turned up to the loudness of speech. The voice level is
// what makes a typical narrated video measure about -16 LUFS, the usual target for online video.
export const LEVELS = {
  speechRmsDb: -14,
  musicRmsDb: -25,
  musicAloneDb: -19, // nobody talks in the whole film: the music is the show
  musicDuckDb: -8, // about 18 dB under the voice: people talk most of the time, so lower than this is no music at all
  sfxDuckDb: -3.5,
  ceilingDb: -1.5,
};

// Loudness as an ear hears it: like the K-weighting inside LUFS, low rumble counts for less and
// consonants for more. With plain RMS a deep voice comes out quieter than a high one.
function loudness(x) {
  const heard = filter(x, 'high', 60), edge = filter(heard, 'high', 1600);
  for (let i = 0; i < heard.length; i++) heard[i] += edge[i] * 0.58;
  return activeRms(heard, RATE);
}

// Evens out a voice by pulling its loudest syllables down 3:1. Speech peaks sit 15-20 dB above its
// average, and without this the final limiter would do all that work, audibly, on every word.
function compress(x, threshold) {
  const up = 1 - Math.exp(-1 / (0.004 * RATE)), down = 1 - Math.exp(-1 / (0.07 * RATE));
  for (let i = 0, env = 0; i < x.length; i++) {
    const v = Math.abs(x[i]);
    env += (v - env) * (v > env ? up : down);
    if (env > threshold) x[i] *= (env / threshold) ** (-2 / 3);
  }
  return x;
}

// One narration line, ready to sum: same rate, same loudness, whichever voice or call made it.
// null when it is silent, as it is when there is no TTS and only captions speak.
function voiceClip(samples, sampleRate) {
  const clip = filter(resample(samples, sampleRate, RATE), 'high', 70);
  const loud = activeRms(clip, RATE);
  if (loud < 1e-5) return null;
  const level = fromDb(LEVELS.speechRmsDb);
  compress(clip, loud * 1.1);
  const scale = level / loudness(clip);
  for (let i = 0; i < clip.length; i++) clip[i] *= scale;
  return clip;
}

const CONTROL = 240; // samples per step of a gain curve: 5 ms
const ATTACK_S = 0.12, RELEASE_S = 0.45, BRIDGE_S = 1;

// How much someone is talking, 0 to 1, one value per 5 ms. The attack starts early enough to be
// finished when the first word lands. A live compressor cannot do that; we know the timeline.
export function talking(voice) {
  const steps = Math.ceil(voice.length / CONTROL);
  const on = new Uint8Array(steps);
  const limit = fromDb(LEVELS.speechRmsDb - 22) ** 2;
  for (let s = 0; s < steps; s++) {
    let power = 0;
    const at = s * CONTROL, end = Math.min(voice.length, at + CONTROL);
    for (let i = at; i < end; i++) power += voice[i] * voice[i];
    on[s] = power / (end - at) > limit ? 1 : 0;
  }
  // Music that jumps up in every breath between two sentences is more distracting than music that
  // stays level, so it only comes back when there is a real gap to fill.
  for (let s = 0, last = -1; s < steps; s++) {
    if (!on[s]) continue;
    if (last >= 0 && (s - last) * CONTROL < BRIDGE_S * RATE) on.fill(1, last, s);
    last = s;
  }
  const attack = Math.round(ATTACK_S * RATE / CONTROL), release = Math.round(RELEASE_S * RATE / CONTROL);
  const level = new Float32Array(steps);
  // Two passes: forwards for the fall after speech, backwards for the rise before it.
  for (let s = 0, v = 0; s < steps; s++) level[s] = v = on[s] ? 1 : Math.max(0, v - 1 / release);
  for (let s = steps - 1, v = 0; s >= 0; s--) { v = on[s] ? 1 : Math.max(0, v - 1 / attack); level[s] = Math.max(level[s], v); }
  return level;
}

function applyDuck(track, level, duckDb) {
  for (let i = 0; i < track.length; i++) {
    const x = i / CONTROL, s = Math.floor(x);
    const here = level[s] + ((level[s + 1] ?? level[s]) - level[s]) * (x - s);
    if (here > 0) track[i] *= fromDb(duckDb * here);
  }
}

// The cut is almost instant because the sudden silence is the joke; 6 ms only avoids a click. The
// return is a little softer.
function applyStops(track, stops) {
  const out = Math.round(0.006 * RATE), back = Math.round(0.08 * RATE);
  for (const { t0, t1 } of stops) {
    const a = Math.max(0, Math.round(t0 * RATE)), b = Math.min(track.length, Math.round(t1 * RATE));
    if (!(b > a)) continue;
    track.fill(0, a, b);
    for (let i = 1; i <= out && a - i >= 0; i++) track[a - i] *= i / out;
    for (let i = 0; i < back && b + i < track.length; i++) track[b + i] *= i / back;
  }
}

// Look-ahead limiter: the gain is already down when a peak arrives, so nothing is clipped and
// nothing below the ceiling is touched.
export function limit(x, ceiling) {
  const ahead = Math.round(0.004 * RATE), release = 1 - Math.exp(-1 / (0.09 * RATE));
  const need = new Float32Array(x.length).fill(1);
  let any = false;
  for (let i = 0; i < x.length; i++) { const v = Math.abs(x[i]); if (v > ceiling) { need[i] = ceiling / v; any = true; } }
  if (!any) return x;
  // Smallest gain wanted within the look-ahead window, kept in a queue so this stays linear.
  const queue = new Int32Array(x.length);
  const floor = new Float32Array(x.length);
  for (let i = x.length - 1, head = 0, tail = 0; i >= 0; i--) {
    while (tail > head && need[queue[tail - 1]] >= need[i]) tail--;
    queue[tail++] = i;
    while (queue[head] > i + ahead) head++;
    floor[i] = need[queue[head]];
  }
  // Averaging over the same window turns each step down into a ramp that ends exactly on the peak.
  let gain = 1, sum = ahead + 1;
  const ramp = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) { gain = Math.min(floor[i], gain + (1 - gain) * release); ramp[i] = gain; }
  for (let i = 0; i < x.length; i++) {
    sum += ramp[i] - (i > ahead ? ramp[i - ahead - 1] : 1);
    x[i] = Math.max(-ceiling, Math.min(ceiling, x[i] * Math.min(1, sum / (ahead + 1))));
  }
  return x;
}

export function mixdown({ seconds, narration = [], sfx: effects = [], music = { mood: 'none' }, stops = [] }) {
  const voice = buffer(seconds);
  for (const { t, samples, sampleRate } of narration) {
    const clip = voiceClip(samples, sampleRate);
    if (clip) add(voice, clip, t);
  }
  const level = talking(voice);

  const fx = buffer(seconds);
  // A repeated effect gets a different take each time, or six footsteps sound like a machine.
  const takes = new Map();
  for (const { t, name, gain = 1 } of effects) {
    const take = takes.get(name) ?? 0;
    takes.set(name, take + 1);
    add(fx, sfx(name, 1 + take % 4), t, gain);
  }
  applyDuck(fx, level, LEVELS.sfxDuckDb);

  const { mood = 'none', gain = 1, seed = 1, alone = false, changes = [] } = music ?? {};
  // A scene can bring its own tune. Each one is written for the time it has, so it ends by itself.
  const bed = buffer(seconds), tunes = [{ t: 0, mood }, ...changes.filter((c) => c.t < seconds)];
  tunes.forEach((tune, i) => add(bed, renderMusic({ mood: tune.mood, seconds: (tunes[i + 1]?.t ?? seconds) - tune.t, seed, ...(tune.t ? { fadeIn: 0.01 } : {}) }), tune.t));
  applyDuck(bed, level, LEVELS.musicDuckDb);
  applyStops(bed, stops);

  const samples = voice;
  add(samples, fx);
  add(samples, bed, 0, gain * fromDb((alone ? LEVELS.musicAloneDb : LEVELS.musicRmsDb) - MUSIC_RMS_DB));
  limit(samples, fromDb(LEVELS.ceilingDb));
  return { samples, peakDb: db(peakOf(samples)), rmsDb: db(rmsOf(samples)) };
}

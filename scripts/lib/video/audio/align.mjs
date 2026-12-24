import { tokenize } from './text.mjs';

// The TTS APIs return no word timings, so they are inferred: a narrator pauses where the
// punctuation is, and those pauses are visible in the loudness of the clip. Pinning phrase
// boundaries to real silences keeps the error to a fraction of a phrase instead of letting it
// grow over the whole line.

const HOP = 0.01;

// Runs of speech as [start, end] seconds. The threshold follows the clip's own loudness, because
// voices differ by 20 dB. Gaps under `minGap` are ignored: they are the closed-lips part of a "p"
// or "t", not a pause between words.
export function speechRegions(samples, sampleRate, { minGap = 0.09, dropDb = 32 } = {}) {
  const hop = Math.max(1, Math.round(sampleRate * HOP));
  const power = [];
  for (let at = 0; at < samples.length; at += hop) {
    const end = Math.min(samples.length, at + hop);
    let sum = 0;
    for (let i = at; i < end; i++) sum += samples[i] * samples[i];
    power.push(sum / (end - at));
  }
  const loud = [...power].sort((a, b) => a - b)[Math.floor(power.length * 0.9)] ?? 0;
  const limit = Math.max(1e-6, loud * 10 ** (-dropDb / 10));
  const regions = [];
  power.forEach((p, i) => {
    if (p < limit) return;
    const t0 = i * hop / sampleRate, t1 = Math.min(samples.length, (i + 1) * hop) / sampleRate;
    const prev = regions.at(-1);
    if (prev && t0 - prev[1] < minGap) prev[1] = t1;
    else regions.push([t0, t1]);
  });
  return regions;
}

// The words English swallows. Giving them a full syllable makes every later word come out late.
const LIGHT = new Set('a an the of to in it is and or for at as be we he on by so if'.split(' '));

// Rough speaking time of a word. Digits and initialisms are read out one by one. The constants
// were fitted against the real word times that Windows' SAPI reports for its own voices: starts
// land about 50 ms off on average, against 480 ms for an even spread.
export function weigh(word) {
  const core = word.replace(/[^\p{L}\p{N}]/gu, '');
  if (!core) return 0.05;
  const digits = (core.match(/\p{N}/gu) ?? []).length;
  const letters = core.replace(/\p{N}/gu, '');
  if (LIGHT.has(core.toLowerCase())) return 0.8;
  if (/^\p{Lu}{2,5}$/u.test(letters) && (letters.length <= 3 || !/[AEIOUY]/.test(letters))) return letters.length + digits * 1.3;
  const vowels = (letters.toLowerCase().replace(/(?<=[^aeiou])e$/, '').match(/[aeiouy]+|[à-öø-ÿ]+/g) ?? []).length;
  return vowels * 0.6 + letters.length * 0.2 + digits * 1.3;
}

// Chooses which silence belongs to which punctuation mark, keeping both in order. A long silence
// under a full stop scores well; a phrase that would have to be spoken at an odd speed to make
// the match fit costs more the odder it is. Marks and silences may both stay unmatched, since
// narrators skip commas and pause for effect. Returns [boundary, gap] pairs.
function matchPauses(boundaries, gaps, totalWeight, totalSpeech) {
  const rate = totalSpeech / totalWeight;
  const odd = (speech, weight) => ((speech - weight * rate) / (0.18 + 0.3 * weight * rate)) ** 2;
  const nodes = [];
  for (const [b, { weight, strength }] of boundaries.entries()) {
    for (const [g, { speech, length }] of gaps.entries()) {
      const node = { b, g, prev: null, score: -odd(speech, weight) };
      for (const p of nodes) {
        if (p.b >= b || p.g >= g) continue;
        const score = p.score - odd(speech - gaps[p.g].speech, weight - boundaries[p.b].weight);
        if (score > node.score) { node.score = score; node.prev = p; }
      }
      node.score += strength * (0.3 + Math.min(length, 0.8));
      nodes.push(node);
    }
  }
  let best = null, bestScore = 0;
  for (const n of nodes) {
    const score = n.score - odd(totalSpeech - gaps[n.g].speech, totalWeight - boundaries[n.b].weight);
    if (score > bestScore) { best = n; bestScore = score; }
  }
  const pairs = [];
  for (let n = best; n; n = n.prev) pairs.unshift([n.b, n.g]);
  return pairs;
}

export function alignWords(text, samples, sampleRate) {
  const { lead, tokens } = tokenize(text);
  if (!tokens.length) return [];
  const duration = samples.length / sampleRate;
  const found = speechRegions(samples, sampleRate);
  const regions = found.length ? found : [[0, duration]];

  // "Speech time" is clip time with the silences taken out. Words are laid out in it, then
  // converted back, so no word is ever stretched across a pause it does not belong to.
  let speech = 0;
  const gaps = [];
  const spans = regions.map(([t0, t1], i) => {
    if (i) gaps.push({ speech, length: t0 - regions[i - 1][1] });
    const span = { t0, from: speech, to: speech + t1 - t0 };
    speech = span.to;
    return span;
  });
  const clock = (at, side) => {
    const span = side === 'start' ? spans.find((s) => at < s.to - 1e-9) ?? spans.at(-1) : spans.find((s) => at <= s.to + 1e-9) ?? spans.at(-1);
    return Math.min(duration, Math.max(0, span.t0 + at - span.from));
  };

  // Only the longest silences are worth considering; this also bounds the matching on long text.
  const longest = [...gaps].sort((a, b) => b.length - a.length).slice(0, tokens.filter((t) => t.strength).length * 2 + 4);
  const candidates = gaps.filter((g) => longest.includes(g));

  // Google's voices perform a <sigh> and the OS voices skip it; this is a middle guess.
  const SIGH = 1;
  let total = lead.vocal * SIGH;
  const laid = tokens.map((t) => {
    const from = total;
    // Narrators slow down into a pause, so the last word before one is given extra room.
    const to = from + weigh(t.word) * (t.strength ? 1.5 : 1);
    total = to + t.vocal * SIGH;
    return { from, to, after: total, strength: t.strength };
  });
  const boundaries = laid.slice(0, -1).filter((w) => w.strength).map((w) => ({ weight: w.after, strength: w.strength }));
  const pairs = matchPauses(boundaries, candidates, total, speech);
  const anchors = [{ weight: 0, speech: 0 }, ...pairs.map(([b, g]) => ({ weight: boundaries[b].weight, speech: candidates[g].speech })), { weight: total, speech }];

  const speechAt = (weight) => {
    const i = Math.max(1, anchors.findIndex((a) => weight <= a.weight + 1e-9));
    const a = anchors[i - 1], b = anchors[i];
    return a.speech + (b.speech - a.speech) * Math.min(1, Math.max(0, (weight - a.weight) / (b.weight - a.weight || 1)));
  };
  let floor = 0;
  return tokens.map(({ word }, i) => {
    const t0 = Math.max(floor, clock(speechAt(laid[i].from), 'start'));
    const t1 = Math.max(t0, clock(speechAt(laid[i].to), 'end'));
    floor = t1;
    return { word, t0, t1 };
  });
}

// Google's voices gasp between sentences, sometimes for a second, as loud as a whisper. Under a dry
// narrator that sounds broken, and the word clock mistakes it for speech. A breath is quiet (18 dB or
// more below the voice), has no pitch, lasts, and is all air: at most 11% of its energy lies below
// 500 Hz. That last test is what protects words. A sentence that ends in a tired creak ("time",
// "nearby") is just as quiet and unpitched, but keeps 22% or more down there (20 stretches measured,
// 2026-12). The last sound of a word can be pure air as well ("observe", "walks"), so whatever
// follows straight on from speech is left alone for a moment first, and likewise the sound before a
// word ("he", "four"). A line that asks for a breath or a sigh keeps it.
export function removeBreaths(text, samples, sampleRate) {
  if (/<(breath|sigh|laugh|gasp|throat|cough|yawn|sniff)[^>]*>/i.test(text)) return samples;
  const hop = Math.round(sampleRate * HOP), win = Math.round(sampleRate * 0.03), frames = [];
  const k = 1 - Math.exp((-2 * Math.PI * 500) / sampleRate), low = new Float32Array(samples.length);
  for (let i = 0, a = 0, b = 0; i < samples.length; i++) { a += k * (samples[i] - a); b += k * (a - b); low[i] = b; }
  for (let i = 0; i + win <= samples.length; i += hop) {
    let all = 0, deep = 0; for (let n = i; n < i + win; n++) { all += samples[n] ** 2; deep += low[n] ** 2; }
    frames.push({ i, db: 10 * Math.log10(all / win + 1e-12), airy: deep < 0.16 * all });
  }
  const loud = frames.map((f) => f.db).sort((a, b) => a - b)[Math.floor(frames.length * 0.9)] ?? 0;
  const pitched = (i) => { // does the wave repeat itself at any pitch a voice can have?
    for (let lag = Math.round(sampleRate / 350); lag <= sampleRate / 70; lag += 2) {
      let c = 0, a = 0; for (let n = 0; n < win * 1.6 && i + n + lag < samples.length; n += 2) { const p = samples[i + n], q = samples[i + n + lag]; c += p * q; a += (p * p + q * q) / 2; }
      if (c > 0.55 * a && a > 0) return true;
    }
    return false;
  };
  const out = Float32Array.from(samples), fade = Math.round(sampleRate * 0.04), spoken = (f) => f && f.db > loud - 38;
  for (let n = 0; n < frames.length;) {
    let m = n, sum = 0; while (m < frames.length && frames[m].airy && frames[m].db > loud - 45 && frames[m].db < loud - 14 && !pitched(frames[m].i)) sum += frames[m++].db;
    if (m - n >= 18 && sum / (m - n) < loud - 18) {
      const from = frames[n].i + (spoken(frames[n - 1]) ? Math.round(sampleRate * 0.15) : 0), to = Math.min(samples.length, frames[m - 1].i + win) - (spoken(frames[m]) ? Math.round(sampleRate * 0.06) : 0);
      for (let i = from; i < to; i++) out[i] *= Math.max(0, 1 - (i - from) / fade, 1 - (to - i) / fade);
    }
    n = Math.max(m, n + 1);
  }
  return out;
}

// Shortens the silences inside a clip to `max` seconds. A pause the script asked for with a tag is
// allowed that much on top, so it still stands out from the ordinary ones.
export function tightenPauses(text, samples, sampleRate, max = 0.45) {
  const { tokens } = tokenize(text);
  const words = alignWords(text, samples, sampleRate);
  const regions = speechRegions(samples, sampleRate);
  const keep = [];
  let from = 0;
  for (let i = 1; i < regions.length; i++) {
    const a = regions[i - 1][1], b = regions[i][0];
    const before = words.findIndex((w, k) => k + 1 < words.length && w.t1 <= a + 0.02 && words[k + 1].t0 >= b - 0.02);
    const allowed = max + (tokens[before]?.asked ?? 0);
    if (b - a <= allowed) continue;
    // The middle goes: the ends hold the tail of one sound and the breath before the next.
    keep.push(samples.subarray(from, Math.round((a + allowed / 2) * sampleRate)));
    from = Math.round((b - allowed / 2) * sampleRate);
  }
  if (!keep.length) return samples;
  keep.push(samples.subarray(from));
  const out = new Float32Array(keep.reduce((n, part) => n + part.length, 0));
  let at = 0;
  for (const part of keep) { out.set(part, at); at += part.length; }
  return out;
}

const bare = (s) => s.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]/gu, '');

// Start time of a word or phrase, for "do this when the narrator says X". `cache#2` is the second
// time it is said. The query is compared with the words run together, so "mother in law" finds
// "mother-in-law" and nobody has to guess how the line was hyphenated.
export function wordTime(words, query) {
  const [, phrase, nth] = /^(.*\S)#(\d+)$/s.exec(String(query).trim()) ?? [null, String(query), 1];
  const wanted = bare(phrase);
  if (!wanted) return null;
  let left = Math.max(1, Number(nth));
  for (let i = 0; i < words.length; i++) {
    if (!bare(words[i].word)) continue;
    let run = '';
    for (let j = i; j < words.length && run.length < wanted.length; j++) run += bare(words[j].word);
    if (run === wanted && --left === 0) return words[i].t0;
  }
  return null;
}

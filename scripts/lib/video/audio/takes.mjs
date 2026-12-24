import { rmSync } from 'node:fs';
import { removeBreaths, speechRegions, tightenPauses, weigh } from './align.mjs';
import { hasWords, tokenize, wordCount } from './text.mjs';
import { speak } from './tts.mjs';
import { readWav, trimSilence, writeWav } from './wav.mjs';

// Google's free tier allows ten speech requests a day, so a request per line would not get through
// one cartoon. The script is read in one go instead, with a long pause between lines, and cut
// apart here. It also sounds better: the narrator knows what they just said.

export const TAKE_WORDS = 170; // a default video fits in one take; much longer and the delivery drifts
// Asked for once, the pause is often no longer than the one after a sentence. Asked for twice, most
// voices leave two to three seconds.
const PAUSE = '\n\n<long pause>\n\n<long pause>\n\n';

export function planTakes(lines, limit = TAKE_WORDS) {
  const takes = []; let n = Infinity;
  for (const l of lines) { const w = wordCount(l.text); if (n + w > limit) { takes.push([]); n = 0; } takes.at(-1).push(l); n += w; }
  return takes;
}

// Which silences are the ones between lines? Length alone cannot tell: a slow narrator waits longer
// after "Same chair." than before the next line. So every way to deal the stretches of speech out to
// the phrases of the script is weighed: does each phrase take about as long as its words need, and is
// each silence as long as this narrator's silences of that kind (comma, sentence, line)? How long
// those are is learned from the take itself. The answer is a chance per cut, not a yes or no.
// Tried on 26 takes in 9 voices (364 lines, 2026-12): no line it kept was cut in the wrong place, and
// it asked for one line in four again, most of them in the slowest voices.
const SURE = 0.97;
const CAUTION = 2.5; // the evidence is less independent than the sums below assume, so it counts for less
const NONE = { comma: 0.35, sentence: 0.05 }; // how often a narrator leaves no pause there
const MISTAKE = 2.5; // what it costs to believe that a line was not said, or was run into the next one
const EXTRA = { rare: 7, known: 5 }; // the same for speech between two lines that is not in the script; the lite model is known for it
const ANY = { speech: [Math.log(1.5), 0.8], pause: [Math.log(0.9), 0.7] }; // how long that takes, and the pauses around it
const HOPELESS = 12; // a step this unlikely is not worth following
const MOST = 16; // phrases said in one go, or silences in one phrase, at most
const STRAY = { often: 0.06, mean: Math.log(0.24), sd: 0.35 }; // a short silence in the middle of a phrase

function phrasesOf(texts) {
  return texts.flatMap((text, line) => {
    const out = []; let weight = 0;
    const { tokens } = tokenize(text.replace(/[\u3001\u3002\uFF01\uFF0C\uFF1A\uFF1B\uFF1F]/g, '$& ')); // Chinese and Japanese marks have no space after them
    tokens.forEach(({ word, strength }, i) => {
      weight += weigh(word);
      const after = i === tokens.length - 1 ? 'line' : strength >= 3 || /[\u3002\uFF01\uFF1F]$/.test(word) ? 'sentence' : strength || /[\u3001\uFF0C\uFF1A\uFF1B]$/.test(word) ? 'comma' : '';
      if (after) { out.push({ line, after, weight: weight + 0.25 }); weight = 0; }
    });
    return out;
  });
}

// Costs are minus the log of a chance: they add up, and the lowest is the likeliest.
const bell = (x, [mean, sd]) => (((x - mean) / sd) ** 2 / 2 + Math.log(sd) + 0.919) / CAUTION;
const either = (a, b) => (a > b ? either(b, a) : b === Infinity ? a : a - Math.log1p(Math.exp(a - b)));

// All the ways at once: `chance(n, j)` that the first n phrases are said in the first j stretches.
function deal(phrases, spoken, gaps, habits, extra) {
  const N = phrases.length, M = gaps.length + 1, grid = () => Array.from({ length: N + 1 }, () => new Float64Array(M + 1).fill(Infinity));
  const said = [0]; for (const p of phrases) said.push(said.at(-1) + p.weight);
  const pace = spoken[M] / said[N], stray = [0]; for (const g of gaps) stray.push(stray.at(-1) + bell(g, [STRAY.mean, STRAY.sd]) - Math.log(STRAY.often) / CAUTION);
  // The grids have two rows for every line end: where phrase n stops, and where the next one starts.
  // They differ only when the narrator said something in between that is not in the script.
  const before = grid(), after = grid(), ready = grid(), rest = grid(), steps = []; before[0][0] = rest[N][M] = 0;
  const step = (m, i, n, j, cost) => { if (cost > HOPELESS || ready[m][i] === Infinity) return; steps.push(m, i, n, j, cost); before[n][j] = either(before[n][j], ready[m][i] + cost); };
  const loose = (i, j) => { const took = spoken[j] - spoken[i]; return extra + bell(Math.log(took), ANY.speech) + Math.log(took) / CAUTION + stray[j - 1] - stray[i] + (j < M ? bell(gaps[j - 1], ANY.pause) : 0); };
  const open = (n) => n === 0 || phrases[n - 1].after === 'line', extras = Array.from({ length: M }, (_, i) => Array.from({ length: M + 1 }, (_, j) => (j > i && j - i <= MOST ? loose(i, j) : Infinity)));
  const pass = (n) => { for (let j = 0; j <= M; j++) { ready[n][j] = before[n][j]; if (open(n)) for (let i = Math.max(0, j - MOST); i < j; i++) if (extras[i][j] < HOPELESS) ready[n][j] = either(ready[n][j], before[n][i] + extras[i][j]); } };
  const back = (n) => { for (let i = 0; i <= M; i++) { after[n][i] = rest[n][i]; if (open(n)) for (let j = i + 1; j <= Math.min(M, i + MOST); j++) if (extras[i][j] < HOPELESS) after[n][i] = either(after[n][i], rest[n][j] + extras[i][j]); } };
  pass(0);
  for (let n = 1; n <= N; n++) {
    const closes = phrases[n - 1].after === 'line';
    // a line that was not said at all
    if (closes) { let m = n - 1; while (m && phrases[m - 1].after !== 'line') m--; for (let j = 0; j <= M; j++) step(m, j, n, j, MISTAKE); }
    // phrases m..n-1 are said in stretches i..j-1, with a pause after them
    for (let m = n - 1, joined = 0, commas = 0; m >= Math.max(0, n - MOST); m--) {
      const kind = m < n - 1 && phrases[m].after;
      if (kind === 'line') joined += MISTAKE; else if (kind && (kind !== 'comma' || commas++ < 3)) joined -= Math.log(NONE[kind]) / CAUTION; // who runs through three commas runs through the whole list
      const need = (said[n] - said[m]) * pace;
      for (let j = n === N ? M : 1; j <= (closes ? M : M - 1); j++) for (let i = j - 1; i >= Math.max(0, j - MOST); i--) {
        const took = spoken[j] - spoken[i]; if (took > 3 * need + 2) break; // hopeless, and so is anything longer
        step(m, i, n, j, joined + bell(took, [need, 0.15 + 0.22 * need]) + (j - i - 1) * Math.log(took) / CAUTION + stray[j - 1] - stray[i] + (j < M ? bell(gaps[j - 1], habits[phrases[n - 1].after]) : 0));
      }
    }
    pass(n);
  }
  back(N);
  for (let k = steps.length - 5, at = N; k >= 0; k -= 5) { const m = steps[k], i = steps[k + 1], n = steps[k + 2]; while (at > n) back(--at); rest[m][i] = either(rest[m][i], after[n][steps[k + 3]] + steps[k + 4]); }
  return { pace, chance: (n, j) => Math.exp(ready[N][M] - before[n][j] - rest[n][j]) || 0 }; // stops there, and goes on there
}

// Returns a part { t0, t1, sure } per line, in seconds, or none if there is too little speech for the script.
export function splitTake(texts, samples, sampleRate, model = '') {
  if (texts.length === 1) return { parts: [{ t0: 0, t1: samples.length / sampleRate, sure: true }], sure: true };
  // Breaths, clicks and lip noise are quieter or shorter than any word.
  const speech = speechRegions(samples, sampleRate, { minGap: 0.16, dropDb: 22 }).filter(([a, b]) => b - a >= 0.15), M = speech.length;
  const phrases = phrasesOf(texts), ends = phrases.flatMap((p, k) => (p.after === 'line' ? [k + 1] : []));
  if (M < texts.length || ends.length < texts.length) return { parts: [], sure: false };
  const gaps = speech.slice(1).map(([a], k) => Math.log(a - speech[k][1])), spoken = [0]; for (const [a, b] of speech) spoken.push(spoken.at(-1) + b - a);
  const longest = [...gaps].sort((a, b) => b - a).slice(0, texts.length - 1);
  // where the narrator's habits are guessed to be, how far around that, and how many real pauses the guess is worth
  let habits = { line: [longest[longest.length >> 1], 0.3, 0.5], sentence: [Math.log(0.55), 0.4, 1.5], comma: [Math.log(0.4), 0.45, 1.5] }, dealt;
  for (let round = 0; round < 3; round++) {
    dealt = deal(phrases, spoken, gaps, habits, /-lite-/.test(model) ? EXTRA.known : EXTRA.rare);
    habits = Object.fromEntries(Object.entries(habits).map(([kind, [mean, , worth]]) => {
      const seen = phrases.flatMap((p, k) => (p.after === kind && k < phrases.length - 1 ? gaps.map((g, j) => [g, dealt.chance(k + 1, j + 1)]) : [])), n = seen.reduce((s, [, c]) => s + c, 0);
      const mid = (seen.reduce((s, [g, c]) => s + g * c, 0) + mean * worth) / (n + worth);
      return [kind, [mid, Math.sqrt((seen.reduce((s, [g, c]) => s + c * (g - mid) ** 2, 0) + 4 * 0.3 ** 2) / (n + 4)), worth]];
    }));
  }
  const cuts = ends.slice(0, -1).map((n) => gaps.map((_, j) => ({ j: j + 1, chance: dealt.chance(n, j + 1) })).reduce((a, b) => (b.chance > a.chance ? b : a)));
  // The cut is made in the silence, but a line may start or end more quietly than speech was looked for
  // above: the "s" of "walks", or a last word said under the breath after a pause. Such a sound goes
  // to the line it is nearest to. Breaths do not count, unless the script asks for a sigh.
  const quiet = [samples, removeBreaths(texts.join(' '), samples, sampleRate)].map((x) => speechRegions(x, sampleRate, { minGap: 0.16 }));
  const starts = [0, ...cuts.map((c) => c.j), M], middle = (j) => (j === 0 ? 0 : j === M ? samples.length / sampleRate : (speech[j - 1][1] + speech[j][0]) / 2);
  const near = (t, from, to) => [...quiet[0].filter(([a, b]) => a <= t + 0.02 && b >= t - 0.02), ...quiet[1].filter(([a, b]) => b - a >= 0.08 && (a + b) / 2 > Math.max(from, t - 1) && (a + b) / 2 < Math.min(to, t + 1))];
  const opening = (j) => Math.max(middle(j), Math.min(speech[j][0], ...near(speech[j][0], middle(j), speech[j][0]).map(([a]) => a)));
  const closing = (j) => Math.min(middle(j), Math.max(speech[j - 1][1], ...near(speech[j - 1][1], speech[j - 1][1], middle(j)).map(([, b]) => b)));
  // A cut in a silence much shorter than the others was only made there because there was nowhere
  // better: a line may be missing, so the lines around it have to prove themselves.
  const pauses = cuts.map((c) => gaps[c.j - 1]), short = [...pauses].sort((a, b) => a - b)[pauses.length >> 1] + Math.log(0.4), limit = pauses.some((g) => g < short) ? 1 : 1.7;
  const good = (c, k) => (c ? c.chance >= SURE && pauses[k] >= short : dealt.chance(k < 0 ? 0 : phrases.length, k < 0 ? 0 : M) >= SURE);
  const parts = texts.map((_, k) => {
    const from = starts[k], to = starts[k + 1]; if (to <= from) return { t0: 0, t1: 0, sure: false };
    // a line read much faster or slower than the rest has lost words, or has somebody else's
    const need = phrases.reduce((s, p) => s + (p.line === k ? p.weight : 0), 0) * dealt.pace, odd = Math.abs(spoken[to] - spoken[from] - need) > limit * (0.25 + 0.25 * need);
    return { t0: opening(from), t1: closing(to), sure: !odd && good(cuts[k - 1], k - 1) && good(cuts[k], k) };
  });
  // Something short and loud in no line at all: a click, or a "Yes." It is not worth guessing whose.
  for (const [a, b] of speechRegions(samples, sampleRate, { minGap: 0.16, dropDb: 18 })) if (b - a >= 0.08 && !parts.some((p) => p.t0 <= a && p.t1 >= b)) parts.forEach((p, k) => { if ((parts[k - 1]?.t1 ?? 0) <= b && (parts[k + 1]?.t0 ?? Infinity) >= a) p.sure = false; });
  return { parts, sure: parts.every((p) => p.sure) };
}

// No gasps, no dead air at the ends, and no pause so long that the picture freezes waiting for the
// next word. A pause the script asked for keeps its length.
export function polish(text, samples, sampleRate) {
  const clean = trimSilence(removeBreaths(text, samples, sampleRate), sampleRate).samples;
  return tightenPauses(text, clean, sampleRate, 0.65);
}

// A long pause inside a line sounds just like the one between two lines, so it is a place to cut as
// well. The pieces are put back together with a pause of our own, always the same length.
const LONG = 1.2;
export const piecesOf = (lines) => lines.flatMap(({ text }, line) => text.split(/\s*<long pause>\s*/i).filter(hasWords).map((t) => ({ line, text: t })));
function join(clips, sampleRate) {
  const gap = Math.round(LONG * sampleRate), out = new Float32Array(clips.reduce((n, c) => n + c.length + gap, -gap)); let at = 0;
  for (const c of clips) { out.set(c, at); at += c.length + gap; }
  return out;
}

// lines: [{ text, out }] -> { requests, results, warnings }, one result per line in the shape speak() returns.
// Lines that cannot be cut out with confidence are read again, together, and only those: a request
// or two more, but no line ever lands on somebody else's picture.
export async function speakTake({ lines, speakFn = speak, ...voice }) {
  if (lines.length === 1) {
    const [{ text, out }] = lines, r = await speakFn({ ...voice, text, out });
    if (r.ok && voice.backend !== 'system') { const { samples, sampleRate } = readWav(out); writeWav(out, polish(text, samples, sampleRate), sampleRate); }
    return { requests: 1, results: [r], warnings: r.warning ? [`"${text}": ${r.warning}`] : [] };
  }
  const file = lines[0].out.replace(/(\.wav)?$/i, `-take${lines.length}.wav`), pieces = piecesOf(lines), text = pieces.map((p) => p.text).join(PAUSE), results = Array(lines.length);
  let r;
  try {
    r = await speakFn({ ...voice, text, out: file });
    if (!r.ok) return { requests: 1, results: lines.map(() => r), warnings: [] };
    const { samples, sampleRate } = readWav(file), { parts } = splitTake(pieces.map((p) => p.text), samples, sampleRate, voice.model);
    lines.forEach(({ out }, i) => {
      const own = pieces.flatMap((p, k) => (p.line === i ? [{ ...p, ...parts[k] }] : [])); if (!own.every((p) => p.sure)) return;
      const x = join(own.map((p) => polish(p.text, samples.slice(Math.max(0, Math.round((p.t0 - 0.04) * sampleRate)), Math.round((p.t1 + 0.08) * sampleRate)), sampleRate)), sampleRate);
      writeWav(out, x, sampleRate); results[i] = { ok: true, backend: r.backend, out, seconds: x.length / sampleRate };
    });
  } finally { rmSync(file, { force: true }); }
  const left = lines.flatMap((_, i) => (results[i] ? [] : [i])), half = Math.ceil(left.length / 2);
  // a take of which nothing was kept has nothing to warn about
  const warnings = r.warning && left.length < lines.length ? [`"${lines[0].text}" and ${lines.length - 1} more, read together: ${r.warning}`] : [];
  let requests = 1;
  // nothing usable at all: a shorter take is easier to tell apart
  for (const part of left.length < lines.length ? [left] : [left.slice(0, half), left.slice(half)]) {
    if (!part.length) continue;
    const again = await speakTake({ ...voice, speakFn, lines: part.map((i) => lines[i]) });
    requests += again.requests; warnings.push(...again.warnings); part.forEach((i, k) => { results[i] = again.results[k]; });
  }
  results[0] = { ...results[0], estimatedUsd: (results[0].estimatedUsd ?? 0) + (r.estimatedUsd ?? 0) };
  return { requests, results, warnings };
}

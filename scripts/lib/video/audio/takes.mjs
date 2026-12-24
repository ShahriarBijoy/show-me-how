import { rmSync } from 'node:fs';
import { removeBreaths, speechRegions, tightenPauses } from './align.mjs';
import { estimateSeconds } from './text.mjs';
import { speak } from './tts.mjs';
import { readWav, trimSilence, writeWav } from './wav.mjs';

// Google's free tier allows ten speech requests a day, so a request per line would not get through
// one cartoon. The script is read in one go instead, with a long pause between lines, and cut
// apart here. It also sounds better: the narrator knows what they just said.

const SURE = 0.35; // how much worse the runner-up has to be
export const TAKE_WORDS = 170; // a default video fits in one take; much longer and the delivery drifts
const PAUSE = '\n\n<long pause>\n\n';
const words = (s) => s.replace(/<[^>]*>/g, ' ').split(/\s+/).filter(Boolean).length;

export function planTakes(lines, limit = TAKE_WORDS) {
  const takes = []; let n = Infinity;
  for (const l of lines) { const w = words(l.text); if (n + w > limit) { takes.push([]); n = 0; } takes.at(-1).push(l); n += w; }
  return takes;
}

const sentences = (t) => t.replace(/([.!?…]["'”’)]*)\s+/g, '$1\n').split('\n').filter((x) => /[\p{L}\p{N}]/u.test(x.replace(/<[^>]*>/g, '')));

// Which silences are the ones between lines? A dry narrator pauses about as long between two
// sentences of one line, so length alone cannot tell. The stretches of speech are dealt out to the
// *sentences* of the script instead, in order: there are nearly as many of one as of the other, and
// each sentence should take about as long as its words need. Short neighbours in one line are often
// run together, so they may share a stretch. The best deal overall wins.
// Returns [{ t0, t1 }] per line, and `sure`: whether every other cut would be clearly worse.
export function splitTake(texts, samples, sampleRate) {
  if (texts.length === 1) return { parts: [{ t0: 0, t1: samples.length / sampleRate }], sure: true };
  const speech = speechRegions(samples, sampleRate, { minGap: 0.16 }).map(([t0, t1]) => ({ t0, t1 }));
  const units = texts.flatMap((t, line) => sentences(t).map((x, k) => ({ line, opens: k === 0, guess: Math.max(0.3, estimateSeconds(x)), asked: /<(long|short) pause>/i.test(x) })));
  const N = units.length, M = speech.length;
  if (M < texts.length || new Set(units.map((u) => u.line)).size < texts.length) return { parts: [], sure: false };
  const pace = speech.reduce((s, r) => s + r.t1 - r.t0, 0) / units.reduce((s, u) => s + u.guess, 0);
  const gap = (j) => speech[j + 1].t0 - speech[j].t1; // the silence after stretch j
  const inside = [0]; for (let j = 0; j < M - 1; j++) inside.push(inside[j] + 2.5 * Math.max(0, gap(j) - 0.3)); // a long silence in mid-sentence is unlikely
  // sentences m..n, all of one line, spoken in stretches i..j
  const fit = (m, n, i, j) => {
    let guess = 0, asked = false; for (let k = m; k <= n; k++) { guess += units[k].guess; asked ||= units[k].asked; }
    return 4 * Math.log((speech[j].t1 - speech[i].t0) / (guess * pace)) ** 2 + (asked ? 0 : inside[j] - inside[i]) + 1.3 * (n - m);
  };
  const cut = (m, i) => (i === 0 ? 0 : units[m].opens ? 2 * Math.max(0, 0.95 - gap(i - 1)) : 1.5 * Math.max(0, 0.45 - gap(i - 1)));

  // Cheapest way to deal it out, optionally forbidding sentence `no.n` to start at stretch `no.i`.
  // best[n][j]: sentences up to n are done with stretch j.
  const solve = (no) => {
    const best = Array.from({ length: N }, () => new Float64Array(M).fill(Infinity)), from = Array.from({ length: N }, () => Array(M));
    for (let n = 0; n < N; n++) for (let m = n; m >= 0 && units[m].line === units[n].line; m--) for (let j = 0; j < M; j++) for (let i = m ? 1 : 0; i <= (m ? j : 0); i++) {
      if (no && no.n === m && no.i === i) continue;
      const c = (m ? best[m - 1][i - 1] : 0) + cut(m, i) + fit(m, n, i, j);
      if (c < best[n][j]) { best[n][j] = c; from[n][j] = [m, i]; }
    }
    const starts = new Map();
    if (Number.isFinite(best[N - 1][M - 1])) for (let n = N - 1, j = M - 1; n >= 0;) { const [m, i] = from[n][j]; starts.set(m, i); n = m - 1; j = i - 1; }
    return { cost: best[N - 1][M - 1], starts };
  };
  const { cost, starts } = solve();
  if (!Number.isFinite(cost)) return { parts: [], sure: false };
  const opens = units.flatMap((u, n) => (u.opens ? [{ n, i: starts.get(n) }] : []));
  const parts = opens.map(({ i }, k) => ({ t0: speech[i].t0, t1: speech[(opens[k + 1]?.i ?? M) - 1].t1 }));
  const margin = Math.min(...opens.slice(1).map((o) => solve(o).cost - cost));
  return { parts, sure: margin > SURE && cost / N < 0.85, margin, cost: cost / N };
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
export const piecesOf = (lines) => lines.flatMap(({ text }, line) => text.split(/\s*<long pause>\s*/i).filter((t) => words(t)).map((t) => ({ line, text: t })));
function join(clips, sampleRate) {
  const gap = Math.round(LONG * sampleRate), out = new Float32Array(clips.reduce((n, c) => n + c.length + gap, -gap)); let at = 0;
  for (const c of clips) { out.set(c, at); at += c.length + gap; }
  return out;
}

// lines: [{ text, out }] -> { requests, results }, one result per line in the shape speak() returns.
// A take that cannot be cut with confidence is read again as two halves, and so on down to single
// lines: a few more requests, but no line ever lands on somebody else's picture.
export async function speakTake({ lines, speakFn = speak, ...voice }) {
  if (lines.length === 1) {
    const [{ text, out }] = lines, r = await speakFn({ ...voice, text, out });
    if (r.ok && voice.backend !== 'system') { const { samples, sampleRate } = readWav(out); writeWav(out, polish(text, samples, sampleRate), sampleRate); }
    return { requests: 1, results: [r] };
  }
  const file = lines[0].out.replace(/(\.wav)?$/i, `-take${lines.length}.wav`), pieces = piecesOf(lines), text = pieces.map((p) => p.text).join(PAUSE);
  let r;
  try {
    r = await speakFn({ ...voice, text, out: file });
    if (!r.ok) return { requests: 1, results: lines.map(() => r) };
    const { samples, sampleRate } = readWav(file), { parts, sure } = splitTake(pieces.map((p) => p.text), samples, sampleRate);
    if (sure) {
      const clips = parts.map((p, i) => polish(pieces[i].text, samples.slice(Math.max(0, Math.round((p.t0 - 0.04) * sampleRate)), Math.round((p.t1 + 0.08) * sampleRate)), sampleRate));
      const whole = lines.map((l, i) => join(clips.filter((_, k) => pieces[k].line === i), sampleRate));
      whole.forEach((x, i) => writeWav(lines[i].out, x, sampleRate));
      return { requests: 1, results: whole.map((x, i) => ({ ok: true, backend: r.backend, out: lines[i].out, seconds: x.length / sampleRate, ...(i ? {} : { estimatedUsd: r.estimatedUsd, warning: r.warning }) })) };
    }
  } finally { rmSync(file, { force: true }); }
  const half = Math.ceil(lines.length / 2);
  const [a, b] = [await speakTake({ ...voice, speakFn, lines: lines.slice(0, half) }), await speakTake({ ...voice, speakFn, lines: lines.slice(half) })];
  const results = [...a.results, ...b.results];
  results[0] = { ...results[0], estimatedUsd: (results[0].estimatedUsd ?? 0) + (r.estimatedUsd ?? 0) };
  return { requests: 1 + a.requests + b.requests, results };
}

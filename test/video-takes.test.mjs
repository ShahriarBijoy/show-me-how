import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { planTakes, speakTake, splitTake } from '../scripts/lib/video/audio/takes.mjs';
import { estimateSeconds } from '../scripts/lib/video/audio/text.mjs';
import { readWav, writeWav } from '../scripts/lib/video/audio/wav.mjs';
import { record } from '../scripts/lib/video/make.mjs';
import { DEFAULTS } from '../scripts/lib/design.mjs';

const RATE = 8000, REAL = JSON.parse(readFileSync(new URL('./fixtures/takes.json', import.meta.url), 'utf8'));
const LINES = ['This is Flow. Flow fetches prices from the database.', 'One price, one walk.', 'Four hundred times. Per minute.', 'So Flow had an idea. Keep a copy nearby.', 'The database now says nine thousand.'];

// A stand-in narrator: every line is a tone of its own pitch, so a clip can be told from its neighbours.
// `inner` is the pause between two sentences of one line (0 runs them together), `outer` the one between lines.
const hum = (seconds, hz) => Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => 0.3 * Math.sin(2 * Math.PI * hz * i / RATE));
const pitch = (text) => 150 + 40 * LINES.indexOf(text);
function narrate(texts, { inner = 0.6, outer = 1 } = {}) {
  const parts = [], truth = []; let t = 0;
  const put = (x) => { parts.push(x); t += x.length / RATE; };
  texts.forEach((text, i) => {
    if (i) put(new Float32Array(Math.round(outer * RATE)));
    const t0 = t;
    text.split(/(?<=[.!?])\s+/).forEach((s, k) => { if (k && inner) put(new Float32Array(Math.round(inner * RATE))); put(hum(estimateSeconds(s), pitch(text))); });
    truth.push({ t0, t1: t });
  });
  const samples = new Float32Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0;
  for (const p of parts) { samples.set(p, at); at += p.length; }
  return { samples, truth };
}
const near = (parts, truth) => parts.forEach((p, i) => { assert.ok(Math.abs(p.t0 - truth[i].t0) < 0.05, `line ${i} starts at ${p.t0}, not ${truth[i].t0}`); assert.ok(Math.abs(p.t1 - truth[i].t1) < 0.05, `line ${i} ends at ${p.t1}, not ${truth[i].t1}`); });
// Which line is this clip? Counts how often the wave crosses zero.
const heard = (file) => { const { samples } = readWav(file); let n = 0; for (let i = 1; i < samples.length; i++) if (samples[i - 1] < 0 && samples[i] >= 0) n++; const loud = samples.filter((v) => Math.abs(v) > 0.01).length / RATE; return LINES[Math.round((n / loud - 150) / 40)]; };

test('a script read in one go is cut back into its lines', () => {
  for (const o of [{}, { inner: 0.95, outer: 0.95 }, { inner: 0, outer: 2.4 }, { inner: 1.2, outer: 2.4 }]) {
    const { samples, truth } = narrate(LINES, o), { parts, sure } = splitTake(LINES, samples, RATE);
    assert.equal(sure, true, JSON.stringify(o)); near(parts, truth);
  }
  // no pause after a sentence and short ones between lines: that could also be two lines run together, so it may doubt
  const { samples, truth } = narrate(LINES, { inner: 0, outer: 0.8 }); near(splitTake(LINES, samples, RATE).parts, truth);
});

// The pauses of real takes, played by a tone: tones have no breath and no words, only timing.
const replay = ({ speech }) => { const x = new Float32Array(Math.round((speech.at(-1)[1] + 0.3) * RATE)); for (const [a, b] of speech) x.set(hum(b - a, 200).subarray(0, Math.max(0, x.length - Math.round(a * RATE))), Math.round(a * RATE)); return x; };
for (const take of REAL.takes) test(`a real take is cut where its lines are: ${take.voice}, ${take.model}`, () => {
  const texts = REAL.scripts[take.script], { parts } = splitTake(texts, replay(take), RATE);
  assert.equal(parts.length, texts.length);
  parts.forEach((p, i) => { if (!p.sure) return; const from = take.speech[take.starts[i]][0], to = take.speech[(take.starts[i + 1] ?? take.speech.length) - 1][1]; assert.ok(Math.abs(p.t0 - from) < 0.12 && Math.abs(p.t1 - to) < 0.12, `line ${i} is trusted at ${p.t0.toFixed(2)}-${p.t1.toFixed(2)}, but it is at ${from}-${to}`); });
  const again = parts.filter((p) => !p.sure).length;
  if (/comedian$|corporate|commentator|documentary/.test(take.voice) && take.model === 'flash') assert.ok(again <= 3, `${again} lines would be read again`);
});

test('a breath between two lines is not speech, and the quiet end of a word is', () => {
  const [a, b] = [LINES[0], LINES[3]], { samples, truth } = narrate([a, b], { outer: 2.5 }), noise = (t0, t1, level) => { for (let i = Math.round(t0 * RATE); i < t1 * RATE; i++) samples[i] = level * Math.sin(i * i * 0.37); };
  noise(truth[0].t1 + 1, truth[0].t1 + 1.5, 0.014); // a breath, 24 dB below the voice, on its own
  noise(truth[0].t1, truth[0].t1 + 0.25, 0.014); // "walks", "observe": straight on from the word
  const { parts, sure } = splitTake([a, b], samples, RATE);
  assert.equal(sure, true); assert.ok(Math.abs(parts[1].t0 - truth[1].t0) < 0.05, `line 2 starts at ${parts[1].t0}, not ${truth[1].t0}`);
  assert.ok(Math.abs(parts[0].t1 - truth[0].t1 - 0.25) < 0.05, `line 1 ends at ${parts[0].t1}, not ${truth[0].t1 + 0.25}`);
});

test('lines in a script without spaces between words are told apart as well', () => {
  const lines = ['缓存很快。但是它返回了错误的页面。', '价格变了，没有人告诉它。', '所以现在它每分钟都会过期。'], { samples, truth } = narrate(lines, { outer: 1.6 }), { parts, sure } = splitTake(lines, samples, RATE);
  assert.equal(sure, true); near(parts, truth);
});

test('long lists read without a breath are still told apart', () => {
  const lines = Array.from({ length: 5 }, (_, i) => `${['one', 'two', 'three', 'four', 'five'][i]}, red, green, blue, black, white, pink, grey, brown, gold, teal.`), { samples, truth } = narrate(lines, { outer: 2 }), { parts, sure } = splitTake(lines, samples, RATE);
  assert.equal(sure, true); near(parts, truth);
});

test('a take with lines missing or run together is never called sure', () => {
  assert.equal(splitTake(LINES, narrate(LINES.slice(0, 2)).samples, RATE).sure, false);
  assert.equal(splitTake(LINES, narrate([LINES.join(' ')], { inner: 0 }).samples, RATE).sure, false);
  assert.equal(splitTake(LINES, new Float32Array(RATE * 5), RATE).sure, false);
});

test('scripts are packed into as few takes as the word limit allows, in order', () => {
  const lines = Array.from({ length: 6 }, (_, i) => ({ text: `${i} ${'word '.repeat(39)}` }));
  assert.deepEqual(planTakes(lines, 100).map((t) => t.length), [2, 2, 2]);
  assert.deepEqual(planTakes(lines, 1000).map((t) => t.length), [6]);
  assert.deepEqual(planTakes([], 100), []);
});

const design = { ...DEFAULTS, video: { ...DEFAULTS.video, tts: 'gemini-api' } }, env = { GEMINI_API_KEY: 'k' };
const board = (says) => ({ title: 'T', cast: { mascot: 'mascot' }, scenes: [{ actors: { mascot: {} }, beats: says.map((say) => ({ say })) }] });
const scratch = () => mkdtempSync(join(tmpdir(), 'smh-take-'));
const PAUSES = /\s*(?:<long pause>\s*)+/; // what is asked for between two lines
// speak() with a narrator who pauses as told; `calls` keeps what was asked for
function narrator(style = () => ({})) {
  const calls = [];
  const fn = async ({ text, out }) => { const texts = text.split(PAUSES); calls.push(texts); writeWav(out, narrate(texts, style(texts)).samples, RATE); return { ok: true, backend: 'gemini-api', out, estimatedUsd: 0.01 }; };
  return Object.assign(fn, { calls });
}

test('a whole cartoon is one request; editing a line records only that line', async () => {
  const dir = scratch(), speakFn = narrator(), says = [...LINES, LINES[1]];
  const r = await record({ sb: board(says), design, scratch: dir, env, speakFn });
  assert.deepEqual([r.requests, r.recorded, r.lines, r.failed.length], [1, 5, 6, 0]);
  assert.deepEqual(speakFn.calls, [LINES], 'the line said twice is read once');
  const keys = Object.keys(r.voice); assert.equal(keys.length, 6);
  keys.forEach((k, i) => assert.equal(heard(r.voice[k].file), says[i]));
  assert.ok(readdirSync(join(dir, 'voice')).every((f) => !f.includes('take')), 'the take itself is not kept');

  const again = narrator(), edit = [...LINES.slice(0, 4), LINES[2]];
  assert.equal((await record({ sb: board(edit), design, scratch: dir, env, speakFn: again })).requests, 0);
  const fresh = scratch(); await record({ sb: board(LINES.slice(0, 4)), design, scratch: fresh, env, speakFn: narrator() });
  await record({ sb: board(LINES), design, scratch: fresh, env, speakFn: again });
  assert.deepEqual(again.calls, [[LINES[4]]]);
});

test('a take that cannot be cut is read again in halves, and every line still gets its own words', async () => {
  const dir = scratch(), speakFn = narrator((texts) => (texts.length > 2 ? { inner: 0, outer: 0 } : {}));
  const lines = LINES.slice(0, 4).map((text, i) => ({ text, out: join(dir, `${i}.wav`) }));
  const r = await speakTake({ lines, speakFn, backend: 'gemini-api' });
  assert.deepEqual(speakFn.calls.map((c) => c.length), [4, 2, 2]);
  assert.equal(r.requests, 3);
  assert.equal(r.results.reduce((s, x) => s + (x.estimatedUsd ?? 0), 0).toFixed(2), '0.03');
  lines.forEach((l) => assert.equal(heard(l.out), l.text));
});

test('one doubtful cut costs one more request, for the lines beside it', async () => {
  // "Four hundred times." is said after a short break and followed by a long one, so it could belong to either line
  let n = 0; const dir = scratch(), calls = [], speakFn = async ({ text, out }) => {
    const texts = text.split(PAUSES); calls.push(texts); const plain = narrate(texts, { outer: 2.4 });
    if (n++ === 0) { const { samples, truth } = plain, s = Math.round((truth[2].t0 - 1.7) * RATE), said = Math.round((estimateSeconds('Four hundred times.') + 1.7) * RATE); samples.copyWithin(s, s + 1.7 * RATE, s + said); samples.fill(0, s + said - 1.7 * RATE, s + said); }
    writeWav(out, plain.samples, RATE); return { ok: true, backend: 'gemini-api', out, estimatedUsd: 0.01 };
  };
  const lines = LINES.map((text, i) => ({ text, out: join(dir, `${i}.wav`) })), r = await speakTake({ lines, speakFn, backend: 'gemini-api' });
  assert.equal(r.requests, 2); assert.deepEqual(calls[0], LINES); assert.deepEqual(calls[1].slice(0, 2), LINES.slice(1, 3)); assert.ok(calls[1].length <= 3, 'the lines further away are kept');
  assert.ok(r.results.every((x) => x.ok)); assert.equal(r.results.reduce((s, x) => s + (x.estimatedUsd ?? 0), 0).toFixed(2), '0.02');
  lines.forEach((l) => assert.equal(heard(l.out), l.text));
});

test('a narrator who skips a line is caught: every line still gets its own words', async () => {
  for (let k = 0; k < LINES.length; k++) {
    let n = 0; const dir = scratch(), speakFn = async ({ text, out }) => { const texts = text.split(PAUSES); writeWav(out, narrate(n++ ? texts : texts.filter((_, i) => i !== k), { outer: 2 }).samples, RATE); return { ok: true, backend: 'gemini-api', out }; };
    const lines = LINES.map((text, i) => ({ text, out: join(dir, `${i}.wav`) })), r = await speakTake({ lines, speakFn, backend: 'gemini-api' });
    assert.ok(r.requests > 1); lines.forEach((l) => assert.equal(heard(l.out), l.text, `line ${k} skipped`));
  }
});

test('a line that was not said, or was run into the next one, never lends its file to another line', async () => {
  const four = ['One price, one walk.', 'The cache is fast.', 'The cache is wrong.', 'The queue is long. The printer is slow.'], two = ['The queue is long. The printer is slow.', 'The cache is fast.'], comma = ['One price, one walk.', 'Four hundred times. Per minute.'];
  // [script, what is really said: { text, line it belongs to, pause before it }]
  const faults = { 'four lines, the first not said, 1.5 s': [four, [[four[1], 1, 0], [four[2], 2, 1.5], ['The queue is long.', 3, 1.5], ['The printer is slow.', 3, 0.6]]], 'the same, 2.3 s': [four, [[four[1], 1, 0], [four[2], 2, 2.3], ['The queue is long.', 3, 2.3], ['The printer is slow.', 3, 0.6]]],
    'two lines, the second not said': [two, [['The queue is long.', 0, 0], ['The printer is slow.', 0, 0.6]]], 'two lines run together': [comma, [['One price,', 0, 0], ['one walk.', 0, 0.35], ['Four hundred times. Per minute.', 1, 0]]] };
  for (const [name, [texts, said]] of Object.entries(faults)) {
    let t = 0; const at = said.map(([text, line, pause]) => { t += pause; const t0 = t; t += estimateSeconds(text); return { line, t0, t1: t }; }), x = new Float32Array(Math.round((t + 0.2) * RATE)); for (const a of at) x.set(hum(a.t1 - a.t0, 200), Math.round(a.t0 * RATE));
    splitTake(texts, x, RATE).parts.forEach((p, line) => { if (!p.sure) return; const own = at.filter((a) => a.line === line); assert.ok(own.length && Math.abs(p.t0 - own[0].t0) < 0.05 && Math.abs(p.t1 - own.at(-1).t1) < 0.05, `${name}: line ${line} is trusted at ${p.t0.toFixed(2)}-${p.t1.toFixed(2)}`); });
  }
});

test('words that are not in the script never end up in a line', () => {
  for (const [name, after] of [['before the first line', -1], ['in the middle', 1], ['after the last line', 4]]) for (const [before, behind] of [[1.5, 0.6], [0.6, 1.5], [2.3, 0.6]]) {
    let t = 0; const own = [], voices = [], say = (seconds) => { voices.push([t, seconds]); t += seconds; };
    const extra = () => { if (t) t += before; say(2.6); };
    if (after < 0) { extra(); t += behind; }
    LINES.forEach((text, i) => {
      if (i && i !== after + 1) t += 1.5;
      const t0 = t; text.split(/(?<=[.!?])\s+/).forEach((s, k) => { if (k) t += 0.6; say(estimateSeconds(s)); }); own.push({ t0, t1: t });
      if (i === after) { extra(); t += behind; }
    });
    const x = new Float32Array(Math.round((t + 0.2) * RATE)); for (const [a, seconds] of voices) x.set(hum(seconds, 200), Math.round(a * RATE));
    for (const model of ['', 'gemini-3.8-flash-lite-tts']) splitTake(LINES, x, RATE, model).parts.forEach((p, i) => assert.ok(!p.sure || (Math.abs(p.t0 - own[i].t0) < 0.05 && Math.abs(p.t1 - own[i].t1) < 0.05), `${name}, ${before} s before and ${behind} s behind it: line ${i} is trusted with ${p.t0.toFixed(2)}-${p.t1.toFixed(2)}, not ${own[i]?.t0.toFixed(2)}-${own[i]?.t1.toFixed(2)}`));
  }
});

test('a model known to make up sentences is trusted less', () => {
  // a slow take: the end of a line could as well be a sentence of the narrator's own
  const take = REAL.takes.find((t) => t.voice === 'Schedar, lively' && t.script === 'a'), sure = (model) => splitTake(REAL.scripts.a, replay(take), RATE, model).parts.filter((p) => p.sure).length;
  assert.ok(sure('google/gemini-3.8-flash-lite-tts') < sure('gemini-3.8-flash-tts'));
});

test('a last word said very quietly is not cut off', () => {
  const texts = ['For six hours, the shop sold a sofa.', 'Everyone was very happy, except accounting.', 'So now the note has an expiry date.'];
  for (const db of [18, 22, 24, 27, 30]) {
    const x = new Float32Array(16 * RATE), put = (t0, text, gain = 1) => { const h = hum(estimateSeconds(text), 200).map((v) => v * gain); x.set(h, Math.round(t0 * RATE)); return t0 + estimateSeconds(text); };
    let t = put(0, texts[0]); t = put(t + 2.4, 'Everyone was very happy,'); const end = put(t + 0.6, 'except accounting.', 10 ** (-db / 20)); put(end + 2.4, texts[2]);
    const p = splitTake(texts, x, RATE).parts[1]; assert.ok(!p.sure || Math.abs(p.t1 - end) < 0.05, `${db} dB down: trusted, but it ends at ${p.t1.toFixed(2)} and not at ${end.toFixed(2)}`);
  }
});

test('what the voice reports about a take is passed on, and says which lines it is about', async () => {
  const dir = scratch(), warned = (n) => async ({ text, out }) => { const texts = text.split(PAUSES); writeWav(out, narrate(texts).samples, RATE); return { ok: true, backend: 'gemini-api', out, ...(texts.length === n ? { warning: 'clip is odd' } : {}) }; };
  assert.deepEqual((await record({ sb: board(LINES), design, scratch: dir, env, speakFn: warned(5) })).warnings, [`"${LINES[0]}" and 4 more, read together: clip is odd`]);
  let n = 0; const again = async ({ text, out }) => { const texts = text.split(PAUSES), last = texts.length === 1; writeWav(out, narrate(n++ ? texts : texts.slice(0, 4).concat(LINES[4].repeat(4)), { outer: 2 }).samples, RATE); return { ok: true, backend: 'gemini-api', out, ...(last ? { warning: 'clip is odd' } : {}) }; };
  const r = await record({ sb: board(LINES), design, scratch: scratch(), env, speakFn: again });
  assert.deepEqual(r.warnings, [`"${LINES[4]}": clip is odd`]);
});

test('a code that takes long to say is not reported as odd', async () => {
  const code = 'Error 0x80070005.', speakFn = async ({ text, out }) => { const texts = text.split(PAUSES); writeWav(out, texts.includes(code) ? hum(4, 200) : narrate(texts).samples, RATE); return { ok: true, backend: 'gemini-api', out }; }, dir = scratch();
  await record({ sb: board(LINES), design, scratch: dir, env, speakFn }); assert.deepEqual((await record({ sb: board([...LINES, code]), design, scratch: dir, env, speakFn })).warnings, []);
});

test('a recording that takes far too long for its words is reported by name', async () => {
  const slow = LINES[1], speakFn = async ({ text, out }) => { const texts = text.split(PAUSES), parts = narrate(texts); writeWav(out, texts.includes(slow) ? hum(6, pitch(slow)) : parts.samples, RATE); return { ok: true, backend: 'gemini-api', out }; };
  const dir = scratch(), one = (says) => record({ sb: board(says), design, scratch: dir, env, speakFn });
  await one([LINES[0]]); await one([LINES[0], LINES[2]]); await one([LINES[0], LINES[2], LINES[3]]);
  assert.deepEqual((await one([LINES[0], LINES[2], LINES[3]])).warnings, []);
  const list = 'Browser, cache, queue, worker, database.', slowly = async ({ out }) => { const x = new Float32Array(5.6 * RATE); for (let i = 0; i < 5; i++) x.set(hum(0.64, 200), Math.round(i * 1.24 * RATE)); writeWav(out, x, RATE); return { ok: true, backend: 'gemini-api', out }; };
  assert.deepEqual((await record({ sb: board([LINES[0], LINES[2], LINES[3], list]), design, scratch: dir, env, speakFn: slowly })).warnings, [], 'a list is read slowly, and that is fine');
  const r = await one([LINES[0], LINES[2], LINES[3], slow]);
  assert.equal(r.warnings.length, 1); assert.match(r.warnings[0], /^"One price, one walk\." .*listen to .*\.wav/);
});

test('a long pause inside a line is cut like any other and put back at one length', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'take-')), texts = [LINES[0], `${LINES[1]} <long pause> ${LINES[4]}`, LINES[2]], lines = texts.map((text, i) => ({ text, out: join(dir, `${i}.wav`) }));
  let said = ''; const speakFn = async ({ text, out }) => { said = text; writeWav(out, narrate([LINES[0], LINES[1], LINES[4], LINES[2]], { outer: 2 }).samples, RATE); return { ok: true, backend: 'gemini-api' }; };
  const r = await speakTake({ lines, speakFn });
  assert.equal(r.requests, 1);
  assert.equal(said.split(PAUSES).length, 4, 'three cuts for three lines, one of them inside a line');
  const { samples } = readWav(lines[1].out), first = estimateSeconds(LINES[1]);
  const silent = samples.findIndex((v, i) => i > (first - 0.1) * RATE && !samples.subarray(i, i + RATE).some((q) => Math.abs(q) > 0.01));
  const again = samples.findIndex((v, i) => i > silent + RATE && Math.abs(v) > 0.01);
  assert.ok(Math.abs((again - silent) / RATE - 1.3) < 0.15, `a beat of ${(again - silent) / RATE} s, not the 2 s it was read with`);
});

test('a refused take fails every line in it, once, and leaves no file behind', async () => {
  const dir = scratch(); let n = 0;
  const r = await record({ sb: board(LINES), design, scratch: dir, env, speakFn: async () => { n++; return { ok: false, stderr: 'no' }; } });
  assert.equal(n, 1); assert.equal(r.failed.length, 5); assert.equal(existsSync(join(dir, 'voice')) && readdirSync(join(dir, 'voice')).length, 0);
});

test('a line with no words in it is a silence: no request, no crash, and the others still fit in one take', async () => {
  for (const quiet of ['<sigh>', '<long pause>', '...', '?!', '🤦', '<sigh> <long pause> ...']) {
    const speakFn = narrator(), r = await record({ sb: board([LINES[0], quiet, LINES[1], LINES[2]]), design, scratch: scratch(), env, speakFn });
    assert.deepEqual([r.requests, r.failed.length], [1, 0], quiet);
    assert.deepEqual(speakFn.calls, [[LINES[0], LINES[1], LINES[2]]], quiet);
    const v = Object.values(r.voice); assert.ok(v[1].seconds >= 0.6 && v[1].seconds < 2.5, `${quiet}: ${v[1].seconds} s`); assert.equal(heard(v[2].file), LINES[1]);
  }
  const only = await record({ sb: board(['...']), design, scratch: scratch(), env, speakFn: narrator() }); assert.equal(only.requests, 0);
  const inside = narrator(); await record({ sb: board([`${LINES[0]} <long pause> ...`, LINES[1]]), design, scratch: scratch(), env, speakFn: inside }); assert.deepEqual(inside.calls, [[LINES[0], LINES[1]]]);
});

test('a recording cut short by a crash is made again instead of being used', async () => {
  const dir = scratch(), first = await record({ sb: board(LINES), design, scratch: dir, env, speakFn: narrator() }), { file, seconds } = Object.values(first.voice)[0];
  for (const broken of [readFileSync(file).subarray(0, 4000), Buffer.alloc(3000, 65), Buffer.alloc(0)]) {
    writeFileSync(file, broken);
    const speakFn = narrator(), r = await record({ sb: board(LINES), design, scratch: dir, env, speakFn });
    assert.deepEqual(speakFn.calls, [[LINES[0]]]); assert.ok(Math.abs(Object.values(r.voice)[0].seconds - seconds) < 0.1);
  }
});

test('text without spaces between words takes the time it takes to say it', () => {
  const said = { '缓存很快，但是它返回了错误的页面。': [2.5, 5], 'キャッシュは速いですが、間違ったページを返しました。': [2.5, 6], 'แคชเร็วมาก แต่ส่งหน้าผิดกลับมา': [2.5, 6], 'The cache was fast. It was also wrong.': [2.8, 4] };
  for (const [text, [least, most]] of Object.entries(said)) { const s = estimateSeconds(text); assert.ok(s > least && s < most, `${text}: ${s} s`); }
  assert.equal(planTakes(Array.from({ length: 4 }, () => ({ text: '缓存很快，但是它返回了错误的页面。'.repeat(12) }))).length, 4, 'and a take has the same size in every language');
});

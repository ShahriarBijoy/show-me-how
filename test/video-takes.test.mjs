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

const RATE = 8000;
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
  for (const o of [{}, { inner: 0.95, outer: 0.95 }, { inner: 0, outer: 0.8 }]) {
    const { samples, truth } = narrate(LINES, o), { parts, sure } = splitTake(LINES, samples, RATE);
    assert.equal(sure, true, JSON.stringify(o)); near(parts, truth);
  }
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
// speak() with a narrator who pauses as told; `calls` keeps what was asked for
function narrator(style = () => ({})) {
  const calls = [];
  const fn = async ({ text, out }) => { const texts = text.split(/\n\n<long pause>\n\n/); calls.push(texts); writeWav(out, narrate(texts, style(texts)).samples, RATE); return { ok: true, backend: 'gemini-api', out, estimatedUsd: 0.01 }; };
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

test('a long pause inside a line is cut like any other and put back at one length', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'take-')), texts = [LINES[0], `${LINES[1]} <long pause> ${LINES[4]}`, LINES[2]], lines = texts.map((text, i) => ({ text, out: join(dir, `${i}.wav`) }));
  let said = ''; const speakFn = async ({ text, out }) => { said = text; writeWav(out, narrate([LINES[0], LINES[1], LINES[4], LINES[2]], { outer: 2 }).samples, RATE); return { ok: true, backend: 'gemini-api' }; };
  const r = await speakTake({ lines, speakFn });
  assert.equal(r.requests, 1);
  assert.equal(said.split('<long pause>').length, 4, 'three cuts for three lines, one of them inside a line');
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

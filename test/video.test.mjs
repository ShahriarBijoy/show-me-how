import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { preview, stageFor, withSets } from '../scripts/lib/video/make.mjs';
import { ACTOR_ACTS, PROP_ACTS, STAGE_ACTS, MOODS } from '../scripts/lib/video/acts.mjs';
import { BODIES, parseRig, drawRig, NEUTRAL } from '../scripts/lib/video/rig.mjs';
import { makePen } from '../scripts/lib/video/draw.mjs';
import { makeText } from '../scripts/lib/video/text.mjs';
import { castOf, lintStoryboard } from '../scripts/lib/video/storyboard.mjs';
import { captionChunks, compileTimeline, spokenLines, toSrt } from '../scripts/lib/video/timeline.mjs';
import { World } from '../scripts/lib/video/sim.mjs';
import { pages } from '../scripts/lib/video/page.mjs';
import { catalog } from '../scripts/lib/video/catalog.mjs';
import { encode, findFfmpeg } from '../scripts/lib/video/render.mjs';
import { findOnPath } from '../scripts/lib/which.mjs';
import { propBox } from '../scripts/lib/video/props/index.mjs';
import { SFX } from '../scripts/lib/video/audio/sfx.mjs';
import { DEFAULTS, parseDesign } from '../scripts/lib/design.mjs';

const text = makeText();
const colors = { ink: '#111111', paper: '#ffffff', ...DEFAULTS.colors };
const stage = (cast = { mascot: '' }) => ({ rigs: Object.fromEntries(Object.entries(cast).map(([k, v]) => [k, parseRig(v)])), lead: Object.keys(cast)[0], text, colors, fps: 30, defaults: {} });
// words spread evenly over `seconds`, the way a recording would be aligned
const line = (s, seconds) => { const w = s.split(' '); return { seconds, words: w.map((word, i) => ({ word, t0: (i / w.length) * seconds, t1: ((i + 1) / w.length) * seconds })) }; };
const board = (beats, extra = {}) => ({ title: 'T', titleCard: false, cast: { mascot: 'mascot' }, scenes: [{ id: 'a', actors: { mascot: { x: 0.3 } }, props: { box: { is: 'box', x: 0.7 } }, beats, ...extra }] });
const clean = (sb) => { const r = lintStoryboard(sb); assert.deepEqual(r.errors, []); return r; };

test('rig lines describe a mascot; unknown words are refused with the options', () => {
  assert.deepEqual(parseRig('box #8A8F98 one-eye treads claws antenna'), { body: 'box', color: '#8a8f98', eyes: 1, eyeColor: '', legs: 'treads', arms: 'claws', top: 'antenna', size: 1 });
  assert.equal(parseRig('').body, 'blob');
  assert.equal(parseRig('round ears tuft ears').top, 'ears tuft', 'a cat has both');
  assert.ok(drawRig(parseRig('round ears tuft'), NEUTRAL, { pen: makePen() }).length > drawRig(parseRig('round ears'), NEUTRAL, { pen: makePen() }).length);
  assert.throws(() => parseRig('box wings'), /rig word "wings" is unknown.*blob round box/s);
});

test('every body draws in every mood without a broken number', () => {
  for (const body of Object.keys(BODIES)) for (const [mood, m] of Object.entries(MOODS)) {
    const { shape = 'dot', ...pose } = m;
    const svg = drawRig(parseRig(`${body} #ffffff one-eye wheels horns`), { ...NEUTRAL, ...pose, aL: 1, aR: 1 }, { eyeShape: shape, pen: makePen() });
    assert.doesNotMatch(svg, /NaN|undefined|Infinity/, `${body} ${mood}`);
  }
});

test('lettering is outlines, with substitutes for signs the font does not have', () => {
  const svg = text.draw('a → b ✓', { size: 40 });
  assert.match(svg, /<path d="M/); assert.doesNotMatch(svg, /<text/);
  assert.equal(text.width('→', 40), text.width('->', 40));
  assert.ok(text.measure('a long label that has to wrap', { size: 60, maxWidth: 200, maxLines: 3 }).width <= 200);
});

test('lint names the place, the problem and the options', () => {
  const { errors } = lintStoryboard({ title: 'x', cast: { mascot: 'mascot' }, scenes: [{ actors: { mascot: { x: 0.2, mood: 'grumpy' } }, props: { db: { is: 'databse', x: 0.8 } }, beats: [
    { say: 'The cache lied.', do: [{ who: 'mascot', act: 'wlak', to: 0.4 }, { who: 'mascot', act: 'stare', at: 'database' }, { who: 'ghost', act: 'nod' }, { who: 'mascot', act: 'walk' }, { act: 'sound', name: 'kaboom' }] },
  ] }] });
  const all = errors.join('\n');
  assert.match(all, /unknown mood "grumpy"/);
  assert.match(all, /unknown prop "databse"\. Did you mean "database"\?/);
  assert.match(all, /cannot "wlak"\. Did you mean "walk"\?/);
  assert.match(all, /cue word "database" is not in the line/);
  assert.match(all, /"ghost" is not on stage/);
  assert.match(all, /walk needs "to"/);
  assert.match(all, /unknown sound "kaboom"/);
});

test('lint refuses values that would crash or break the maths of a render', () => {
  const says = (d, re, extra) => assert.match(lintStoryboard(board([{ do: [].concat(d) }], extra)).errors.join('\n'), re);
  says({ who: 'box', act: 'fall', on: 'box' }, /"on": "box" must be a character on stage: mascot/);
  says({ who: 'mascot', act: 'push', what: 'mascot', to: 0.5 }, /"what": "mascot" must be a prop on stage: box/);
  says({ who: 'mascot', act: 'throw', what: 'box', to: 'right' }, /"to": "right" must be a number, something on stage/);
  says({ who: 'mascot', act: 'lean', on: 'left' }, /must be a prop on stage/);
  says([{ who: 'mascot', act: 'grab', what: 'box' }, { who: 'mascot', act: 'drop', to: 'nowhere' }], /"nowhere" must be a number or a prop on stage/);
  says({ who: 'mascot', act: 'walk', to: 'box' }, /"to": "box" must be a number/);
  says({ who: 'mascot', act: 'think', text: 404 }, /"text": 404 must be text in quotes/);
  says({ who: 'mascot', act: 'stare', for: '2s' }, /"for": "2s" must be a number/);
  says({ who: 'box', act: 'set', open: 'wide' }, /"open" must be a number, got "wide"/);
  says({ who: 'box', act: 'set', open: 1, sound: 'nope' }, /unknown sound "nope"/);
  clean(board([{ do: [{ act: 'wait' }] }])); // while a plain board stays clean
  assert.match(lintStoryboard({ ...board([{ do: [{ act: 'wait' }] }]), tone: 'deadpan' }).errors.join(), /unknown tone "deadpan"/);
  assert.match(lintStoryboard(board([{ say: 404 }])).errors.join(), /"say" must be text/);
  assert.match(lintStoryboard({ ...board([{ do: [{ act: 'wait' }] }]), cast: { mascot: { eyeColor: '"/><g ' } } }).errors.join(), /eyeColor must be a 6-digit hex/);
});

test('naming a side character keeps the mascot; a cast without the mascot stays as it is', () => {
  const two = { ...board([{ do: [{ who: 'mascot', act: 'wave' }] }]), cast: { clerk: 'box #8A8F98' } };
  assert.deepEqual(lintStoryboard(two).errors, []);
  assert.deepEqual(castOf(two), { mascot: 'mascot', clerk: 'box #8A8F98' });
  assert.deepEqual(castOf({ scenes: [{ actors: { pixel: {} } }], cast: { pixel: 'box' } }), { pixel: 'box' }, 'Pixel stays the star of the title card');
  assert.deepEqual(castOf({ scenes: [{ set: 'a' }], sets: { a: { actors: { mascot: {} } } }, cast: { pixel: 'box' } }).mascot, 'mascot');
  assert.deepEqual([castOf({}), castOf({ cast: null, scenes: null })], [{ mascot: 'mascot' }, { mascot: 'mascot' }]);
});

test('lint accepts cues that are words, phrases, fractions, "end" and "after"', () => {
  clean(board([{ say: 'The cache, it turns out, lied to the cache.', do: [
    { who: 'mascot', act: 'nod', at: 'turns out' }, { who: 'box', act: 'bounce', at: 'cache#2' }, { who: 'box', act: 'shake', at: 0.5 }, { who: 'mascot', act: 'stare', at: 'end' }, { act: 'quake', at: 'after mascot' }, { who: 'mascot', act: 'look', at: 'box', when: 'lied' },
  ] }]));
});

test('the voice is the clock: cues follow the recorded words and beats never cut a line', () => {
  const sb = board([{ say: 'one two three four', do: [{ who: 'box', act: 'bounce', at: 'three' }] }, { say: 'five six', do: [{ who: 'mascot', act: 'stare', at: 'end' }] }]);
  clean(sb);
  const at = (sec) => { const tl = compileTimeline(sb, { s01b01: line('one two three four', sec), s01b02: line('five six', 1) }); return { tl, l: tl.scenes[0].lines[0], bounce: tl.scenes[0].clips.find((c) => c.act === 'bounce'), stare: tl.scenes[0].clips.find((c) => c.act === 'stare') }; };
  const slow = at(4), fast = at(2);
  assert.ok(Math.abs(slow.bounce.t0 - (slow.l.t0 + 2)) < 1e-6, 'half way through a 4 s line');
  assert.ok(Math.abs(fast.bounce.t0 - (fast.l.t0 + 1)) < 1e-6, 'half way through a 2 s line');
  assert.ok(Math.abs(slow.tl.seconds - fast.tl.seconds - 2) < 1e-6, 'a longer reading makes a longer video');
  const [a, b] = slow.tl.scenes[0].lines;
  assert.ok(b.t0 > a.t1, 'the second line waits for the first');
  assert.ok(slow.stare.t0 >= b.t1 - 1e-6 && slow.tl.seconds >= slow.stare.t0 + slow.stare.T);
});

test('characters walk over to a prop before working it, and one body does one thing at a time', () => {
  const sb = board([{ do: [{ who: 'mascot', act: 'use', what: 'box' }, { who: 'mascot', act: 'push', what: 'box', to: 0.85 }, { who: 'mascot', act: 'jump' }] }]);
  clean(sb);
  const clips = compileTimeline(sb, {}).scenes[0].clips.filter((c) => c.who === 'mascot');
  // pushing needs a little more room than pressing, hence the second, shorter walk
  assert.deepEqual(clips.map((c) => c.act), ['walk', 'use', 'walk', 'push', 'jump']);
  clips.forEach((c, i) => { if (i) assert.ok(c.t0 >= clips[i - 1].t0 + clips[i - 1].T - 1e-6, `${c.act} overlaps ${clips[i - 1].act}`); });
});

test('captions break at sentences, stay short and never orphan a word', () => {
  const s = 'And that is how a customer paid four euros for a yacht. Twice.';
  const chunks = captionChunks({ t0: 10, ...line(s, 6) });
  assert.equal(chunks.map((c) => c.text).join(' '), s);
  for (const c of chunks) { assert.ok(c.text.length <= 52, c.text); }
  assert.deepEqual(chunks.map((c) => c.text).filter((t) => t.split(' ').length < 3), ['Twice.'], 'a one-word sentence stands alone; a broken-off word never does');
  chunks.forEach((c, i) => { assert.ok(c.t1 > c.t0); if (i) assert.ok(c.t0 >= chunks[i - 1].t1 - 1e-6); });
  assert.match(toSrt(chunks), /^1\n00:00:10,000 --> /);
});

test('a long sentence breaks between phrases, never inside a number or after a little word', () => {
  const split = (s) => captionChunks({ t0: 0, ...line(s, 6) }).map((c) => c.text);
  assert.deepEqual(split('The printer crashed five hundred and sixty-eight times before anybody looked.'), ['The printer crashed', 'five hundred and sixty-eight times', 'before anybody looked.']);
  assert.deepEqual(split('The shop sold a nine thousand dollar sofa for the price of a chair.'), ['The shop sold a nine thousand dollar sofa', 'for the price of a chair.']);
  assert.deepEqual(split('And when a price changes, the database sends the cache a message.'), ['And when a price changes,', 'the database sends the cache a message.']);
  assert.deepEqual(split('The alarm that was supposed to tell us was also in the queue.'), ['The alarm that was supposed to tell us', 'was also in the queue.']);
  for (const sum of ['$5 million', '€40 thousand', '~3 hundred', '“five hundred']) assert.ok(split(`Somebody had quietly spent ${sum} worth of chairs, sofas and tables.`).some((p) => p.includes(sum)), sum);
  for (const s of ['Every request walks all the way to the database and asks for the same price again.', 'Nobody had looked at the dashboard since the week in which somebody built the dashboard.', 'It keeps a copy of the answer on a sticky note so that it does not have to walk there twice.', 'Orders wait in the queue until the printer is ready to take the next one from the front.']) {
    const parts = split(s); assert.equal(parts.join(' '), s);
    for (const p of parts) assert.ok(p.length <= 52 && p.split(' ').length > 2, `"${p}" in ${JSON.stringify(parts)}`);
    for (const p of parts.slice(0, -1)) assert.doesNotMatch(p, / (a|an|the|of|to|in|on|at|for|and|or|so|that|which|is|was|does|not)$/i, `${JSON.stringify(parts)}`);
  }
});

test('a caption waits where the narrator waits, so it cannot give the punchline away', () => {
  const at = (word, t0, t1) => ({ word, t0, t1 });
  const words = [at('for', 0, 0.2), at('a', 0.2, 0.3), at('stool,', 0.3, 0.8), at('a', 1.8, 1.9), at('piano.', 1.9, 2.4)];
  const chunks = captionChunks({ t0: 10, words });
  assert.deepEqual(chunks.map((c) => [c.text, c.t0]), [['for a stool,', 10], ['for a stool, a piano.', 11.8]]);
  assert.equal(chunks[0].t1, chunks[1].t0, 'the first part stays up until the rest arrives');
  assert.deepEqual(chunks.map((c) => c.full), ['for a stool, a piano.', 'for a stool, a piano.'], 'and does not move when it does');
  assert.equal(toSrt(chunks).trim(), '1\n00:00:10,000 --> 00:00:12,750\nfor a stool, a piano.', 'a subtitle file says each sentence once');
});

test('the end card captions what the card does not already say', () => {
  const sb = { ...board([{ say: 'Hello there.' }]), remember: 'a cache never knows', outro: { say: 'Remember. A cache never knows. Somebody should tell it.' } };
  const say = 'Remember. A cache never knows. Somebody should tell it.'.split(' ').map((word, i) => ({ word, t0: i * 0.4, t1: i * 0.4 + 0.35 }));
  const tl = compileTimeline(sb, { s01b01: line('Hello there.', 1), outro: { seconds: 3.6, words: say } }), end = tl.scenes.at(-1);
  const shot = (t) => { const f = Math.round(t * 30); return [...pages(tl, { ...stage(), only: new Set([f]) })].filter(Boolean)[0]; };
  const strip = (t) => /translate\([\d.]+ 1020/.test(shot(t)); // the caption line: y 1000, plus the drop to its baseline
  assert.equal(strip(end.t0 + 1.4), false, 'the card already says this');
  assert.equal(strip(end.t0 + 0.5 + 2.2), true, 'the last sentence is only in the voice');
});

test('an arm on its way somewhere never cuts across the body in white', () => {
  const world = new World(compileTimeline(board([{ do: [{ act: 'sound', name: 'pop' }] }]), {}).scenes[0], stage());
  const a = world.actors.get('mascot');
  a.settle({ ...NEUTRAL, aL: 1, aR: 1, aLx: -150, aLy: -240, aRx: 150, aRy: -240 }, new Set(), 1 / 30);
  assert.deepEqual([a.cur.inL, a.cur.inR], [false, false]);
  a.settle({ ...NEUTRAL, aL: 1, aR: 1, aLx: -20, aLy: -100, aRx: 20, aRy: -100 }, new Set(), 1 / 30);
  assert.deepEqual([a.cur.inL, a.cur.inR], [true, true], 'crossed arms still show');
});

test('leaning keeps the mascot behind the prop until its arm is down again', () => {
  const w = new World(compileTimeline(board([{ do: [{ who: 'mascot', act: 'lean', on: 'box', for: 1 }], pause: 2 }]), {}).scenes[0], stage()), a = w.actors.get('mascot');
  let released = 0, reach = 0;
  for (let f = 0; f < 120; f++) { w.step(1 / 30); if (a.behindUntil > w.t) released = w.t; else if (released) reach = Math.max(reach, a.cur.aL, a.cur.aR); }
  assert.ok(released > 1, 'it went behind');
  assert.ok(reach < 0.2, `no arm in front of the prop afterwards: ${reach}`);
});

test('a prop is lifted overhead in a few frames, not in one', () => {
  const w = new World(compileTimeline(board([{ do: [{ who: 'mascot', act: 'grab', what: 'box' }], pause: 1 }]), {}).scenes[0], stage()), box = w.props.get('box');
  let y = box.y, most = 0, frames = 0;
  for (let f = 0; f < 90; f++) { w.step(); const d = Math.abs(box.y - y); if (d > 8) frames++; most = Math.max(most, d); y = box.y; }
  assert.ok(y > 200, `it ends overhead: ${y}`); assert.ok(frames >= 3 && most < y * 0.6, `${frames} frames, biggest jump ${most} of ${y}`);
});

test('captions cannot be switched off when nobody narrates: they are the narration', async () => {
  const sb = { ...board([{ say: 'Hello there.' }]), captions: false }, design = (tts) => ({ ...structuredClone(DEFAULTS), video: { ...DEFAULTS.video, tts } });
  assert.equal((await stageFor({ sb, design: design('auto'), cwd: '.', env: {} })).captions, true);
  assert.equal((await stageFor({ sb, design: design('auto'), cwd: '.', env: { GEMINI_API_KEY: 'k' } })).captions, false);
});

// A plausible value for every parameter, so that each act in the vocabulary really gets performed.
const SAMPLE = { to: 0.6, what: 'box', at: 'box', on: 'box', from: 'left', is: 'angry', text: 'nope', name: 'pop', x: 0.4, y: 0.3, set: { open: 1 }, spin: 1, turns: 1, height: 150, how: 'slam', side: 'left', color: 'flow' };
function sample(name, act, table) {
  const d = { act: name };
  for (const raw of Object.keys(act.params)) { const k = raw.replace('!', ''); if (k === '*') { d.open = 1; continue; } if (raw.endsWith('!') && k in SAMPLE) d[k] = SAMPLE[k]; }
  if (name === 'exit' || name === 'faint' || name === 'trip' || name === 'topple') d.to = 'right';
  if (name === 'arrow') { d.from = 'mascot'; d.to = 'box'; }
  if (name === 'fall') d.on = 'mascot';
  if (name === 'zoom') { d.on = 'mascot'; d.to = 2; }
  if (table !== STAGE_ACTS) d.who = table === ACTOR_ACTS ? 'mascot' : 'box';
  return d;
}

for (const [label, table] of [['characters', ACTOR_ACTS], ['props', PROP_ACTS], ['the stage', STAGE_ACTS]]) {
  test(`every act of ${label} performs, draws clean markup and only uses sounds that exist`, () => {
    for (const [name, act] of Object.entries(table)) {
      const sb = board([{ do: [sample(name, act, table)] }, { do: table === ACTOR_ACTS && !['exit', 'vanish'].includes(name) ? [{ who: 'mascot', act: 'getup' }] : [{ act: 'wait' }] }]);
      const { errors } = lintStoryboard(sb); assert.deepEqual(errors, [], name);
      const tl = compileTimeline(sb, {}), cues = [], n = Math.ceil(tl.seconds * 30), only = new Set(Array.from({ length: 9 }, (_, i) => Math.floor(((i + 0.5) / 9) * n)));
      let drawn = 0, frames = 0;
      for (const svg of pages(tl, { ...stage(), only, cues })) { frames++; if (svg) { drawn++; assert.doesNotMatch(svg, /NaN|undefined|Infinity/, `${name} drew a broken number`); } }
      assert.equal(frames, n, name); assert.ok(drawn >= 8, name);
      for (const c of cues) { assert.ok(SFX[c.name], `${name} plays "${c.name}", which does not exist`); assert.ok(Number.isFinite(c.t)); }
    }
  });
}

test('same storyboard, same frames; a dry run hears the same sounds as a drawn one', () => {
  const sb = { ...board([{ say: 'He fell over again', do: [{ who: 'mascot', act: 'panic' }, { who: 'box', act: 'fall', on: 'mascot', at: 'again' }] }]), titleCard: true, remember: 'gravity wins' };
  sb.scenes.push({ card: { text: 'Later' } }, { ...sb.scenes[0], transition: 'wipe', tint: 'warn', place: 'HERE' });
  const voice = { s01b01: line('He fell over again', 2), s03b01: line('He fell over again', 2) };
  const run = (o) => { const cues = []; return { svgs: [...pages(compileTimeline(sb, voice), { ...stage(), cues, ...o })], cues }; };
  const only = new Set([30, 80, 110, 200, 260]);
  const a = run({ only }), b = run({ only }), dry = run({ draw: false });
  assert.deepEqual(a.svgs, b.svgs);
  assert.ok(a.svgs.filter(Boolean).length === 5 && a.svgs.filter(Boolean).every((s) => !/NaN|undefined/.test(s)));
  assert.equal(dry.svgs.length, a.svgs.length); assert.ok(dry.svgs.every((s) => s === null));
  assert.deepEqual(dry.cues, a.cues);
});

test('spokenLines lists every line once, with stable keys', () => {
  const sb = { title: 'x', outro: { say: 'bye' }, scenes: [{ beats: [{ say: 'a' }, { do: [] }, { say: 'b' }] }, { card: { text: 'c', say: 'd' } }] };
  assert.deepEqual(spokenLines(sb), [{ key: 's01b01', text: 'a' }, { key: 's01b03', text: 'b' }, { key: 's02b01', text: 'd' }, { key: 'outro', text: 'bye' }]);
});

test('the catalog lists everything the linter accepts', () => {
  const all = catalog();
  for (const t of [ACTOR_ACTS, PROP_ACTS, STAGE_ACTS]) for (const n of Object.keys(t)) assert.match(all, new RegExp(`^- ${n}: `, 'm'));
  assert.match(all, /## Tones\n- sarcastic: /); assert.match(all, /- database \(0\.\d+ x 0\.\d+\): /);
});

test('the example storyboard in the skill is valid', () => {
  const md = readFileSync(new URL('../skills/video/references/storyboard.md', import.meta.url), 'utf8');
  const sb = JSON.parse(md.match(/```json\r?\n([\s\S]+?)\r?\n```/)[1]);
  clean(sb);
});

test('the finished example is valid, warning-free, and nobody misses a cue', () => {
  const sb = JSON.parse(readFileSync(new URL('../skills/video/references/example.storyboard.json', import.meta.url), 'utf8'));
  assert.deepEqual(clean(sb).warnings, []);
  const voice = Object.fromEntries(spokenLines(sb).map(({ key, text: t }) => [key, line(t, t.split(' ').length * 0.42)]));
  assert.deepEqual(compileTimeline(sb, voice).notes, []);
});

test('## Video settings parse, and bad ones say what is allowed', () => {
  const d = parseDesign('## Video\ntone: Noir\ntts_model: gemini-3.8-flash-lite-tts\nrig: "box #8A8F98 one-eye"\ncaptions: off\n');
  assert.deepEqual(d.video, { ...DEFAULTS.video, tone: 'noir', ttsModel: 'gemini-3.8-flash-lite-tts', rig: 'box #8A8F98 one-eye', captions: 'off' });
  assert.throws(() => parseDesign('## Video\nmusic: loud\n'), /music must be on \| off, got "loud"/);
});

test('ffmpeg: the one on PATH, else the one npm fetched, else the command that fetches it', () => {
  const none = { env: {}, home: '/h', which: () => null, exists: () => false }, good = (bin) => ({ status: 0, stdout: `libx264 ${bin}` });
  const missing = findFfmpeg(none);
  assert.equal(missing.ok, false); assert.match(missing.install, /^npm install --prefix ".*\.show-me-how" ffmpeg-static$/); assert.ok(missing.note.includes(missing.install));
  assert.equal(findFfmpeg({ ...none, which: () => '/usr/bin/ffmpeg', run: good }).bin, '/usr/bin/ffmpeg');
  const fetched = findFfmpeg({ ...none, which: () => '/usr/bin/ffmpeg', exists: () => true, run: (bin) => (bin === '/usr/bin/ffmpeg' ? { status: 0, stdout: 'libopenh264' } : good(bin)) });
  assert.match(fetched.bin, /ffmpeg-static/, 'a build that cannot write H.264 is passed over');
  assert.equal(findFfmpeg({ env: { FFMPEG_PATH: '/x/ffmpeg' }, run: (bin) => ({ status: 0, stdout: `libx264 ${bin}` }) }).bin, '/x/ffmpeg');
});

test('a picture becomes a prop: paper around it is cleared, white inside it stays', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'smh-')), src = join(dir, 'pic.png');
  await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" fill="#fff"/><rect x="60" y="40" width="180" height="120" fill="#fff" stroke="#111" stroke-width="8"/></svg>')).png().toFile(src);
  const sb = board([{ do: [{ act: 'wait' }] }], { props: { pic: { is: 'image', src: 'pic.png', x: 0.7, w: 360, h: 300 } } });
  clean(sb);
  const st = await stageFor({ sb, design: { ...DEFAULTS }, cwd: dir, base: dir });
  const pic = st.images.get('pic.png'), { data, info } = await sharp(Buffer.from(pic.href.split(',')[1], 'base64')).raw().toBuffer({ resolveWithObject: true });
  assert.ok(info.width < 200 && info.height < 140, 'trimmed to the drawing');
  assert.equal(data[(Math.floor(info.height / 2) * info.width + Math.floor(info.width / 2)) * 4 + 3], 255, 'the inside is still solid');
  assert.match([...pages(compileTimeline(sb, {}), { ...st, only: new Set([3]) })][3], /<image x="-180\.0"/);
  assert.match(lintStoryboard(board([{ do: [] }], { props: { pic: { is: 'image' } } })).errors.join(), /an image needs "src"/);
  await assert.rejects(stageFor({ sb, design: { ...DEFAULTS }, cwd: dir, base: join(dir, 'nope') }), /image "pic\.png" not found/);
});

// Plays a storyboard without drawing it and returns the world at the end of its last scene.
function play(sb, until = Infinity) {
  const sc = compileTimeline(sb, {}).scenes.at(-1), w = new World(sc, { ...stage(), fps: 30 });
  const seen = []; for (let f = 0; f / 30 < Math.min(sc.t1 - sc.t0, until); f++) { w.step(); seen.push({ t: f / 30, x: w.actors.get('mascot').x, dir: w.actors.get('mascot').cur.lookX, box: { ...w.where('box'), spin: w.props.get('box')?.spin } }); }
  return { w, seen, clips: sc.clips };
}

test('pushing starts from behind the prop: no jump from one side to the other', () => {
  const sb = board([{ do: [{ who: 'mascot', act: 'push', what: 'box', to: 0.45 }] }]); clean(sb);
  const { seen, clips } = play(sb);
  assert.ok(clips[0].act === 'walk' && clips[0].c.to > 0.7, 'walks round to the far side first');
  for (let i = 1; i < seen.length; i++) assert.ok(Math.abs(seen[i].x - seen[i - 1].x) < 60, `jumped ${Math.round(seen[i].x - seen[i - 1].x)}px at ${seen[i].t.toFixed(2)}s`);
  assert.ok(Math.abs(seen.at(-1).box.x / 1920 - 0.45) < 0.01);
});

test('things can be thrown into a prop, put on top of one, and dropped on someone', () => {
  const props = { box: { is: 'box', x: 0.45 }, jar: { is: 'cache', x: 0.85 }, desk: { is: 'desk', x: 0.8 } };
  const into = play(board([{ do: [{ who: 'mascot', act: 'throw', what: 'box', to: 'jar' }] }], { props })).w;
  assert.equal(into.props.get('box').hidden, true, 'swallowed');
  const top = play(board([{ do: [{ who: 'mascot', act: 'grab', what: 'box' }, { who: 'mascot', act: 'drop', on: 'desk' }] }], { props })).w;
  const box = top.props.get('box'), desk = top.props.get('desk');
  assert.ok(Math.abs(box.y - desk.h) < 2 && Math.abs(box.x - desk.x) < 2, 'stands on the desk');
  const hit = play(board([{ do: [{ who: 'box', act: 'fall', on: 'mascot' }] }])).w;
  assert.equal(hit.actors.get('mascot').flat, 1); assert.ok(hit.props.get('box').z > hit.actors.get('mascot').z, 'on top of its victim');
});

test('acts on the same prop wait for each other unless they carry a cue', () => {
  const sb = board([{ do: [{ who: 'box', act: 'appear', how: 'drop' }, { who: 'mascot', act: 'carry', what: 'box', to: 0.4 }, { who: 'box', act: 'shake' }] }]); clean(sb);
  const at = Object.fromEntries(play(sb).clips.map((c) => [c.act, c]));
  assert.ok(at.grab.t0 >= at.appear.t0 + at.appear.T - 1e-6); assert.ok(at.shake.t0 >= at.carry.t0 + at.carry.T - 1e-6);
});

test('a bystander glances at what moves, then looks back at the camera', () => {
  const { seen } = play(board([{ do: [{ who: 'box', act: 'bounce', delay: 0.5 }], pause: 2 }]));
  assert.ok(Math.max(...seen.map((s) => s.dir)) > 0.8); assert.ok(Math.abs(seen.at(-1).dir) < 0.1);
});

test('`on` is a place when it names a prop and a switch when it is a number', () => {
  const sb = board([{ do: [{ act: 'wait' }] }], { props: { box: { is: 'box', x: 0.7 }, lamp: { is: 'bulb', on: 0, x: 0.2 }, mug: { is: 'mug', on: 'box' } } }); clean(sb);
  const { w } = play(sb);
  assert.equal(w.props.get('lamp').params.on, 0); assert.equal(w.props.get('lamp').y, 0);
  assert.ok(Math.abs(w.props.get('mug').y - w.props.get('box').h) < 2);
});

test('captions never run into the next line or past their scene', () => {
  const sb = { ...board([{ say: 'One line here.', pause: 0 }, { say: 'And the next one.', pause: 0 }], { hold: 0 }) };
  sb.scenes.push({ ...sb.scenes[0], id: 'b', beats: [{ say: 'A new scene.' }] }); clean(sb);
  const tl = compileTimeline(sb, Object.fromEntries(spokenLines(sb).map((l) => [l.key, line(l.text, 1.5)])));
  tl.captions.forEach((c, i) => { assert.ok(c.t1 > c.t0); if (tl.captions[i + 1]) assert.ok(c.t1 <= tl.captions[i + 1].t0 + 1e-9); });
});

test('a prop on another prop starts in its middle and comes off when it is moved', () => {
  const props = { desk: { is: 'desk', x: 0.7 }, mug: { is: 'mug', on: 'desk' } };
  const still = play(board([{ do: [{ act: 'wait' }] }], { props })).w;
  assert.ok(Math.abs(still.props.get('mug').x - still.props.get('desk').x) < 2);
  const moved = play(board([{ do: [{ who: 'mug', act: 'move', to: 0.3 }] }], { props })).w;
  assert.ok(Math.abs(moved.props.get('mug').x / 1920 - 0.3) < 0.02, `ended at ${moved.props.get('mug').x / 1920}`);
});

test('a set is written once and reused; the scene adds to it, overrides it or takes things away', () => {
  const sb = withSets({ title: 'T', sets: { kitchen: { place: 'KITCHEN', props: { oven: { is: 'machine', x: 0.8 }, cup: { is: 'mug', x: 0.5 } }, actors: { mascot: { x: 0.2 } } } }, scenes: [
    { set: 'kitchen', beats: [{ do: [{ act: 'wait' }] }] },
    { set: 'kitchen', props: { oven: { x: 0.7 }, cup: null, box: { is: 'box', x: 0.4 } }, beats: [{ do: [{ act: 'wait' }] }] },
  ] });
  clean(sb);
  assert.deepEqual(sb.scenes[1].props, { oven: { is: 'machine', x: 0.7 }, box: { is: 'box', x: 0.4 } });
  assert.deepEqual([sb.scenes[1].place, sb.scenes[1].actors.mascot.x], ['KITCHEN', 0.2]);
  assert.match(lintStoryboard(withSets({ title: 'T', sets: {}, scenes: [{ set: 'attic', beats: [{ do: [{ act: 'wait' }] }] }] })).errors.join(), /unknown set "attic"/);
});

test('a scene can open close up, and reset pulls back', () => {
  const sb = board([{ do: [{ act: 'reset', delay: 0.5 }], pause: 1.5 }], { camera: { on: 'box', to: 2 } }); clean(sb);
  const w = new World(compileTimeline(sb, {}).scenes[0], stage());
  w.step(); assert.ok(w.cam.zoom > 1.95 && Math.abs(w.cam.x - 0.7 * 1920) < 5, 'close from the first frame');
  for (let i = 0; i < 60; i++) w.step(); assert.ok(w.cam.zoom < 1.05);
  assert.match(lintStoryboard(board([{ do: [{ act: 'wait' }] }], { camera: { on: 'ghost' } })).errors.join(), /camera is where the scene opens/);
});

test('the preview says what is off the stage, what stands inside what, and when the length is wrong', async () => {
  const notes = async (extra, more = {}) => (await preview({ sb: { ...board([{ say: 'Nothing much happens here at all today.' }], extra), ...more }, design: DEFAULTS, cwd: '.', base: '.', out: join(mkdtempSync(join(tmpdir(), 'smh-notes-')), 's.png') })).notes.join('\n');
  assert.equal(await notes({}), '');
  assert.match(await notes({ props: { box: { is: 'box', x: 0.02 } } }), /box is \d+% outside the panel/);
  assert.match(await notes({ props: { box: { is: 'box', x: 0.32 } } }), /mascot and box stand in the same place/);
  assert.equal(await notes({ props: { box: { is: 'box', x: 0.32, behind: true } } }), '', 'behind on purpose');
  assert.match(await notes({}, { length: 60 }), /but "length" is 60 s: there is room/);
});

test('a film is as long as its explanation, and only a length that was asked for is held against it', () => {
  const words = (n) => Array.from({ length: Math.ceil(n / 20) }, (_, i) => ({ say: Array.from({ length: 20 }, (_, k) => `word${i}x${k}`).join(' '), do: [{ who: 'mascot', act: i % 2 ? 'nod' : 'stare' }] }));
  const scenes = (n) => { const all = words(n), out = []; while (all.length) out.push({ actors: { mascot: { x: 0.3 } }, beats: all.splice(0, 4) }); return out; };
  const said = (n, more = {}) => lintStoryboard({ title: 'T', scenes: scenes(n), ...more }).warnings.filter((w) => w.startsWith('length'));
  assert.deepEqual(said(400), [], 'nobody asked for a short one');
  // Films that were made: 504 words ran 221 s, 209 words 95 s, 117 words 63 s.
  assert.deepEqual([said(504, { length: 220 }), said(209, { length: 95 }), said(117, { length: 60 })].flat(), []);
  assert.match(said(400, { length: 60 }).join(), /400 spoken words make about 200 seconds, but "length" is 60.*about 120 words/);
  assert.deepEqual(said(1100), []);
  assert.match(said(1300).join(), /two films/);
  const errors = (length) => lintStoryboard({ title: 'T', scenes: scenes(20), length }).errors.join();
  assert.equal(errors(600), ''); assert.match(errors(601), /10\.\.600/);
});

test('things with lettering do not tumble; other things do', () => {
  const spin = (box) => { const { seen } = play(board([{ do: [{ who: 'mascot', act: 'throw', what: 'box', to: 0.9 }] }], { props: { box: { x: 0.5, ...box } } })); return Math.max(...seen.map((s) => Math.abs(s.box?.spin ?? 0))); };
  assert.equal(spin({ is: 'sticky', label: '6' }), 0); assert.ok(spin({ is: 'mug' }) > 90);
});

test('lettering is as big as its words, on the stage and for whoever walks up to it', () => {
  assert.ok(propBox('text', { label: '7' }).w < 130); assert.ok(propBox('text', { label: 'a much longer line' }).w > 500);
  assert.equal(propBox('box').w, 220); assert.equal(propBox('custom', { w: 90, h: 40 }).h, 40);
});

test('a program is looked for on PATH only, never in the folder we stand in', () => {
  const at = (path, platform, ...files) => findOnPath('ffmpeg', { env: { Path: path }, platform, exists: (f) => files.includes(f) });
  assert.equal(at('.;;C:\\tools;"D:\\my bin"', 'win32', '.\\ffmpeg.exe', 'ffmpeg.exe', 'D:\\my bin\\ffmpeg.exe'), 'D:\\my bin\\ffmpeg.exe');
  assert.equal(at('.::/usr/bin', 'linux', 'ffmpeg', './ffmpeg'), null);
  assert.equal(at('/opt/bin:/usr/bin', 'linux', '/usr/bin/ffmpeg'), '/usr/bin/ffmpeg');
});

test('a storyboard can only show pictures from its own folder, and a font cannot be a network path', async () => {
  const load = (src) => stageFor({ sb: board([{ do: [{ act: 'wait' }] }], { props: { pic: { is: 'image', src } } }), design: DEFAULTS, cwd: '.', base: tmpdir(), env: {} });
  for (const src of ['../../secret.png', '..\\x.png', '/etc/x.png', 'C:\\x.png', '\\\\server\\share\\x.png', '//server/share/x.png', 'notes.svg']) await assert.rejects(load(src), /own folder/, src);
  await assert.rejects(load('not-there.png'), /not found/);
  const dir = mkdtempSync(join(tmpdir(), 'smh-link-')), away = mkdtempSync(join(tmpdir(), 'smh-away-'));
  symlinkSync(away, join(dir, 'pics'), 'junction'); // the one kind of link Windows lets anybody make
  await assert.rejects(stageFor({ sb: board([{ do: [{ act: 'wait' }] }], { props: { pic: { is: 'image', src: 'pics/a.png' } } }), design: DEFAULTS, cwd: '.', base: dir, env: {} }), /is a link/);
  assert.throws(() => parseDesign('## Font\nlabels: \\\\server\\share\\a.ttf\n'), /network path/);
  assert.equal(parseDesign('## Font\nlabels: C:\\fonts\\a.ttf\n').font.labels, 'C:\\fonts\\a.ttf');
});

test('a render that goes wrong ends at once and says why', { timeout: 20_000, skip: !findFfmpeg().ok && 'no ffmpeg' }, async () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080"/>', dir = mkdtempSync(join(tmpdir(), 'smh-enc-'));
  await assert.rejects(encode({ frames: [svg, 'not a picture'], total: 2, out: join(dir, 'a.mp4'), fps: 30, width: 320 }));
  await assert.rejects(encode({ frames: Array(40).fill(svg), total: 40, out: join(dir, 'no', 'such', 'folder', 'a.mp4'), fps: 30, width: 320 }), /ffmpeg failed.*No such file/s);
});

test('an arm that starts behind the face never crosses an eye, and a facepalm still covers it', async () => {
  const eyeInk = async (pose) => { // share of dark pixels right where the far eye is
    const flow = parseRig(''), draw = (p) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-300 -400 600 450" width="600" height="450"><rect x="-300" y="-400" width="600" height="450" fill="#fff"/>${drawRig(flow, { ...NEUTRAL, ...p })}</svg>`)).greyscale().raw().toBuffer();
    const [bare, armed] = await Promise.all([draw({ ...pose, aL: 0, aR: 0 }), draw(pose)]);
    let eye = 0, lost = 0; for (let i = 0; i < bare.length; i++) { const x = i % 600, y = Math.floor(i / 600); if (bare[i] > 200 && Math.abs(x - 300) < 80 && y > 130 && y < 260) { eye++; if (armed[i] < 100) lost++; } }
    assert.ok(eye > 100, 'found the eyes'); return lost / eye;
  };
  for (const y of [-60, -120, -180, -240]) assert.equal(await eyeInk({ face: 0.9, rot: 14, aL: 1, aLx: 190, aLy: y, aR: 1, aRx: 190, aRy: y + 30 }), 0, `reaching across at ${y}`);
  assert.ok(await eyeInk({ aL: 1, aLx: -36, aLy: -150, aR: 1, aRx: 36, aRy: -150 }) > 0.3, 'hands on the face are drawn over it');
});

test('what the narrator says over a black card is on the card, unless the card says it already', () => {
  const at = (say, captions) => {
    const sb = { ...board([{ say: 'Hello.' }]) }; sb.scenes = [{ card: { text: 'One outage later', say } }, ...sb.scenes];
    const said = Object.fromEntries(spokenLines(sb).map(({ key, text: t }) => [key, line(t, 2)])), tl = compileTimeline(sb, said, stage());
    const n = Math.round((tl.lines[0].t0 + 0.5) * 30); for (const [i, svg] of [...pages(tl, { ...stage(), captions, only: new Set([n]) })].entries()) if (i === n) return svg;
  };
  const letters = (svg) => svg.split('<path d="M').length;
  assert.ok(letters(at('Somebody finally read the manual.', true)) > letters(at('Somebody finally read the manual.', false)));
  assert.equal(letters(at('One outage later.', true)), letters(at('One outage later.', false)));
});

test('a label on a tinted panel has an edge in the colour of the panel, not a white glow', () => {
  const shot = (tint) => { const tl = compileTimeline(board([{ do: [{ act: 'label', text: 'here', on: 'box' }] }], { tint }), {}); return [...pages(tl, { ...stage(), only: new Set([30]) })].filter(Boolean)[0]; };
  const edge = (svg) => /<path d="[^"]*" [^>]*fill="([^"]+)" stroke="\1" stroke-width="14\.?0?"/.exec(svg)?.[1];
  assert.equal(edge(shot()), '#ffffff'); const [, wash] = /height="940" fill="([^"]+)"/.exec(shot('warn')); assert.notEqual(wash, '#ffffff'); assert.equal(edge(shot('warn')), wash);
});

// Plays one beat (or several) without drawing and gives the world back at any second of the scene.
function perform(sc, ...beats) {
  const sb = { title: 'T', titleCard: false, cast: { mascot: 'mascot', clerk: 'box #8A8F98' }, scenes: [{ actors: { mascot: { x: 0.25 } }, ...sc, beats: beats.map((b) => (Array.isArray(b) ? { do: b } : b)) }] };
  assert.deepEqual(lintStoryboard(sb).errors, []);
  const scene = compileTimeline(sb, {}).scenes[0], world = new World(scene, stage({ mascot: '', clerk: 'box #8A8F98' })), at = (act) => { const c = scene.clips.find((q) => q.act === act); return (p) => c.t0 + c.T * p; };
  return { world, scene, at, until: (t) => { while (world.t < Math.min(t, scene.t1 - scene.t0) - 1e-6) world.step(); return world; } };
}
const STAGE_W = 1920, DESK = { desk: { is: 'desk', x: 0.6 }, mug: { is: 'mug', on: 'desk', x: 0.62 } };

test('something standing on a desk can hop, drop in, slide off and fall like anything else', () => {
  const rest = perform({ props: DESK }, [{ who: 'mug', act: 'wait' }]).until(9).prop('mug').y;
  const hop = perform({ props: DESK }, [{ who: 'mug', act: 'bounce' }]); assert.ok(hop.until(hop.at('bounce')(0.5)).prop('mug').y > rest + 50); assert.equal(hop.until(9).prop('mug').y, rest);
  const drop = perform({ props: { ...DESK, mug: { ...DESK.mug, hidden: true } } }, [{ who: 'mug', act: 'appear', how: 'drop' }]); assert.ok(drop.until(drop.at('appear')(0.2)).prop('mug').y > rest + 300); assert.equal(drop.until(9).prop('mug').y, rest);
  const anvil = perform({ props: { desk: DESK.desk, anvil: { is: 'anvil', on: 'desk', hidden: true } } }, [{ who: 'anvil', act: 'fall', on: 'mascot' }]).until(9); assert.ok(Math.abs(anvil.prop('anvil').x - anvil.actor('mascot').x) < 2); assert.equal(anvil.prop('anvil').y, 55);
  const slid = perform({ props: DESK }, [{ who: 'mug', act: 'move', to: 0.65 }], [{ who: 'desk', act: 'move', to: 0.4 }]).until(9); assert.equal(slid.prop('mug').y, rest, 'still on the desk'); assert.ok(Math.abs(slid.prop('mug').x / STAGE_W - 0.45) < 0.01, 'and goes where the desk goes');
  assert.equal(perform({ props: DESK }, [{ who: 'mug', act: 'move', to: 0.9 }], [{ who: 'mascot', act: 'stare' }]).until(9).prop('mug').y, 0, 'past the edge it is on the floor');
});

test('what stands on a prop moves with it in the same frame, and comes down when it goes away', () => {
  const push = perform({ props: DESK }, [{ who: 'mascot', act: 'push', what: 'desk', to: 0.8 }]);
  for (const p of [0.3, 0.5, 0.7, 1]) { const w = push.until(push.at('push')(p)); assert.ok(Math.abs(w.prop('mug').x - w.prop('desk').x - 0.02 * STAGE_W) < 1e-6, `at ${p}`); }
  for (const act of ['explode', 'vanish', 'topple']) { const w = perform({ props: DESK }, [{ who: 'desk', act }], [{ who: 'mascot', act: 'stare' }]).until(9); assert.equal(w.prop('mug').y, 0, act); assert.equal(w.prop('mug').hidden, false); }
});

test('hands let go of what is taken, tossed or blown up, and put one thing down before taking the next', () => {
  const props = { box: { is: 'box', x: 0.45 }, key: { is: 'key', x: 0.65 } }, actors = { mascot: { x: 0.25 }, clerk: { x: 0.85 } }, grab = { who: 'mascot', act: 'grab', what: 'box' };
  for (const then of [{ who: 'box', act: 'explode' }, { who: 'box', act: 'vanish' }, { who: 'box', act: 'toss', to: 0.8 }, { who: 'box', act: 'move', to: 0.8 }, { who: 'mascot', act: 'kick', what: 'box', to: 0.8 }, { who: 'clerk', act: 'grab', what: 'box' }]) {
    const w = perform({ props, actors }, [grab, then], [{ who: 'mascot', act: 'stare' }]).until(9), box = w.prop('box');
    assert.equal(w.actor('mascot').holding, null, JSON.stringify(then)); assert.ok(Math.abs(w.actor('mascot').cur.aL) < 0.1, 'arms down');
    if (then.to) { assert.ok(Math.abs(box.x / STAGE_W - 0.8) < 0.01); assert.equal(box.y, 0); }
    if (then.who === 'clerk') assert.equal(box.heldBy, w.actor('clerk'));
  }
  const both = perform({ props, actors }, [grab, { who: 'mascot', act: 'grab', what: 'key' }], [{ who: 'mascot', act: 'stare' }]).until(9);
  assert.equal(both.actor('mascot').holding, both.prop('key')); assert.equal(both.prop('box').y, 0); assert.equal(both.prop('box').rot, 0);
});

test('a rattle keeps the tilt a prop had, and the camera does not follow anybody out of the picture', () => {
  const w = perform({ props: { sign: { is: 'sign', x: 0.6, rot: 20 }, srv: { is: 'server', x: 0.8 } } }, [{ who: 'sign', act: 'shake' }, { who: 'srv', act: 'topple' }, { who: 'srv', act: 'shake' }], [{ who: 'mascot', act: 'stare' }]).until(9);
  assert.equal(w.prop('sign').rot, 20); assert.equal(w.prop('srv').rot, 90);
  const after = (act) => perform({ actors: { mascot: { x: 0.25 }, clerk: { x: 0.75 } } }, [{ act: 'zoom', on: 'clerk' }, { who: 'clerk', act }], [{ who: 'mascot', act: 'stare', for: 2 }]).until(9).cam;
  const left = after('exit'), gone = after('vanish');
  assert.ok(Math.abs(left.zoom - 1) < 0.02 && Math.abs(left.x - STAGE_W / 2) < 10, `the whole stage again: ${JSON.stringify(left)}`);
  assert.ok(gone.zoom > 1.5 && Math.abs(gone.x - 0.75 * STAGE_W) < 10, `still on the spot: ${JSON.stringify(gone)}`);
});

test('a melted mascot takes its antenna down with it', () => {
  const top = (melt) => Math.min(...[...drawRig(parseRig('box #8a8f98 antenna'), { ...NEUTRAL, melt }, { pen: makePen() }).matchAll(/<circle cx="[-\d.]+" cy="([-\d.]+)" r="10"/g)].map((m) => Number(m[1])));
  assert.ok(top(1) > top(0) + 120, `${top(0)} -> ${top(1)}`);
});

test('wrong kinds of values are named by lint, never thrown, drawn as nothing or waited for forever', () => {
  const act = (d) => board([{ do: [d] }]), prop = (p) => board([{ say: 'Hi.' }], { props: { box: { is: 'box', x: 0.7, ...p } } });
  const cases = [
    [act({ who: 'mascot', act: 'walk', to: 0.8, speed: 0 }), /"speed" must be a number from 50/], [act({ who: 'mascot', act: 'run', to: 0.8, speed: 2 }), /"speed"/], [act({ who: 'mascot', act: 'stare', for: 99999 }), /"for" must be a number from 0 to 30/],
    [act({ who: 'mascot', act: 'use', what: 'box', set: { opened: 1 } }), /has no knob "opened"/], [act({ who: 'mascot', act: 'use', what: 'box', set: { open: 'x' } }), /"open" must be a number/], [act({ who: 'box', act: 'set', delay: 'left' }), /"delay"/],
    [board([{ say: 'Hi.', pause: '0.8' }]), /beats\[0\]: "pause" must be a number/], [board([{ say: 'Hi.' }], { hold: '1' }), /"hold"/], [board([{ do: { who: 'mascot', act: 'wave' } }]), /"do" must be a list/], [board([{ do: [null] }]), /do\[0\]: must be an object/], [board({}), /needs beats/], [board([null]), /beats\[0\]: must be an object/],
    [board([{ say: 'Hi.' }], { actors: { mascot: null } }), /actors\.mascot: must be an object/], [board([{ say: 'Hi.' }], { props: { a: null } }), /props\.a: needs "is"/], [prop({ rot: '45' }), /"rot"/], [prop({ scale: 'big' }), /"scale"/], [prop({ y: 'big' }), /"y"/], [board([{ say: 'Hi.' }], { actors: { mascot: { scale: 0 } } }), /"scale"/],
    [{ ...board([{ say: 'Hi.' }]), outro: 'The end.' }, /outro: must be an object/],
  ];
  for (const [sb, why] of cases) assert.match(lintStoryboard(sb).errors.join('\n'), why, JSON.stringify(sb.scenes[0]).slice(0, 160));
  const advice = (sb) => lintStoryboard(sb).warnings.join('\n');
  assert.match(advice(board([{ say: 'Hi.', actions: [] }])), /a beat has no "actions"/);
  assert.match(advice(board([{ do: [{ who: 'mascot', act: 'wave' }] }], { actors: { mascot: { hidden: true } } })), /mascot is hidden, so nobody sees this "wave"/);
  assert.doesNotMatch(advice(board([{ do: [{ who: 'mascot', act: 'enter', from: 'left', to: 0.3 }, { who: 'mascot', act: 'wave' }] }], { actors: { mascot: { hidden: true } } })), /is hidden/);
});

test('a picture that is swapped in by an act is loaded too', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'smh-swap-')); for (const [f, c] of [['a.png', '#ff0000'], ['b.png', '#0000ff']]) await sharp({ create: { width: 40, height: 40, channels: 3, background: c } }).png().toFile(join(dir, f));
  const sb = board([{ do: [{ who: 'pic', act: 'set', src: 'b.png' }] }], { props: { pic: { is: 'image', x: 0.6, src: 'a.png' } } });
  assert.deepEqual([...(await stageFor({ sb, design: structuredClone(DEFAULTS), cwd: dir, base: dir, env: {} })).images.keys()], ['a.png', 'b.png']);
});

test('hands that push stop at the edge of the thing, so its name stays readable', () => {
  const w = perform({ props: { box: { is: 'box', x: 0.45, label: 'work' } } }, [{ who: 'mascot', act: 'push', what: 'box', to: 0.7 }]), a = w.until(w.at('push')(0.6)).actor('mascot');
  assert.ok(Math.max(a.cur.aLx, a.cur.aRx) < 170, `${a.cur.aLx} ${a.cur.aRx}`); assert.ok(Math.max(a.cur.aLy, a.cur.aRy) < -100);
});

test('a scene can change the tune: lint knows the names, the timeline knows the moment', () => {
  const scene = (extra) => ({ actors: { mascot: { x: 0.3 } }, beats: [{ do: [{ who: 'mascot', act: 'wave' }] }], ...extra });
  const sb = { title: 'x', scenes: [scene(), scene({ music: 'bright' }), scene(), { card: { text: 'later' }, music: 'none' }] };
  assert.deepEqual(lintStoryboard(sb).errors, []);
  const t = compileTimeline(sb, {});
  assert.deepEqual(t.music, [{ t: t.scenes[2].t0, mood: 'bright' }, { t: t.scenes[4].t0, mood: 'none' }], 'it plays on until the next change');
  assert.match(lintStoryboard({ title: 'x', scenes: [scene({ music: 'polka' })] }).errors.join(), /scenes\[0\].*unknown music "polka"/);
});

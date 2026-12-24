import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import sharp from 'sharp';
import { DEFAULTS } from '../scripts/lib/design.mjs';
import { drawPanels, lintPanels, strangerNote } from '../scripts/lib/video/panels.mjs';

const CLI = fileURLToPath(new URL('../scripts/panels.mjs', import.meta.url));
const run = async (...args) => JSON.parse((await promisify(execFile)(process.execPath, [CLI, ...args], { env: { ...process.env, GEMINI_API_KEY: '', OPENROUTER_API_KEY: '' } })).stdout);
const panel = (extra = {}) => ({ caption: 'The box moves.', actors: { mascot: { x: 0.2 } }, props: { box: { is: 'box', x: 0.4, label: 'work' } }, do: [{ who: 'mascot', act: 'push', what: 'box', to: 0.7 }], ...extra });
const book = (...panels) => ({ title: 'T', panels });
const tmp = () => mkdtempSync(join(tmpdir(), 'smh-panels-'));
const draw = async (b, extra = {}) => { const out = tmp(); return { out, ...(await drawPanels({ book: b, design: DEFAULTS, cwd: '.', base: '.', out, ...extra })) }; };
// share of dark pixels in a part of the picture, given as fractions
async function ink(file, l, t, w, h) {
  const m = await sharp(file).metadata(), box = { left: Math.round(l * m.width), top: Math.round(t * m.height), width: Math.round(w * m.width), height: Math.round(h * m.height) };
  const { data } = await sharp(file).extract(box).greyscale().raw().toBuffer({ resolveWithObject: true });
  return data.filter((v) => v < 90).length / data.length;
}

test('panels are drawn without a key, numbered, in the configured format, with the whole caption', async () => {
  const { out, panels } = await draw(book(panel(), panel({ caption: 'And then it does not.', do: [{ who: 'mascot', act: 'faint' }] })));
  assert.deepEqual(readdirSync(out), ['01.webp', '02.webp']);
  const m = await sharp(panels[0].out).metadata();
  assert.deepEqual([m.width, m.height, m.format], [1600, 900, 'webp']);
  assert.ok(await ink(panels[0].out, 0.3, 0.88, 0.4, 0.1) > 0.02, 'caption');
  assert.ok(await ink(panels[1].out, 0.1, 0.4, 0.4, 0.4) > 0.1, 'the mascot is in the picture');
  const png = await draw(book(panel()), { ext: 'png' }); assert.equal((await sharp(png.panels[0].out).metadata()).format, 'png');
});

test('a voice pinned for cartoons cannot stop a storybook', async () => {
  const design = { ...structuredClone(DEFAULTS), video: { ...DEFAULTS.video, tts: 'openrouter', captions: 'off' } }, out = tmp();
  const r = await drawPanels({ book: book(panel()), design, cwd: '.', base: '.', out });
  assert.ok(await ink(r.panels[0].out, 0.3, 0.88, 0.4, 0.1) > 0.02, 'and its captions setting does not apply');
});

test('the picture is taken in the middle of the act, or where "shot" says, and lettering is ready by then', async () => {
  const where = async (shot) => { const { panels } = await draw(book(panel({ do: [{ who: 'mascot', act: 'push', what: 'box', to: 0.85, ...(shot === undefined ? {} : { shot }) }] }))); return (await Promise.all([0, 1, 2, 3].map((i) => ink(panels[0].out, 0.1 + i * 0.2, 0.3, 0.2, 0.4)))).reduce((best, v, i, a) => (v > a[best] ? i : best), 0); };
  assert.ok(await where(0.05) < await where(), 'half way is further than the start');
  assert.ok(await where() < await where(1));
  // a hop is over in 0.4 s, an arrow takes longer to draw: the label must still be whole
  const label = async (acts) => ink((await draw(book(panel({ do: acts })))).panels[0].out, 0.3, 0.1, 0.3, 0.45);
  assert.ok(await label([{ who: 'mascot', act: 'blink' }, { who: 'box', act: 'bounce' }, { act: 'label', text: 'the work', on: 'box' }]) > await label([{ who: 'box', act: 'bounce' }]) + 0.003);
});

test('drawing is repeatable, and one panel can be redrawn alone', async () => {
  const b = book(panel(), panel({ do: [{ who: 'mascot', act: 'kick', what: 'box', to: 0.8 }] })), a = await draw(b), c = await draw(b, { only: [2] });
  assert.deepEqual(readdirSync(c.out), ['02.webp']);
  assert.ok((await sharp(a.panels[1].out).raw().toBuffer()).equals(await sharp(c.panels[0].out).raw().toBuffer()));
});

test('lint speaks about panels, and gives the advice a still needs', () => {
  const lint = (...p) => lintPanels(book(...p)), first = (r) => r.errors.join('\n');
  assert.deepEqual(lint(panel()), { errors: [], warnings: [] });
  assert.match(first(lint(panel({ do: [{ who: 'mascot', act: 'pusj', what: 'box' }] }))), /^panels\[0\]\.do\[0\]: .*Did you mean "push"/);
  assert.match(first(lint(panel(), panel({ props: { box: { is: 'bx' } } }))), /^panels\[1\]\.props\.box: unknown prop "bx"/m);
  assert.match(first(lint(panel({ caption: '' }))), /panels\[0\]: needs a "caption"/);
  assert.match(first(lint(panel({ beats: [] }))), /a panel has no beats/);
  assert.match(first(lint(panel({ do: [{ who: 'mascot', act: 'wave', shot: 3 }] }))), /"shot" is how far/);
  assert.match(first(lintPanels({})), /needs at least one panel/);
  const says = (r, re) => assert.match(r.warnings.join('\n'), re);
  says(lint(panel({ do: [{ act: 'label', text: 'x', on: 'box' }] })), /nobody does anything/);
  says(lint(panel(), panel()), /panels\[1\]: "push" was already the picture in panels\[0\]/);
  says(lint(panel({ caption: 'one two three four five six seven eight nine ten eleven twelve thirteen' })), /13 words/);
});

test('a mascot without a puppet is never silently drawn as Flow', () => {
  const pixel = { ...structuredClone(DEFAULTS), mascot: { ...DEFAULTS.mascot, name: 'Pixel', description: 'a squat robot' } };
  assert.match(strangerNote(book(panel()), pixel).join(), /Pixel has no puppet yet, so Flow was drawn/);
  assert.deepEqual(strangerNote({ ...book(panel()), cast: { mascot: 'box #8A8F98 one-eye' } }, pixel), []);
  assert.deepEqual(strangerNote(book(panel()), { ...pixel, video: { ...pixel.video, rig: 'box #8A8F98' } }), []);
  assert.deepEqual(strangerNote(book(panel()), DEFAULTS), []);
});

test('the command prints one JSON line: panels and a sheet, or what to fix', async () => {
  const dir = tmp(), file = join(dir, 'x.panels.json');
  writeFileSync(file, JSON.stringify({ sets: { room: { props: { box: { is: 'box', x: 0.6 } } } }, ...book({ caption: 'A set works here too.', set: 'room', actors: { mascot: { x: 0.2 } }, do: [{ who: 'mascot', act: 'point', at: 'box' }] }) }));
  const r = await run('--panels', file, '--out', dir, '--sheet', join(dir, 'sheet.png'), '--cwd', dir);
  assert.equal(r.ok, true, JSON.stringify(r)); assert.deepEqual(r.panels.map((p) => p.panel), [1]); assert.ok((await sharp(r.sheet).metadata()).width > 700);
  writeFileSync(file, JSON.stringify(book(panel({ actors: {} }))));
  const bad = await run('--panels', file, '--out', dir); assert.equal(bad.ok, false); assert.match(bad.errors.join(), /"mascot" is not on stage/);
  writeFileSync(file, '{'); assert.match((await run('--panels', file, '--lint')).stderr, /not valid JSON/);
});

test('notes say what is cut off or written over in the picture, and leave good panels alone', async () => {
  const notes = async (extra) => (await draw(book(panel(extra)))).panels[0].notes.join('\n');
  assert.equal(await notes({}), '');
  assert.match(await notes({ props: { sun: { is: 'custom', x: 0.5, y: 0.6, w: 200, h: 200, shapes: [{ d: 'M-100 0L0 -200L100 0Z' }] } }, do: [{ who: 'mascot', act: 'stare' }] }), /sun is \d+% above the top of the panel/);
  assert.match(await notes({ props: { sun: { is: 'custom', x: 0.99, w: 300, h: 200, shapes: [{ d: 'M-150 0L0 -200L150 0Z' }] } }, do: [{ who: 'mascot', act: 'stare' }] }), /sun is \d+% outside the panel/);
  assert.match(await notes({ actors: { mascot: { x: 0.3, scale: 1.9 } }, props: { box: { is: 'box', x: 0.5 } }, do: [{ who: 'mascot', act: 'stare' }, { act: 'label', text: 'the very long name', on: 'box', side: 'left' }] }), /the label "the very long name" is written across mascot/);
  assert.equal(await notes({ props: { light: { is: 'spotlight', x: 0.4, on: 1 } }, actors: { mascot: { x: 0.4 } }, do: [{ who: 'mascot', act: 'wave' }, { act: 'label', text: 'the star', on: 'mascot', side: 'right' }] }), '', 'a spotlight is meant to be there');
  assert.equal(await notes({ do: [{ who: 'mascot', act: 'exit', to: 'left', shot: 0.7 }] }), '', 'leaving the picture on purpose');
});

test('the command refuses a flag it does not know, and says which letters the font cannot write', async () => {
  const dir = tmp(), file = join(dir, 'b.json'); writeFileSync(file, JSON.stringify(book(panel({ caption: 'The box \u7bb1 moves.' }))));
  assert.match((await run('--panels', file, '--out', dir, '--width', '900')).stderr, /there is no --width/);
  assert.match((await run('--panels', file, '--lint')).warnings.join('\n'), /cannot write \u7bb1/);
  writeFileSync(join(dir, 'show-me-how.md'), '## Video\ntts: openrouter\n');
  assert.equal((await run('--panels', file, '--out', dir, '--cwd', dir)).ok, true, 'a voice pinned for cartoons, without its key, stops nothing here');
});

test('labels stay off whoever stands there, and above what somebody carries', async () => {
  const seen = async (extra) => { const sb = { title: 'T', titleCard: false, cast: { mascot: 'mascot' }, scenes: [{ actors: { mascot: { x: 0.35 } }, props: { lever: { is: 'lever', x: 0.47 }, box: { is: 'box', x: 0.75 } }, beats: [{ do: extra, pause: 1.2 }] }] }; const { stageFor, shotsAt } = await import('../scripts/lib/video/make.mjs'), { compileTimeline } = await import('../scripts/lib/video/timeline.mjs'); const timeline = compileTimeline(sb, {}); let got; await shotsAt({ timeline, stage: await stageFor({ sb, design: DEFAULTS, cwd: '.', base: '.', still: true }), times: [timeline.seconds - 0.3], inspect: (w) => { got = { label: w.lettering[0], body: w.bodies().find((b) => b.id === 'mascot'), box: w.bodies().find((b) => b.id === 'box') }; } }); return got; };
  const near = await seen([{ who: 'mascot', act: 'stare' }, { act: 'label', text: 'else: backend script', on: 'lever' }]);
  assert.ok(near.label.y + near.label.h / 2 < near.body.y - near.body.h / 2, 'over the head, not across the face');
  const held = await seen([{ who: 'mascot', act: 'grab', what: 'box' }, { act: 'label', text: 'npx skills add', on: 'mascot' }]);
  assert.ok(held.label.y + held.label.h / 2 < held.box.y - held.box.h / 2, 'over the box');
});

test('a shout is short, and one that hides somebody is reported', async () => {
  const b = book(panel({ actors: { mascot: { x: 0.3 } }, do: [{ who: 'mascot', act: 'stare' }, { act: 'word', text: 'no tool? run the script', x: 0.3, y: 0.45 }] }));
  assert.match(lintPanels(b).warnings.join('\n'), /5 words in a burst that is meant for one or two/);
  assert.match((await draw(b)).panels[0].notes.join('\n'), /the burst "no tool\? run the script" covers mascot/);
});

test('one panel redrawn alone still comes with the sheet of the whole story', async () => {
  const b = book(panel(), panel({ do: [{ who: 'mascot', act: 'kick', what: 'box', to: 0.8 }] })), dir = tmp(), size = async (only) => { const f = join(dir, 's.png'); await draw(b, { sheet: f, only }); return sharp(f).metadata().then((m) => `${m.width}x${m.height}`); };
  assert.equal(await size([2]), await size());
  const r = await draw(b, { sheet: join(dir, 't.png'), only: [2] }); assert.deepEqual(r.panels.map((p) => p.panel), [2]); assert.deepEqual(readdirSync(r.out), ['02.webp']);
});

test('a field a panel does not have is named in the words of a panel', () => {
  const said = lintPanels(book({ ...panel(), transition: 'slide', captoin: 'x' })).warnings.join('\n');
  assert.match(said, /a panel has no "transition".*It has: id, caption, place/); assert.match(said, /a panel has no "captoin"/); assert.doesNotMatch(said, /scene/);
  assert.doesNotMatch(lintPanels(book({ ...panel(), id: 'a', place: 'HERE', tint: 'flow', camera: { on: 'box', to: 1.4 } })).warnings.join('\n'), /has no/);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import sharp from 'sharp';
import { DEFAULTS } from '../scripts/lib/design.mjs';
import { clean, open, start } from '../scripts/lib/work.mjs';
import { pack, readSource } from '../scripts/lib/source.mjs';
import { drawPanels, readPanels } from '../scripts/lib/video/panels.mjs';
import { record } from '../scripts/lib/video/make.mjs';
import { writeWav, RATE } from '../scripts/lib/video/audio/wav.mjs';

const script = (name) => fileURLToPath(new URL(`../scripts/${name}`, import.meta.url));
const run = async (name, ...args) => JSON.parse((await promisify(execFile)(process.execPath, [script(name), ...args])).stdout.trim());
const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
const tmp = () => mkdtempSync(join(tmpdir(), 'smh-work-'));
const git = (dir, ...args) => spawnSync('git', args, { cwd: dir, encoding: 'utf8' }).stdout.trim();
const files = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath ?? e.path, e.name).slice(dir.length + 1).replaceAll('\\', '/')).filter((f) => !f.startsWith('.git/')).sort();
const picture = (file) => sharp({ create: { width: 60, height: 40, channels: 3, background: '#cc3300' } }).png().toFile(file);

const BOARD = { title: 'Short – “façade”', titleCard: false, cast: { mascot: 'mascot' }, sets: { room: { props: { box: { is: 'box', x: 0.7, label: 'work' } } } }, scenes: [{ set: 'room', actors: { mascot: { x: 0.3 } }, props: { pic: { is: 'image', src: 'pic.png', x: 0.5, y: 0.4 } }, beats: [{ say: 'Flow kicks the box.', do: [{ who: 'mascot', act: 'kick', what: 'box', to: 0.9 }] }] }] };
const BOOK = { title: 'Two – “panels”', cast: { mascot: 'mascot' }, panels: [
  { caption: 'It pushes the box.', actors: { mascot: { x: 0.3 } }, props: { box: { is: 'box', x: 0.6 } }, do: [{ who: 'mascot', act: 'push', what: 'box', to: 0.8 }] },
  { caption: 'It waves.', actors: { mascot: { x: 0.4 } }, props: { pic: { is: 'image', src: 'pic.png', x: 0.8 } }, do: [{ who: 'mascot', act: 'wave' }] }] };

test('a video run leaves the mp4 and nothing else, and the mp4 can be opened again', { skip: !hasFfmpeg && 'ffmpeg not installed' }, async () => {
  const repo = tmp(), home = tmp(), dir = join(repo, '.show-me-how', 'x-video'), board = join(dir, 'x.storyboard.json'), out = join(repo, 'docs', 'show-me-how', 'x', 'x.mp4');
  git(repo, 'init', '-q'); writeFileSync(join(repo, 'show-me-how.md'), '## Video\ntts: silent\ntone: plain\n'); git(repo, 'add', '.');
  assert.equal((await run('work.mjs', 'start', '--dir', dir, '--cwd', repo)).ok, true);
  writeFileSync(board, JSON.stringify(BOARD)); await picture(join(dir, 'pic.png'));
  const at = ['--storyboard', board, '--scratch', dir, '--cwd', repo];
  await run('video.mjs', 'preview', ...at, '--out', join(dir, 'sheet.png'));
  assert.doesNotMatch(git(repo, 'status', '--porcelain', '-uall'), /\.show-me-how\//, 'git never sees the work folder, not even when a run dies half way');
  const r = await run('video.mjs', 'render', ...at, '--out', out, '--draft'); assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.bytes, statSync(out).size); assert.equal(r.srt, null, 'the captions are in the picture');
  assert.equal(spawnSync('ffmpeg', ['-v', 'error', '-i', out, '-f', 'null', '-'], { encoding: 'utf8' }).stderr, '', 'players read it as before');
  const done = clean({ dir, made: out, cwd: repo, home }); assert.equal(done.ok, true, JSON.stringify(done)); assert.deepEqual(done.kept, ['x.mp4']);
  assert.deepEqual(files(repo), ['docs/show-me-how/x/x.mp4', 'show-me-how.md']); assert.equal(existsSync(join(repo, '.show-me-how')), false);
  // months later, from the mp4 alone
  start({ dir, cwd: repo }); const again = await run('work.mjs', 'open', '--from', out, '--out', board, '--cwd', repo); assert.equal(again.ok, true, JSON.stringify(again));
  assert.deepEqual(JSON.parse(readFileSync(board, 'utf8')), BOARD); assert.deepEqual(files(dir), ['pic.png', 'x.storyboard.json']);
  assert.equal((await run('video.mjs', 'lint', ...at)).ok, true);
});

test('subtitles are a file only when they are not in the picture', { skip: !hasFfmpeg && 'ffmpeg not installed' }, async () => {
  const dir = tmp(), board = join(dir, 'x.storyboard.json'), sb = structuredClone(BOARD); delete sb.scenes[0].props;
  writeFileSync(board, JSON.stringify({ ...sb, captions: false }));
  const { render, readStoryboard } = await import('../scripts/lib/video/make.mjs');
  const design = { ...DEFAULTS, video: { ...DEFAULTS.video, tts: 'gemini-api' } }, out = join(dir, 'x.mp4');
  const r = await render({ sb: readStoryboard(board).sb, design, cwd: dir, base: dir, voice: {}, music: 'none', out, scratch: join(dir, 's'), width: 320, env: { ...process.env, GEMINI_API_KEY: 'k' } }); // a narrator, but nothing to record
  assert.equal(r.srt, join(dir, 'x.srt')); assert.match(readFileSync(r.srt, 'utf8'), /Flow kicks the box\./);
});

test('panels carry what they were drawn from, as webp and as png', async () => {
  for (const ext of ['webp', 'png']) {
    const work = tmp(), dir = tmp(), file = join(work, 'panels.json'), cwd = tmp(), back = join(cwd, '.show-me-how', 'x', 'panels.json');
    writeFileSync(file, JSON.stringify(BOOK)); await picture(join(work, 'pic.png'));
    const { book, source } = readPanels(file);
    await drawPanels({ book, source, design: DEFAULTS, cwd: dir, base: work, out: dir, ext });
    assert.deepEqual(readdirSync(dir).sort(), [`01.${ext}`, `02.${ext}`]);
    const r = await open({ from: dir, out: back, cwd }); assert.equal(r.ok, true, JSON.stringify(r));
    assert.deepEqual(JSON.parse(readFileSync(back, 'utf8')), BOOK); const pixels = (d) => sharp(join(d, 'pic.png')).raw().toBuffer(); assert.deepEqual(await pixels(dirname(back)), await pixels(work));
  }
});

test('clean removes its own folder only, and only when the work is safe somewhere else', async () => {
  const repo = tmp(), home = tmp(), root = join(repo, '.show-me-how'), dir = join(root, 'a-video'), made = join(repo, 'a.mp4'), no = (o, why) => { const r = clean({ dir, made, cwd: repo, home, ...o }); assert.equal(r.ok, false); assert.match(r.stderr, why); };
  start({ dir, cwd: repo }); start({ dir: join(root, 'b'), cwd: repo }); writeFileSync(join(dir, 'notes.txt'), 'x');
  no({}, /a\.mp4 is not there/);
  writeFileSync(made, 'a film from somewhere else'); no({}, /does not carry its storyboard/);
  pack(made, { storyboard: BOARD }); mkdirSync(join(repo, 'src'));
  for (const bad of [repo, root, join(repo, 'src'), join(dir, 'deeper'), join(root, '..', 'src'), tmpdir()]) no({ dir: bad }, /only removes a folder directly inside/);
  assert.ok(existsSync(join(repo, 'src')) && existsSync(dir));
  assert.equal(clean({ dir, made, cwd: repo, home }).ok, true);
  assert.deepEqual([existsSync(dir), existsSync(join(root, 'b'))], [false, true], 'another run may still be busy');
  assert.equal(clean({ dir: join(root, 'b'), made, cwd: repo, home }).ok, true); assert.equal(existsSync(root), false);
  start({ dir, cwd: repo }); mkdirSync(join(dir, 'out')); await picture(join(dir, 'out', '01.png')); no({ made: join(dir, 'out') }, /inside the work folder/); no({ made: join(repo, 'src') }, /has no panels/);
  writeFileSync(join(repo, 'show-me-how.md'), 'x'); assert.deepEqual(clean({ dir, made: join(repo, 'show-me-how.md'), cwd: repo, home }).kept, ['show-me-how.md']);
  // a repo can bring a link with that name
  const other = tmp(), theirs = tmp(); mkdirSync(join(theirs, 'a-video')); writeFileSync(join(theirs, 'a-video', 'letter.txt'), 'x'); symlinkSync(theirs, join(other, '.show-me-how'), 'junction');
  no({ dir: join(other, '.show-me-how', 'a-video'), cwd: other }, /is a link/); assert.ok(existsSync(join(theirs, 'a-video', 'letter.txt')));
  assert.throws(() => start({ dir: join(other, '.show-me-how', 'x'), cwd: other }), /is a link/);
});

test('a film from a stranger cannot write outside the folder it is opened in', async () => {
  for (const name of ['../evil.png', 'C:\\evil.png', '/tmp/evil.png', 'run.mjs', 'a/../../evil.png']) {
    const dir = tmp(), film = join(dir, 'x.mp4'), out = join(dir, '.show-me-how', 'x', 'x.storyboard.json'); writeFileSync(film, Buffer.alloc(0)); pack(film, { storyboard: BOARD, files: { [name]: 'AAAA' } });
    await assert.rejects(open({ from: film, out, cwd: dir }), /will not write/, name); assert.deepEqual(files(dir), ['x.mp4']);
  }
  const plain = join(tmp(), 'y.mp4'); writeFileSync(plain, Buffer.from([0, 0, 0, 12, 102, 116, 121, 112, 1, 2, 3, 4])); assert.equal(await readSource(plain), null);
  await assert.rejects(open({ from: plain, out: join(dirname(plain), '.show-me-how', 'x', 'b.json'), cwd: dirname(plain) }), /was not made by show-me-how, or by a version before/);
});

test('links that a repo brings inside the work folder are never written through', async () => {
  const repo = tmp(), theirs = tmp(), film = join(repo, 'x.mp4'), dir = join(repo, '.show-me-how', 'x-video'); mkdirSync(dir, { recursive: true });
  writeFileSync(film, ''); pack(film, { storyboard: BOARD, files: { 'pics/a.png': 'AAAA' } }); symlinkSync(theirs, join(dir, 'pics'), 'junction');
  await assert.rejects(open({ from: film, out: join(dir, 'x.storyboard.json'), cwd: repo }), /pics is a link/);
  assert.throws(() => start({ dir, cwd: repo }), /pics is a link/, 'nor by the recordings and sheets that come later');
  assert.deepEqual([readdirSync(theirs), existsSync(join(dir, 'x.storyboard.json'))], [[], false], 'and nothing is half done');
  await assert.rejects(open({ from: theirs, out: join(repo, '.show-me-how', 'y', 'b.json'), cwd: repo }), /has no panels/);
  // the whole folder can be one, and open can be the first command to run
  const linked = tmp(); symlinkSync(theirs, join(linked, '.show-me-how'), 'junction');
  await assert.rejects(open({ from: film, out: join(linked, '.show-me-how', 'x', 'b.json'), cwd: linked }), /is a link/); await assert.rejects(open({ from: film, out: join(repo, 'src', 'b.json'), cwd: repo }), /only makes and only removes/);
  assert.deepEqual(readdirSync(theirs), []);
});

test('only pictures that were on stage travel with the result, whatever else a storyboard names', async () => {
  const work = tmp(), dir = tmp(), file = join(work, 'in', 'panels.json'); mkdirSync(join(work, 'in')); writeFileSync(join(work, 'secret.env'), 'KEY=1'); writeFileSync(join(work, 'in', 'notes.txt'), 'x');
  const book = structuredClone(BOOK); book.panels[1].props = {}; book.panels[0].props.box.src = '../secret.env'; book.panels[0].do[0].src = 'notes.txt'; writeFileSync(file, JSON.stringify(book));
  const { book: read, source } = readPanels(file); await drawPanels({ book: read, source, design: DEFAULTS, cwd: dir, base: dirname(file), out: dir, ext: 'webp' });
  assert.deepEqual(readSource(join(dir, '01.webp')).files, {});
});

test('a photo travels without what the camera wrote into it', async () => {
  for (const name of ['pic.jpg', 'pic.webp', 'pic.png']) {
    const work = tmp(), dir = tmp(), file = join(work, 'panels.json'), book = structuredClone(BOOK); book.panels[1].props.pic.src = name; writeFileSync(file, JSON.stringify(book));
    await sharp({ create: { width: 2000, height: 900, channels: 3, background: '#cc3300' } }).withExif({ IFD0: { Copyright: 'home address' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '52/1 30/1 0/1' } }).toFile(join(work, name));
    assert.ok((await sharp(join(work, name)).metadata()).exif, 'the photo has it');
    const { book: read, source } = readPanels(file); await drawPanels({ book: read, source, design: DEFAULTS, cwd: dir, base: work, out: dir, ext: 'webp' });
    const copy = Buffer.from(readSource(join(dir, '02.webp')).files[name], 'base64'), meta = await sharp(copy).metadata();
    assert.equal(meta.exif, undefined); assert.equal(copy.includes('home address'), false); assert.ok(meta.width <= 900, 'and no larger than it is drawn');
  }
});

test('recordings survive the clean-up for a week, so changing one line records one line', async () => {
  const repo = tmp(), home = tmp(), env = { GEMINI_API_KEY: 'k' }, dir = join(repo, '.show-me-how', 'x-video'), made = join(repo, 'x.mp4'), kept = join(home, '.show-me-how', 'voice');
  writeFileSync(made, ''); pack(made, { storyboard: BOARD });
  const speakFn = async ({ out }) => { writeWav(out, Float32Array.from({ length: RATE }, (_, i) => 0.3 * Math.sin(i / 20)), RATE); return { ok: true, out }; };
  const say = (text, o = {}) => record({ sb: { title: 'x', scenes: [{ beats: [{ say: text }] }] }, design: DEFAULTS, scratch: dir, env, speakFn, home, ...o });
  start({ dir, cwd: repo }); assert.equal((await say('Flow kicks the box.')).requests, 1);
  mkdirSync(kept, { recursive: true }); const old = join(kept, '0123456789ab.wav'), mine = join(kept, 'mine.txt'); for (const f of [old, mine]) { writeFileSync(f, 'x'); utimesSync(f, 1, 1); }
  writeWav(join(dir, 'voice', 'aaaaaaaaaaaa.wav'), new Float32Array(RATE), RATE); // a film without a narrator: a silence for every line
  assert.equal(clean({ dir, made, cwd: repo, home }).ok, true); assert.equal(readdirSync(kept).filter((f) => f.endsWith('.wav')).length, 1, 'the one with a voice in it'); assert.deepEqual([existsSync(old), existsSync(mine)], [false, true]);
  start({ dir, cwd: repo }); const r = await say('Flow kicks the box.'); assert.equal(r.requests, 0); assert.equal(r.failed.length, 0);
  assert.deepEqual(readdirSync(kept), ['mine.txt'], 'moved back, so a clip that is deleted because it sounds wrong is really gone');
});

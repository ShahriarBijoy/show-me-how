import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import sharp from 'sharp';

const CLI = fileURLToPath(new URL('../scripts/video.mjs', import.meta.url));
const run = async (...args) => { const { stdout } = await promisify(execFile)(process.execPath, [CLI, ...args]); const lines = stdout.trim().split('\n'); assert.equal(lines.length, 1, 'one JSON line on stdout'); return JSON.parse(lines[0]); };
const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;

// `tts: silent` keeps this offline and voiceless: same timeline, captions only.
function repo(sb) {
  const dir = mkdtempSync(join(tmpdir(), 'smh-video-'));
  writeFileSync(join(dir, 'show-me-how.md'), '## Video\ntts: silent\ntone: plain\n');
  const file = join(dir, 'x.storyboard.json'); writeFileSync(file, JSON.stringify(sb));
  return { dir, file, at: ['--storyboard', file, '--scratch', join(dir, 'scratch'), '--cwd', dir] };
}
const SHORT = { title: 'Short', titleCard: false, cast: { mascot: 'mascot' }, scenes: [{ actors: { mascot: { x: 0.3 } }, props: { box: { is: 'box', x: 0.7, label: 'work' } }, beats: [{ say: 'Flow kicks the box.', do: [{ who: 'mascot', act: 'kick', what: 'box', to: 0.9, at: 'kicks' }] }] }] };

test('lint, voice and preview speak one JSON line each, and a bad storyboard never throws', async () => {
  const good = repo(SHORT), bad = repo({ ...SHORT, scenes: [{ beats: [{ say: 'x', do: [{ who: 'nobody', act: 'walk' }] }] }] });
  const [lint, wrong, voice, missing] = await Promise.all([run('lint', ...good.at), run('lint', ...bad.at), run('voice', ...good.at), run('render', '--storyboard', good.file)]);
  assert.equal(lint.ok, true); assert.equal(wrong.ok, false); assert.match(wrong.errors.join(), /"nobody" is not on stage/);
  assert.deepEqual([voice.ok, voice.backend, voice.voice, voice.lines, voice.recorded, voice.estimatedUsd], [true, 'silent', 'none (text and music)', 1, 1, 0]);
  assert.equal(missing.ok, false); assert.match(missing.stderr, /--scratch/);
  const sheet = join(good.dir, 'sheet.png'), p = await run('preview', ...good.at, '--out', sheet);
  assert.equal(p.ok, true); assert.ok((await sharp(sheet).metadata()).width > 500);
});

test('render writes a video with picture and sound, subtitles, and records only what changed', { skip: !hasFfmpeg && 'ffmpeg not installed' }, async () => {
  const { dir, file, at } = repo(SHORT), out = join(dir, 'x.mp4');
  const r = await run('render', ...at, '--out', out, '--draft');
  assert.equal(r.ok, true, JSON.stringify(r)); assert.ok(existsSync(out)); assert.ok(r.sounds > 0);
  const probe = spawnSync('ffmpeg', ['-hide_banner', '-i', out, '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
  assert.match(probe, /Video: h264.*960x540.*30 fps/); assert.match(probe, /Audio: aac/);
  assert.ok(Number(/max_volume: (-?[\d.]+) dB/.exec(probe)[1]) > -30, 'not silent: music and effects are there');
  const [, m, s] = /Duration: \d+:(\d+):([\d.]+)/.exec(probe); assert.ok(Math.abs(Number(m) * 60 + Number(s) - r.seconds) < 0.15);
  assert.match(readFileSync(join(dir, 'x.srt'), 'utf8'), /Flow kicks the box\./);
  const sb = structuredClone(SHORT); sb.scenes[0].beats.push({ say: 'It was full.' }); writeFileSync(file, JSON.stringify(sb));
  assert.equal((await run('voice', ...at)).recorded, 1, 'the first line is reused');
  assert.equal(readdirSync(join(dir, 'scratch', 'voice')).length, 2);
});

test('a film that no longer says anything loses the subtitles of the version that did', { skip: !hasFfmpeg && 'ffmpeg not installed' }, async () => {
  const sb = structuredClone(SHORT); sb.scenes[0].beats = [{ do: [{ who: 'mascot', act: 'wave' }] }];
  const { dir, at } = repo(sb); writeFileSync(join(dir, 'x.srt'), 'the last version'); writeFileSync(join(dir, 'other.srt'), 'not ours');
  const r = await run('render', ...at, '--out', join(dir, 'x.mp4'), '--draft', '--draft');
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.srt, null);
  assert.equal(existsSync(join(dir, 'x.srt')), false); assert.equal(existsSync(join(dir, 'other.srt')), true);
});

test('a video that is open in a player is not lost work: the message says what to do and where the new one is', { skip: (!hasFfmpeg && 'ffmpeg not installed') || (process.getuid?.() === 0 && 'root may write anywhere') }, async () => {
  const { dir, at } = repo(SHORT), out = join(dir, 'x.mp4'); writeFileSync(out, 'the old one'); chmodSync(out, 0o444); // what a player's lock looks like from here
  const r = await run('render', ...at, '--out', out, '--draft'); chmodSync(out, 0o644);
  assert.equal(r.ok, false); assert.match(r.stderr, /cannot be replaced.*Close it and render again.*movie-\d+\.mp4$/);
  assert.equal(readFileSync(out, 'utf8'), 'the old one'); assert.ok(existsSync(/from (.+)$/.exec(r.stderr)[1]));
});

test('settings that look right but are not are caught before anything is recorded', async () => {
  const lint = async (extra) => run('lint', ...repo({ ...SHORT, ...extra }).at);
  const [off, empty, word, none, at] = await Promise.all([lint({ music: false }), lint({ music: '' }), lint({ captions: 'off' }), lint({ captions: false, music: 'none' }), (() => { const { dir, at } = repo(SHORT); return run('preview', ...at, '--out', join(dir, 's.png'), '--at', 'abc'); })()]);
  assert.equal(off.ok, true, 'music: false reads as no music'); assert.equal(none.ok, true);
  assert.match(empty.errors.join(), /unknown music/); assert.match(word.errors.join(), /captions: must be true or false/); assert.match(at.stderr, /--at takes seconds/);
});

test('a flag that does not exist is refused, not swallowed', async () => {
  const { dir, at } = repo(SHORT);
  for (const odd of [['--voice', 'Kore'], ['--no-captions'], ['--wdith', '3']]) { const r = await run('preview', ...at, '--out', join(dir, 's.png'), ...odd); assert.equal(r.ok, false); assert.match(r.stderr, new RegExp(`there is no ${odd[0]}\\b.*"captions": false`)); }
});

test('check finds the mistakes in show-me-how.md before anything is written', async () => {
  const check = async (line, env = {}) => { const { dir } = repo(SHORT); writeFileSync(join(dir, 'show-me-how.md'), `## Video\n${line}\n`); const { GEMINI_API_KEY, OPENROUTER_API_KEY, SHOW_ME_HOW_GEMINI_KEY, ...clean } = process.env; return JSON.parse((await promisify(execFile)(process.execPath, [CLI, 'check', '--cwd', dir], { env: { ...clean, ...env } })).stdout); };
  const key = { SHOW_ME_HOW_GEMINI_KEY: 'k' };
  const [tone, rig, voice, unheard, plugin, none] = await Promise.all([check('tone: funny'), check('rig: "triangle blue"'), check('voice: Bob', key), check('voice: Bob'), check('', key), check('')]);
  assert.match(tone.stderr, /Unknown tone "funny"/); assert.match(rig.stderr, /rig word "triangle"/); assert.match(voice.stderr, /Unknown voice "Bob"/);
  for (const r of [tone, rig, voice]) { assert.equal(r.ok, false); assert.equal(r.install, undefined, 'install means: ffmpeg is missing'); }
  assert.equal(unheard.stderr, undefined, 'with nobody speaking the voice does not matter');
  assert.deepEqual([plugin.backend, plugin.needsKey, none.backend, none.needsKey], ['gemini-api', false, 'silent', true], 'the key from /plugin configure gives a narrator');
});

test('letters the font does not have are reported, not dropped in silence', async () => {
  const lint = async (extra) => (await run('lint', ...repo({ ...SHORT, ...extra }).at)).warnings.filter((w) => /^text:/.test(w));
  const [plain, japanese, odd, stylish] = await Promise.all([lint({ title: 'Déjà vu — “façade” → żółć, привет' }), lint({ title: 'キャッシュ' }), lint({ title: 'Ship it 🚀' }), lint({ style: 'ドライ' })]);
  assert.deepEqual(plain, []); assert.deepEqual(stylish, [], 'the style is never drawn');
  assert.match(japanese[0], /Caveat-Regular\.ttf cannot write キ.*labels:/); assert.match(odd[0], /cannot write 🚀,/);
});

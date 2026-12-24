#!/usr/bin/env node
// The cartoon studio behind /show-me-how:video. Every command prints one JSON line on stdout
// (except `catalog`, which prints text) and exits 0; read success from `ok`, like backend.mjs.
//
//   node scripts/video.mjs check   [--cwd REPO]
//   node scripts/video.mjs catalog [acts|props|sounds|tones]
//   node scripts/video.mjs mascot  --out sheet.png [--cwd REPO]          the mascot as a puppet
//   node scripts/video.mjs lint    --storyboard S.json
//   node scripts/video.mjs voice   --storyboard S.json --scratch DIR [--cwd REPO]
//   node scripts/video.mjs preview --storyboard S.json --scratch DIR --out sheet.png [--at 3.2,7] [--cwd REPO]
//   node scripts/video.mjs render  --storyboard S.json --scratch DIR --out movie.mp4 [--draft] [--cwd REPO]
//
// check, voice, preview and render also take --tts BACKEND and --tts-model ID, for one run only.
// Voice, tone, music and captions are fields of the storyboard, not flags.
import { dirname, resolve } from 'node:path';
import { loadDesign } from './lib/design.mjs';

const [, , cmd, ...rest] = process.argv;
const opt = {}, words = [];
for (let i = 0; i < rest.length; i++) {
  if (!rest[i].startsWith('--')) { words.push(rest[i]); continue; }
  const k = rest[i].slice(2); opt[k] = rest[i + 1] === undefined || rest[i + 1].startsWith('--') ? true : rest[++i];
}
const COMMANDS = ['check', 'catalog', 'mascot', 'lint', 'voice', 'preview', 'render'];
if (!COMMANDS.includes(cmd)) { console.error(`usage: video.mjs ${COMMANDS.join(' | ')}  (see the top of scripts/video.mjs)`); process.exit(2); }

// the key saved with /plugin configure, see session-env.mjs
if (process.env.SHOW_ME_HOW_GEMINI_KEY) process.env.GEMINI_API_KEY = process.env.SHOW_ME_HOW_GEMINI_KEY;

const FLAGS = ['cwd', 'out', 'storyboard', 'scratch', 'at', 'draft', 'tts', 'tts-model'];
const say = (o) => console.log(JSON.stringify(o));
const need = (...names) => { for (const n of names) if (typeof opt[n] !== 'string') throw new Error(`${cmd} needs --${n}`); };

async function main() {
  const odd = Object.keys(opt).filter((k) => !FLAGS.includes(k));
  if (odd.length) throw new Error(`there is no --${odd.join(', --')}. Flags: ${FLAGS.map((f) => `--${f}`).join(' ')}. Voice, tone, music and captions go in the storyboard: "voice": "Kore", "tone": "noir", "music": "none", "captions": false`);
  const cwd = resolve(typeof opt.cwd === 'string' ? opt.cwd : process.cwd());
  if (cmd === 'catalog') { const { catalog } = await import('./lib/video/catalog.mjs'); process.stdout.write(catalog(words[0])); return; }
  const design = loadDesign(cwd), M = await import('./lib/video/make.mjs');
  if (typeof opt.tts === 'string') design.video.tts = opt.tts;
  if (typeof opt['tts-model'] === 'string') design.video.ttsModel = opt['tts-model'];
  if (cmd === 'check') {
    const { findFfmpeg } = await import('./lib/video/render.mjs');
    const ff = findFfmpeg(), tts = M.pickTts(design, process.env); M.checkDesign(design, tts, cwd);
    return say({ ok: ff.ok, ffmpeg: ff.note, ...(ff.install ? { install: ff.install } : {}), voice: tts.note, backend: tts.name, needsKey: !!tts.needsKey, tone: design.video.tone || null, mascot: design.mascot.name, rig: design.video.rig || null });
  }
  if (cmd === 'mascot') { need('out'); return say({ ok: true, ...(await M.mascotSheet({ design, out: resolve(opt.out) })) }); }
  need('storyboard');
  const { sb, source, errors, warnings } = M.readStoryboard(resolve(opt.storyboard));
  if (!errors.length) warnings.push(...M.missingLetters({ sb, design, cwd }));
  if (cmd === 'lint' || errors.length) return say({ ok: !errors.length, errors, warnings });
  need('scratch');
  const scratch = resolve(opt.scratch), base = dirname(resolve(opt.storyboard));

  if (cmd === 'voice') {
    const r = await M.record({ sb, design, scratch });
    return say({ ok: !r.failed.length, backend: r.tts.name, model: r.tts.model, voice: M.voiceName(r), tone: r.cast.tone.id, lines: r.lines, recorded: r.recorded, requests: r.requests, estimatedUsd: Number(r.usd.toFixed(4)), seconds: Number(Object.values(r.voice).reduce((a, v) => a + v.seconds, 0).toFixed(1)), warnings: [...warnings, ...r.warnings], failed: r.failed });
  }
  need('out');
  if (cmd === 'preview') {
    // uses recordings that exist and guesses the rest, so the pictures can be checked before any TTS
    const voice = await M.recorded({ sb, design, scratch });
    const at = typeof opt.at === 'string' ? opt.at.split(',').map(Number) : null;
    if (at?.some((t) => !(t >= 0))) throw new Error(`--at takes seconds, like 3.2,7 (got "${opt.at}")`);
    return say({ ok: true, ...(await M.preview({ sb, design, cwd, base, voice, out: resolve(opt.out), at })), warnings });
  }
  const ff = (await import('./lib/video/render.mjs')).findFfmpeg(); if (!ff.ok) throw new Error(ff.note); // before anything is recorded
  const r = await M.record({ sb, design, scratch });
  if (r.failed.length) return say({ ok: false, backend: r.tts.name, stderr: `${r.failed.length} of ${r.lines} lines could not be recorded: ${r.failed[0].stderr}`, failed: r.failed });
  const t0 = Date.now();
  const done = await M.render({ sb, source, design, cwd, base, voice: r.voice, music: r.cast.music, out: resolve(opt.out), scratch, width: opt.draft ? 960 : 1920, onProgress: (n, total) => process.stderr.write(`\r${Math.round((n / total) * 100)}% `) });
  say({ ok: true, backend: r.tts.name, voice: M.voiceName(r), tone: r.cast.tone.id, estimatedUsd: Number(r.usd.toFixed(4)), ...done, tookSeconds: Math.round((Date.now() - t0) / 1000), warnings: [...warnings, ...r.warnings] });
}

main().catch((err) => say({ ok: false, stderr: err.message }));

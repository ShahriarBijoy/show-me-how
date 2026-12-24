import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';
import sharp from 'sharp';
import { pack, picturesOf } from '../source.mjs';
import { fetchVoice } from '../work.mjs';
import { drawRig, NEUTRAL, parseRig } from './rig.mjs';
import { MOODS, STAGE } from './acts.mjs';
import { makePen } from './draw.mjs';
import { overlap } from './fx.mjs';
import { makeText, DEFAULT_FONT_FILE } from './text.mjs';
import { castOf, lintStoryboard } from './storyboard.mjs';
import { compileTimeline, spokenLines, toSrt } from './timeline.mjs';
import { pages } from './page.mjs';
import { contactSheet, encode, findFfmpeg, still } from './render.mjs';
import { alignWords, weigh } from './audio/align.mjs';
import { planTakes, speakTake } from './audio/takes.mjs';
import { hasWords, tokenize } from './audio/text.mjs';
import { detectTts, estimateSeconds, plainText, speak } from './audio/tts.mjs';
import { resolveTone, resolveVoice } from './audio/voices.mjs';
import { readWav, writeWav, RATE } from './audio/wav.mjs';

export const FPS = 30;
const VOICE_LANES = 3; // parallel TTS calls: enough to be quick, few enough for a free-tier key

// `"sets": { "kitchen": { "props": {...} } }` + `"set": "kitchen"` in a scene: the same place twice without
// writing it twice. What the scene says itself wins; `null` takes something away.
export function withSets(sb) {
  if (!sb?.sets || !Array.isArray(sb.scenes)) return sb;
  const merge = (a = {}, b = {}) => Object.fromEntries(Object.entries({ ...a, ...b }).filter(([, v]) => v !== null).map(([k, v]) => [k, a[k] && b[k] ? { ...a[k], ...b[k] } : v]));
  return { ...sb, scenes: sb.scenes.map((sc) => { const set = sb.sets[sc?.set]; return set ? { ...set, ...sc, set: undefined, props: merge(set.props, sc.props), actors: merge(set.actors, sc.actors) } : sc; }) };
}

export function readStoryboard(file) {
  let source;
  try { source = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { throw new Error(`${file} is not valid JSON: ${e.message}`); }
  const sb = withSets(source), { errors, warnings } = lintStoryboard(sb);
  return { sb, source, errors, warnings };
}

const pickTts = (design, env) => detectTts({ pinned: design.video.tts, model: design.video.ttsModel, env });

// Voice, style and music for this video: the storyboard wins, then show-me-how.md, then the tone.
export function casting(sb, design, tts) {
  const tone = resolveTone(sb.tone || design.video.tone || undefined);
  return { tone, voice: resolveVoice(sb.voice || design.video.voice || '', tone, { backend: tts.name, model: tts.model }), style: sb.style ?? tone.style, music: sb.music === false ? 'none' : sb.music ?? (design.video.music === 'off' ? 'none' : tone.music) };
}

// What to call the voice that was really heard: only Google's backends have named voices.
export const voiceName = (r) => (['gemini-api', 'openrouter'].includes(r.tts.name) ? r.cast.voice : r.tts.name === 'silent' ? `none (text${r.cast.music === 'none' ? ' only' : ' and music'})` : 'the voice built into this computer');

// Mistakes in show-me-how.md, found before a storyboard is written and not after.
export function checkDesign(design, tts, cwd) {
  parseRig(design.video.rig); makeText(fontOf(design, cwd));
  resolveVoice(design.video.voice || '', resolveTone(design.video.tone || undefined), { backend: tts.name, model: tts.model });
}

const fontOf = (design, cwd) => (/\.(ttf|otf)$/i.test(design.font.labels) ? resolve(cwd, design.font.labels) : DEFAULT_FONT_FILE);

// Letters the font does not have would simply not be in the picture. Returns warnings.
export function missingLetters({ sb, design, cwd, env = process.env }) {
  const silent = pickTts(design, env).name === 'silent', all = new Set(), { missing } = makeText(fontOf(design, cwd));
  const spoken = silent || (sb.captions ?? design.video.captions !== 'off');
  JSON.stringify(sb, (k, v) => {
    if (['src', 'style', 'voice', 'cast', 'at', 'when', 'who', 'act'].includes(k) || (k === 'say' && !spoken)) return undefined;
    if (typeof v === 'string') for (const ch of missing(k === 'say' ? plainText(v) : v)) all.add(ch);
    return v;
  });
  if (!all.size) return [];
  return [`text: ${basename(fontOf(design, cwd))} cannot write ${[...all].slice(0, 12).join(' ')}${all.size > 12 ? ` and ${all.size - 12} more` : ''}, so they are left out of the picture. Write it another way, or set "labels:" under "## Font" in show-me-how.md to the path of a .ttf or .otf that has them (a Noto font, for example)`];
}

// A clip far off the pace of the others has words missing, or words that are not its own. Nobody reads
// along while a video is made, so it is named. (A list, one word at a time, takes twice as long as usual.)
function oddOnes(lines, voice) {
  const said = [...new Map(lines.filter((l) => voice[l.key] && hasWords(l.text)).map((l) => [l.text, { ...voice[l.key], text: l.text, usual: Math.max(estimateSeconds(l.text), 0.24 * tokenize(l.text).tokens.reduce((n, t) => n + weigh(t.word), 0)) }])).values()]; // by its letters as well: "0x80070005" is one word
  const pace = said.map((l) => l.seconds / l.usual).sort((a, b) => a - b)[said.length >> 1], off = ({ seconds, usual }) => Math.abs(seconds - usual * pace) > 1.5 && (seconds > usual * pace * 2.5 || seconds < usual * pace * 0.4);
  return said.length < 3 ? [] : said.filter(off).map((l) => `"${l.text}" takes ${l.seconds.toFixed(1)} s, but at the pace of the other lines it should take ${(l.usual * pace).toFixed(1)} s: listen to ${l.file}, and delete it to have it read again`);
}

// Records every spoken line into one file per line, named by its content: editing one joke
// re-records one line. Returns { voice: { key: { seconds, words, file } }, ... }.
export async function record({ sb, design, scratch, env = process.env, speakFn = speak, home }) {
  const tts = pickTts(design, env), cast = casting(sb, design, tts), dir = join(scratch, 'voice');
  mkdirSync(dir, { recursive: true });
  const lines = spokenLines(sb), voice = {}, failed = [], warnings = [];
  const fileFor = (text) => join(dir, `${createHash('sha256').update(JSON.stringify([tts.name, tts.model, cast.voice, cast.style, text])).digest('hex').slice(0, 12)}.wav`);
  // One entry per different text: a line said twice is recorded once.
  // A recording that does not read (a run that died while writing it) counts as missing.
  const usable = (file) => { fetchVoice(file, home); try { return readWav(file).samples.length > 0; } catch { return false; } };
  const missing = [...new Set(lines.map((l) => l.text))].map((text) => ({ text, out: fileFor(text) })).filter(({ out, text }) => {
    if (usable(out)) return false;
    if (hasWords(text)) return true;
    writeWav(out, new Float32Array(Math.round(Math.max(0.6, estimateSeconds(text)) * 24000)), 24000); // "...": a silence, and nothing to ask a voice for
    return false;
  });
  // Google counts requests (ten a day on the free tier), so it reads the script in as few takes as
  // possible. The computer's own voice has no such limit and is more exact line by line.
  const takes = ['gemini-api', 'openrouter'].includes(tts.name) ? planTakes(missing) : missing.map((l) => [l]);
  const wrong = new Map();
  let usd = 0, fresh = 0, requests = 0, next = 0;
  const work = async () => {
    while (next < takes.length) {
      const take = takes[next++];
      const r = await speakTake({ lines: take, speakFn, backend: tts.name, voice: cast.voice, style: cast.style, model: tts.model, env });
      requests += r.requests;
      r.results.forEach((x, i) => { if (x.ok) fresh++; else wrong.set(take[i].text, x.stderr); usd += x.estimatedUsd ?? 0; });
      warnings.push(...r.warnings);
    }
  };
  await Promise.all(Array.from({ length: VOICE_LANES }, work));
  for (const { key, text } of lines) {
    if (wrong.has(text)) { failed.push({ key, text, stderr: wrong.get(text) }); continue; }
    const file = fileFor(text), { samples, sampleRate } = readWav(file);
    voice[key] = { file, seconds: samples.length / sampleRate, words: alignWords(text, samples, sampleRate) };
  }
  return { tts, cast, voice, failed, warnings: [...warnings, ...oddOnes(lines, voice)], recorded: fresh, requests, lines: lines.length, usd };
}

// The recordings that already exist for this exact storyboard; makes no new ones.
export const recorded = ({ sb, design, scratch, env = process.env }) => record({ sb, design, scratch, env, speakFn: async () => ({ ok: false, stderr: 'not recorded' }) }).then((r) => r.voice);

// Lines that are not recorded yet get a reading-time guess, so a preview works before any audio.
function withGuesses(sb, voice) {
  const all = { ...voice };
  for (const { key, text } of spokenLines(sb)) if (!all[key]) { const seconds = estimateSeconds(text); all[key] = { seconds, words: alignWords(text, new Float32Array(Math.round(seconds * 8000)), 8000), guessed: true }; }
  return all;
}

// Clears the white paper around a drawing, working inwards from the edges, so the picture sits on the
// stage like something drawn there. White *inside* its outline stays: that is the object itself.
function clearPaper(data, width, height) {
  const low = (i) => Math.min(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]), seen = new Uint8Array(width * height), todo = [];
  const visit = (x, y) => { const i = y * width + x; if (x >= 0 && y >= 0 && x < width && y < height && !seen[i] && low(i) > 225) { seen[i] = 1; todo.push(i); } };
  for (let x = 0; x < width; x++) { visit(x, 0); visit(x, height - 1); }
  for (let y = 0; y < height; y++) { visit(0, y); visit(width - 1, y); }
  while (todo.length) { const i = todo.pop(), x = i % width, y = (i - x) / width; data[i * 4 + 3] = 0; visit(x + 1, y); visit(x - 1, y); visit(x, y + 1); visit(x, y - 1); }
}

// Shrunk once here instead of on every frame.
async function loadImages(sb, base) {
  const images = new Map();
  // the ones on stage, and the ones an act swaps in later
  const swapped = (sc) => (sc.beats ?? []).flatMap((b) => b.do ?? []).map((d) => (d.act === 'set' ? { id: d.who, src: d.src } : d.act === 'use' ? { id: d.what, src: d.set?.src } : {})).filter((q) => q.src && sc.props?.[q.id]?.is === 'image').map((q) => [q.id, { is: 'image', src: q.src }]);
  for (const sc of sb.scenes) for (const [id, p] of [...Object.entries(sc.props ?? {}), ...swapped(sc)]) {
    if (p.is !== 'image' || images.has(p.src)) continue;
    // a storyboard can come from a repo or a pull request, so it may only name pictures lying next to it
    if (/^[\\/]|^\w:|(^|[\\/])\.\.([\\/]|$)/.test(p.src) || !/\.(png|jpe?g|webp)$/i.test(p.src)) throw new Error(`props.${id}: image "${p.src}" must be a png, jpg or webp in the storyboard's own folder`);
    // links are refused before anything follows them: they can point at another drive or a network share
    let file = resolve(base);
    for (const part of p.src.split(/[\\/]/)) {
      const st = lstatSync(file = join(file, part), { throwIfNoEntry: false });
      if (!st) throw new Error(`props.${id}: image "${p.src}" not found (looked in ${base})`);
      if (st.isSymbolicLink()) throw new Error(`props.${id}: image "${p.src}" is a link; put the picture itself in the storyboard's own folder`);
    }
    const small = () => sharp(file).resize({ width: 900, height: 700, fit: 'inside', withoutEnlargement: true });
    const { data, info } = await small().ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    clearPaper(data, info.width, info.height);
    const png = await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).trim().png().toBuffer({ resolveWithObject: true });
    const copy = await small().toFormat(extname(file).slice(1).toLowerCase().replace('jpg', 'jpeg'), { quality: 92 }).toBuffer(); // for source.mjs
    images.set(p.src, { copy, href: `data:image/png;base64,${png.data.toString('base64')}`, w: png.info.width, h: png.info.height });
  }
  return images;
}

// `still` is for a storybook panel: always captioned, nobody mid-blink, and no voice to ask about.
export async function stageFor({ sb, design, cwd, base, env = process.env, still = false }) {
  const cast = castOf(sb);
  const rigs = Object.fromEntries(Object.entries(cast).map(([id, r]) => [id, parseRig(r === 'mascot' ? design.video.rig : r)]));
  const lead = Object.keys(cast).find((k) => cast[k] === 'mascot') ?? Object.keys(cast)[0];
  return { rigs, lead, text: makeText(fontOf(design, cwd)), colors: { ink: '#111111', paper: '#ffffff', ...design.colors }, defaults: { mood: sb.mood }, fps: FPS, still, captions: still || pickTts(design, env).name === 'silent' || (sb.captions ?? design.video.captions !== 'off'), // with nobody talking, the words have to be somewhere
    images: await loadImages(sb, base) };
}

// Moments worth looking at: the middle of every beat, plus just after each big act lands.
export function keyMoments(tl, max = 24) {
  const ts = [];
  for (const s of tl.scenes) {
    if (s.kind !== 'stage') { ts.push(s.t0 + (s.t1 - s.t0) * 0.6); continue; }
    for (const l of s.lines) ts.push(l.t0 + (l.t1 - l.t0) * 0.75);
    for (const b of s.beats) if (b.silent) ts.push(...(b.t1 - b.t0 > 2.5 ? [0.4, 0.95] : [0.8]).map((p) => b.t0 + (b.t1 - b.t0) * p));
    for (const c of s.clips) if (['fall', 'topple', 'explode', 'faint', 'trip', 'throw', 'toss', 'panic', 'push', 'use', 'word', 'stare', 'zoom', 'celebrate', 'melt'].includes(c.act)) ts.push(s.t0 + c.t0 + c.T * 0.7);
  }
  const sorted = ts.sort((a, b) => a - b).filter((t, i, a) => !i || t - a[i - 1] > 0.35);
  while (sorted.length > max) { let k = 1; for (let i = 1; i < sorted.length - 1; i++) if (sorted[i + 1] - sorted[i - 1] < sorted[k + 1] - sorted[k - 1]) k = i; sorted.splice(k, 1); }
  return sorted;
}

// What a person would circle on the contact sheet: things half outside the picture, and things
// standing inside each other. Said in words, because an author who cannot see the sheet well still
// has to fix it. Whatever is moving, falling, carried or deliberately behind is left alone, except in
// a still: there nothing moves on, so what is cut off stays cut off.
export function layoutNotes({ still = false } = {}) {
  const notes = new Map();
  const inspect = (world, sc, t) => {
    const things = [
      ...[...world.actors.values()].filter((a) => !a.hidden && !a.flat && !a.melted && !a.down && (still || Math.abs(a.vx) < 40) && !world.clips.some((c) => c.who === a.id && c.started && !c.done && ['enter', 'exit', 'peek'].includes(c.act))).map((a) => ({ id: a.id, actor: a })),
      ...[...world.props.values()].filter((o) => !['custom', 'text', 'image', 'spotlight'].includes(o.is) && !o.hidden && !o.heldBy && !o.flight && o.alpha > 0.5 && o.reveal > 0.9 && o.z >= 0).map((o) => ({ id: o.id, prop: o })),
    ].map((q) => ({ ...q, ...world.where(q.id) }));
    const note = (key, text) => { if (!notes.has(sc.index + key)) notes.set(sc.index + key, `scenes[${sc.index}] at ${t.toFixed(1)}s: ${text}`); };
    // the frame is at 62; in a film nobody minds a corner that is out of it for a second
    const edge = still ? 62 : 40, others = still ? [...world.props.values()].filter((o) => !o.hidden && o.z >= 0 && o.alpha > 0.5 && o.is !== 'spotlight') : [];
    for (const q of [...things, ...others]) {
      // boxes are a little wider than what is drawn in them, and lettering is as wide as it is
      const w = still && q.actor ? q.w * 0.84 : q.is === 'text' ? world.text.measure(String(q.params.label ?? ''), { size: q.h, maxWidth: q.w }).width : q.w, out = Math.max(edge - (q.x - w / 2), q.x + w / 2 - (STAGE.W - edge)) / w, over = (q.y + q.h - (STAGE.GROUND - 56)) / q.h;
      if (out > (still ? 0.07 : 0.15)) note(q.id, `${q.id} is ${Math.round(Math.min(1, out) * 100)}% outside the panel (x ${(q.x / STAGE.W).toFixed(2)}, ${(q.w / STAGE.W).toFixed(2)} wide)`);
      if (still && over > 0.1) note(`${q.id}^`, `${q.id} is ${Math.round(Math.min(1, over) * 100)}% above the top of the panel`);
    }
    for (const l of world.lettering ?? []) for (const b of world.bodies()) {
      if (b.id === l.on) continue;
      if (l.burst ? b.actor && overlap(l, b) > 0.35 * b.w * b.h : overlap(l, b) > 0.25 * l.w * l.h) note(`${l.text}/${b.id}`, l.burst ? `the burst "${l.text}" covers ${b.id}` : `the label "${l.text}" is written across ${b.id}`);
    }
    things.forEach((a, i) => things.slice(i + 1).forEach((b) => {
      if (a.prop?.on || b.prop?.on || a.y > b.y + b.h * 0.7 || b.y > a.y + a.h * 0.7) return;
      const over = (Math.min(a.x + a.w / 2, b.x + b.w / 2) - Math.max(a.x - a.w / 2, b.x - b.w / 2)) / Math.min(a.w, b.w);
      if (over > 0.4) note(`${a.id}+${b.id}`, `${a.id} and ${b.id} stand in the same place (${a.id} x ${(a.x / STAGE.W).toFixed(2)}, ${b.id} x ${(b.x / STAGE.W).toFixed(2)})`);
    }));
  };
  return { inspect, list: () => [...notes.values()].slice(0, 12) };
}

// A video twice as long as asked for is the usual result of writing by feel, so it is said in words.
export function lengthNote(sb, seconds) {
  if (!(sb.length > 0) || (seconds < sb.length * 1.25 && seconds > sb.length * 0.6)) return [];
  const words = spokenLines(sb).reduce((n, l) => n + plainText(l.text).split(' ').length, 0);
  return [`runs ${Math.round(seconds)} s with ${words} spoken words, but "length" is ${sb.length} s: ${seconds > sb.length ? `cut to about ${Math.max(10, Math.round(words * sb.length / seconds))} words and drop acts nobody will miss` : 'there is room for another beat'}`];
}

export async function shotsAt({ timeline, stage, times, inspect }) {
  const only = new Map(times.map((t) => [Math.min(Math.ceil(timeline.seconds * FPS) - 1, Math.round(t * FPS)), t]));
  const shots = []; let i = 0;
  for (const svg of pages(timeline, { ...stage, only, inspect })) { if (svg) shots.push({ t: only.get(i), svg }); i++; }
  return shots;
}

export async function preview({ sb, design, cwd, base, voice = {}, out, at, single }) {
  const timeline = compileTimeline(sb, withGuesses(sb, voice)), stage = await stageFor({ sb, design, cwd, base });
  const times = at?.length ? at : keyMoments(timeline);
  const layout = layoutNotes(), shots = await shotsAt({ timeline, stage, times, inspect: layout.inspect });
  mkdirSync(dirname(resolve(out)), { recursive: true });
  if (single || shots.length === 1) await still(shots[0].svg, out, 1280); else await contactSheet(shots.map((s) => s.svg), out);
  return { out, seconds: Number(timeline.seconds.toFixed(1)), times: shots.map((s) => Number(s.t.toFixed(2))), notes: [...lengthNote(sb, timeline.seconds), ...timeline.notes, ...layout.list()] };
}

// `source` is the storyboard as it was written; the film carries it, see source.mjs.
export async function render({ sb, source = sb, design, cwd, base, voice, music, out, scratch, width = 1920, seed = 1, onProgress, env = process.env }) {
  const ff = findFfmpeg({ env }); if (!ff.ok) throw new Error(ff.note);
  const timeline = compileTimeline(sb, withGuesses(sb, voice)), stage = await stageFor({ sb, design, cwd, base, env });
  const total = Math.ceil(timeline.seconds * FPS);

  // Pass 1: run the performance without drawing it, to learn when every footstep and crash happens.
  const cues = []; for (const _ of pages(timeline, { ...stage, draw: false, cues })) { /* sound cues only */ }
  const { mixdown } = await import('./audio/mix.mjs');
  const mix = mixdown({
    seconds: total / FPS, sfx: cues.sort((a, b) => a.t - b.t).filter((c) => c.t >= 0 && c.t < timeline.seconds), stops: timeline.hushes, music: { mood: music, changes: sb.music === undefined && design.video.music === 'off' ? [] : timeline.music, seed, alone: pickTts(design, env).name === 'silent' },
    narration: timeline.lines.filter((l) => voice[l.key]?.file).map((l) => ({ t: l.t0, ...readWav(voice[l.key].file) })),
  });
  mkdirSync(scratch, { recursive: true }); mkdirSync(dirname(resolve(out)), { recursive: true });
  // named after this run: a second render of the same video must not write into the first one's files
  const wav = join(scratch, `mix-${process.pid}.wav`); writeWav(wav, mix.samples, RATE);

  // Pass 2: the same performance again, drawn.
  // into a scratch file first: a render that fails half way must not eat the last good video
  const part = join(scratch, `movie-${process.pid}.mp4`);
  try { await encode({ frames: pages(timeline, stage), total, out: part, audio: wav, fps: FPS, width, ffmpeg: ff.bin, onProgress }); } finally { rmSync(wav, { force: true }); }
  pack(part, { storyboard: source, files: picturesOf(stage.images) });
  try { copyFileSync(part, resolve(out)); } catch (e) {
    if (!['EBUSY', 'EPERM', 'EACCES'].includes(e.code)) throw e;
    throw new Error(`${resolve(out)} cannot be replaced, most likely because a player has it open. Close it and render again, or take the finished video from ${part}`);
  }
  rmSync(part);
  const srt = join(dirname(resolve(out)), `${basename(out, extname(out))}.srt`);
  // A file of subtitles is only worth having when they are not in the picture already, and the last
  // version's must not play over a film that says something else now.
  const wanted = !stage.captions && timeline.captions.length > 0;
  if (wanted) writeFileSync(srt, toSrt(timeline.captions)); else rmSync(srt, { force: true });
  return { out, srt: wanted ? srt : null, seconds: Number(timeline.seconds.toFixed(2)), frames: total, bytes: statSync(out).size, sounds: cues.length, peakDb: mix.peakDb, rmsDb: mix.rmsDb, notes: [...lengthNote(sb, timeline.seconds), ...timeline.notes] };
}

// Every expression and a few poses of the repo's own mascot, to check a `rig:` line by eye.
export async function mascotSheet({ design, out }) {
  const rig = parseRig(design.video.rig), text = makeText(), cols = 6, W = 320, H = 440;
  const poses = [['neutral', {}], ['deadpan', {}, 'deadpan'], ['angry', {}, 'angry'], ['worried', {}, 'worried'], ['happy', {}, 'happy'], ['dizzy', {}, 'dizzy'],
    ['looks', { face: 0.8, lookX: 1 }], ['reaches', { rot: 22, face: 0.9, aL: 1, aLx: 180, aLy: -150, aR: 1, aRx: 185, aRy: -90 }], ['shrugs', { aL: 1, aLx: -160, aLy: -150, aR: 1, aRx: 160, aRy: -150, lid: 0.5 }], ['carries', { aL: 1, aLx: -100, aLy: -238, aR: 1, aRx: 100, aRy: -238 }], ['squashed', { sy: 0.4 }], ['melted', { melt: 0.9, lid: 0.5 }]];
  let s = '';
  poses.forEach(([name, pose, mood], i) => {
    const { shape = 'dot', ...m } = MOODS[mood] ?? {}, x = (i % cols) * W + W / 2, y = Math.floor(i / cols) * H + 370;
    s += `<g transform="translate(${x} ${y})"><line x1="-130" x2="130" y1="3" y2="3" stroke="#cccccc" stroke-width="3"/><g transform="scale(0.86)">${drawRig(rig, { ...NEUTRAL, ...m, ...pose }, { pen: makePen({ seed: i + 1 }), eyeShape: shape })}</g></g>${text.draw(name, { x, y: y + 40, size: 34, fill: '#777777' })}`;
  });
  const w = cols * W, h = Math.ceil(poses.length / cols) * H;
  mkdirSync(dirname(resolve(out)), { recursive: true });
  await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#ffffff"/>${s}</svg>`)).png().toFile(out);
  return { out, rig };
}

export { plainText, pickTts };

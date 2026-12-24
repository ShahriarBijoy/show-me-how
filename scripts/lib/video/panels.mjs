import { mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DEFAULTS } from '../design.mjs';
import { pack, picturesOf } from '../source.mjs';
import { ACTOR_ACTS } from './acts.mjs';
import { layoutNotes, missingLetters, shotsAt, stageFor, withSets } from './make.mjs';
import { contactSheet, picture } from './render.mjs';
import { actTable, castOf, lintStoryboard } from './storyboard.mjs';
import { compileTimeline } from './timeline.mjs';

// The still storybook. A panel is one scene of a cartoon, played by the same puppets and stopped at
// the moment that tells the story: the box half way across the floor, not the mascot standing next
// to it afterwards. So there is one stage, one vocabulary and one set of props for both.

// How far through each act that moment is. Whatever is not listed is best seen when it is over.
const PEAK = {
  enter: 0.7, exit: 0.5, walk: 0.5, run: 0.6, sneak: 0.35, hop: 0.5, jump: 0.4, peek: 0.5, stare: 0.8, nod: 0.6, shake: 0.4, shrug: 0.5,
  facepalm: 0.5, sigh: 0.6, think: 0.6, point: 0.6, wave: 0.6, tap: 0.5, shiver: 0.5, gasp: 0.4, panic: 0.5, celebrate: 0.5, dance: 0.35,
  sleep: 0.6, trip: 0.8, zap: 0.5, rage: 0.8, vanish: 0.5, push: 0.6, carry: 0.6, throw: 0.75, kick: 0.5, use: 0.8, type: 0.5, lean: 0.7,
  move: 0.6, toss: 0.5, spin: 0.65, bounce: 0.5, topple: 0.65, explode: 0.4,
};
// Faces, bubbles and lettering go with the main act instead of waiting for their turn after it.
const WITH_IT = new Set(['say', 'mood', 'look', 'word', 'label', 'arrow', 'cross', 'check', 'circle', 'lines', 'confetti']);
const FIELDS = ['id', 'caption', 'place', 'tint', 'actors', 'props', 'do', 'camera', 'set'];
const MARKS = new Set(['label', 'arrow', 'cross', 'check', 'circle']);
const READY = 0.7; // seconds an arrow needs to be drawn and a spring to settle

const words = (s) => String(s ?? '').split(/\s+/).filter(Boolean).length;
const isMain = (d) => !WITH_IT.has(d.act) && !['wait', 'zoom', 'reset', 'quake', 'flash', 'sound', 'clear', 'blink'].includes(d.act);
// The act the picture is taken of: the one that says so, else the last thing anybody does.
const mainOf = (list) => list.findLast((d) => d.shot !== undefined) ?? list.findLast((d) => isMain(d) && d.who) ?? null;
const asStoryboard = (book, panel) => {
  const { do: acts = [], caption, ...scene } = panel;
  return { title: book.title, cast: book.cast, mood: book.mood, titleCard: false, scenes: [{ ...scene, transition: 'cut', beats: [{ do: acts.map(({ shot, ...d }) => d), pause: 1.2 }] }] };
};

export function lintPanels(book) {
  const errors = [], warnings = [], seen = new Map();
  if (!Array.isArray(book?.panels) || !book.panels.length) return { errors: ['panels: needs at least one panel'], warnings };
  if (!book.title) errors.push('title: missing');
  book.panels.forEach((p, i) => {
    const P = `panels[${i}]`, acts = p.do ?? [], here = (s) => s.replace(/scenes\[0\]( \([^)]*\))?(\.beats\[0\])?/g, P);
    for (const k of Object.keys(p ?? {})) if (!FIELDS.includes(k) && k !== 'beats' && !/^[_$/]/.test(k)) warnings.push(`${P}: a panel has no "${k}", so it does nothing. It has: ${FIELDS.join(', ')}`);
    if (p.beats) errors.push(`${P}: a panel has no beats, it is one moment: put the acts in "do"`);
    if (typeof p.caption !== 'string' || !p.caption.trim()) errors.push(`${P}: needs a "caption", one line under the picture`);
    else if (words(p.caption) > 12) warnings.push(`${P}: the caption has ${words(p.caption)} words; 12 is the most that reads at a glance`);
    if (!Array.isArray(acts)) { errors.push(`${P}: "do" must be a list of acts`); return; }
    for (const [k, d] of acts.entries()) if (d.shot !== undefined && d.shot !== true && !(d.shot >= 0 && d.shot <= 1)) errors.push(`${P}.do[${k}]: "shot" is how far through the act the picture is taken, 0..1`);
    // an empty stage is fine to draw, so it is not an error here, only bad advice
    const r = lintStoryboard(asStoryboard({ title: 'x', cast: book.cast }, { ...p, do: acts.length ? acts : [{ act: 'wait' }] }));
    errors.push(...r.errors.filter((e) => !(i && e.startsWith('cast.'))).map(here));
    warnings.push(...r.warnings.filter((w) => !/^(comedy|length):|: a scene has no "/.test(w)).map(here));
    const main = mainOf(acts), actor = main && actTable(main.who, p) === ACTOR_ACTS;
    if (!acts.some((d) => isMain(d) && (p.actors?.[d.who] || p.actors?.[d.on] || p.actors?.[d.to]))) warnings.push(`${P}: nobody does anything; the mascot has to act the idea out, not stand next to it`);
    if (actor && seen.has(main.act)) warnings.push(`${P}: "${main.act}" was already the picture in panels[${seen.get(main.act)}]; give each panel its own action`);
    if (actor) seen.set(main.act, i);
    if (acts.filter((d) => MARKS.has(d.act)).length > 5) warnings.push(`${P}: more than 5 labels and arrows; that is a diagram, not a picture`);
  });
  return { errors, warnings };
}

export function readPanels(file) {
  let source;
  try { source = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { throw new Error(`${file} is not valid JSON: ${e.message}`); }
  const book = { ...source, panels: withSets({ sets: source.sets, scenes: source.panels }).scenes };
  return { book, source, ...lintPanels(book) };
}

// When to stop the clock, in seconds; moves what belongs with the main act so that it is there by then.
function stopAt(scene, acts) {
  const main = mainOf(acts), clips = scene.clips, own = main && clips.findLast((c) => c.act === main.act && c.who === main.who);
  const at = own ? own.t0 + own.T * (typeof main.shot === 'number' ? main.shot : PEAK[main.act] ?? 1.15) : 1.2;
  // a short act would be over before its label is drawn, so the act waits, not the picture
  const wait = Math.max(0, READY + 0.1 - at), shot = at + wait;
  for (const c of clips) {
    if (c !== own && WITH_IT.has(c.act) && c.c.at === undefined && c.c.when === undefined) { c.t0 = shot - READY; c.T = Math.max(c.T, 1.6); } else c.t0 += wait;
  }
  clips.sort((a, b) => a.t0 - b.t0);
  return Math.min(shot, scene.t1 - scene.t0 - 0.05);
}

// Draws every panel (or only some) and returns where each one went and what looks wrong with it.
// `source` is the book as it was written; every panel carries its own page of it, see source.mjs.
export async function drawPanels({ book, source = book, design, cwd, base, out, ext = design.output.imageFormat, only, sheet }) {
  mkdirSync(resolve(out), { recursive: true });
  const done = [], svgs = [];
  for (const [i, p] of book.panels.entries()) {
    const n = i + 1, wanted = !only || only.includes(n); if (!wanted && !sheet) continue; // the sheet shows the whole story
    const sb = asStoryboard(book, p), timeline = compileTimeline(sb, {}), t = stopAt(timeline.scenes[0], p.do ?? []);
    timeline.captions = [{ t0: 0, t1: Infinity, text: p.caption }];
    const stage = await stageFor({ sb, design, cwd, base, still: true }), layout = layoutNotes({ still: true });
    const [{ svg }] = await shotsAt({ timeline, stage, times: [t], inspect: layout.inspect });
    const file = join(resolve(out), `${String(n).padStart(2, '0')}.${ext}`);
    svgs.push(svg); if (!wanted) continue;
    await picture(svg, file, { width: 1600, quality: design.output.imageQuality });
    const { panels, ...rest } = source; pack(file, { book: rest, panel: panels[i], files: picturesOf(stage.images) });
    done.push({ panel: n, out: file, seconds: Number(t.toFixed(2)), notes: layout.list().map((s) => s.replace(/^scenes\[0\] at [\d.]+s: /, '')) });
  }
  if (sheet && svgs.length) await contactSheet(svgs, resolve(sheet), { cols: svgs.length > 4 ? 3 : Math.min(2, svgs.length), width: 760 });
  return { panels: done, ...(sheet ? { sheet: resolve(sheet) } : {}) };
}

// Letters the brand font cannot write are not in the picture, and nobody would know.
export const lettersNote = (book, design, cwd) => missingLetters({ sb: book, design: { ...design, video: { ...design.video, tts: 'silent' } }, cwd }); // the voice settings are the cartoons'

// A mascot described in words but never turned into a puppet would silently come out as Flow.
export function strangerNote(book, design) {
  const custom = design.mascot.name !== DEFAULTS.mascot.name || design.mascot.description !== DEFAULTS.mascot.description;
  return custom && !design.video.rig && book.panels.some((p) => Object.keys(p.actors ?? {}).some((id) => castOf(asStoryboard(book, p))[id] === 'mascot'))
    ? [`${design.mascot.name} has no puppet yet, so Flow was drawn instead. Write one as "cast": { "mascot": "<rig line>" }, and as rig: under "## Video" in show-me-how.md to keep it`] : [];
}

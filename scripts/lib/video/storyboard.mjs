import { ACTOR_ACTS, PROP_ACTS, STAGE_ACTS, MOODS } from './acts.mjs';
import { PROPS } from './props/index.mjs';
import { parseRig } from './rig.mjs';
import { SFX } from './audio/sfx.mjs';
import { wordTime } from './audio/align.mjs';
import { plainText } from './audio/tts.mjs';
import { MOODS as MUSIC_MOODS } from './audio/music.mjs';
import { TONES } from './audio/voices.mjs';

// A storyboard is written by a language model, so it will be wrong now and then: an invented act,
// a prop that is not on stage, a cue word that is not in the line. Every check here answers with
// the place, the problem and the valid options, so one read of the list is enough to fix it.

export const TRANSITIONS = ['slide', 'cut', 'wipe', 'iris', 'flash'];

function nearest(word, list) {
  const w = String(word).toLowerCase();
  const dist = (a, b) => { const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]); for (let j = 1; j <= b.length; j++) d[0][j] = j; for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[a.length][b.length]; };
  const best = list.map((x) => [dist(w, x.toLowerCase()), x]).sort((a, b) => a[0] - b[0])[0];
  return best && best[0] <= Math.max(2, w.length / 3) ? ` Did you mean "${best[1]}"?` : '';
}
const oneOf = (word, list) => `${nearest(word, list)} Use one of: ${list.join(', ')}`;

// The vocabulary describes each parameter in a few words ("prop id", "x or <id>", "left | right").
// Those words are also the check, so a new act is covered the moment it is described. Returns what
// is wrong with the value, or nothing.
export function badParam(about, v, { actors = [], props = [] } = {}) {
  const has = (list) => (list.length ? list.join(', ') : 'none');
  const wantsNumber = /^(x\b|px|seconds|height|zoom|scale|number|turns|where|how far|0\.\.)/.test(about);
  if (typeof v === 'number' && wantsNumber) return Number.isFinite(v) ? null : 'must be a number';
  if (/character id/.test(about)) return actors.includes(v) ? null : `must be a character on stage: ${has(actors)}`;
  if (/^prop\b/.test(about)) return props.includes(v) ? null : `must be a prop on stage: ${has(props)}`;
  const words = / \| /.test(about) ? about.split('|').map((w) => w.trim().replace(/ .*/, '')).filter((w) => /^[\w-]+$/.test(w)) : [];
  if (words.includes(String(v))) return null;
  if (/<id>/.test(about)) return [...actors, ...props].includes(v) ? null : `must be ${[wantsNumber ? 'a number' : '', ...words].filter(Boolean).concat('something on stage').join(', ')} (${has([...actors, ...props])})`;
  if (/\bprop to\b/.test(about)) return props.includes(v) ? null : `must be a number or a prop on stage: ${has(props)}`;
  if (wantsNumber) return `must be a number (${about})`;
  if (words.length) return `must be ${words.join(' | ')}`;
  if (/^(words|one or two|up to|label)/.test(about)) return typeof v === 'string' && v.trim() ? null : 'must be text in quotes';
  if (/^\{/.test(about)) return v && typeof v === 'object' ? null : `must be an object: ${about}`;
  return null;
}

// A knob takes the kind of value it starts with: 0..1 numbers, text, or a list.
function badKnob(def, k, v) {
  const from = def.params[k], kind = (x) => (Array.isArray(x) ? 'list' : typeof x);
  if (from === null || from === undefined || kind(from) === kind(v) || (typeof from === 'string' && typeof v === 'number')) return null;
  return `"${k}" must be a ${kind(from) === 'string' ? 'text' : kind(from)}, got ${JSON.stringify(v)}`;
}

export function actTable(who, scene) {
  if (!who || who === 'stage') return STAGE_ACTS;
  if (scene.actors?.[who]) return ACTOR_ACTS;
  if (scene.props?.[who]) return PROP_ACTS;
  return null;
}

// The value of a field that takes a number, checked: what is wrong with it, or nothing.
const badNumber = (v, min, max) => (v === undefined || (typeof v === 'number' && v >= min && v <= max) ? null : `must be a number from ${min} to ${max}, without quotes; got ${JSON.stringify(v)}`);
// The most seconds one film has, and how many spoken words fit in one, as films came out: 1.9 in a
// short one full of acting, up to 2.3 in one that explains. Only a guess: `preview` measures.
const MOST = 600, WORDS_A_SECOND = 2;
const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const FIELDS = {
  storyboard: ['title', 'subtitle', 'titleCard', 'length', 'cast', 'sets', 'scenes', 'remember', 'outro', 'tone', 'voice', 'style', 'mood', 'music', 'captions'],
  scene: ['id', 'actors', 'props', 'beats', 'card', 'place', 'tint', 'camera', 'transition', 'hold', 'set', 'music'],
  beat: ['say', 'do', 'lead', 'pause', 'hush'],
};

const wordCount = (s) => String(s ?? '').replace(/<[^>]*>/g, ' ').split(/\s+/).filter(Boolean).length;

// Naming a side character must not write the star out: a mascot somebody put on stage is in the cast.
export function castOf(sb) {
  const cast = sb.cast ?? {}, scenes = [...(Array.isArray(sb.scenes) ? sb.scenes : []), ...Object.values(sb.sets ?? {})];
  return 'mascot' in cast || (Object.keys(cast).length && !scenes.some((s) => s?.actors?.mascot)) ? cast : { mascot: 'mascot', ...cast };
}

// Returns { errors: [], warnings: [] }. Errors stop a render; warnings are advice.
export function lintStoryboard(sb) {
  const errors = [], warnings = [];
  const err = (where, msg) => errors.push(`${where}: ${msg}`), warn = (where, msg) => warnings.push(`${where}: ${msg}`);
  const unknown = (where, o, what) => { for (const k of Object.keys(o)) if (!FIELDS[what].includes(k) && !/^[_$/]/.test(k)) warn(where, `a ${what} has no "${k}", so it does nothing.${nearest(k, FIELDS[what])} It has: ${FIELDS[what].join(', ')}`); };
  if (!isObject(sb)) return { errors: ['storyboard: must be a JSON object'], warnings };
  unknown('storyboard', sb, 'storyboard');
  if (!sb.title) err('title', 'missing');
  if (!Array.isArray(sb.scenes) || !sb.scenes.length) { err('scenes', 'needs at least one scene'); return { errors, warnings }; }
  for (const [id, rig] of Object.entries(sb.cast ?? {})) { if (rig === 'mascot') continue; try { parseRig(rig); } catch (e) { err(`cast.${id}`, e.message); } }
  if (sb.tone && !Object.hasOwn(TONES, sb.tone)) err('tone', `unknown tone "${sb.tone}".${oneOf(sb.tone, Object.keys(TONES))}`);
  if (sb.length !== undefined && !(sb.length >= 10 && sb.length <= MOST)) err('length', `is the length you are aiming for in seconds, 10..${MOST}; leave it out and the film is as long as it needs to be`);
  if (sb.captions !== undefined && typeof sb.captions !== 'boolean') err('captions', 'must be true or false, without quotes');
  const checkMusic = (where, music) => { if (music !== undefined && music !== false && !['none', ...MUSIC_MOODS].includes(music)) err(where, `unknown music "${music}".${oneOf(music, ['none', ...MUSIC_MOODS])}`); };
  checkMusic('music', sb.music);
  if (sb.outro !== undefined && !isObject(sb.outro)) err('outro', 'must be an object: { "say": "the last line" }');
  if (sb.outro?.say !== undefined && typeof sb.outro.say !== 'string') err('outro.say', 'must be text in quotes');
  const cast = Object.keys(castOf(sb));

  let spoken = 0, acts = 0; const mascotActs = new Map();
  sb.scenes.forEach((sc, si) => {
    if (!isObject(sc)) { err(`scenes[${si}]`, 'must be an object with "actors", "props" and "beats"'); return; }
    const S = `scenes[${si}]${sc.id ? ` (${sc.id})` : ''}`;
    unknown(S, sc, 'scene'); checkMusic(S, sc.music);
    const hold = badNumber(sc.hold, 0, 30); if (hold) err(S, `"hold" ${hold}`);
    for (const list of ['actors', 'props']) if (sc[list] !== undefined && !isObject(sc[list])) { err(`${S}.${list}`, 'must be an object: { "<id>": { ... } }'); return; }
    if (sc.transition && !TRANSITIONS.includes(sc.transition)) err(S, `unknown transition "${sc.transition}".${oneOf(sc.transition, TRANSITIONS)}`);
    if (sc.tint && !['flow', 'warn', 'note'].includes(sc.tint)) err(S, `tint must be flow | warn | note, got "${sc.tint}"`);
    if (sc.card) { if (!sc.card.text) err(S, 'card needs text'); if (sc.card.for !== undefined && !(sc.card.for >= 0.5)) err(S, 'card "for" must be at least 0.5 seconds'); if (sc.card.say !== undefined && typeof sc.card.say !== 'string') err(S, 'card "say" must be text in quotes'); spoken += wordCount(sc.card.say); return; }
    const ids = [...Object.keys(sc.actors ?? {}), ...Object.keys(sc.props ?? {})];
    if (sc.set) err(S, `unknown set "${sc.set}". Sets are written once at the top level: "sets": { "${sc.set}": { "props": {} } }`);
    if (sc.camera && ((sc.camera.on && !ids.includes(sc.camera.on)) || !(typeof (sc.camera.to ?? 1.8) === 'number'))) err(S, `camera is where the scene opens: { "on": "<id>", "to": 1.8 }. This scene has: ${ids.join(', ')}`);
    const dup = Object.keys(sc.actors ?? {}).filter((x) => sc.props?.[x]); if (dup.length) err(S, `"${dup[0]}" is both an actor and a prop; give them different ids`);
    for (const [id, a] of Object.entries(sc.actors ?? {})) {
      if (!cast.includes(id)) err(`${S}.actors.${id}`, `not in the cast. Add it to top-level "cast" or use one of: ${cast.join(', ')}`);
      if (!isObject(a)) { err(`${S}.actors.${id}`, 'must be an object like { "x": 0.3 }'); continue; }
      const size = badNumber(a.scale, 0.1, 5); if (size) err(`${S}.actors.${id}`, `"scale" ${size}`);
      if (a.mood && !(a.mood in MOODS)) err(`${S}.actors.${id}`, `unknown mood "${a.mood}".${oneOf(a.mood, Object.keys(MOODS))}`);
      if (a.x !== undefined && (typeof a.x !== 'number' || a.x < -0.3 || a.x > 1.3)) err(`${S}.actors.${id}`, `x must be a fraction of the stage width (0 left .. 1 right), got ${JSON.stringify(a.x)}`);
    }
    for (const [id, p] of Object.entries(sc.props ?? {})) {
      const P = `${S}.props.${id}`;
      if (!isObject(p) || !p.is) { err(P, 'needs "is": the prop name'); continue; }
      for (const [k, min, max] of [['y', -1, 2], ['scale', 0.05, 10], ['rot', -3600, 3600], ['z', -100, 100]]) { const bad = badNumber(p[k], min, max); if (bad) err(P, `"${k}" ${bad}`); }
      if (!PROPS[p.is]) { err(P, `unknown prop "${p.is}".${oneOf(p.is, Object.keys(PROPS))}`); continue; }
      if (typeof p.on === 'string' && !sc.props[p.on]) err(P, `stands on "${p.on}", which is not a prop in this scene`);
      if (p.x !== undefined && (typeof p.x !== 'number' || p.x < -0.3 || p.x > 1.3)) err(P, `x must be a fraction of the stage width (0 left .. 1 right), got ${JSON.stringify(p.x)}`);
      if (p.is === 'image' && !p.src) err(P, 'an image needs "src": a picture file, relative to the storyboard');
      const known = new Set(['is', 'x', 'y', 'on', 'hidden', 'scale', 'z', 'behind', 'front', 'rot', 'flip', ...Object.keys(PROPS[p.is].params)]);
      for (const k of Object.keys(p)) if (!known.has(k)) warn(P, `"${p.is}" has no knob "${k}" (it has: ${Object.keys(PROPS[p.is].params).join(', ') || 'none'})`);
        else if (k in PROPS[p.is].params && !(k === 'on' && typeof p.on === 'string')) { const bad = badKnob(PROPS[p.is], k, p[k]); if (bad) err(P, bad); }
    }
    if (!Array.isArray(sc.beats) || !sc.beats.length) { err(S, 'needs beats'); return; }
    const unseen = new Set(Object.entries(sc.actors ?? {}).filter(([, q]) => q?.hidden).map(([id]) => id));
    const knobs = (where, id, wanted) => {
      const spec = PROPS[sc.props[id]?.is], has = spec?.params ?? {};
      for (const [k, v] of Object.entries(wanted)) { const bad = k in has ? badKnob(spec, k, v) : `"${sc.props[id]?.is}" has no knob "${k}". It has: ${Object.keys(has).join(', ')}`; if (bad) err(where, bad); }
    };
    if (sc.beats.length > 5) warn(S, `${sc.beats.length} beats on one set; change the scene every 3-4 beats to keep it moving`);
    sc.beats.forEach((b, bi) => {
      const B = `${S}.beats[${bi}]`;
      if (!isObject(b)) { err(B, 'must be an object with "say", "do" or both'); return; }
      const n = wordCount(b.say); spoken += n; unknown(B, b, 'beat');
      for (const k of ['lead', 'pause']) { const bad = badNumber(b[k], 0, 30); if (bad) err(B, `"${k}" ${bad}`); }
      if (b.do !== undefined && !Array.isArray(b.do)) { err(B, '"do" must be a list: [ { "who": "mascot", "act": "wave" } ]'); return; }
      if (b.say !== undefined && typeof b.say !== 'string') { err(B, '"say" must be text in quotes'); return; }
      if (!b.say && !(b.do ?? []).length) err(B, 'is empty: give it "say", "do" or both');
      if (n > 32) warn(B, `${n} words in one line; split it, long lines kill the timing (aim for 8-22)`);
      if (n > 12 && !(b.do ?? []).length) warn(B, 'the narrator talks and nobody moves; give someone something to do');
      (b.do ?? []).forEach((d, di) => {
        const D = `${B}.do[${di}]`; acts++;
        if (!isObject(d)) { err(D, 'must be an object like { "who": "mascot", "act": "wave" }'); return; }
        const table = actTable(d.who, sc);
        if (!table) { err(D, `"${d.who}" is not on stage. This scene has: ${ids.join(', ')} (or leave "who" out for camera and lettering)`); return; }
        const act = table[d.act];
        if (!act) {
          const other = STAGE_ACTS[d.act] ? ' That one belongs to the stage: leave "who" out.' : '';
          err(D, `${d.who ?? 'the stage'} cannot "${d.act}".${other || oneOf(d.act, Object.keys(table))}`); return;
        }
        if (table === ACTOR_ACTS) mascotActs.set(d.act, (mascotActs.get(d.act) ?? 0) + 1);
        for (const key of Object.keys(act.params)) if (key.endsWith('!') && d[key.slice(0, -1)] === undefined) err(D, `${d.act} needs "${key.slice(0, -1)}" (${act.params[key]})`);
        const params = new Set([...Object.keys(act.params).map((k) => k.replace('!', '')), 'who', 'act', 'at', 'delay', 'for', ...(act.params['at!'] || act.params.at ? ['when'] : [])]);
        if (!params.has('*')) for (const k of Object.keys(d)) if (!params.has(k)) warn(D, `${d.act} ignores "${k}"`);
        if (act === PROP_ACTS.set) knobs(D, d.who, Object.fromEntries(Object.entries(d).filter(([k]) => !['who', 'act', 'at', 'delay', 'for', 'sound'].includes(k))));
        if (d.act === 'use' && isObject(d.set) && sc.props?.[d.what]) knobs(`${D}.set`, d.what, d.set);
        if (d.act === 'word' && wordCount(d.text) > 3) warn(D, `"${d.text}" is ${wordCount(d.text)} words in a burst that is meant for one or two; it will cover the picture. Use a label, or a "text" prop`);
        if (table === ACTOR_ACTS) {
          if (['enter', 'appear', 'peek'].includes(d.act)) unseen.delete(d.who);
          else if (unseen.has(d.who) && d.act !== 'mood') { unseen.delete(d.who); warn(D, `${d.who} is hidden, so nobody sees this "${d.act}". Bring them on first with enter, appear or peek`); }
        }
        for (const [k, v] of Object.entries(d)) {
          if (k === 'to' && typeof v === 'number' && d.act !== 'grow' && d.act !== 'zoom' && (v < -0.3 || v > 1.3)) err(D, `"to" is a fraction of the stage width (0..1), got ${v}`);
          if (['who', 'act'].includes(k)) continue;
          const about = act.params[k] ?? act.params[`${k}!`] ?? (k === 'for' || k === 'delay' ? 'seconds' : null);
          const bad = about && !(act.params['*'] && !['for', 'delay'].includes(k)) ? badParam(about, v, { actors: Object.keys(sc.actors ?? {}), props: Object.keys(sc.props ?? {}) }) : null;
          if (bad) err(D, `"${k}": ${JSON.stringify(v)} ${bad}`);
          else if (['for', 'delay', 'speed'].includes(k)) { const off = k === 'speed' ? badNumber(v, 50, 5000) : badNumber(v, k === 'delay' ? -10 : 0, 30); if (off) err(D, `"${k}" ${off}${k === 'speed' ? ` (${about})` : ' (seconds)'}`); }
        }
        if (d.act === 'mood' && !(d.is in MOODS)) err(D, `unknown mood "${d.is}".${oneOf(d.is, Object.keys(MOODS))}`);
        const s = d.act === 'sound' ? d.name : typeof d.sound === 'string' ? d.sound : undefined;
        if (s && !SFX[s]) err(D, `unknown sound "${s}".${oneOf(s, Object.keys(SFX))}`);
        const cue = cueOf(d, act);
        if (typeof cue === 'string' && cue !== 'end' && !/^after /.test(cue)) {
          if (!b.say) err(D, `cue "${cue}" needs a spoken line in this beat`);
          else if (!hasWords(b.say, cue)) err(D, `cue word "${cue}" is not in the line "${b.say}"`);
        }
        if (typeof cue === 'string' && /^after /.test(cue) && ![...ids, 'stage'].includes(cue.slice(6))) err(D, `cue "${cue}": "${cue.slice(6)}" is not on stage`);
        if (typeof cue === 'number' && b.say && (cue < 0 || cue > 1)) err(D, `"at": ${cue} must be 0..1 (a fraction of the spoken line), a word from the line, "end", or "after <id>"`);
      });
    });
  });
  if (!errors.length && !sb.scenes.some((s) => s.beats?.some((b) => b.do?.some((d) => d.act === 'stare')))) warn('comedy', 'nobody ever stares at the camera; one well-placed "stare" after a bad idea is the cheapest laugh there is');
  const top = [...mascotActs.entries()].sort((a, b) => b[1] - a[1])[0];
  if (top && acts > 14 && top[1] / acts > 0.3) warn('comedy', `"${top[0]}" is used ${top[1]} times; vary the acting`);
  // A film is as long as its explanation, so only a length somebody asked for is held against it.
  const seconds = Math.round(spoken / WORDS_A_SECOND / 10) * 10, most = Number(sb.length) || MOST, slack = sb.length ? 1.25 : 1;
  if (seconds > most * slack) warn('length', `${spoken} spoken words make about ${seconds} seconds, but ${sb.length ? `"length" is ${sb.length}. Explain fewer things, each of them whole: about ${Math.round(most * WORDS_A_SECOND)} words` : `one film holds ${MOST}. Make two films of it, each with a question of its own`}`);
  return { errors, warnings };
}

// `at` normally says when an act starts. Acts whose own parameter is called `at` (look, point)
// take their timing from `when` instead.
export function cueOf(d, act) { return act.params['at!'] !== undefined || act.params.at !== undefined ? d.when : d.when ?? d.at; }

// Asks the same matcher the timeline will use, on made-up times, so lint and render never disagree.
function hasWords(line, query) {
  return wordTime(plainText(line).split(/\s+/).filter(Boolean).map((word, i) => ({ word, t0: i, t1: i + 1 })), query) !== null;
}

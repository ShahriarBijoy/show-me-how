import { clamp } from './draw.mjs';
import { ACTOR_ACTS, PROP_ACTS, STAGE } from './acts.mjs';
import { propBox } from './props/index.mjs';
import { actTable, cueOf } from './storyboard.mjs';
import { wordTime } from './audio/align.mjs';

// Turns a storyboard plus the recorded lines into absolute times. The voice is the clock: every
// beat is as long as its line (or its longest act), never the other way round, so narration is
// never stretched or cut to fit a picture.

export const TITLE_SECONDS = 2.3;
const SCENE_IN = 0.35;   // the slide between panels, before anyone moves
const LINE_LEAD = 0.12;  // a breath before the narrator starts
const BEAT_GAP = 0.22;   // and after

// Acts that only touch the face or a bubble can overlap whatever the body is doing.
const LIGHT = new Set(['look', 'mood', 'blink', 'say', 'wait']);

export const lineKey = (si, bi) => `s${String(si + 1).padStart(2, '0')}b${String(bi + 1).padStart(2, '0')}`;

// Every line that has to be recorded: [{ key, text }]
export function spokenLines(sb) {
  const out = [];
  sb.scenes.forEach((sc, si) => {
    if (sc.card?.say) out.push({ key: lineKey(si, 0), text: sc.card.say });
    (sc.beats ?? []).forEach((b, bi) => { if (b.say) out.push({ key: lineKey(si, bi), text: b.say }); });
  });
  if (sb.outro?.say) out.push({ key: 'outro', text: sb.outro.say });
  return out;
}

// Where a character has to stand to work a prop, as a stage fraction; null when it is close enough.
function approach(d, st, sc) {
  const id = d.what ?? (d.act === 'lean' ? d.on : null); if (!id || !sc.props?.[id]) return null;
  const reach = { use: 130, kick: 105, grab: 95, carry: 95, throw: 95, lean: 80 }[d.act]; if (reach === undefined) return null;
  if (st.held[d.who] === id) return null;
  const half = (st.w[id] ?? 200) / 2, me = st.x[d.who], it = st.x[id];
  const gap = (half + reach * STAGE.UNIT) / STAGE.W, s = me <= it ? -1 : 1;
  return Math.abs(me - it) <= gap * 1.25 && Math.abs(me - it) >= gap * 0.6 ? null : clamp(it + s * gap, 0.04, 0.96);
}

function compileScene(sc, si, t0, voice, notes) {
  const st = { x: {}, w: {}, held: {}, on: {} };
  for (const [id, a] of Object.entries(sc.actors ?? {})) st.x[id] = a.x ?? 0.3;
  for (const [id, p] of Object.entries(sc.props ?? {})) { st.x[id] = p.x ?? (typeof p.on === 'string' ? sc.props[p.on]?.x : undefined) ?? 0.5; st.w[id] = propBox(p.is, p).w * (p.scale ?? 1) * STAGE.UNIT; if (typeof p.on === 'string') st.on[id] = p.on; }
  const env = { widthOf: (id) => st.w[id] };
  // the same rules as in sim.mjs: one pair of hands per thing, and what was held goes down on the other side
  const free = (id) => { for (const w of Object.keys(st.held)) if (st.held[w] === id) delete st.held[w]; delete st.on[id]; };
  const take = (who, what) => {
    const old = st.held[who]; if (old === what) return;
    if (old) st.x[old] = clamp(st.x[who] + (Math.sign(st.x[who] - st.x[what]) || 1) * ((st.w[old] ?? 200) / 2 + 150) / STAGE.W, 0.04, 0.96);
    free(what); st.held[who] = what;
  };
  const clips = [], lines = [], hushes = [], beats = [];
  let t = SCENE_IN;
  const busy = {}; // when each character's body is free again

  sc.beats.forEach((b, bi) => {
    const key = lineKey(si, bi), v = b.say ? voice[key] : null;
    const start = t, say0 = start + (b.lead ?? LINE_LEAD), len = v?.seconds ?? 0, say1 = b.say ? say0 + len : start;
    if (v) lines.push({ key, t0: say0, t1: say1, text: b.say, words: v.words });
    let end = say1;
    const last = {}; // end of the previous act per character, within this beat
    for (const d of b.do ?? []) {
      const who = d.who ?? 'stage', table = actTable(d.who, sc), act = table[d.act], cue = cueOf(d, act);
      // a prop someone is working with is busy too: things happen to it in the order they are written
      let at = Math.max(last[who] ?? start, last[d.what] ?? start);
      if (typeof cue === 'number') at = b.say ? say0 + cue * len : start + cue;
      else if (cue === 'end') at = say1;
      else if (typeof cue === 'string' && cue.startsWith('after ')) at = last[cue.slice(6)] ?? start;
      else if (typeof cue === 'string') at = say0 + (wordTime(v?.words ?? [], cue) ?? 0);
      at += d.delay ?? 0;
      const c = { ...d, who };
      const add = (name, params, from, T) => { clips.push({ who, act: name, table, c: params, t0: from, T }); return from + T; };

      if (table === ACTOR_ACTS && !LIGHT.has(d.act)) {
        const idle = Math.max(start, busy[who] ?? 0);
        // walk over first if the prop is out of reach, starting early so the act still hits its cue
        let spot = d.act === 'push' ? act.lead(c, { ...st, from: st.x }, env).to : approach(c, st, sc);
        if (spot !== null && spot !== undefined && Math.abs(spot - st.x[who]) > 0.012) {
          const walk = Math.max(0.3, (Math.abs(spot - st.x[who]) * STAGE.W) / 760);
          // ...but "after gate" means after the gate, walking included
          const from = typeof cue === 'string' && cue.startsWith('after ') ? Math.max(idle, at) : Math.max(idle, at - walk);
          add('walk', { who, act: 'walk', to: spot, speed: 760 }, from, walk); st.x[who] = spot; at = Math.max(at, from + walk);
        } else at = Math.max(at, idle);
        if ((d.act === 'carry' || d.act === 'throw') && d.what && st.held[who] !== d.what) { at = add('grab', { who, act: 'grab', what: d.what }, at, 0.5); take(who, d.what); }
        const want = typeof cue === 'number' && b.say ? say0 + cue * len : null;
        if (want !== null && at - want > 0.6) notes.push(`scenes[${si}].beats[${bi}]: ${who} is still busy, "${d.act}" starts ${(at - want).toFixed(1)}s after its cue`);
      }
      if (['drop', 'carry', 'throw'].includes(d.act)) c.what ??= st.held[who];
      const T = Math.max(0.1, d.for ?? (typeof act.dur === 'function' ? act.dur(c, st) : act.dur));
      const done = add(d.act, c, at, T);
      const before = { ...st.x };
      if (act.after) act.after(c, d.act === 'push' ? { ...st, x: st.x, from: { ...st.x } } : st, env);
      if (d.act === 'grab') take(who, d.what);
      if (table === PROP_ACTS && ['toss', 'move', 'fall', 'vanish', 'explode'].includes(d.act)) free(who);
      if (d.act === 'push' || d.act === 'kick') free(d.what);
      if ((d.act === 'drop' || d.act === 'throw') && c.what) { st.x[c.what] = typeof d.to === 'number' ? d.to : st.x[d.on ?? d.to] ?? st.x[who] + 0.14; free(c.what); if (typeof d.on === 'string') st.on[c.what] = d.on; }
      const along = (id) => { for (const load of Object.keys(st.on)) if (st.on[load] === id && load !== id) { st.x[load] += st.x[id] - before[id]; along(load); } };
      for (const id of Object.keys(before)) if (!st.on[id] && st.x[id] !== before[id]) along(id);
      if (table === ACTOR_ACTS && !LIGHT.has(d.act)) busy[who] = done;
      last[who] = done; end = Math.max(end, done);
      if (d.what) last[d.what] = done;
      if (d.act === 'fall') last[d.on] = busy[d.on] = Math.max(busy[d.on] ?? 0, done);
    }
    beats.push({ t0: t0 + start, t1: t0 + end, silent: !b.say });
    t = end + (b.pause ?? BEAT_GAP);
    if (b.hush) hushes.push({ t0: t0 + (b.say && b.hush === 'after' ? say1 : start), t1: t0 + t });
  });
  const T = t + (sc.hold ?? 0.15);
  clips.sort((a, b) => a.t0 - b.t0);
  return { kind: 'stage', index: si, id: sc.id ?? `scene ${si + 1}`, t0, t1: t0 + T, transition: sc.transition ?? 'slide', place: sc.place, tint: sc.tint, camera: sc.camera, beats, actors: sc.actors, props: sc.props, clips, lines: lines.map((l) => ({ ...l, t0: t0 + l.t0, t1: t0 + l.t1 })), hushes };
}

// voice: { key: { seconds, words } } from the recording step
export function compileTimeline(sb, voice) {
  const scenes = [], notes = [];
  let t = 0;
  const music = []; // when a scene brings its own tune, which then plays on
  if (sb.titleCard !== false) { scenes.push({ kind: 'title', t0: 0, t1: TITLE_SECONDS, text: sb.title, sub: sb.subtitle, transition: 'cut', lines: [], hushes: [] }); t = TITLE_SECONDS; }
  sb.scenes.forEach((sc, si) => {
    if (sc.music !== undefined) music.push({ t, mood: sc.music || 'none' });
    if (sc.card) {
      const v = sc.card.say ? voice[lineKey(si, 0)] : null, T = Math.max(sc.card.for ?? 1.5, v ? v.seconds + 0.6 : 0);
      scenes.push({ kind: 'card', t0: t, t1: t + T, text: sc.card.text, sub: sc.card.sub, transition: sc.transition ?? 'cut', lines: v ? [{ key: lineKey(si, 0), t0: t + 0.25, t1: t + 0.25 + v.seconds, text: sc.card.say, words: v.words }] : [], hushes: [] });
      t += T; return;
    }
    const s = compileScene(sc, si, t, voice, notes); scenes.push(s); t = s.t1;
  });
  if (sb.remember || sb.outro) {
    const v = sb.outro?.say ? voice.outro : null, T = Math.max(3.4, (v?.seconds ?? 0) + 1.9);
    scenes.push({ kind: 'end', t0: t, t1: t + T, text: sb.remember ?? '', sub: sb.outro?.sub, transition: 'wipe', lines: v ? [{ key: 'outro', t0: t + 0.5, t1: t + 0.5 + v.seconds, text: sb.outro.say, words: v.words }] : [], hushes: [] });
    t += T;
  }
  const lines = scenes.flatMap((s) => s.lines);
  // a caption ends with its scene, and never runs into the next one
  const captions = scenes.flatMap((s) => s.lines.flatMap(captionChunks).map((c) => ({ ...c, t1: Math.min(c.t1, s.t1) })));
  captions.forEach((c, i) => { const n = captions[i + 1]; if (n) c.t1 = Math.min(c.t1, n.t0); });
  return { title: sb.title, seconds: t, scenes, lines, captions, hushes: scenes.flatMap((s) => s.hushes), music, notes };
}

// Splits a line into caption-sized pieces: one sentence at a time, long sentences between phrases
// (nobody ends up reading "five hundred and" or "a yacht." alone). Each piece is timed by its own
// words. Long captions are exactly the wall of text this plugin exists to avoid.
const CAPTION = 46;
const NUMBER = /^[\d.,]*\d|^(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|(thir|four|fif|six|seven|eigh|nine)teen|(twen|thir|for|fif|six|seven|eigh|nine)ty|hundred|thousand|million|billion)(-|s?\b)/i;
const LITTLE = /^(an?|the|of|to|in|on|at|by|for|from|with|into|and|or|but|so|if|as|than|that|which|who|is|are|was|were|be|has|had|have|does|do|did|will|can|not|no|its?|their|his|her|our|your|my|every|very)$/i;
const CLAUSE = /^(and|or|but|so|because|that|which|who|when|while|where|if|until|before|after|since|is|are|was|were|has|had|will|can)$/i;
const PHRASE = /^(for|with|to|from|in|on|at|by|into|than|as|about|without|like)$/i;
// How much it hurts to break a caption after word i.
function seam(words, i) {
  const [z, a, b, c] = [-1, 0, 1, 2].map((k) => (words[i + k]?.word ?? '').replace(/^[^\p{L}\p{N}\u2013\u2014]+/u, '')), num = (w) => NUMBER.test(w), and = (w) => /^and$/i.test(w);
  if (/[,\u2013\u2014]["')]*$/.test(a)) return 0;
  if ((num(a) && (num(b) || (and(b) && num(c)))) || (and(a) && num(z) && num(b))) return 9; // "five hundred / and sixty"
  if (LITTLE.test(a)) return 6; // "the / price"
  return CLAUSE.test(b) ? 1 : PHRASE.test(b) ? 2 : num(a) ? 8 : 4; // "sixty / times"
}
// The cheapest way to break a sentence up: at good seams, into pieces of about the same length.
function phrases(words, length) {
  const goal = length(words) / Math.ceil(length(words) / CAPTION), best = [{ cost: 0 }];
  for (let n = 1; n <= words.length; n++) for (let m = 0; m < n; m++) {
    const piece = words.slice(m, n), l = length(piece), whole = n - m === words.length;
    const cost = best[m].cost + 1.2 + 2 * (l / goal - 1) ** 2 + 0.5 * Math.max(0, l - CAPTION) + (l > CAPTION + 6 ? 50 + l : 0) + (n - m < 3 && !whole ? 5 : 0) + (n < words.length ? seam(words, n - 1) : 0);
    if (!(cost >= best[n]?.cost)) best[n] = { cost, m };
  }
  const out = []; for (let n = words.length; n > 0; n = best[n].m) out.unshift(words.slice(best[n].m, n));
  return out;
}
export function captionChunks(line) {
  const sentences = [[]];
  for (const w of line.words ?? []) { sentences.at(-1).push(w); if (/[.!?:;]["')]*$/.test(w.word)) sentences.push([]); }
  // very short sentences ride with the previous one: "Every. Single. Time."
  const length = (ws) => ws.reduce((n, w) => n + w.word.length + 1, -1);
  const joined = [];
  for (const s of sentences.filter((x) => x.length)) { const p = joined.at(-1); if (p && length(s) < 13 && length(p) + length(s) <= CAPTION) p.push(...s); else joined.push([...s]); }
  const out = [];
  // Where the narrator pauses, the caption waits too: "for the price of a stool," ... "a piano."
  // `full` is the whole piece, so the words already there do not move when the rest arrives.
  const push = (ws) => {
    const full = ws.map((w) => w.word).join(' ');
    let from = 0;
    ws.forEach((w, i) => {
      const next = ws[i + 1]; if (next && next.t0 - w.t1 < 0.3) return;
      out.push({ t0: line.t0 + ws[from].t0, t1: line.t0 + w.t1 + 0.35, text: ws.slice(0, i + 1).map((q) => q.word).join(' '), full }); from = i + 1;
    });
  };
  for (const s of joined) for (const p of length(s) > CAPTION ? phrases(s, length) : [s]) push(p);
  // hold each caption until the next one so the strip does not flicker between them
  out.forEach((c, i) => { const n = out[i + 1]; if (n) c.t1 = n.full === c.full || n.t0 - c.t1 < 0.5 ? n.t0 : c.t1; });
  return out;
}

const stamp = (t, sep) => { const ms = Math.max(0, Math.round(t * 1000)); const p = (n, l = 2) => String(n).padStart(l, '0'); return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)}${sep}${p(ms % 1000, 3)}`; };
// A subtitle file is also read as a transcript, so a caption that arrives in parts is one entry here.
export function toSrt(captions) {
  const whole = [];
  for (const c of captions) { const p = whole.at(-1); if (p && c.full && p.full === c.full && c.t0 - p.t1 < 0.01) p.t1 = c.t1; else whole.push({ ...c, text: c.full ?? c.text }); }
  return whole.map((c, i) => `${i + 1}\n${stamp(c.t0, ',')} --> ${stamp(c.t1, ',')}\n${c.text}\n`).join('\n');
}

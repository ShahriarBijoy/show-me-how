import { add, buffer, fadeEnds, filter, fromDb, midi, mulberry32, noise, rmsOf, saw, shape, square, strike, tone } from './dsp.mjs';

// A bed that sits under a talking voice: few notes, soft attacks, and little energy between 1 and
// 4 kHz, which is where consonants live and where a tune would cost the listener words.

// Instruments return one note. `len` is how long it is held; plucked ones ignore it.
const INSTRUMENTS = {
  pizz: (hz) => filter(tone(0.34, hz, { partials: [1, 0.6, 0.35, 0.2, 0.1], amp: strike(0.34, 0.003) }), 'low', 800),
  pizzbass: (hz) => filter(tone(0.9, hz, { partials: [0.8, 0.7, 0.45, 0.25, 0.12], amp: strike(1.0, 0.005) }), 'low', 620),
  reed: (hz, len) => filter(tone(len + 0.2, hz, { partials: square(7), amp: held(len, 0.12, 0.18, 0.5) }), 'low', 850),
  bass: (hz, len) => filter(tone(len + 0.12, hz, { partials: [0.8, 0.7, 0.4, 0.2], amp: held(len, 0.008, 0.1, 1.6) }), 'low', 700),
  clarinet: (hz, len) => filter(tone(len + 0.05, hz, { partials: square(7), amp: held(len, 0.018, 0.045, 3) }), 'low', 1300),
  marimba: (hz) => tone(0.6, hz, { partials: [1, 0, 0, 0.22, 0, 0, 0, 0, 0, 0.04], amp: strike(0.6, 0.002) }),
  vibes: (hz, len) => tone(len + 0.9, hz, { partials: [1, 0, 0, 0.12], amp: (t) => strike(1.6, 0.004)(t) * (1 + 0.22 * Math.sin(2 * Math.PI * 5 * t)) }),
  musicbox: (hz) => tone(1.4, hz, { partials: [1, 0.05, 0.1, 0, 0, 0.05], amp: strike(1.5, 0.002) }),
  guitar: (hz) => filter(tone(0.5, hz, { partials: [1, 0.55, 0.35, 0.2, 0.1], amp: strike(0.55, 0.004) }), 'low', 1100),
  horn: (hz, len) => filter(tone(len + 0.08, hz, { partials: saw(8), amp: held(len, 0.02, 0.07, 2) }), 'low', 1000),
  pad: (hz, len) => filter(tone(len + 0.5, (t) => hz * (1 + 0.002 * Math.sin(2 * Math.PI * 4.6 * t)), { partials: [1, 0.3, 0.12], amp: held(len, 0.25, 0.5, 0) }), 'low', 800),
};

function held(len, attack, release, fade) {
  return (t) => Math.min(1, t / attack) * (t < len ? 1 : Math.max(0, 1 - (t - len) / release)) * Math.exp(-fade * t);
}

const DRUMS = {
  kick: () => tone(0.2, (t) => 52 + 90 * Math.exp(-t * 45), { partials: [1, 0.3], amp: strike(0.2) }),
  hat: (rand) => filter(shape(noise(0.05, rand), strike(0.05)), 'high', 7500),
  shaker: (rand) => filter(shape(noise(0.09, rand), (t) => Math.sin(Math.PI * Math.min(1, t / 0.09)) ** 2), 'high', 6500),
  brush: (rand) => filter(shape(noise(0.34, rand), (t) => Math.min(1, t / 0.06) * strike(0.45)(t)), 'high', 4800),
  clap: (rand) => filter(shape(noise(0.12, rand), strike(0.12)), 'high', 5000),
  rim: () => tone(0.05, 820, { partials: [1, 0.4], amp: strike(0.05) }),
};

const CHORDS = { m: [0, 3, 7, 10], M: [0, 4, 7, 11], 7: [0, 4, 7, 10], d: [0, 3, 6, 9], m6: [0, 3, 7, 9] };
const NOTES = { C: 0, Db: 1, D: 2, Eb: 3, E: 4, F: 5, Gb: 6, G: 7, Ab: 8, A: 9, Bb: 10, B: 11 };

function chord(name) {
  const [, root, kind] = /^([A-G]b?)(.*)$/.exec(name);
  return { root: NOTES[root], tones: CHORDS[kind || 'M'].map((n) => (NOTES[root] + n) % 12) };
}

// The nearest octave of a pitch class to a target note, so lines move by step and stay in register.
const nearest = (pc, target) => pc + 12 * Math.round((target - pc) / 12);
const pick = (rand, list) => list[Math.floor(rand() * list.length)];

// Rhythms are lists of beats. A melody is made of a two-bar question and an answer that keeps the
// rhythm but moves to the chord of its own bar, which is what makes it sound composed.
function melody(ctx, { instrument, rhythms, center, gain, len = 0.4, rest = 0.3 }) {
  const { rand, chords, bar, section, play } = ctx;
  if (bar % 4 === 0) section.motif = null;
  if (section.motif === null) section.motif = rand() < rest && bar > 0 ? [] : [0, 1].map(() => pick(rand, rhythms));
  const beats = section.motif[bar % 2] ?? [];
  // The fourth bar of each phrase is left open for the narrator and for the ear.
  if (bar % 4 === 3 && rand() < 0.6) return;
  beats.forEach((beat, i) => {
    const step = pick(rand, [-4, -2, 0, 2, 4]);
    const at = Math.max(center - 7, Math.min(center + 9, (section.last ?? center) + step));
    const options = chords[0].tones.map((pc) => nearest(pc, at)).sort((a, b) => Math.abs(a - at) - Math.abs(b - at));
    // Repeating the previous note twice in a row is what makes generated tunes sound stuck.
    const note = options[0] === section.last ? options[1] : options[0];
    section.last = note;
    play(instrument, note, beat, len, gain * (i ? 0.85 : 1));
  });
}

const SNEAKY_IDEAS = {
  // Left foot, right foot, stop.
  steps({ at, play, root, fifth }) {
    if (at === 3) return play('pizzbass', root, 0, 0, 0.8);
    play('pizzbass', root, 0, 0, 0.95);
    play('pizzbass', fifth, 2, 0, 0.7);
  },
  // Three rising semitones into the next chord, then holding its breath.
  creep({ at, play, root, lead }) {
    if (at === 0 || at === 2) play('pizzbass', root, 0, 0, 0.85);
    if (at === 1) [3, 2, 1].forEach((n, i) => play('pizzbass', lead - n, 1 + i, 0, 0.55 + i * 0.12));
  },
  // A short question low on the strings, and half an answer.
  question({ at, play, root, mid, notes }) {
    if (at % 2 === 0) play('pizzbass', root, 0, 0, 0.75);
    if (at === 0) [1, 1.5, 2.5].forEach((beat, i) => play('pizz', mid(notes[i]), beat, 0, 0.42));
    if (at === 1) play('pizz', mid(notes[3]), 0, 0, 0.45);
    if (at === 2) [2.5, 3].forEach((beat, i) => play('pizz', mid(notes[i + 1]), beat, 0, 0.36));
  },
  // Bass on the beat, a dry chord just after it, as if caught out.
  caught({ at, play, root, now }) {
    if (at === 1 || at === 3) return;
    play('pizzbass', root, 0, 0, 0.9);
    now.tones.slice(0, 3).forEach((pc) => play('pizz', nearest(pc, 55), at ? 2.5 : 1.5, 0, 0.24));
  },
  // One long low reed note that moves once. The only thing here that is not plucked.
  lurk({ at, play, root, mid }) {
    if (at === 0) { play('pizzbass', root, 0, 0, 0.7); play('reed', mid(0), 1, 1.6, 0.13); }
    if (at === 1) play('reed', mid(2), 0, 0.9, 0.11);
    if (at === 2) { play('pizzbass', root, 0, 0, 0.7); play('pizzbass', root + 12, 3.5, 0, 0.35); }
  },
  // Almost nothing.
  freeze({ at, play, root, rand }) {
    if (at === 0) play('pizzbass', root, 0, 0, 0.85);
    if (at === 2) play('pizz', nearest(root, 51), rand() < 0.5 ? 1.5 : 3, 0, 0.35);
  },
};

const MOODS_SPEC = {
  // Someone creeping about, badly. The default bed, under the driest voice, so the plucked part is
  // mostly rests: each four-bar phrase is one small idea with a hole after it, drawn from a bag that
  // is only refilled when empty. A tune, or a hard pulse, talks over the punchlines. Soft held
  // strings, quiet steps and a scrap of clarinet go on, or the holes sound like no music at all.
  sneaky: {
    bpm: 92, beats: 4, swing: 0.6, level: -21, home: 4,
    forms: [['Dm', 'Dm', 'Gm', 'A7'], ['Dm', 'Bb', 'Ed', 'A7'], ['Gm', 'Gm', 'Dm', 'A7'], ['Dm', 'C', 'Bb', 'A7'], ['Bb', 'Gm', 'Ed', 'A7'], ['Dm', 'Fm', 'Gm', 'Dm']],
    bar(ctx) {
      const { rand, chords: [now, next], bar, section, drum } = ctx;
      const at = bar % 4;
      let rested = true;
      const play = (...note) => { rested = false; ctx.play(...note); };
      if (at === 0) {
        section.bag = section.bag?.length ? section.bag : Object.keys(SNEAKY_IDEAS).map((id) => [rand(), id]).sort((a, b) => a[0] - b[0]).map(([, id]) => id);
        // A fresh bag may start with the idea that just finished.
        if (section.bag[0] === section.idea) section.bag.push(section.bag.shift());
        section.idea = bar === 0 ? 'steps' : section.bag.shift();
        section.notes = [0, 1, 2, 3].map(() => Math.floor(rand() * 3));
      }
      const low = (pc) => nearest(pc, 39);
      SNEAKY_IDEAS[section.idea]({ at, play, notes: section.notes, now, low, root: low(now.root), fifth: low(now.tones[2]), lead: low(next.root), mid: (n) => nearest(now.tones[n], 66), rand });
      // A few empty beats are a pause; a few empty seconds sound as if the music has crashed. One
      // soft step and a breath of brushes keep the thread without starting a groove.
      if (rested) play('pizzbass', low(now.tones[at === 3 ? 2 : 0]), 0, 0, 0.42);
      now.tones.slice(0, 3).forEach((pc) => ctx.play('pad', nearest(pc, 63), 0, 2.4, 0.1));
      if (at === 0) section.steps = pick(rand, [[1, 3], [1.5, 3], [1, 2.5], [1, 1.5, 3], [2, 3.5]].filter((s) => s.join() !== section.steps?.join()));
      section.steps.forEach((beat, i) => now.tones.slice(1, 3).forEach((pc) => ctx.play('pizz', nearest(pc, i ? 64 : 67), beat, 0, 0.34)));
      melody(ctx, { instrument: 'clarinet', center: 69, gain: 0.13, len: 0.5, rest: 0.3, rhythms: [[0, 1.5], [0.5, 2], [1, 2.5], [0, 0.5, 2]] });
      drum('brush', 1, 0.05); drum('brush', 3, 0.07);
    },
  },
  curious: {
    bpm: 98, beats: 4, swing: 0.5,
    forms: [['C', 'D7', 'C', 'Em'], ['Am', 'F', 'C', 'G7'], ['F', 'Em', 'Dm', 'G7'], ['C', 'Am', 'D7', 'G7']],
    bar(ctx) {
      const { rand, chords: [now], bar, play, drum } = ctx;
      play('bass', nearest(now.root, 43), 0, 0.9, 0.6);
      if (bar % 2) play('bass', nearest(now.tones[2], 43), 2.5, 0.5, 0.45);
      const order = pick(rand, [[0, 1, 2, 3, 2, 1], [0, 2, 1, 3, 1, 2], [2, 0, 1, 3, 2, 0]]);
      order.forEach((n, i) => { if (rand() < 0.86) play('marimba', nearest(now.tones[n], 62 + (n === 3 ? 4 : 0)), [0, 0.5, 1, 1.5, 2.5, 3][i], 0.3, i ? 0.3 : 0.4); });
      if (bar % 8 >= 4) drum('shaker', 1, 0.09), drum('shaker', 3, 0.09);
      melody(ctx, { instrument: 'vibes', center: 74, gain: 0.2, len: 0.4, rest: 0.45, rhythms: [[0, 1.5], [0.5, 2], [1, 2, 3], [0, 3]] });
    },
  },
  // Something good has arrived: a strummed little band with a tune you could whistle. It opens with
  // bass and strings and the drums join after two bars. The groove stays, and every eight bars
  // somebody else gets the tune: one of either for a minute sounds like a loop, or like a jukebox.
  bright: {
    bpm: 112, beats: 4, swing: 0.56, home: 3,
    forms: [['G', 'D7', 'Em', 'C'], ['C', 'G', 'Am', 'D7'], ['Em', 'C', 'G', 'D7'], ['Am', 'D7', 'G', 'Em'], ['C', 'D7', 'Bm', 'Em'], ['Em', 'Bm', 'C', 'D7']],
    bar(ctx) {
      const { rand, chords: [now, next], bar, play, drum } = ctx;
      const root = nearest(now.root, 43), fifth = nearest(now.tones[2], 43), full = bar >= 2, part = Math.floor(bar / 8) % 3;
      play('bass', root, 0, 0.7, 0.62); play('bass', root, 1.5, 0.25, 0.4); play('bass', fifth, 2, 0.6, 0.52);
      // one step into the next chord, so the bars lean forward
      play('bass', nearest(next.root, 43) + (next.root === now.root ? 0 : pick(rand, [-2, 2])), 3.5, 0.25, 0.36);
      (bar % 2 ? [0, 1, 1.5, 2.5, 3] : [0, 1, 1.5, 2.5, 3, 3.5]).forEach((b, k) => now.tones.slice(0, 3).forEach((pc) => play('guitar', nearest(pc, 64), b, 0.3, k ? 0.12 : 0.17)));
      if (part === 1) [0, 1, 2, 1, 2, 0, 1, 2].forEach((n, e) => play('pizz', nearest(now.tones[n], 70), e / 2, 0, e % 4 ? 0.16 : 0.22));
      else [0.5, 2, 3.5].forEach((b, k) => { if (rand() < 0.7) play('marimba', nearest(now.tones[[2, 1, 0][k]], 69), b, 0.3, 0.16); });
      if (full) {
        drum('kick', 0, 0.42); drum('kick', 2, 0.36); drum('clap', 1, 0.11); drum('clap', 3, 0.12);
        for (let e = 0; e < 8; e++) drum('shaker', e / 2, e % 2 ? 0.08 : 0.05);
      }
      const [instrument, center, gain] = [['vibes', 76, 0.26], ['musicbox', 79, 0.3], ['clarinet', 72, 0.17]][part];
      melody(ctx, { instrument, center, gain, len: 0.35, rest: 0.25, rhythms: [[0, 0.5, 1.5, 2], [0, 1, 1.5, 3], [0.5, 1, 2, 2.5], [0, 1.5, 2, 3], [1, 1.5, 2, 3.5], [0, 2]] });
    },
  },
  noir: {
    bpm: 74, beats: 4, swing: 0.66,
    forms: [['Cm6', 'Cm6', 'Fm', 'G7'], ['Cm', 'Ab', 'Dd', 'G7'], ['Fm', 'Cm', 'Ab7', 'G7'], ['Cm', 'Bb7', 'Ab', 'G7']],
    bar(ctx) {
      const { rand, chords: [now, next], play, drum } = ctx;
      // A walking line: root, two chord tones, then one step from wherever the next bar begins.
      const target = nearest(next.root, 39);
      [nearest(now.root, 39), nearest(now.tones[1], 41), nearest(now.tones[2], 42), target + pick(rand, [-1, 1, 2])].forEach((n, beat) => play('bass', n, beat, 0.62, beat ? 0.62 : 0.75));
      drum('brush', 1, 0.16); drum('brush', 3, 0.18);
      if (rand() < 0.6) drum('hat', 1.5, 0.05), drum('hat', 3.5, 0.05);
      if (rand() < 0.55) now.tones.slice(1).forEach((pc) => play('vibes', nearest(pc, 63), pick(rand, [0.5, 1.5]), 0.8, 0.18));
      melody(ctx, { instrument: 'clarinet', center: 65, gain: 0.34, len: 0.7, rest: 0.4, rhythms: [[0, 1.5], [1, 2.5], [0.5, 1.5, 2], [2]] });
    },
  },
  hype: {
    bpm: 132, beats: 4, swing: 0.5,
    forms: [['Em', 'C', 'G', 'D7'], ['Em', 'D7', 'C', 'B7'], ['C', 'D7', 'Em', 'Em'], ['Am', 'C', 'D7', 'B7']],
    bar(ctx) {
      const { rand, chords: [now], bar, play, drum } = ctx;
      const root = nearest(now.root, 40);
      for (let e = 0; e < 8; e++) { play('bass', e % 2 ? root + 12 : root, e / 2, 0.17, e % 2 ? 0.42 : 0.6); drum('hat', e / 2, e % 2 ? 0.13 : 0.07); }
      for (let b = 0; b < 4; b++) drum('kick', b, 0.75);
      drum('clap', 1, 0.2); drum('clap', 3, 0.2);
      if (bar % 4 === 3) [2.5, 2.75, 3, 3.25, 3.5].forEach((b) => drum('clap', b, 0.13));
      const stabs = bar % 8 < 4 ? [0, 1.5] : [0, 0.75, 1.5, 3];
      stabs.forEach((b) => now.tones.slice(0, 3).forEach((pc) => play('horn', nearest(pc, 57), b, 0.12, 0.17)));
      melody(ctx, { instrument: 'horn', center: 66, gain: 0.2, len: 0.18, rest: 0.4, rhythms: [[0, 0.5, 1, 2], [0, 1, 1.5, 2.5], [0.5, 1, 2, 3]] });
      if (rand() < 0.3) play('horn', root + 24, 3.5, 0.15, 0.16);
    },
  },
  // Bossa: the bass leans on beat 3, the guitar never quite lands where it should.
  muzak: {
    bpm: 122, beats: 4, swing: 0.5,
    forms: [['F', 'F', 'Gm', 'C7'], ['F', 'Dm', 'Gm', 'C7'], ['Bb', 'Bbm6', 'Am', 'D7'], ['Gm', 'C7', 'F', 'D7']],
    bar(ctx) {
      const { rand, chords: [now], bar, play, drum } = ctx;
      const root = nearest(now.root, 41), fifth = nearest(now.tones[2], 40);
      play('bass', root, 0, 0.62, 0.62); play('bass', fifth, 1.5, 0.2, 0.4); play('bass', fifth, 2, 0.62, 0.55); play('bass', root, 3.5, 0.2, 0.4);
      (bar % 2 ? [0.5, 1.5, 3] : [0, 1, 2.5, 3.5]).forEach((b) => now.tones.slice(1).forEach((pc) => play('guitar', nearest(pc, 60), b, 0.3, 0.14)));
      for (let e = 0; e < 8; e++) drum('shaker', e / 2, e % 2 ? 0.06 : 0.1);
      (bar % 2 ? [1, 2.5] : [0, 1.5, 3]).forEach((b) => drum('rim', b, 0.09));
      melody(ctx, { instrument: 'vibes', center: 72, gain: 0.24, len: 0.35, rest: 0.25, rhythms: [[0, 1.5, 2, 3], [0.5, 1, 2.5], [0, 0.5, 1.5, 3], [1, 1.5, 3]] });
      if (rand() < 0.15) play('vibes', nearest(now.tones[3], 76), 3.5, 0.3, 0.14);
    },
  },
  lullaby: {
    bpm: 84, beats: 3, swing: 0.5,
    forms: [['C', 'G7', 'Am', 'F'], ['C', 'F', 'G7', 'C'], ['Am', 'Em', 'F', 'G7'], ['F', 'C', 'Dm', 'G7']],
    bar(ctx) {
      const { rand, chords: [now], play } = ctx;
      play('pad', nearest(now.root, 52), 0, 1.7, 0.18);
      play('pad', nearest(now.tones[2], 58), 0, 1.7, 0.13);
      play('guitar', nearest(now.root, 50), 0, 0.4, 0.24);
      [1, 2].forEach((b) => now.tones.slice(1, 3).forEach((pc) => play('guitar', nearest(pc, 60), b, 0.4, 0.14)));
      melody(ctx, { instrument: 'musicbox', center: 76, gain: 0.32, len: 0.5, rest: 0.2, rhythms: [[0, 1, 2], [0, 2], [0, 0.5, 1, 2], [0]] });
      if (rand() < 0.2) play('musicbox', nearest(now.tones[2], 84), 2.5, 0.4, 0.1);
    },
  },
};

export const MOODS = [...Object.keys(MOODS_SPEC), 'none'];

// The level a full arrangement is rendered at. A sparse one asks for less: average loudness counts
// its rests, so matching the average would make every single note too loud.
export const MUSIC_RMS_DB = -20;

// `fadeIn` is short for a tune that arrives in the middle of a film: its first beat is the entrance.
export function renderMusic({ mood = 'sneaky', seconds, seed = 1, fadeIn = 0.6 }) {
  if (!MOODS.includes(mood)) throw new Error(`Unknown music mood "${mood}". Use ${MOODS.join(' | ')}`);
  const out = buffer(Math.max(0, seconds));
  if (mood === 'none' || !out.length) return out;
  const { bpm, beats, swing, forms, bar: writeBar, level = MUSIC_RMS_DB, home = 2 } = MOODS_SPEC[mood];
  const rand = mulberry32(seed);
  const beatS = 60 / bpm;
  const bars = Math.ceil(seconds / (beats * beatS));

  // The same handful of notes comes back hundreds of times, so each is synthesised once.
  const notes = new Map();
  const cached = (id, render) => notes.get(id) ?? notes.set(id, render()).get(id);
  // Swing pushes the off-beat eighth late: 0.5 is straight, 0.66 is a full shuffle.
  const when = (bar, beat) => {
    const whole = Math.floor(beat), part = beat - whole;
    return (bar * beats + whole + (part === 0.5 ? swing : part)) * beatS;
  };
  const human = () => (rand() - 0.5) * 0.012;

  // Four-bar phrases: the first one comes back every `home` phrases as the tune's home, the ones
  // in between are drawn from the rest, so 90 seconds has a shape instead of a loop.
  const plan = [];
  for (let phrase = 0; plan.length <= bars; phrase++) plan.push(...(phrase % home === 0 ? forms[0] : forms[1 + Math.floor(rand() * (forms.length - 1))]));
  const section = {};
  for (let bar = 0; bar < bars; bar++) {
    const play = (instrument, note, beat, len, gain) => {
      add(out, cached(`${instrument} ${note} ${len}`, () => INSTRUMENTS[instrument](midi(note), len)), Math.max(0, when(bar, beat) + human()), gain * (0.9 + rand() * 0.2));
    };
    const drum = (name, beat, gain) => add(out, cached(`${name} ${Math.floor(rand() * 3)}`, () => DRUMS[name](rand)), when(bar, beat), gain * (0.85 + rand() * 0.3));
    writeBar({ rand, bar, section, play, drum, chords: [chord(plan[bar]), chord(plan[bar + 1])] });
  }

  // Make room for the voice at 2 kHz, and thin out the bottom octave: a laptop cannot play it, so
  // leaving it in would only push down the part of the music people can hear. For the same reason
  // the level is set by what is left above the bass, up to where headphones would get too much of it.
  const presence = filter(out, 'band', 2000, 0.8), rumble = filter(out, 'low', 170, 0.6);
  for (let i = 0; i < out.length; i++) out[i] -= presence[i] * 0.45 + rumble[i] * 0.75;
  const scale = Math.min(fromDb(level - 4) / (rmsOf(filter(filter(out, 'high', 300), 'high', 300)) || 1), fromDb(level + 4) / (rmsOf(out) || 1));
  for (let i = 0; i < out.length; i++) out[i] = Math.tanh(out[i] * scale);
  return fadeEnds(out, Math.min(fadeIn, seconds / 6), Math.min(1.8, seconds / 4));
}

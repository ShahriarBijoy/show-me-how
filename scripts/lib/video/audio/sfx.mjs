import { RATE } from './wav.mjs';
import { add, buffer, fadeEnds, filter, gainTo, glide, lerp, midi, mixOf, modes, mulberry32, noise, saw, shape, square, strike, tone } from './dsp.mjs';

// Every effect is computed, so there is nothing to license or download. `level` is the peak the
// effect is normalised to: a footstep under dialogue should be felt, a falling shelf should not.
const make = (level, render) => (rand) => fadeEnds(gainTo(render(rand), level), 0.0005, 0.006);

const hump = (d, at = 0.5, power = 1.5) => (t) => {
  const x = t / d;
  return Math.max(0, Math.sin(Math.PI * (x < at ? x / at / 2 : 0.5 + (x - at) / (1 - at) / 2))) ** power;
};
const hold = (d, attack, release) => (t) => Math.min(1, t / attack, Math.max(0, d - t) / release);
const near = (rand, x, spread = 0.06) => x * (1 + (rand() * 2 - 1) * spread);
const burst = (rand, d, decay, attack) => shape(noise(d, rand), strike(decay, attack));

// A rising chirp: a bubble's pitch climbs because it shrinks the air path as it closes.
const blip = (d, from, to, decay = d) => tone(d, (t) => glide(from, to, t / d), { partials: [1, 0.12], amp: strike(decay, 0.004) });

const tom = (d, hz, rand) => mixOf(d, [tone(d, (t) => glide(hz * 1.5, hz, t / 0.05), { partials: [1, 0.3, 0.1], amp: strike(d) })], [filter(burst(rand, 0.03, 0.03), 'band', 1200, 0.8), 0, 0.3]);
const snare = (d, rand, bright = 1) => mixOf(d, [filter(burst(rand, d, d), 'band', 2600 * bright, 0.6), 0, 1], [tone(d, (t) => glide(260, 185, t / 0.03), { amp: strike(d * 0.6) }), 0, 0.7]);

// Clicks of one key: the switch, then the key bottoming out a moment later, then letting go. The
// low part is filtered noise; with a pitch of its own, fast typing sounds like bubbles.
function key(rand, weight = 1) {
  const clack = (d, f, q) => filter(burst(rand, d, d, 0.0003), 'band', near(rand, f, 0.15), q);
  return mixOf(0.1, [clack(0.01, 3600, 1), 0, 0.7], [clack(0.028, 1500, 0.8), 0.006, 1.1 * weight], [clack(0.03, 420, 1), 0.006, 1.2 * weight], [clack(0.009, 4300, 1), 0.065, 0.35]);
}

// Broken china has no pitch: many unrelated modes that die at once, plus the crack itself. With
// fewer or longer modes the same recipe turns into wind chimes.
const shard = (rand, f, d) => mixOf(d,
  [modes(d, Array.from({ length: 6 }, (_, k) => ({ f: f * (1 + k * 0.42 + rand() * 0.38), a: 0.7 / (1 + k * 0.35), decay: d * (1 - k * 0.1) })))],
  [filter(burst(rand, Math.min(d, 0.03), 0.025, 0.0003), 'high', 2200), 0, 1.1]);

// Muted brass: a saw through a formant that opens and closes, which is what a plunger mute does.
function brass(d, freq, open, { n = 18, attack = 0.03, release = 0.06, q = 1.6 } = {}) {
  const raw = tone(d, freq, { partials: saw(n), amp: hold(d, attack, release) });
  return mixOf(d, [filter(raw, 'band', open, q), 0, 1], [filter(raw, 'low', 420), 0, 0.55]);
}

function pour(rand, count, gap) {
  const out = buffer(count * gap + 0.25);
  for (let i = 0; i < count; i++) {
    const base = near(rand, 230 + i * 28, 0.08);
    add(out, blip(0.13, base, base * 1.9, 0.16), i * gap, 1);
    add(out, blip(0.06, base * 2.2, base * 3.2, 0.07), i * gap + 0.07 + rand() * 0.02, 0.3);
  }
  return out;
}

const gulpSound = () => mixOf(0.3,
  [filter(tone(0.17, (t) => glide(420, 120, t / 0.13), { partials: saw(6), amp: hump(0.17, 0.3) }), 'low', 700, 1.4)],
  [blip(0.11, 150, 430, 0.12), 0.15, 0.55]);

export const SFX = {
  // The mouth pop: pitch races up, then the sound is cut off while still loud.
  pop: make(0.55, () => tone(0.085, (t) => glide(240, 1150, t / 0.055), { partials: [1, 0.2], amp: (t) => Math.min(1, t / 0.003) * (t < 0.05 ? 1 : strike(0.03)(t - 0.05)) })),

  // Few overtones on purpose: with a buzzy string the same wobble is unmistakably a whoopee cushion.
  // The spring below, bigger and lazier. Clean modes on purpose: give the string a buzz and the
  // same wobble is unmistakably a whoopee cushion.
  boing: make(0.5, (rand) => {
    const d = 0.85, f = near(rand, 225);
    const sway = (t) => Math.sin(2 * Math.PI * (7.5 * t + 5 * t * t));
    return mixOf(d, ...[[1, 1], [2.24, 0.75], [3.7, 0.5], [5.9, 0.28], [8.3, 0.12]].map(([ratio, a], k) => [tone(d, (t) => f * ratio * (1 + 0.2 * t) * (1 + 0.24 * sway(t) * Math.exp(-1.6 * t)), { amp: (t) => a * strike(d * (1.25 - k * 0.15), 0.002)(t) * (0.7 + 0.3 * sway(t)) })]));
  }),

  // Mostly noise. A sine that drops in pitch is a kick drum or a water drop, not a body landing.
  thud: make(0.75, (rand) => mixOf(0.34,
    [tone(0.26, (t) => glide(105, 68, t / 0.03), { partials: [1, 0.6, 0.35, 0.15], amp: strike(0.24) })],
    [filter(burst(rand, 0.3, 0.24), 'low', 260, 0.9), 0, 2.6],
    [filter(burst(rand, 0.05, 0.04), 'low', 1100), 0, 0.8])),

  // A hollow block struck once: fixed, unrelated modes and a knock. Any glide turns it into a drip.
  bonk: make(0.6, (rand) => {
    const f = near(rand, 440);
    return mixOf(0.24, [modes(0.24, [{ f, decay: 0.2 }, { f: f * 1.63, a: 0.7, decay: 0.12 }, { f: f * 2.71, a: 0.45, decay: 0.07 }, { f: f * 4.1, a: 0.25, decay: 0.035 }])], [filter(burst(rand, 0.012, 0.01, 0.0003), 'band', 2400, 0.8), 0, 1]);
  }),

  whoosh: make(0.4, (rand) => {
    const d = 0.6;
    return shape(filter(noise(d, rand), 'band', (t) => (t < d * 0.45 ? glide(280, 1500, t / (d * 0.45)) : glide(1500, 380, (t - d * 0.45) / (d * 0.55))), 1.5), hump(d, 0.45, 2.2));
  }),

  // Mostly breath with a note inside it. As pure slide whistles these two made every trip and
  // faint into a chase scene, which is the wrong joke for a dry narrator.
  'whoosh-down': make(0.3, (rand) => airSlide(rand, 0.6, 820, 190)),
  'slide-up': make(0.26, (rand) => airSlide(rand, 0.42, 260, 900)),

  // Something small and flat leaving a hand: air only, no weight behind it.
  'whoosh-light': make(0.16, (rand) => {
    const d = 0.3;
    return shape(filter(filter(noise(d, rand), 'band', (t) => (t < 0.12 ? glide(1300, 3400, t / 0.12) : glide(3400, 1700, (t - 0.12) / 0.18)), 1.1), 'high', 900), (t) => hump(d, 0.35, 2)(t) * (0.8 + 0.2 * Math.sin(2 * Math.PI * 31 * t)));
  }),

  // Air through a rubber toy: the pitch overshoots, then sags, with a rough edge from the reed.
  squeak: make(0.28, (rand) => {
    const d = 0.17, top = near(rand, 1500);
    const f = (t) => (t < 0.06 ? glide(top * 0.55, top, t / 0.06) : glide(top, top * 0.72, (t - 0.06) / 0.11));
    return tone(d, (t) => f(t) * (1 + 0.03 * Math.sin(2 * Math.PI * 85 * t)), { partials: [1, 0.55, 0.3, 0.12], amp: hold(d, 0.012, 0.05) });
  }),

  step: make(0.11, (rand) => mixOf(0.1,
    [tone(0.09, (t) => glide(190, 95, t / 0.04), { partials: [1, 0.3], amp: strike(0.09, 0.003) })],
    [filter(burst(rand, 0.05, 0.05, 0.003), 'low', near(rand, 900, 0.2)), 0, 0.6])),

  tick: make(0.2, (rand) => mixOf(0.05, [modes(0.05, [{ f: near(rand, 2300, 0.02), decay: 0.035 }, { f: 3900, a: 0.5, decay: 0.02 }])], [filter(burst(rand, 0.004, 0.004, 0.0002), 'high', 2500), 0, 0.5])),

  ding: make(0.4, () => modes(1.3, [{ f: 1318.5, decay: 1.5 }, { f: 1318.5 * 2.756, a: 0.45, decay: 0.7 }, { f: 1318.5 * 5.404, a: 0.2, decay: 0.3 }, { f: 1322, a: 0.4, decay: 1.4 }])),

  // A metal lid: modes that do not agree with each other, gone before they can ring like a bell.
  clank: make(0.5, (rand) => mixOf(0.5,
    [modes(0.45, [{ f: 611, decay: 0.2 }, { f: 1127, a: 0.7, decay: 0.16 }, { f: 1874, a: 0.5, decay: 0.11 }, { f: 2743, a: 0.3, decay: 0.07 }, { f: 623, a: 0.5, decay: 0.18 }])],
    [filter(burst(rand, 0.05, 0.03, 0.0004), 'band', 2100, 0.7), 0, 1.1],
    [modes(0.3, [{ f: 640, decay: 0.1 }, { f: 1190, a: 0.6, decay: 0.08 }]), 0.13, 0.35])),

  // A phone on a hard table: two buzzes, with the rattle of the case.
  vibrate: make(0.3, (rand) => {
    const d = 1.05, on = (t) => (t % 0.55 < 0.38 ? Math.min(1, (t % 0.55) / 0.02, (0.38 - (t % 0.55)) / 0.03) : 0);
    return mixOf(d, [shape(tone(d, 172, { partials: [1, 0.7, 0.55, 0.35, 0.25], amp: () => 1 }), on), 0, 0.8], [shape(filter(noise(d, rand), 'band', 1500, 1.2), (t) => on(t) * (0.5 + 0.5 * Math.sign(Math.sin(2 * Math.PI * 86 * t)))), 0, 0.35]);
  }),

  // A desk bell somebody has put a hand on: low, short, and with the clack of the plunger.
  bell: make(0.3, (rand) => mixOf(0.7,
    [modes(0.7, [{ f: 1046, decay: 0.75 }, { f: 1046 * 2.41, a: 0.3, decay: 0.28 }, { f: 1046 * 3.9, a: 0.1, decay: 0.12 }, { f: 1051, a: 0.35, decay: 0.7 }])],
    [filter(burst(rand, 0.02, 0.018, 0.0004), 'band', 900, 0.8), 0, 0.6])),

  // One tick and one tock, half a second apart, exactly a second long so it can be repeated. Any
  // faster and it is somebody typing.
  ticking: make(0.26, (rand) => {
    const one = (f) => mixOf(0.14, [modes(0.14, [{ f: near(rand, f, 0.01), decay: 0.11 }, { f: f * 1.72, a: 0.5, decay: 0.06 }, { f: f * 0.41, a: 0.5, decay: 0.09 }])], [filter(burst(rand, 0.004, 0.004, 0.0002), 'high', 2200), 0, 0.7], [filter(burst(rand, 0.006, 0.005, 0.0003), 'band', 3000, 2), 0.018, 0.3]);
    return mixOf(1, [one(2100), 0.005], [one(1560), 0.505, 0.85]);
  }),

  buzzer: make(0.32, () => {
    const d = 0.65, amp = hold(d, 0.006, 0.02);
    return filter(mixOf(d, [tone(d, 116, { partials: saw(24), amp })], [tone(d, 123.5, { partials: square(24), amp })]), 'low', 2200);
  }),

  // No hard edge anywhere, or a puff of smoke becomes a slap.
  poof: make(0.4, (rand) => shape(filter(noise(0.6, rand), 'low', (t) => glide(1500, 200, t / 0.45), 0.8), (t) => Math.min(1, t / 0.05) * 10 ** (-3 * t / 0.62))),

  // Wet means uneven: the slap is followed by noise that tears open and shut at random.
  splat: make(0.6, (rand) => {
    const d = 0.55;
    let level = 0.5, target = 0.5;
    const tear = (t) => { if (rand() < 0.0016) target = rand() ** 1.6; level += (target - level) * 0.012; return t < 0.03 ? 0 : level * strike(0.6)(t); };
    return mixOf(d,
      [filter(burst(rand, 0.12, 0.09), 'low', 750, 1), 0, 2.4],
      [filter(burst(rand, 0.05, 0.04, 0.0004), 'band', 2300, 0.7), 0, 1],
      [filter(shape(noise(d, rand), tear), 'band', (t) => glide(1500, 420, t / 0.35), 2.2), 0, 2.6]);
  }),

  // A shelf of crockery: one heavy hit, a hail of shards thinning out, and the last few bits.
  crash: make(0.68, (rand) => {
    const d = 1.6;
    const out = mixOf(d,
      [shape(filter(noise(0.9, rand), 'band', (t) => glide(3400, 1900, t / 0.5), 0.45), strike(0.85, 0.002)), 0, 1.5],
      [tone(0.25, (t) => glide(170, 65, t / 0.1), { partials: [1, 0.5, 0.2], amp: strike(0.25) }), 0, 1]);
    for (let i = 0; i < 46; i++) {
      const at = rand() ** 2.2 * 1.35;
      add(out, shard(rand, 1100 + rand() * 2600, 0.035 + rand() * 0.075), at, (0.2 + rand() * 0.45) * (1 - at * 0.5));
    }
    return out;
  }),

  // A piano meeting the pavement: every string at once in no key at all, the case breaking, one
  // bounce, and loose strings going off afterwards. It needs the middle of the keyboard: low
  // strings alone blend into a church bell.
  'piano-crash': make(0.8, (rand) => {
    const d = 2.8;
    // Two strings per note, a hair apart, whose overtones run sharp and die first.
    const string = (n, len) => modes(len, [0, 0.06].flatMap((off) => Array.from({ length: 10 }, (_, k) => ({ f: midi(n + off) * (k + 1) * Math.sqrt(1 + 0.0006 * (k + 1) ** 2), a: 0.5 / (k + 1) ** 0.95, decay: len * 1.2 / (1 + k * 0.4) }))));
    const wood = (at, gain) => [filter(burst(rand, 0.09, 0.07, 0.0005), 'band', 420 + rand() * 1500, 0.9), at, gain];
    const chord = (notes, len, gain, at) => notes.forEach((n) => add(out, string(n + rand() * 0.4, len), at + rand() * 0.03, gain * (n < 40 ? 0.7 : 1)));
    const out = mixOf(d,
      [filter(burst(rand, 0.3, 0.25), 'low', 480, 0.9), 0, 4],
      [filter(burst(rand, 0.25, 0.18, 0.0004), 'band', 1700, 0.5), 0, 2.2],
      ...Array.from({ length: 5 }, (_, i) => wood(0.06 + i * 0.13 + rand() * 0.08, 1.5 - i * 0.22)));
    chord([29, 34, 41, 46, 47, 52, 53, 58, 59, 61, 64, 65], 2.6, 0.9, 0);
    chord([36, 43, 49, 54, 60, 63], 1.8, 0.55, 0.34);
    for (let i = 0; i < 2; i++) add(out, string(45 + Math.floor(rand() * 12), 1.4), 0.75 + i * 0.35 + rand() * 0.1, 0.35);
    return fadeEnds(out, 0, 0.8);
  }),

  snap: make(0.45, (rand) => mixOf(0.12,
    [filter(burst(rand, 0.09, 0.07, 0.0008), 'band', near(rand, 2100, 0.05), 2.2)],
    [filter(burst(rand, 0.02, 0.015, 0.0004), 'band', 3300, 1.5), 0.004, 0.7],
    [modes(0.05, [{ f: 1150, decay: 0.05 }]), 0, 0.4])),

  click: make(0.28, (rand) => {
    const one = (f) => mixOf(0.02, [filter(burst(rand, 0.008, 0.006, 0.0002), 'band', f, 1.6)], [modes(0.02, [{ f: f * 0.55, decay: 0.014 }]), 0, 0.5]);
    return mixOf(0.11, [one(3000)], [one(3700), 0.075, 0.6]);
  }),

  type: make(0.26, (rand) => {
    const out = buffer(0.95);
    for (let at = 0.005; at < 0.82; at += 0.075 + rand() ** 2 * 0.14) add(out, key(rand, 0.5 + rand() * 0.9), at, 0.5 + rand() * 0.5);
    return out;
  }),

  // Ka-chunk: the handle's spring gives first, then rubber meets desk.
  stamp: make(0.7, (rand) => mixOf(0.36,
    [filter(burst(rand, 0.02, 0.016, 0.0004), 'band', 2300, 0.9), 0, 0.5],
    [filter(burst(rand, 0.2, 0.15), 'low', 430, 1), 0.075, 2.4],
    [tone(0.14, 98, { partials: [1, 0.7, 0.4, 0.2], amp: strike(0.12) }), 0.075, 0.6],
    [filter(burst(rand, 0.05, 0.04, 0.0004), 'band', 1500, 0.6), 0.075, 1.1])),

  // The strokes overlap: a roll with clean gaps between hits is heard as a ratchet, not a drum.
  drumroll: make(0.45, (rand) => {
    const d = 1.8, out = buffer(d);
    for (let at = 0, i = 0; at < d - 0.2; at += 0.043 + rand() * 0.006, i++) {
      const loud = lerp(0.3, 1, at / d) * (i % 2 ? 0.8 : 1) * (0.9 + rand() * 0.2);
      add(out, snare(0.19, rand, 0.9), at, loud);
      if (i % 2 === 0) add(out, tom(0.16, 92, rand), at, loud * 0.4);
    }
    return out;
  }),

  // Ba-dum, tss.
  rimshot: make(0.5, (rand) => {
    const cymbal = mixOf(0.9, [shape(filter(noise(0.9, rand), 'high', 6500, 1), strike(1.1, 0.004))]);
    return mixOf(1.4, [snare(0.2, rand, 0.8), 0, 0.9], [tom(0.32, 125, rand), 0.17, 1.1], [cymbal, 0.52, 0.42], [tom(0.24, 80, rand), 0.52, 0.7]);
  }),

  'sad-trombone': make(0.42, () => {
    const out = buffer(2.55);
    // Each note closes the mute as it dies: that is the "wah". The last one also sags in pitch.
    [58, 57, 56].forEach((n, i) => add(out, brass(0.34, midi(n), (t) => glide(1150, 430, t / 0.3)), i * 0.4));
    add(out, brass(1.3, (t) => midi(55 - 0.9 * Math.max(0, t - 0.5)) * (1 + 0.022 * Math.sin(2 * Math.PI * 5.6 * t) * Math.min(1, t * 3)), (t) => 760 + 330 * Math.sin(2 * Math.PI * 5.6 * t) * Math.exp(-t), { release: 0.45 }), 1.2, 1.1);
    return out;
  }),

  // The needle is dragged back and shoved forward; its speed is what we hear. Mostly
  // groove noise, because once the music underneath has a clear pitch the whole thing quacks.
  'record-scratch': make(0.45, (rand) => {
    const strokes = [[0, 0.09, 0.7], [0.12, 0.075, 0.8], [0.225, 0.3, 1]];
    const d = 0.55, speed = (t) => { for (const [at, len, v] of strokes) if (t >= at && t < at + len) return v * Math.sin(Math.PI * ((t - at) / len) ** 0.55); return 0; };
    const groove = filter(noise(d, rand), 'band', (t) => 260 + 1500 * speed(t), 1.1);
    const hiss = filter(noise(d, rand), 'band', (t) => 900 + 3600 * speed(t), 1.4);
    const music = tone(d, (t) => 80 + 900 * speed(t), { partials: saw(10) });
    return shape(mixOf(d, [groove], [hiss, 0, 0.6], [music, 0, 0.2]), (t) => speed(t) ** 0.7);
  }),

  // Each pulse is one stroke of a wing: a little scrape that sags in pitch. Steady tones beep.
  cricket: make(0.14, (rand) => {
    const f = near(rand, 4500, 0.03), out = buffer(1.5);
    const chirp = (at, hz, gain) => { for (let p = 0; p < 5; p++) add(out, tone(0.019, (t) => hz * (1.04 - 4 * t) * (1 + 0.01 * Math.sin(2 * Math.PI * 410 * t)), { partials: [1, 0.2], amp: (t) => hump(0.019, 0.6, 0.8)(t) * (0.75 + 0.25 * Math.sin(2 * Math.PI * 330 * t)) }), at + p * 0.025, gain * (0.55 + 0.1 * p + rand() * 0.15)); };
    for (const at of [0.03, 0.42, 0.97]) { chirp(at, f, 1); chirp(at + 0.19 + rand() * 0.04, f * 0.94, 0.28); }
    return out;
  }),

  // Laptop speakers have nothing below 100 Hz, so the overtones carry the beat for them.
  heartbeat: make(0.6, () => {
    const beat = (hz, d) => tone(d, (t) => glide(hz * 1.5, hz, t / 0.05), { partials: [1, 0.7, 0.35, 0.15], amp: strike(d, 0.008) });
    return mixOf(1.25, [beat(62, 0.24)], [beat(74, 0.2), 0.24, 0.7], [beat(62, 0.24), 0.8, 0.9], [beat(74, 0.2), 1.04, 0.63]);
  }),

  // A falling laser with mains hum chopping it up.
  zap: make(0.36, (rand) => {
    const d = 0.36;
    let jitter = 0;
    const arc = tone(d, (t) => { if (rand() < 0.004) jitter = rand() * 0.36 - 0.18; return glide(2600, 190, t / d) * (1 + jitter); }, { partials: square(9), amp: (t) => (Math.sin(2 * Math.PI * 95 * t) > -0.3 ? 1 : 0.25) * hold(d, 0.002, 0.14)(t) });
    return filter(mixOf(d, [arc], [filter(shape(noise(d, rand), () => (rand() < 0.02 ? 1.5 : 0.1)), 'high', 2500), 0, 0.5]), 'low', 7500);
  }),

  bubble: make(0.35, (rand) => {
    const out = buffer(0.5);
    [0, 0.13, 0.22, 0.34].forEach((at, i) => { const f = near(rand, 420 + 130 * i, 0.15); add(out, blip(0.085, f, f * 2.1, 0.1), at + rand() * 0.02, 0.6 + rand() * 0.4); });
    return out;
  }),

  // A flicked door stop. Unrelated metallic modes flutter together, faster as the swing shrinks.
  spring: make(0.42, (rand) => {
    const d = 1.1, f = near(rand, 300);
    const flutter = (t) => Math.sin(2 * Math.PI * (13 * t + 6 * t * t));
    return mixOf(d, ...[[1, 1], [2.32, 0.7], [3.85, 0.45], [6.1, 0.25], [8.9, 0.12]].map(([ratio, a], k) => [tone(d, (t) => f * ratio * (1 + 0.13 * flutter(t) * Math.exp(-2 * t)), { amp: (t) => a * strike(d * (1.15 - k * 0.12), 0.002)(t) * (0.7 + 0.3 * flutter(t)) })]));
  }),

  alarm: make(0.2, () => {
    const d = 1.3, on = (t) => (t % 0.325 < 0.29 ? 1 : 0);
    return filter(shape(tone(d, (t) => (Math.floor(t / 0.325) % 2 ? 660 : 880), { partials: square(11), amp: hold(d, 0.004, 0.01) }), on), 'low', 4200);
  }),

  tada: make(0.5, (rand) => {
    const chord = (d, notes, release) => mixOf(d, ...notes.map((n) => [brass(d, near(rand, midi(n), 0.002), (t) => lerp(900, 2100, t / 0.12), { n: 14, attack: 0.018, release, q: 0.8 })]));
    return mixOf(1.55, [chord(0.13, [60, 64, 67], 0.03), 0, 0.8], [chord(1.35, [60, 67, 72, 76], 0.75), 0.18, 1], [filter(shape(noise(1.0, rand), strike(1.1, 0.003)), 'high', 6000), 0.18, 0.5]);
  }),

  gulp: make(0.5, gulpSound),

  paper: make(0.24, (rand) => {
    const d = 0.55;
    let level = 0, target = 0;
    // Paper crackles because it buckles in small jumps, so the loudness jumps too.
    const crinkle = shape(noise(d, rand), () => { if (rand() < 0.0035) target = rand() ** 2; level += (target - level) * 0.012; return level; });
    return shape(filter(filter(crinkle, 'high', 1500), 'low', 8500), hump(d, 0.35, 0.7));
  }),

  // Stick-slip: a hinge lets go in tiny jerks that ring the wood. Only high resonances, because
  // with any body below 1 kHz a fluttering buzz stops being a door and starts being rude.
  creak: make(0.34, (rand) => {
    const d = 1.1, pulses = buffer(d);
    let drift = 1;
    for (let at = 0.01; at < d - 0.02;) {
      pulses[Math.round(at * RATE)] = 0.5 + rand() * 0.5;
      const x = at / d;
      drift += (0.7 + rand() * 0.6 - drift) * 0.12;
      at += 1 / ((x < 0.6 ? glide(32, 90, x / 0.6) : glide(90, 58, (x - 0.6) / 0.4)) * drift);
    }
    const wood = [[1450, 14, 0.7], [2300, 16, 1], [3400, 14, 0.8], [5000, 10, 0.4]].map(([f, q, g]) => [filter(pulses, 'band', (t) => f * lerp(0.93, 1.12, t / d), q), 0, g]);
    return shape(mixOf(d, ...wood), hump(d, 0.55, 0.5));
  }),

  fizz: make(0.3, (rand) => {
    const d = 1.4, out = shape(filter(noise(d, rand), 'high', 5000), (t) => 0.16 * strike(2, 0.05)(t));
    const pop = Array.from({ length: 8 }, () => filter(burst(rand, 0.005, 0.004, 0.0002), 'band', 2500 + rand() * 5000, 1.1));
    for (let i = 0; i < 260; i++) { const at = rand() ** 1.25 * (d - 0.02); add(out, pop[i % 8], at, (0.15 + rand() ** 4 * 1.6) * (1 - at / d * 0.7)); }
    return out;
  }),

  glug: make(0.5, (rand) => mixOf(1.05, [pour(rand, 4, 0.17)], [gulpSound(), 0.72, 1])),
  // The same pour with nobody drinking it.
};

function airSlide(rand, d, from, to) {
  const f = (t) => glide(from, to, t / d);
  const env = hump(d, from > to ? 0.3 : 0.65, 1.2);
  return mixOf(d, [shape(filter(noise(d, rand), 'band', (t) => f(t) * 1.6, 1.8), env), 0, 1], [tone(d, f, { partials: [1, 0.25, 0.1], amp: env }), 0, 0.2]);
}

const cache = new Map();

// Callers get the cached array itself: read it, never write to it.
export function sfx(name, seed = 1) {
  if (!Object.hasOwn(SFX, name)) throw new Error(`Unknown sound effect "${name}". Use ${Object.keys(SFX).join(' | ')}`);
  const id = `${name}#${seed}`;
  if (!cache.has(id)) cache.set(id, SFX[name](mulberry32(seed)));
  return cache.get(id);
}

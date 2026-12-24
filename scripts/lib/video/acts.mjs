import { clamp, ease, hash, lerp } from './draw.mjs';

// What the cast can do. Each act is a small performance:
//   about   one line for whoever writes the storyboard
//   params  { name: 'what it means' }; a trailing ! marks a required one
//   dur     seconds, or (c, st) => seconds. st = positions the timeline has worked out so far
//   after   (c, st) => update those positions, so the next act starts from the right place
//   run     (k) => called every frame while the act is on
//
// k = { a actor, pose, c params, p 0..1, t seconds in, T length, m memory for this performance,
//       w world, first, last }. Acts write targets into `pose`; the springs in sim.mjs add the
// overshoot and settle, so acts should jump straight to the extreme and let physics soften it.
// `k.direct('dy')` opts a channel out of the spring where timing must be exact (a jump arc).
//
// x positions are fractions of the stage (0 left, 1 right).

// UNIT blows the whole cast up: rigs and props are drawn at a handy size, and shown 1.3x so the
// mascot fills about half the panel's height instead of standing lost in the white.
export const STAGE = { W: 1920, H: 1080, GROUND: 800, UNIT: 1.3 };
const U = STAGE.UNIT;
const px = (x) => x * STAGE.W;
const LIGHTWEIGHT = new Set(['sticky', 'paper', 'envelope', 'ticket', 'card', 'text', 'key', 'balloon', 'flag']);
// does it carry words? then it should not tumble: an upside-down 6 is a 9
const lettered = (o) => ['text', 'label', 'note', 'title'].some((k) => o.params[k] !== undefined && o.params[k] !== '');


const TAU = Math.PI * 2;
const hands = (pose, lx, ly, rx, ry, on = 1) => { pose.aL = on; pose.aLx = lx; pose.aLy = ly; pose.aR = on; pose.aRx = rx; pose.aRy = ry; };
const hand = (pose, side, x, y, on = 1) => { if (side < 0) { pose.aL = on; pose.aLx = x; pose.aLy = y; } else { pose.aR = on; pose.aRx = x; pose.aRy = y; } };
const window01 = (p, a, b) => clamp((p - a) / (b - a));
// up at `a`, stays, down after `b`
const plateau = (p, a = 0.15, b = 0.85) => Math.min(window01(p, 0, a), 1 - window01(p, b, 1));

const travel = (speed) => (c, st) => clamp(Math.abs(px(c.to) - px(st.x[c.who] ?? 0.5)) / (c.speed ?? speed), 0.35, 12);
const arrive = (c, st) => { if (c.to !== undefined) st.x[c.who] = c.to; };

// One step of a walk. `phase` counts strides; feet alternate stance (sliding back under the body)
// and swing (lifting forward). Shared by everything that moves on foot.
function stride(k, phase, dir, { reach = 46, lift = 30, bob = 9, lean = 5 } = {}) {
  const { pose } = k;
  for (const s of [-1, 1]) {
    const q = ((phase + (s > 0 ? 0.5 : 0)) % 1 + 1) % 1;
    const swing = q < 0.5;
    const u = swing ? q / 0.5 : (q - 0.5) / 0.5;
    const x = (swing ? lerp(-reach, reach, ease.inOut(u)) : lerp(reach, -reach, u)) * dir - s * 26;
    const y = swing ? -Math.sin(u * Math.PI) * lift : 0;
    if (s < 0) { pose.fLx = x; pose.fLy = y; } else { pose.fRx = x; pose.fRy = y; }
  }
  pose.dy = -Math.abs(Math.sin(phase * TAU)) * bob;
  pose.rot += lean * dir;
  pose.face = dir * 0.85;
  k.direct('fLx', 'fLy', 'fRx', 'fRy', 'dy');
}

// Moves the actor from where it is to c.to on foot. Returns the direction.
function locomote(k, opt = {}) {
  const { a, c, m, p, w } = k;
  if (k.first) { m.x0 = a.x; m.steps = 0; }
  const x1 = px(c.to), dir = Math.sign(x1 - m.x0) || (a.face >= 0 ? 1 : -1);
  // steady speed with a short ramp at both ends; the three pieces meet, or every walk would lurch
  const r = 0.12, eased = opt.linear ? p : p < r ? (p * p) / (2 * r * (1 - r)) : p > 1 - r ? 1 - ((1 - p) ** 2) / (2 * r * (1 - r)) : (p - r / 2) / (1 - r);
  const x = lerp(m.x0, x1, clamp(eased));
  const len = opt.stride ?? 118;
  const phase = Math.abs(x - m.x0) / (len * 1.55 * a.rig.size);
  a.x = x;
  stride(k, phase, dir, opt);
  if (Math.floor(phase * 2) > m.steps) { m.steps = Math.floor(phase * 2); w.sound(opt.sound ?? 'step', opt.gain ?? 0.8); if (opt.dust) w.fx('dust', { x: a.x - dir * 40, y: 0, n: 2 }); }
  if (k.last) { a.x = x1; a.gaze = { dir: 'camera' }; }
  return dir;
}

function land(k, force = 1) {
  k.a.kick('sy', -7.5 * force); k.a.kick('rot', (hash(k.a.seed, Math.round(k.w.t * 30)) - 0.5) * 60 * force);
  k.w.sound('thud', 0.55 * force); k.w.fx('dust', { x: k.a.x, y: 0, n: Math.round(5 * force) });
}

const target = (k, ref) => k.w.where(ref);
const head = (k) => k.w.where(k.a.id).h; // height of the top of the actor's head
const sideOf = (k, ref) => { const q = target(k, ref); return q ? Math.sign(q.x - k.a.x) || 1 : 1; };

export const ACTOR_ACTS = {
  // --- getting around
  enter: {
    about: 'comes on stage on foot; `from: "top"` falls in from above',
    params: { from: 'left | right | top', 'to!': 'x to stop at' },
    dur: (c) => (c.from === 'top' ? 0.95 : Math.max(0.6, (Math.abs(px(c.to) - (c.from === 'right' ? STAGE.W + 170 : -170))) / 620)),
    after: arrive,
    run(k) {
      const { a, c, pose, m, p } = k;
      if (c.from === 'top') {
        if (k.first) { a.x = px(c.to); a.hidden = false; k.w.sound('whoosh-down', 0.5); }
        const f = window01(p, 0, 0.55);
        pose.dy = -950 * (1 - f * f); k.direct('dy');
        if (f < 1) { pose.sy = 1.22; pose.eye = 1.4; hands(pose, -120, -260, 120, -260); } else if (!m.hit) { m.hit = true; land(k, 1.3); }
        return;
      }
      if (k.first) { a.x = c.from === 'right' ? STAGE.W + 170 : -170; a.hidden = false; }
      locomote(k);
    },
  },
  exit: {
    about: 'leaves the stage on foot; `how: "run"` flees',
    params: { to: 'left | right', how: 'walk | run' },
    dur: (c, st) => Math.max(0.5, Math.abs((c.to === 'left' ? -190 : STAGE.W + 190) - px(st.x[c.who] ?? 0.5)) / (c.how === 'run' ? 1500 : 640)),
    after: (c, st) => { st.x[c.who] = c.to === 'left' ? -0.1 : 1.1; },
    run(k) {
      const run = k.c.how === 'run';
      if (k.first && run) k.w.sound('whoosh', 0.6);
      locomote({ ...k, c: { ...k.c, to: k.c.to === 'left' ? -0.1 : 1.1 } }, run ? { stride: 190, reach: 74, lift: 46, bob: 18, lean: 20, linear: true, dust: true } : { linear: true });
      if (k.last) k.a.hidden = true;
    },
  },
  walk: { about: 'walks to x', params: { 'to!': 'x', speed: 'px per second (520)' }, dur: travel(520), after: arrive, run: (k) => { locomote(k); } },
  run: { about: 'runs to x, leaning in, dust behind', params: { 'to!': 'x', speed: 'px per second (1250)' }, dur: travel(1250), after: arrive, run: (k) => { locomote(k, { stride: 185, reach: 74, lift: 46, bob: 18, lean: 18, dust: true }); if (k.last) { k.a.kick('rot', -90 * Math.sign(k.a.face || 1)); k.w.sound('step', 0.9); } } },
  sneak: {
    about: 'exaggerated tiptoe to x', params: { 'to!': 'x' }, dur: travel(270), after: arrive,
    run(k) {
      const dir = locomote(k, { stride: 128, reach: 60, lift: 62, bob: 24, lean: 11, sound: 'tick', gain: 0.35 });
      k.pose.sy = 0.86; k.pose.lookX = -dir; k.pose.eye = 1.15;
      hands(k.pose, dir * 70 - 30, -175 + Math.sin(k.t * 9) * 14, dir * 70 + 40, -165 - Math.sin(k.t * 9) * 14);
    },
  },
  hop: {
    about: 'bouncy hops to x', params: { 'to!': 'x' }, dur: (c, st) => Math.max(1, Math.round(Math.abs(px(c.to) - px(st.x[c.who] ?? 0.5)) / 210)) * 0.42, after: arrive,
    run(k) {
      const { a, m, p, pose, T } = k;
      if (k.first) { m.x0 = a.x; m.n = Math.max(1, Math.round(T / 0.42)); m.i = -1; }
      const u = Math.min(p * m.n, m.n - 1e-6), i = Math.floor(u), q = u - i;
      if (i !== m.i) { if (m.i >= 0) a.kick('sy', -5); m.i = i; k.w.sound('spring', 0.4); }
      a.x = lerp(m.x0, px(k.c.to), (i + ease.inOut(q)) / m.n);
      pose.dy = -Math.sin(q * Math.PI) * 120; pose.sy = 1 + 0.14 * Math.cos(q * TAU); pose.face = Math.sign(px(k.c.to) - m.x0) * 0.7;
      k.direct('dy');
      if (k.last) { a.x = px(k.c.to); land(k, 0.6); }
    },
  },
  jump: {
    about: 'winds up, jumps, lands with a thud; `to` jumps across', params: { to: 'x', height: 'px (220)' }, dur: 1.0, after: arrive,
    run(k) {
      const { a, c, m, p, pose } = k;
      if (k.first) m.x0 = a.x;
      const up = window01(p, 0.28, 0.8);
      if (up <= 0) { pose.sy = 0.62; hands(pose, -130, -40, 130, -40); return; }
      if (!m.off) { m.off = true; a.kick('sy', 9); k.w.sound('boing', 0.6); }
      if (up < 1) {
        pose.dy = -4 * (c.height ?? 220) * up * (1 - up); k.direct('dy'); pose.sy = 1.1; pose.fLy = pose.fRy = -10;
        hands(pose, -130, -270, 130, -270);
        if (c.to !== undefined) { a.x = lerp(m.x0, px(c.to), up); pose.face = Math.sign(px(c.to) - m.x0) * 0.6; }
      } else if (!m.down) { m.down = true; pose.dy = 0; k.direct('dy'); land(k); }
    },
  },
  peek: {
    about: 'leans in from the edge of the frame, looks around, stays there', params: { from: 'left | right' }, dur: 1.6,
    after: (c, st) => { st.x[c.who] = c.from === 'right' ? 0.99 : 0.01; },
    run(k) {
      const { a, c, pose, p } = k, s = c.from === 'right' ? 1 : -1;
      if (k.first) { a.hidden = false; k.w.sound('slide-up', 0.3); }
      a.x = px(0.5 + s * (0.5 + 0.09 - 0.1 * ease.back(clamp(p * 3))));
      pose.rot = -s * 26; pose.face = -s * 0.6; pose.lookX = Math.sin(p * 9); pose.eye = 1.25;
    },
  },

  // --- looking and reacting: most of the comedy is here
  look: {
    about: 'looks at something and keeps looking', params: { 'at!': 'left | right | up | down | camera | <id>' }, dur: 0.35,
    run(k) { if (k.first) { const v = k.c.at; k.a.gaze = ['left', 'right', 'up', 'down', 'camera'].includes(v) ? { dir: v } : { ref: v }; } },
  },
  stare: {
    about: 'turns to the camera and says nothing, for too long. The best joke there is; put it after a bad idea',
    params: { for: 'seconds (1.5)' }, dur: 1.5,
    run(k) {
      const { pose, p } = k;
      if (k.first) k.a.gaze = { dir: 'camera' };
      pose.face = 0; pose.lookX = 0; pose.lookY = 0; pose.lid = p > 0.55 && p < 0.55 + 0.16 / k.T ? 1 : 0.42; pose.rot = 0; pose.tilt = 0;
    },
  },
  blink: { about: 'one slow, loaded blink', params: {}, dur: 0.5, run: (k) => { k.pose.lid = Math.sin(k.p * Math.PI) > 0.35 ? 1 : 0.3; if (k.first) k.w.sound('tick', 0.3); } },
  nod: { about: 'nods', params: {}, dur: 0.9, run: (k) => { const s = Math.sin(k.p * TAU * 2); k.pose.lookY = s * 0.9; k.pose.sy = 1 - 0.05 * s; } },
  shake: { about: 'shakes its head: no', params: {}, dur: 1.0, run: (k) => { k.pose.face = Math.sin(k.p * TAU * 2.5) * 0.75; k.pose.lid = 0.35; } },
  shrug: { about: 'shrugs: not my problem', params: {}, dur: 1.1, run: (k) => { const o = plateau(k.p, 0.12, 0.8); hands(k.pose, -160, -150, 160, -150, o); k.pose.sy = 1 - 0.06 * o; k.pose.lid = 0.5; k.pose.tilt = -0.4; k.pose.face = 0; if (k.first) k.w.sound('pop', 0.3); } },
  facepalm: {
    about: 'buries its face in its hands, slowly shakes its head', params: {}, dur: 1.7,
    run(k) { const o = plateau(k.p, 0.1, 0.92); hands(k.pose, -31, -126, 31, -126, o); k.pose.lid = 1; k.pose.rot = 5 * o; k.pose.lookY = 0.5; k.pose.face = Math.sin(k.p * 16) * 0.12; k.pose.sy = 0.95; if (!k.m.s && k.p > 0.1) { k.m.s = 1; k.w.sound('splat', 0.3); } },
  },
  sigh: { about: 'fills up, then deflates', params: {}, dur: 1.6, run: (k) => { const { p, pose } = k; pose.sy = p < 0.35 ? 1 + 0.1 * (p / 0.35) : 0.84; pose.lid = p < 0.35 ? 0.2 : 0.62; pose.lookY = p < 0.35 ? -0.5 : 0.7; if (!k.m.s && p > 0.35) { k.m.s = 1; k.w.fx('puff', { x: k.a.x + 120, y: 200 }); } } },
  think: {
    about: 'hand on chin, looks up; add `text` for a thought bubble', params: { text: 'words in the bubble', for: 'seconds' }, dur: (c) => (c.text ? 1.1 + c.text.length * 0.055 : 1.5), hold: true,
    run(k) { hand(k.pose, 1, 22, -58); k.pose.lookX = 0.7; k.pose.lookY = -0.9; k.pose.rot = 4; k.pose.lid = 0.15; if (k.first && k.c.text) k.w.fx('bubble', { who: k.a.id, text: k.c.text, thought: true, life: k.T }); if (k.first) k.w.sound('bubble', 0.35); },
  },
  say: {
    about: 'a written speech bubble (the mascot has no voice; keep it under 5 words)', params: { 'text!': 'words', for: 'seconds' }, dur: (c) => 0.9 + String(c.text ?? '').length * 0.055,
    run(k) { if (k.first) { k.w.fx('bubble', { who: k.a.id, text: k.c.text, life: k.T }); k.w.sound('pop', 0.5); k.a.kick('sy', 3); } },
  },
  point: { about: 'points at something', params: { 'at!': 'left | right | up | <id>', for: 'seconds' }, dur: 1.2, run(k) {
    const at = k.c.at, dir = at === 'left' ? -1 : at === 'right' || at === 'up' ? 1 : sideOf(k, at);
    const q = target(k, at);
    const up = at === 'up' ? -300 : q ? clamp(-(q.y + q.h / 2) / k.a.rig.size + 88, -300, -60) : -140;
    hand(k.pose, dir, at === 'up' ? 60 : dir * 215, up); k.pose.face = dir * 0.6; k.pose.rot = dir * 5;
    if (k.first) k.w.sound('snap', 0.3);
  } },
  wave: { about: 'waves', params: {}, dur: 1.3, run: (k) => hand(k.pose, 1, 150 + Math.sin(k.t * 17) * 38, -245, plateau(k.p)) },
  tap: { about: 'taps a foot, waiting, unimpressed', params: { for: 'seconds (1.6)' }, dur: 1.6, run(k) { const b = (k.t * 3.2) % 1; k.pose.fRy = b < 0.45 ? -34 : 0; k.pose.fRx = b < 0.45 ? 62 : 50; k.pose.lid = 0.5; hands(k.pose, 34, -66, -30, -52); k.pose.rot = -3; const n = Math.floor(k.t * 3.2); if (n !== k.m.n) { k.m.n = n; k.w.sound('step', 1); } } },
  shiver: { about: 'trembles', params: { for: 'seconds' }, dur: 1.2, run: (k) => { k.pose.shiver = 1; k.pose.eye = 1.25; k.pose.tilt = -0.8; hands(k.pose, -50, -90, 50, -90); } },
  mood: { about: 'changes expression and keeps it', params: { 'is!': 'see moods' }, dur: 0.3, run(k) { if (k.first) { k.a.mood = k.c.is; k.a.kick('sy', k.c.is === 'shocked' || k.c.is === 'panic' ? 6 : 1.5); } } },
  gasp: { about: 'jolts upright, eyes huge', params: {}, dur: 0.9, run(k) { if (k.first) { k.a.kick('sy', 9); k.w.sound('slide-up', 0.4); } k.pose.eye = 1.75; k.pose.dy = -22 * (1 - k.p); hands(k.pose, -150, -190, 150, -190, plateau(k.p, 0.1, 0.8)); k.pose.mouth = 0.35 * (1 - k.p); } },
  panic: {
    about: 'runs on the spot, arms up, screaming silently', params: { for: 'seconds (1.8)', range: 'how far it runs side to side, px' }, dur: 1.8,
    run(k) {
      const { a, m, pose, t } = k; if (k.first) { m.x0 = a.x; k.w.sound('alarm', 0.35); }
      const R = k.c.range ?? 130, s = Math.sin(t * 7);
      a.x = m.x0 + s * R * plateau(k.p, 0.1, 0.9); stride(k, t * 4.2, Math.cos(t * 7) >= 0 ? 1 : -1, { reach: 60, lift: 40, bob: 20, lean: 12 });
      hands(pose, -130 + Math.sin(t * 31) * 40, -285, 130 + Math.cos(t * 29) * 40, -285); pose.eye = 1.5; pose.mouth = 0.8; pose.tilt = -0.6;
      const n = Math.floor(t * 8.4); if (n !== m.n) { m.n = n; k.w.sound('step', 0.8); if (n % 2) k.w.fx('sweat', { who: a.id }); }
      if (k.last) a.x = m.x0;
    },
  },
  celebrate: {
    about: 'jumps with arms up, confetti', params: { for: 'seconds' }, dur: 1.7,
    run(k) { const { pose, t } = k; if (k.first) { k.w.sound('tada', 0.6); k.w.fx('confetti', { x: k.a.x, y: 440 }); } const q = (t * 2.1) % 1; pose.dy = -Math.sin(q * Math.PI) * 90; k.direct('dy'); pose.sy = 1 + 0.12 * Math.cos(q * TAU); hands(pose, -135, -290, 135, -290); k.a.shape = 'happy'; if (k.last) k.a.shape = null; },
  },
  dance: { about: 'a small, joyless dance', params: { for: 'seconds' }, dur: 2.2, run(k) { const b = k.t * TAU * 1.05; const s = Math.sin(b); k.pose.rot = s * 13; k.pose.dx = s * 26; k.pose.sy = 1 - 0.09 * Math.abs(Math.cos(b)); hands(k.pose, -130, -150 - 80 * Math.max(0, s), 130, -150 - 80 * Math.max(0, -s)); k.pose.lid = 0.45; k.pose[s > 0 ? 'fLy' : 'fRy'] = -18 * Math.abs(s); } },
  sleep: { about: 'falls asleep standing up', params: { for: 'seconds' }, dur: 2.2, run(k) { k.pose.lid = 1; k.pose.rot = 9 + Math.sin(k.t * 1.8) * 2; k.pose.sy = 0.93 + Math.sin(k.t * 2.4) * 0.035; const n = Math.floor(k.t / 0.7); if (n !== k.m.n) { k.m.n = n; k.w.fx('zzz', { x: k.a.x + 110, y: head(k) - 20 }); } if (k.last) k.a.kick('sy', 5); } },

  // --- things going wrong
  faint: {
    about: 'goes stiff and falls over backwards; stays down until `getup`', params: { to: 'left | right' }, dur: 1.2,
    run(k) { const s = k.c.to === 'left' ? -1 : 1, { m, p, pose } = k; if (p < 0.3) { pose.rot = s * -6; pose.eye = 1.4; return; } if (!m.f) { m.f = 1; k.w.sound('whoosh-down', 0.4); } k.a.down = s; if (!m.h && p > 0.62) { m.h = 1; k.w.sound('thud', 0.9); k.w.quake(9, 0.3); k.w.fx('dust', { x: k.a.x + s * 130, y: 0, n: 8, w: 270 }); k.a.mood = 'dead'; } },
  },
  trip: {
    about: 'trips and lands on its face, stays down until `getup`', params: { to: 'left | right' }, dur: 0.9,
    run(k) { const s = k.c.to === 'left' ? -1 : 1; if (k.first) { k.w.sound('slide-up', 0.4); k.a.down = s; } hands(k.pose, s * -20, -292, s * -48, -276); k.pose.eye = 1.5; // over its head, which is forwards once it is lying down
      if (!k.m.h && k.p > 0.42) { k.m.h = 1; k.w.sound('bonk', 0.8); k.w.quake(10, 0.3); k.w.fx('stars', { x: k.a.x + s * 290, y: 130 }); k.a.mood = 'dizzy'; } },
  },
  getup: { about: 'gets back up / pops back into shape after faint, trip, melt or being squashed', params: {}, dur: 0.7, run(k) { if (k.first) { k.a.down = 0; k.a.flat = 0; k.a.melted = 0; k.a.kick('sy', 11); k.w.sound('boing', 0.5); if (['dead', 'dizzy'].includes(k.a.mood)) k.a.mood = 'deadpan'; const o = k.a.under; if (o) { k.a.under = null; o.z = 0; const s = k.a.x > STAGE.W * 0.6 ? -1 : 1; o.toss({ x: k.a.x + s * (o.w / 2 + 170), h: 0, T: 0.5, arc: 190, spin: s * 360, end: 'thud' }); } } } },
  melt: { about: 'melts into a puddle of despair until `getup`', params: {}, dur: 1.5, run(k) { if (k.first) { k.a.melted = 1; k.w.sound('glug', 0.6); } k.pose.lid = 0.5; k.pose.tilt = -0.6; } },
  zap: { about: 'gets an electric shock', params: { for: 'seconds' }, dur: 1.0, run(k) { if (k.first) { k.w.sound('zap', 0.8); k.w.fx('zap', { who: k.a.id, life: k.T }); } k.pose.shiver = 2.4; k.pose.eye = 1.6; k.pose.sy = 1.1; hands(k.pose, -170, -200, 170, -200); if (k.last) { k.a.mood = 'dizzy'; k.w.fx('puff', { x: k.a.x, y: head(k) }); } } },
  rage: { about: 'swells up with anger, steam and all', params: { for: 'seconds' }, dur: 1.7, run(k) { k.pose.sx = 1 + 0.2 * k.p; k.pose.sy = 1 + 0.07 * k.p; k.pose.shiver = 0.4 + k.p; k.pose.tilt = 1; const n = Math.floor(k.t / 0.35); if (n !== k.m.n) { k.m.n = n; k.w.fx('puff', { x: k.a.x + (n % 2 ? 125 : -125), y: head(k) - 20 }); k.w.sound('fizz', 0.4); } } },
  vanish: { about: 'disappears in a puff of smoke', params: {}, dur: 0.5, run(k) { if (k.first) { k.w.sound('poof', 0.7); k.w.fx('poof', { x: k.a.x, y: 210 }); } if (k.p > 0.15) k.a.hidden = true; } },
  appear: { about: 'appears in a puff of smoke', params: { x: 'where' }, dur: 0.5, after: (c, st) => { if (c.x !== undefined) st.x[c.who] = c.x; }, run(k) { if (k.first) { if (k.c.x !== undefined) k.a.x = px(k.c.x); k.w.sound('poof', 0.7); k.w.fx('poof', { x: k.a.x, y: 210 }); } if (k.p > 0.15 && k.a.hidden) { k.a.hidden = false; k.a.kick('sy', 7); } } },
  wait: { about: 'does nothing (a pause for this character)', params: { for: 'seconds' }, dur: 0.6, run() {} },

  // --- working: hands on props
  push: {
    about: 'gets behind a prop and shoves it to x, straining', params: { 'what!': 'prop id', 'to!': 'x for the prop' },
    dur: (c, st) => 0.35 + Math.abs(px(c.to) - px(st.x[c.what] ?? 0.5)) / (c.speed ?? 300),
    lead: (c, st, w) => ({ to: pushSpot(c, st, w, st.x[c.what] ?? 0.5) }), // where it stands before the first shove
    after(c, st, w) { st.x[c.what] = c.to; st.x[c.who] = pushSpot(c, st, w); },
    run(k) {
      const { a, c, m, pose, p, w } = k, o = w.prop(c.what);
      if (k.first) { m.base = o.loose(); m.o0 = o.x; m.dir = Math.sign(px(c.to) - o.x) || 1; m.steps = 0; m.gap = o.w / 2 + 148 * a.rig.size; }
      const go = window01(p, 0.12, 1), jerk = go + Math.sin(go * TAU * 5) * 0.012;
      o.x = lerp(m.o0, px(c.to), clamp(jerk)); a.x = o.x - m.dir * m.gap;
      const phase = Math.abs(o.x - m.o0) / (150 * a.rig.size);
      stride(k, phase, m.dir, { reach: 52, lift: 20, bob: 5, lean: 0 });
      pose.rot = m.dir * 27; pose.dx = 0; const reach = m.dir * 158; // the hands stop at its edge: what is written on it stays readable
      hands(pose, reach, -150, reach - m.dir * 16, -112); pose.tilt = 0.5; pose.lid = 0.15; pose.shiver = 0.25; pose.lookX = m.dir * 0.4; o.rot = -m.dir * 1.2 * Math.abs(Math.sin(go * 20));
      if (Math.floor(phase * 2) > m.steps) { m.steps = Math.floor(phase * 2); w.sound('creak', 0.35); w.fx('dust', { x: a.x - m.dir * 60, y: 0, n: 1 }); }
      if (Math.floor(k.t * 2) !== m.sw) { m.sw = Math.floor(k.t * 2); w.fx('sweat', { who: a.id }); }
      if (k.last) { o.rot = 0; o.settle(m.base); }
    },
  },
  grab: {
    about: 'picks a prop up and holds it overhead', params: { 'what!': 'prop id' }, dur: 0.6,
    run(k) { const o = k.w.prop(k.c.what), s = Math.sign(o.x - k.a.x) || 1; if (k.p < 0.45) { const z = k.a.rig.size, far = clamp(Math.abs(o.x - k.a.x) / z, 90, 170), high = clamp(84 - (o.y + o.h * 0.5) / z, -260, -40); hands(k.pose, s * (far - 24), high - 14, s * far, high + 8); k.pose.sy = high < -90 ? 0.97 : 0.8; k.pose.rot = s * 12; k.pose.face = s * 0.6; } else if (!k.m.g) { k.m.g = 1; k.a.hold(o); k.w.sound('pop', 0.5); k.a.kick('sy', -4); } },
  },
  carry: {
    about: 'walks to x with the prop it holds overhead (grabs it first if needed), then keeps holding it', params: { what: 'prop id', 'to!': 'x' }, dur: travel(400), after(c, st) { st.x[c.who] = c.to; if (c.what) st.x[c.what] = c.to; },
    run(k) { if (k.first && k.c.what) k.a.hold(k.w.prop(k.c.what)); locomote(k, { bob: 12, lean: 3, stride: 100 }); k.pose.sy = 0.94 + Math.sin(k.t * 14) * 0.02; },
  },
  drop: {
    about: 'puts down what it holds; `hard: true` lets it crash', params: { hard: 'true | false', to: 'x to put it at, or a prop to put it into', on: 'prop to put it on top of' }, dur: 0.55,
    after(c, st) { if (c.what && (c.to ?? c.on) !== undefined) st.x[c.what] = typeof c.to === 'number' ? c.to : st.x[c.on ?? c.to]; },
    run(k) { if (!k.m.d) { k.m.d = 1; const o = k.a.release(); if (o) { const base = k.c.on ? k.w.where(k.c.on) : null; const at = base ? { x: typeof k.c.to === 'number' ? px(k.c.to) : base.x, h: base.y + base.h, end: 'thud', on: k.c.on } : k.c.to !== undefined ? landing(k.w, k.c.to) : { x: o.x + Math.sign(k.a.face || 1) * (o.w / 2 + 150), h: 0, end: 'thud' }; o.toss({ ...at, T: k.c.hard ? 0.34 : 0.4, arc: k.c.hard ? 40 : 90, ...(k.c.hard && !at.into ? { end: 'crash' } : {}) }); } } k.pose.face = 0.5; },
  },
  throw: {
    about: 'throws the prop it holds (or grabs `what`): to x, at a character (it hurts), or into another prop (it disappears inside)', params: { what: 'prop id', 'to!': 'x or <id>', spin: 'turns (1; 0 for things with lettering, so a 6 never becomes a 9)' }, dur: 1.0,
    after(c, st) { if (c.what) st.x[c.what] = typeof c.to === 'number' ? c.to : st.x[c.to] ?? 0.5; },
    run(k) {
      const { a, c, m, p, pose, w } = k;
      const q = typeof c.to === 'number' ? { x: px(c.to), y: 0, h: 0 } : w.where(c.to);
      const s = Math.sign(q.x - a.x) || 1;
      if (k.first && c.what && !a.holding) a.hold(w.prop(c.what));
      if (p < 0.4) { pose.rot = -s * 16; pose.sy = 0.88; pose.face = s * 0.5; return; }
      if (!m.t) { m.t = 1; const o = a.release(); a.kick('rot', s * 220); w.sound(o && LIGHTWEIGHT.has(o.is) ? 'whoosh-light' : 'whoosh', 0.7); if (o) o.toss({ ...landing(w, c.to), T: k.T * 0.55, arc: 260, spin: s * 360 * (c.spin ?? (lettered(o) ? 0 : 1)) }); }
      hands(pose, s * 200, -190, s * 210, -150); pose.rot = s * 18;
    },
  },
  kick: {
    about: 'kicks a prop to x', params: { 'what!': 'prop id', 'to!': 'x' }, dur: 0.9, after(c, st) { st.x[c.what] = c.to; },
    run(k) { const { c, m, p, pose, w, a } = k, o = w.prop(c.what), s = Math.sign(o.x - a.x) || 1; pose.face = s * 0.6; if (p < 0.35) { pose.rot = -s * 14; pose[s > 0 ? 'fRx' : 'fLx'] = -s * 60; pose[s > 0 ? 'fRy' : 'fLy'] = -30; } else { pose.rot = -s * 20; pose[s > 0 ? 'fRx' : 'fLx'] = s * 95; pose[s > 0 ? 'fRy' : 'fLy'] = -60; if (!m.k) { m.k = 1; w.sound('bonk', 0.7); w.fx('impact', { x: o.x - s * o.w * 0.4, y: 60 }); o.toss({ x: px(c.to), h: 0, T: 0.5, arc: 150, spin: s * 360, end: 'thud' }); } } },
  },
  use: {
    about: 'reaches out and works a prop: presses, pulls, opens, stamps. `set` changes its knobs at that moment', params: { 'what!': 'prop id', set: '{ knob: value }', how: 'press | pull | slam' }, dur: 0.95,
    run(k) {
      const { c, m, p, pose, w, a } = k, o = w.prop(c.what), s = Math.sign(o.x - a.x) || 1;
      const z = a.rig.size, dist = clamp((Math.abs(o.x - a.x) - o.w * 0.3) / z, 90, 230), high = clamp(-(o.y + o.h * 0.72) / z + 88, -290, -50);
      pose.face = s * 0.65;
      if (p < 0.35) { hand(pose, s, s * dist * 0.5, high - (c.how === 'slam' ? 170 : 60)); pose.rot = -s * 7; pose.sy = c.how === 'slam' ? 1.1 : 1; return; }
      hand(pose, s, s * dist, high); pose.rot = s * (c.how === 'pull' ? -14 : 13);
      if (!m.u) { m.u = 1; w.sound(c.how === 'slam' ? 'bonk' : c.how === 'pull' ? 'creak' : 'click', 0.8); if (c.how === 'slam') { w.quake(8, 0.25); w.fx('impact', { x: o.x, y: o.y + o.h }); } o.kick(c.how === 'slam' ? -5 : -2); if (c.set) o.tween(c.set, 0.3); }
    },
  },
  type: { about: 'hammers at a keyboard', params: { for: 'seconds', on: 'prop id' }, dur: 1.6, run(k) { const s = k.c.on ? sideOf(k, k.c.on) : 1; hands(k.pose, s * 120 + 20, -72 - Math.abs(Math.sin(k.t * 23)) * 34, s * 150 + 40, -72 - Math.abs(Math.cos(k.t * 21)) * 34); k.pose.face = s * 0.6; k.pose.rot = s * 7; k.pose.lookY = 0.5; k.pose.tilt = 0.4; const n = Math.floor(k.t * 9); if (n !== k.m.n) { k.m.n = n; if (hash(n, 5) > 0.25) k.w.sound('type', 0.5); } } },
  lean: {
    about: 'leans against a prop, casually', params: { 'on!': 'prop id', for: 'seconds' }, dur: 1.4,
    run(k) {
      const s = sideOf(k, k.c.on), q = target(k, k.c.on), z = k.a.rig.size;
      k.a.behindUntil = k.w.t + 0.6; // so the arm does not cross out what is written on the front, not even on its way down
      k.pose.rot = s * 15; k.pose.fLx = k.pose.fRx = -s * 34; k.pose.lid = Math.max(k.pose.lid, 0.45); k.pose.face = -s * 0.2;
      const beat = (k.t % 2.2) * 2.6; if (k.t > 0.8 && beat < 3 && beat % 1 < 0.5) k.pose[s > 0 ? 'fLy' : 'fRy'] = -22; // three taps of the free foot, a rest, three more
      hand(k.pose, s, s * clamp((Math.abs(q.x - k.a.x) - q.w * 0.12) / z, 90, 190), clamp(-(q.y + q.h) / z + 84, -290, -60)); // palm on top of it
    },
  },
};

function pushSpot(c, st, w, at = c.to) {
  const dir = Math.sign(c.to - (st.from?.[c.what] ?? st.x[c.what] ?? 0.5)) || 1;
  return at - (dir * ((w?.widthOf?.(c.what) ?? 220 * U) / 2 + 148 * U)) / STAGE.W;
}

// Where something thrown ends up: on the floor at x, against a character, or swallowed by a prop.
function landing(w, to) {
  if (typeof to === 'number') return { x: px(to), h: 0, end: 'thud' };
  const q = w.where(to), into = w.props.get(to);
  return into ? { x: q.x, h: q.y + q.h * 0.3, end: 'gulp', into } : { x: q.x, h: 150, end: 'bonk', hit: to };
}

export const PROP_ACTS = {
  appear: {
    about: 'comes on stage', params: { how: 'pop | drop | rise | poof | draw | left | right' }, dur: (c) => (c.how === 'drop' ? 0.6 : c.how === 'draw' ? 0.9 : 0.5),
    run(k) {
      const { o, c, m, p, w } = k, how = c.how ?? 'pop';
      if (k.first) { o.hidden = false; w.sound({ pop: 'pop', drop: 'whoosh-down', rise: 'slide-up', poof: 'poof', draw: 'paper', left: 'whoosh', right: 'whoosh' }[how] ?? 'pop', 0.5); m.x = o.x; m.y = o.y; if (how === 'poof') w.fx('poof', { x: o.x, y: o.y + o.h / 2 }); }
      if (how === 'pop' || how === 'poof') { const s = ease.back(clamp(p * 1.15)); o.sx = o.sy = Math.max(0.01, s); }
      else if (how === 'drop') { const f = clamp(p / 0.62); o.y = m.y + 900 * (1 - f * f); if (f >= 1 && !m.h) { m.h = 1; o.kick(-6); w.sound('thud', 0.8); w.quake(7, 0.22); w.fx('dust', { x: o.x, y: m.y, n: 6, w: o.w }); } }
      else if (how === 'rise') { o.reveal = ease.out(p); }
      else if (how === 'draw') { o.wipe = p; }
      else { const s = how === 'left' ? -1 : 1; o.x = m.x + s * STAGE.W * 0.75 * (1 - ease.out(p)); }
      if (k.last) { o.sx = o.sy = 1; o.reveal = 1; o.wipe = 1; o.x = m.x; o.y = m.y; }
    },
  },
  vanish: {
    about: 'goes away', params: { how: 'pop | poof | fade | fall | left | right' }, dur: 0.45,
    run(k) {
      const { o, c, m, p, w } = k, how = c.how ?? 'pop';
      if (k.first) { if (['fall', 'left', 'right'].includes(how)) o.loose(); m.x = o.x; m.y = o.y; w.sound({ pop: 'pop', poof: 'poof', fall: 'whoosh-down', left: 'whoosh', right: 'whoosh' }[how] ?? 'tick', 0.5); if (how === 'poof') w.fx('poof', { x: o.x, y: o.y + o.h / 2 }); }
      if (how === 'pop' || how === 'poof') o.sx = o.sy = Math.max(0.01, 1 - ease.in(p)); else if (how === 'fade') o.alpha = 1 - p; else if (how === 'fall') { o.y = m.y - 700 * p * p; o.rot = 40 * p; } else o.x = m.x + (how === 'left' ? -1 : 1) * STAGE.W * ease.in(p);
      if (k.last) { o.hidden = true; o.sx = o.sy = 1; o.alpha = 1; o.rot = 0; o.x = m.x; o.y = m.y; }
    },
  },
  move: { about: 'glides to x (and `y`: height above the ground, 0..1)', params: { 'to!': 'x', y: 'height' }, dur: 0.7, after(c, st) { st.x[c.who] = c.to; }, run(k) { const { o, m, c } = k; if (k.first) { m.held = !!o.heldBy; m.base = o.loose(); m.x = o.x; m.y = o.y; k.w.sound('whoosh', 0.35); } const e = ease.inOut(k.p); o.x = lerp(m.x, px(c.to), e); if (c.y !== undefined || m.held) o.y = lerp(m.y, (c.y ?? 0) * STAGE.H, e); else if (k.last) o.settle(m.base); } },
  toss: { about: 'flies in an arc to x, onto a character, or into another prop', params: { 'to!': 'x or <id>', spin: 'turns (1; 0 for things with lettering, so a 6 never becomes a 9)' }, dur: 0.7, after(c, st) { st.x[c.who] = typeof c.to === 'number' ? c.to : st.x[c.to] ?? 0.5; }, run(k) { if (k.first) { k.w.sound('whoosh', 0.5); k.o.toss({ ...landing(k.w, k.c.to), T: k.T, arc: 280, spin: 360 * (k.c.spin ?? (lettered(k.o) ? 0 : 1)) }); } } },
  fall: {
    about: 'drops from the sky onto a character and flattens them (they stay flat until `getup`)', params: { 'on!': 'character id' }, dur: 1.15, after(c, st) { st.x[c.who] = st.x[c.on] ?? 0.5; },
    run(k) {
      const { o, c, m, p, w } = k, v = w.actor(c.on);
      if (k.first) { o.loose(); o.hidden = false; o.x = v.x; w.sound('whoosh-down', 0.7); v.gaze = { dir: 'up' }; }
      const f = clamp(p / 0.6);
      o.x = v.x; o.y = 1000 - 945 * f * f; w.fx('shadow', { x: v.x, w: o.w * f, life: 0.05 });
      if (f >= 1) { if (!m.h) { m.h = 1; v.flat = 1; v.under = o; o.z = 30; v.mood = 'dizzy'; o.kick(-7); w.sound(o.is === 'piano' ? 'piano-crash' : 'crash', 0.8); w.sound('splat', 0.6); w.quake(22, 0.45); w.fx('impact', { x: v.x, y: 60, big: true }); } o.y = 55; }
    },
  },
  set: { about: 'turns knobs smoothly: any param of the prop', params: { '*': 'knob: value', for: 'seconds' }, dur: 0.6, run(k) {
    const { sound } = k.c, clock = sound === undefined && ['hourglass', 'clock'].includes(k.o.is);
    if (k.first) { const { who, act, at, for: _f, delay, sound: _s, ...knobs } = k.c; k.o.tween(knobs, k.T); if (sound !== false && !clock) k.w.sound(typeof sound === 'string' ? sound : knobs.ringing > 0 ? 'vibrate' : 'tick', 0.5); }
    if (clock && k.t >= (k.m.s ?? 0)) { k.m.s = (k.m.s ?? 0) + 1; k.w.sound('ticking', 0.5); } // one second of ticking per second of sand
  } },
  shake: { about: 'rattles', params: { for: 'seconds' }, dur: 0.7, run(k) { if (k.first) { k.m.rot = k.o.rot; k.w.sound('creak', 0.5); } k.o.rot = k.m.rot + Math.sin(k.t * 60) * 4 * (1 - k.p * 0.5); k.o.jx = Math.sin(k.t * 71) * 6; if (k.last) { k.o.rot = k.m.rot; k.o.jx = 0; } } },
  spin: { about: 'spins', params: { turns: 'number' }, dur: 0.8, run(k) { if (k.first) k.w.sound('whoosh', 0.4); k.m.y ??= k.o.y; k.o.spin = 360 * (k.c.turns ?? 1) * ease.inOut(k.p); k.o.y = k.m.y + Math.sin(k.p * Math.PI) * 90; if (k.last) { k.o.spin = 0; k.o.y = k.m.y; k.o.kick(-3); } } },
  grow: { about: 'grows or shrinks to a scale and stays', params: { 'to!': 'scale, 1 = natural' }, dur: 0.6, run(k) { if (k.first) { k.m.s = k.o.scale; k.w.sound(k.c.to * U > k.o.scale ? 'slide-up' : 'whoosh-down', 0.4); } k.o.scale = lerp(k.m.s, k.c.to * U, ease.back(k.p)); } },
  bounce: { about: 'hops once, pleased with itself', params: {}, dur: 0.5, run(k) { if (k.first) { k.m.y = k.o.y; k.w.sound('spring', 0.4); } k.o.y = k.m.y + Math.sin(k.p * Math.PI) * 70; if (k.last) { k.o.y = k.m.y; k.o.kick(-4); } } },
  topple: { about: 'tips over and crashes', params: { to: 'left | right' }, dur: 1.0, run(k) { const s = k.c.to === 'left' ? -1 : 1, { o, m, p } = k; if (k.first) k.w.sound('creak', 0.7); o.pivot = s; o.rot = s * 90 * (p < 0.35 ? 0.09 * Math.sin((p / 0.35) * Math.PI * 1.5) : ease.in(clamp((p - 0.35) / 0.42))); if (p > 0.77 && !m.h) { m.h = 1; if (o.is === 'cache') { k.w.sound('thud', 0.9); k.w.sound('clank', 0.6); } else k.w.sound('crash', 0.9); k.w.quake(16, 0.4); k.w.fx('dust', { x: o.x + s * o.h * 0.6, y: 0, n: 12 }); } if (k.last) o.rot = s * 90; } },
  explode: { about: 'blows up', params: {}, dur: 0.7, run(k) { if (k.first) { k.w.sound('crash', 1); k.w.sound('poof', 0.8); k.w.quake(26, 0.55); k.w.fx('impact', { x: k.o.x, y: k.o.y + k.o.h / 2, big: true }); k.w.fx('poof', { x: k.o.x, y: k.o.y + k.o.h / 2, big: true }); k.w.fx('debris', { x: k.o.x, y: k.o.y + k.o.h / 2 }); } if (k.p > 0.1) k.o.hidden = true; } },
  wait: { about: 'does nothing', params: { for: 'seconds' }, dur: 0.5, run() {} },
};

// `who` left out (or "stage"): camera, lettering and sound.
export const STAGE_ACTS = {
  zoom: { about: 'camera moves in on someone. Fast (for: 0.25) is a gag, slow is suspense', params: { on: '<id>', to: 'zoom factor (1.8)', x: 'x', y: 'height 0..1', for: 'seconds' }, dur: 0.6, run(k) { if (k.first) { k.w.camera({ on: k.c.on, x: k.c.x, y: k.c.y, zoom: k.c.to ?? 1.8, T: k.T }); if (k.T < 0.35) k.w.sound('whoosh', 0.35); } } },
  reset: { about: 'camera back to the full stage', params: { for: 'seconds' }, dur: 0.5, run(k) { if (k.first) k.w.camera({ zoom: 1, T: k.T }); } },
  quake: { about: 'shakes the camera', params: { for: 'seconds', force: 'px (14)' }, dur: 0.5, run(k) { if (k.first) k.w.quake(k.c.force ?? 14, k.T); } },
  word: { about: 'a big comic sound word: BONK! NOPE. 404', params: { 'text!': 'one or two words', x: 'x', y: 'height 0..1', on: '<id>', color: 'flow | warn | note | ink', sound: 'sfx name' }, dur: 1.0, run(k) { if (k.first) { k.w.fx('word', { text: k.c.text, ref: k.c.on, x: k.c.x, y: k.c.y, color: k.c.color ?? 'warn', life: Math.max(0.9, k.T) }); k.w.sound(k.c.sound ?? 'bonk', 0.6); } } },
  label: { about: 'handwritten label with an arrow to a prop or character; stays until the scene ends', params: { 'text!': 'up to 5 words', 'on!': '<id>', side: 'left | right | top', color: 'ink | flow | warn | note' }, dur: 0.5, run(k) { if (k.first) { k.w.fx('label', { text: k.c.text, ref: k.c.on, side: k.c.side ?? 'top', color: k.c.color ?? 'ink', life: 999 }); k.w.sound('paper', 0.3); } } },
  arrow: { about: 'arrow drawn from one thing to another; stays until the scene ends', params: { 'from!': '<id>', 'to!': '<id>', text: 'label on it', color: 'flow | warn | note | ink' }, dur: 0.6, run(k) { if (k.first) { k.w.fx('arrow', { from: k.c.from, to: k.c.to, text: k.c.text, color: k.c.color ?? 'flow', life: 999 }); k.w.sound('slide-up', 0.3); } } },
  cross: { about: 'big hand-drawn X over something', params: { 'on!': '<id>' }, dur: 0.5, run(k) { if (k.first) { k.w.fx('cross', { ref: k.c.on, life: 999 }); k.w.sound('buzzer', 0.6); } } },
  check: { about: 'big hand-drawn tick over something', params: { 'on!': '<id>' }, dur: 0.5, run(k) { if (k.first) { k.w.fx('check', { ref: k.c.on, life: 999 }); k.w.sound('ding', 0.6); } } },
  circle: { about: 'circles something, like a teacher', params: { 'on!': '<id>', for: 'seconds' }, dur: 0.6, run(k) { if (k.first) { k.w.fx('circle', { ref: k.c.on, life: Math.max(1.6, k.T) }); k.w.sound('paper', 0.4); } } },
  lines: { about: 'manga focus lines around the picture: drama', params: { for: 'seconds' }, dur: 0.8, run(k) { if (k.first) k.w.fx('lines', { life: k.T }); } },
  flash: { about: 'white flash', params: {}, dur: 0.25, run(k) { if (k.first) k.w.fx('flash', { life: k.T }); } },
  confetti: { about: 'confetti from above', params: {}, dur: 0.8, run(k) { if (k.first) { k.w.fx('confetti', { x: STAGE.W / 2, y: 800, wide: true }); k.w.sound('tada', 0.5); } } },
  sound: { about: 'plays a sound effect', params: { 'name!': 'sfx name', gain: '0..1.5' }, dur: 0.2, run(k) { if (k.first) k.w.sound(k.c.name, k.c.gain ?? 0.8); } },
  clear: { about: 'removes labels, arrows, crosses and ticks', params: {}, dur: 0.2, run(k) { if (k.first) k.w.clearMarks(); } },
  wait: { about: 'a pause', params: { for: 'seconds' }, dur: 0.6, run() {} },
};

// Expressions that stay until changed.
export const MOODS = {
  neutral: {}, deadpan: { lid: 0.42 }, unimpressed: { lid: 0.55, rot: -2 }, smug: { lid: 0.45, tilt: 0.35, rot: -4 },
  angry: { tilt: 1, lid: 0.15 }, determined: { tilt: 0.7, sy: 1.03 }, suspicious: { lid: 0.55, tilt: 0.45 },
  worried: { tilt: -1, eye: 1.15 }, sad: { tilt: -0.9, lid: 0.3, sy: 0.92, lookY: 0.6 }, tired: { lid: 0.62, sy: 0.92, rot: 3 },
  shocked: { eye: 1.7 }, panic: { eye: 1.5, tilt: -0.6, shiver: 0.35 },
  happy: { shape: 'happy' }, starstruck: { shape: 'star', eye: 1.15 }, dizzy: { shape: 'spiral', eye: 1.2 }, dead: { shape: 'x', eye: 1.15 },
};

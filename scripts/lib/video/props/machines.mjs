import { clamp, lerp } from '../draw.mjs';
import { THIN, num, unit, when, wave, spin, strokes, bend, block, rays, write } from './_kit.mjs';

// Contraptions, controls and instruments. Most of them have one knob that is the joke.

export const machine = {
  w: 370, h: 340,
  about: 'an absurd contraption with a hopper on top, a dial and an output chute on the right: a compiler, a model, an algorithm, any black box that turns A into B',
  params: { label: '', run: 0, dial: 0.3 },
  knobs: { label: 'name plate on the front', run: '0..1, it rattles, the wheel turns and the pipe puffs', dial: '0..1, needle of the dial' },
  draw(c) {
    const { pen, p, t, colors } = c;
    const run = unit(p.run), go = run > 0.02 ? t : 0, d = unit(p.dial, 0.3);
    let s = pen.rect(-150, -22, 36, 22) + pen.rect(66, -22, 36, 22);
    // chimney with a bent pipe, hopper, body, chute
    let m = pen.poly([[54, -224], [54, -276], [66, -292], [98, -292]]) + pen.poly([[78, -224], [78, -266], [98, -266]]) + pen.ellipse(99, -279, 7, 15, { width: 4 });
    m += pen.shape([[-160, -316], [-36, -316], [-72, -246], [-72, -224], [-124, -224], [-124, -246]]) + pen.line(-124, -246, -72, -246, { width: THIN });
    m += pen.shape([[96, -108], [172, -58], [166, -46], [96, -72]]);
    m += block(pen, -166, -206, 262, 186, 26, 20);
    m += pen.rect(-150, -80, 176, 48, { width: THIN }) + write(c, p.label, { x: -62, y: -56, w: 160, h: 44, size: 42 });
    m += pen.ellipse(-104, -142, 40, 40) + strokes(pen, [180, 225, 270, 315, 360].map((a) => { const r = (a * Math.PI) / 180; return [[-104 + Math.cos(r) * 27, -138 + Math.sin(r) * 27], [-104 + Math.cos(r) * 34, -138 + Math.sin(r) * 34]]; }), { width: 3 });
    const a = ((180 + 180 * clamp(d + run * 0.03 * wave(t, 5))) * Math.PI) / 180;
    m += pen.line(-104, -134, -104 + Math.cos(a) * 27, -134 + Math.sin(a) * 27, { stroke: colors.warn, width: 4.5 }) + pen.dot(-104, -134, 5);
    // a wheel, a belt and a second wheel that does nothing useful
    const w = go * 260;
    const wheel = (x, y, r, sp) => pen.ellipse(x, y, r, r, { width: 4 }) + strokes(pen, [0, 60, 120].map((k) => { const q = ((k + sp) * Math.PI) / 180; return [[x - Math.cos(q) * r * 0.8, y - Math.sin(q) * r * 0.8], [x + Math.cos(q) * r * 0.8, y + Math.sin(q) * r * 0.8]]; }), { width: 3 }) + pen.dot(x, y, 4);
    m += strokes(pen, [[[-26, -178], [54, -164]], [[-26, -110], [54, -128]]], { width: 3 }) + wheel(-26, -144, 34, w) + wheel(54, -146, 18, w * 1.9);
    m += strokes(pen, [[[44, -76], [78, -76]], [[44, -62], [78, -62]], [[44, -48], [78, -48]]]);
    s += pen.group(m, { x: wave(t, 11) * 2 * run, y: wave(t, 7.3, 1) * 2.2 * run, rot: wave(t, 6.1, 2) * 0.7 * run });
    for (let i = 0; i < 3; i++) {
      const k = (t * 0.8 + i / 3) % 1;
      s += when(run > 0.02, pen.group(pen.ellipse(0, 0, 12, 11, { width: THIN }), { x: 116 + k * 52, y: -282 - k * 48, sx: (0.35 + k) * run, opacity: Math.min(1, (1 - k) * 3) }));
    }
    return s;
  },
};

export const lever = {
  w: 170, h: 190,
  about: 'a big lever: a deploy, a manual switch-over, a rollback, an irreversible decision',
  params: { label: '', on: 0 },
  knobs: { label: 'plate on the base', on: '0..1, the lever is thrown from left to right' },
  draw(c) {
    const { pen, p, colors } = c;
    const o = unit(p.on);
    const [x, y] = spin([0, -168], lerp(-38, 38, o), 0, -58);
    let s = pen.line(0, -58, x, y, { width: 13 }) + pen.line(0, -58, x, y, { width: 4.5, stroke: pen.paper });
    s += pen.shape([...bend(0, -64, 36, 32, 180, 360, 8), [36, -58], [-36, -58]]) + pen.ellipse(0, -72, 6, 6, { width: THIN });
    s += pen.rect(-80, -62, 160, 62) + pen.dot(-70, -52, 2.5) + pen.dot(70, -52, 2.5) + pen.dot(-70, -10, 2.5) + pen.dot(70, -10, 2.5);
    s += write(c, p.label, { x: 0, y: -30, w: 122, h: 48, size: 44 });
    return s + pen.ellipse(x, y, 19, 19, { fill: colors.warn });
  },
};

export const button = {
  w: 190, h: 180,
  about: 'a big red push button on a pedestal: deploy, merge, "do not press", one-click anything',
  params: { label: '', down: 0 },
  knobs: { label: 'on the pedestal', down: '0..1, the button is pushed in' },
  draw(c) {
    const { pen, p, colors } = c;
    const d = 30 * unit(p.down);
    let s = pen.shape([[-62, -96], [62, -96], [74, -12], [-74, -12]]) + pen.rect(-90, -14, 180, 14);
    s += pen.shape([[-52, -97], ...bend(0, -128 + d, 52, 46, 180, 360, 10), [52, -97]], { fill: colors.warn });
    s += pen.arc(0, -132 + d, 34, 28, 200, 250, { stroke: pen.paper, width: 5 });
    s += pen.rect(-72, -118, 144, 24);
    return s + write(c, p.label, { x: 0, y: -53, w: 112, h: 64, lines: 2, size: 48 });
  },
};

export const gauge = {
  w: 200, h: 220,
  about: 'a round gauge with a red zone: load, latency, memory, error budget, blood pressure',
  params: { label: '', value: 0.3 },
  knobs: { label: 'what it measures', value: '0..1, the red zone starts at 0.75; near 1 the needle trembles' },
  draw(c) {
    const { pen, p, t, colors } = c;
    const v = clamp(num(p.value, 0.3)), shake = Math.max(0, v - 0.75) * 4 * wave(t, 9) * 4;
    const at = (deg, r) => [Math.cos((deg * Math.PI) / 180) * r, -120 + Math.sin((deg * Math.PI) / 180) * r];
    let s = pen.shape([[-44, -40], [44, -40], [60, 0], [-60, 0]]);
    s += pen.ellipse(0, -120, 98, 98) + pen.ellipse(0, -120, 86, 86, { width: THIN });
    s += pen.arc(0, -120, 70, 70, 337, 400, { stroke: colors.warn, width: 11 });
    s += strokes(pen, [0, 1, 2, 3, 4, 5, 6].map((i) => [at(140 + i * 43.3, 60), at(140 + i * 43.3, 75)]));
    const [x, y] = at(140 + 260 * v + shake, 56), [bx, by] = at(140 + 260 * v + shake + 180, 14);
    s += write(c, p.label, { x: 0, y: -66, w: 86, h: 32, size: 34 });
    return s + pen.line(bx, by, x, y, { width: 6 }) + pen.ellipse(0, -120, 9, 9);
  },
};

const switchPlate = {
  w: 130, h: 190,
  about: 'a wall switch: a feature flag, a config setting, a boolean',
  params: { label: '', on: 0 },
  knobs: { label: 'under the switch', on: '0..1, flips from down to up and its lamp comes on' },
  draw(c) {
    const { pen, p, colors } = c;
    const o = unit(p.on), named = String(p.label ?? '').trim(), y = named ? -112 : -94;
    let s = pen.rect(-64, -190, 128, 190) + pen.rect(-24, y - 44, 48, 88, { width: THIN });
    s += strokes(pen, [[[-52, -178], [-46, -172]], [[46, -178], [52, -172]], [[-52, -12], [-46, -18]], [[46, -12], [52, -18]]]);
    // the toggle is a peg seen from the front: its tip travels, its foot stays in the slot
    const tip = lerp(30, -30, o);
    s += pen.shape([[-11, y - 5], [11, y - 5], [15, y + tip], [-15, y + tip]]) + pen.ellipse(0, y + tip, 16, 13, { fill: o > 0.5 ? colors.flow : true });
    return s + write(c, named, { x: 0, y: -36, w: 98, h: 44, size: 42 });
  },
};
export { switchPlate as switch };

export const gear = {
  w: 210, h: 210,
  about: 'a cog: a process, a worker, internals, configuration, "the machinery"',
  params: { label: '', run: 0 },
  knobs: { label: 'on the hub', run: 'above 0 it turns, it does not change the speed' },
  draw(c) {
    const { pen, p, t } = c;
    const turn = unit(p.run) > 0.02 ? t * 40 : 0, n = 10, pts = [];
    for (let i = 0; i < n; i++) for (const [f, r] of [[-0.34, 78], [-0.21, 103], [0.21, 103], [0.34, 78]]) {
      const a = ((i + f) / n) * Math.PI * 2 + (turn * Math.PI) / 180;
      pts.push([Math.cos(a) * r, -104 + Math.sin(a) * r]);
    }
    let s = pen.shape(pts) + pen.ellipse(0, -104, 50, 50, { width: THIN });
    const named = String(p.label ?? '').trim();
    const spokes = [0, 1, 2, 3, 4].map((i) => { const a = (i / 5) * Math.PI * 2 + (turn * Math.PI) / 180; return [[Math.cos(a) * 56, -104 + Math.sin(a) * 56], [Math.cos(a) * 70, -104 + Math.sin(a) * 70]]; });
    s += strokes(pen, spokes);
    return s + write(c, named, { x: 0, y: -104, w: 84, h: 54, lines: 2, size: 42 }) + when(!named, pen.ellipse(0, -104, 16, 16));
  },
};

export const scale = {
  w: 340, h: 300,
  about: 'a balance with two pans: a trade-off, A versus B, cost against benefit',
  params: { left: '', right: '', tilt: 0 },
  knobs: { left: 'weight in the left pan', right: 'weight in the right pan', tilt: '-1..1, -1 the left side is heavier, 1 the right side' },
  draw(c) {
    const { pen, p, t } = c;
    const tilt = clamp(num(p.tilt), -1, 1), deg = tilt * 15 + wave(t, 0.4) * 0.8;
    let s = pen.shape([[-8, -262], [8, -262], [10, -18], [-10, -18]]) + pen.shape([[-64, 0], [-52, -18], [52, -18], [64, 0]]);
    s += pen.shape([[-114, -268], [0, -276], [114, -268], [114, -260], [0, -256], [-114, -260]].map((q) => spin(q, deg, 0, -266)));
    s += pen.ellipse(0, -266, 13, 13) + pen.line(0, -279, 0, -296);
    for (const [side, word] of [[-1, p.left], [1, p.right]]) {
      const [x, y] = spin([side * 110, -264], deg, 0, -266), named = String(word ?? '').trim(), py = y + 128;
      s += strokes(pen, [[[x - 56, py], [x, y], [x + 56, py]]]);
      const block_ = pen.rect(x - 47, py - 54, 94, 54);
      s += when(named, block_) + write(c, named, { x, y: py - 28, w: 82, h: 46, lines: 2, size: 38 });
      s += pen.shape([[x - 60, py], [x + 60, py], ...bend(x, py, 44, 24, 0, 180, 6)]);
    }
    return s;
  },
};

export const gate = {
  w: 360, h: 330,
  about: 'a barrier with a striped boom: a guard, middleware, an approval step, rate limiting, auth',
  params: { label: '', open: 0 },
  knobs: { label: 'sign hanging on the boom', open: '0..1, the boom swings up' },
  draw(c) {
    const { pen, p, colors } = c;
    const o = unit(p.open), rot = -74 * o;
    let boom = pen.rect(-34, -11, 304, 22), stripes = '';
    for (let i = 0; i < 5; i++) { const x = 34 + i * 48; stripes += pen.shape([[x, -9], [x + 22, -9], [x + 12, 9], [x - 10, 9]], { fill: colors.warn, width: 0 }); }
    boom += stripes;
    const named = String(p.label ?? '').trim();
    let s = pen.group(boom, { x: -130, y: -112, rot });
    // the sign hangs from one nail, so it stays level whatever the boom does
    const [sx, sy] = spin([14, -112], rot, -130, -112), swing = wave(c.t, 0.5) * 1.5;
    const sign = pen.poly([[-46, 34], [0, 0], [46, 34]], { width: THIN }) + pen.dot(0, 0, 5) + pen.rect(-66, 32, 132, 54);
    s += when(named, pen.group(sign + write(c, named, { x: 0, y: 60, w: 116, h: 48, size: 42 }), { x: sx, y: sy, rot: swing }));
    s += pen.rect(-168, -134, 72, 126) + pen.rect(-178, -10, 92, 10) + pen.ellipse(-130, -112, 9, 9) + strokes(pen, [[[-152, -70], [-112, -70]], [[-152, -56], [-112, -56]], [[-152, -42], [-112, -42]]]);
    s += pen.shape([[118, -86], [138, -86], [138, 0], [118, 0]], { width: 4 }) + pen.poly([[108, -102], [112, -86], [144, -86], [148, -102]], { width: 4 });
    return s;
  },
};

export const traffic = {
  w: 110, h: 330,
  about: 'a traffic light: CI status, a health check, permission to go. Red on top, go at the bottom',
  params: { label: '', state: 0 },
  knobs: { label: 'plate under the lights', state: '0 stop, 1 wait, 2 go; in between the lamps cross-fade' },
  draw(c) {
    const { pen, p, colors } = c;
    const st = clamp(num(p.state), 0, 2), lamps = [colors.warn, colors.flow, colors.note];
    let s = pen.rect(-7, -120, 14, 112) + pen.rect(-34, -10, 68, 10);
    s += pen.rect(-42, -330, 84, 214);
    lamps.forEach((fill, i) => {
      const y = -293 + i * 65, k = clamp(1 - Math.abs(st - i));
      s += pen.ellipse(0, y, 25, 25);
      s += pen.group(pen.ellipse(0, y, 25, 25, { fill }) + pen.arc(0, y, 14, 14, 190, 260, { stroke: pen.paper, width: 4 }), { opacity: k });
      s += pen.group(rays(pen, 0, y, 50, 62, 155, 205, 3, { stroke: fill, width: 4.5 }) + rays(pen, 0, y, 50, 62, -25, 25, 3, { stroke: fill, width: 4.5 }), { opacity: k });
    });
    if (String(p.label ?? '').trim()) s += pen.rect(-54, -92, 108, 46, { width: 4 }) + write(c, p.label, { x: 0, y: -68, w: 96, h: 40, size: 38 });
    return s;
  },
};

const hands = (pen, cx, cy, r, hours, o) => {
  const at = (turns, len) => [cx + Math.sin(turns * Math.PI * 2) * len, cy - Math.cos(turns * Math.PI * 2) * len];
  const [hx, hy] = at(hours / 12, r * 0.46), [mx, my] = at(hours, r * 0.72);
  return pen.line(cx, cy, hx, hy, { width: 7, ...o }) + pen.line(cx, cy, mx, my, { width: 4.5, ...o }) + pen.dot(cx, cy, 6);
};
const ticks = (cx, cy, r1, r2) => Array.from({ length: 12 }, (_, i) => { const a = (i / 6) * Math.PI, q = i % 3 ? r1 + (r2 - r1) * 0.45 : r1; return [[cx + Math.cos(a) * q, cy + Math.sin(a) * q], [cx + Math.cos(a) * r2, cy + Math.sin(a) * r2]]; });

// The hands sweep the whole dial, so the name goes on a plate leaning against the feet.
const plate = (c, y) => (String(c.p.label ?? '').trim() ? c.pen.rect(-70, y, 140, -y) + write(c, c.p.label, { x: 0, y: y / 2, w: 124, h: 36 }) : '');

export const clock = {
  w: 190, h: 214,
  about: 'a plain clock: waiting, a timeout, a cron job, TTL, "it was fine this morning"',
  params: { label: '', time: 10.15 },
  knobs: { label: 'plate at its feet', time: 'hours, may go past 12: tween 9 to 33 and a day flies by' },
  draw(c) {
    const { pen, p } = c;
    let s = pen.line(-52, -44, -66, 0) + pen.line(52, -44, 66, 0);
    s += pen.ellipse(0, -118, 94, 94) + pen.ellipse(0, -118, 82, 82, { width: THIN }) + strokes(pen, ticks(0, -118, 60, 73), { width: 4 });
    s += hands(pen, 0, -118, 78, num(p.time, 10.15));
    return s + plate(c, -40);
  },
};

export const alarm = {
  w: 190, h: 220,
  about: 'an alarm clock with two bells: an alert, a page at 3 am, a deadline, a timeout firing',
  params: { label: '', ringing: 0, time: 3 },
  knobs: { label: 'plate at its feet', ringing: '0..1, it jumps and rings', time: 'hours on the dial' },
  draw(c) {
    const { pen, p, t, colors } = c;
    const r = unit(p.ringing), hop = Math.abs(wave(t, 5)) * 6 * r;
    let s = pen.line(-46, -26, -62, 0, { width: 8 }) + pen.line(46, -26, 62, 0, { width: 8 });
    s += pen.line(0, -178, 0, -196) + pen.line(-10 + wave(t, 12) * 9 * r, -198, 10 + wave(t, 12) * 9 * r, -198, { width: 9 });
    for (const m of [-1, 1]) s += pen.group(pen.line(0, 0, 0, 14) + pen.shape([...bend(0, 0, 33, 28, 180, 360, 8)]), { x: m * 50, y: -168, rot: m * 33 });
    s += pen.ellipse(0, -96, 80, 80) + pen.ellipse(0, -96, 69, 69, { width: THIN }) + strokes(pen, ticks(0, -96, 52, 62), { width: 4 });
    s += hands(pen, 0, -96, 66, num(p.time, 3));
    s = pen.group(s + plate(c, -40), { y: -hop, rot: wave(t, 10) * 3.5 * r });
    const loud = rays(pen, 0, -150, 104, 104 + 22 * r, 192, 222, 3, { stroke: colors.warn, width: 6 }) + rays(pen, 0, -150, 104, 104 + 22 * r, -42, -12, 3, { stroke: colors.warn, width: 6 });
    return s + when(r > 0.05 && wave(t, 4) > -0.6, loud);
  },
};

export const robot = {
  w: 170, h: 240,
  about: 'a small unimpressed robot: CI, a bot, a linter, an agent, automation judging your work',
  params: { label: '', mood: -0.3 },
  knobs: { label: 'on its chest', mood: '-1..1, from disgusted to almost pleased' },
  draw(c) {
    const { pen, p, t, colors } = c;
    const m = clamp(num(p.mood, -0.3), -1, 1), look = wave(t, 0.23) * 3, blink = (t % 3.7) < 0.12;
    let s = pen.line(-22, -28, -24, -4) + pen.line(22, -28, 24, -4) + pen.line(-38, -2, -14, -2, { width: 7 }) + pen.line(14, -2, 38, -2, { width: 7 });
    // arms akimbo when cross, hanging when not
    const e = lerp(74, 62, (m + 1) / 2), hx = lerp(50, 64, (m + 1) / 2);
    s += pen.poly([[-46, -96], [-e, -70], [-hx, -44]]) + pen.poly([[46, -96], [e, -70], [hx, -44]]);
    s += pen.rect(-48, -110, 96, 82) + pen.rect(-10, -124, 20, 14, { width: 4 });
    s += write(c, p.label, { x: 0, y: -70, w: 82, h: 58, lines: 2, size: 38 });
    s += pen.line(0, -204, 0, -224) + pen.ellipse(0, -231, 8, 8, { fill: m < 0 ? colors.warn : true, width: 4 });
    s += pen.rect(-62, -204, 124, 80) + pen.rect(-72, -178, 10, 26, { width: 4 }) + pen.rect(62, -178, 10, 26, { width: 4 });
    // eyes: white discs, small pupils, and a lid that comes down the less it likes you
    const lid = blink ? 1 : lerp(0.58, 0.12, (m + 1) / 2);
    for (const x of [-27, 27]) {
      const y = -172, top = y - 17 + 34 * lid;
      s += pen.ellipse(x, y, 17, 17, { width: 4 }) + when(!blink, pen.dot(x + look, Math.max(y + 3, top + 4), 5));
      const slant = (x < 0 ? 3 : -3) * m;
      s += pen.shape([[x - 20, y - 20], [x + 20, y - 20], [x + 20, top - slant], [x - 20, top + slant]], { width: 0 }) + pen.line(x - 18, top + slant, x + 18, top - slant, { width: 5 });
    }
    return s + pen.curve([[-20, -139], [-7, -139 + 6 * m], [8, -139 + 6 * m], [21, -139 - 2 * Math.abs(m)]], { width: 4.5, wobble: 0.6 });
  },
};

export const hourglass = {
  w: 140, h: 230,
  about: 'an hourglass: a slow build, polling, a TTL running out, your remaining patience',
  params: { label: '', level: 0.6 },
  knobs: { label: 'on the base', level: '1..0, share of sand still in the top half' },
  draw(c) {
    const { pen, p, colors } = c;
    const L = unit(p.level, 0.6), neck = -132, half = 80;
    // half-width of the glass at height y: two bulbs meeting in a narrow neck
    const hw = (y) => { const k = clamp(Math.abs(y - neck) / half); return 5 + 45 * Math.sin(Math.min(1, k * 1.12) * Math.PI / 2) ** 1.5; };
    const side = (m) => Array.from({ length: 9 }, (_, i) => { const y = neck - half + (i / 8) * half * 2; return [m * hw(y), y]; });
    const poly = (pts) => pen.path(`M${pts.map((q) => q.map((v) => v.toFixed(1)).join(' ')).join('L')}Z`, { fill: colors.flow, stroke: 'none' });
    let s = pen.path(`M${[...side(-1), ...side(1).reverse()].map((q) => q.map((v) => v.toFixed(1)).join(' ')).join('L')}Z`, { fill: true, width: 0 });
    const span = (from, to) => { const ys = Array.from({ length: 7 }, (_, i) => lerp(from, to, i / 6)); return [...ys.map((y) => [-hw(y) + 2.5, y]), ...ys.reverse().map((y) => [hw(y) - 2.5, y])]; };
    if (L > 0.01) s += poly(span(neck - (half - 14) * Math.sqrt(L), neck));
    if (L < 0.99) { const h = (half - 12) * Math.sqrt(1 - L) * 0.98, y = neck + half - h; const pile = span(y, neck + half - 2); s += poly([[0, y - 9 * Math.min(1, (1 - L) * 5)], ...pile.reverse()]); }
    const stream = pen.line(0, neck, 0, neck + half - 8, { stroke: colors.flow, width: 3.5, dash: '10 3' });
    s += when(L > 0.01 && L < 0.99, stream) + pen.curve(side(-1)) + pen.curve(side(1));
    s += pen.line(-60, -216, -60, -42, { width: 4 }) + pen.line(60, -216, 60, -42, { width: 4 });
    s += pen.rect(-70, -230, 140, 18) + pen.rect(-70, -52, 140, 52);
    return s + write(c, p.label, { x: 0, y: -25, w: 122, h: 42, size: 40 });
  },
};

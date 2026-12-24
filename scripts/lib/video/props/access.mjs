import { clamp, lerp } from '../draw.mjs';
import { THIN, unit, when, wave, strokes, bend, round, tube, rays, write } from './_kit.mjs';

// Security, signs and the small things a character holds, waves or plugs in.

export const key = {
  w: 260, h: 110,
  about: 'an oversized key: an API key, a credential, a secret, a private key',
  params: { label: '' },
  knobs: { label: 'inside the ring' },
  draw(c) {
    const { pen, p } = c;
    const named = String(p.label ?? '').trim();
    let s = pen.shape([[-30, -66], [126, -66], [126, -8], [104, -8], [104, -26], [90, -26], [90, -14], [70, -14], [70, -44], [-30, -44]]);
    s += pen.ellipse(-75, -55, 54, 54) + pen.ellipse(-75, -55, named ? 43 : 26, named ? 43 : 26, { width: THIN });
    return s + pen.line(-10, -55, 58, -55, { width: 3 }) + write(c, named, { x: -75, y: -55, w: 70, h: 46, lines: 2, size: 38 });
  },
};

export const lock = {
  w: 140, h: 190,
  about: 'a padlock: authentication, a mutex, a lock file, encryption, "you may not"',
  params: { label: '', open: 0 },
  knobs: { label: 'on the body', open: '0..1, the shackle pops up and swings away' },
  draw(c) {
    const { pen, p } = c;
    const o = unit(p.open), lift = -20 * clamp(o * 2), named = String(p.label ?? '').trim();
    // the shackle turns on its right leg, which we show as squeezing it towards that leg
    const sx = lerp(1, -0.55, clamp(o * 1.6 - 0.6)), X = (x) => 40 + (x - 40) * sx;
    // the free leg gets shorter as it comes out; the other one stays in the body
    const free = -96 - 24 * clamp(o * 2);
    const ring = [[-46, free], ...bend(0, -138, 46, 46, 180, 360, 8), [46, -80], [28, -80], ...bend(0, -138, 28, 28, 360, 180, 8), [-28, free]];
    let s = pen.shape(ring.map(([x, y]) => [X(x), y + lift]));
    s += round(pen, -68, -108, 136, 108, 12);
    const ky = named ? -80 : -62, k = named ? 0.62 : 1;
    s += pen.group(pen.dot(0, 0, 12) + pen.shape([[-5, 4], [5, 4], [9, 32], [-9, 32]], { fill: pen.ink, width: 2 }), { x: 0, y: ky, sx: k });
    return s + write(c, named, { x: 0, y: -28, w: 114, h: 44, size: 42 });
  },
};

export const shield = {
  w: 190, h: 220,
  about: 'a shield: a firewall, validation, a security layer, protection against users',
  params: { label: '' },
  knobs: { label: 'across the middle' },
  draw(c) {
    const { pen, p } = c;
    const named = String(p.label ?? '').trim();
    const bez = (a, b, d, e) => Array.from({ length: 8 }, (_, i) => { const u = i / 8, v = 1 - u; return [0, 1].map((n) => v ** 3 * a[n] + 3 * v * v * u * b[n] + 3 * v * u * u * d[n] + u ** 3 * e[n]); });
    const half = [[0, -218], [28, -202], [58, -193], ...bez([92, -196], [98, -104], [70, -36], [0, -2])];
    const outline = [...half, [0, -2], ...half.slice(1).reverse().map(([x, y]) => [-x, y])];
    const full = (k) => outline.map(([x, y]) => [x * k, -114 + (y + 114) * k]);
    let s = pen.shape(full(1)) + pen.shape(full(0.86), { width: THIN });
    const cross = pen.line(0, -190, 0, -24, { width: THIN }) + pen.line(-74, -126, 74, -126, { width: THIN });
    return s + when(!named, cross) + write(c, named, { x: 0, y: -122, w: 128, h: 92, lines: 2, size: 52 });
  },
};

export const ticket = {
  w: 220, h: 100,
  about: 'a ticket with a tear-off stub: a token, a JWT, a session, a Jira ticket, a permit',
  params: { label: '', torn: 0 },
  knobs: { label: 'on the ticket', torn: '0..1, the stub is torn off' },
  draw(c) {
    const { pen, p } = c;
    const o = unit(p.torn), named = String(p.label ?? '').trim();
    const main = pen.shape([[-110, -98], [44, -98], [44, -2], [-110, -2], [-110, -34], ...bend(-110, -50, 13, 15, 90, -90, 4), [-110, -66]]);
    let s = main + pen.rect(-84, -84, 114, 68, { width: THIN }) + write(c, named, { x: -27, y: -50, w: 100, h: 58, lines: 2, size: 42 });
    const stub = pen.shape([[44, -98], [110, -98], [110, -66], ...bend(110, -50, 13, 15, 270, 90, 4), [110, -34], [110, -2], [44, -2]])
      + strokes(pen, [[[58, -78], [58, -22]], [[66, -78], [66, -22]], [[78, -78], [78, -22]], [[86, -78], [86, -22]]], { width: 4 });
    s += pen.group(stub, { x: 14 * o, y: -26 * o, rot: 14 * o });
    return s + pen.group(strokes(pen, [[[44, -96], [44, -4]]], { width: 6, stroke: pen.paper, dash: '4 10' }), { opacity: 1 - o * 3 });
  },
};

export const stamp = {
  w: 140, h: 160,
  about: 'a rubber stamp: approval, LGTM without reading, a signature, bureaucracy',
  params: { label: '' },
  knobs: { label: 'on the block' },
  draw(c) {
    const { pen, p } = c;
    let s = pen.shape([[-14, -112], [14, -112], [20, -66], [-20, -66]]) + pen.ellipse(0, -132, 30, 27);
    s += pen.arc(0, -132, 18, 16, 200, 255, { width: THIN });
    s += pen.rect(-60, -68, 120, 54) + pen.rect(-66, -16, 132, 14, { fill: pen.ink });
    return s + write(c, p.label, { x: 0, y: -41, w: 106, h: 44, size: 42 });
  },
};

export const magnifier = {
  w: 190, h: 220,
  about: 'a magnifying glass: search, debugging, a code review, an index lookup, observability',
  params: { label: '' },
  knobs: { label: 'what it has found, seen through the lens' },
  draw(c) {
    const { pen, p } = c;
    const named = String(p.label ?? '').trim();
    const grip = [[26, -92], [40, -98], [92, -10], [84, 0], [70, -2]];
    let s = pen.shape(grip) + pen.ellipse(-18, -144, 74, 74) + pen.ellipse(-18, -144, 62, 62, { width: THIN });
    s += pen.arc(-18, -144, 50, 50, 200, 238, { width: THIN }) + pen.arc(-18, -144, 50, 50, 250, 262, { width: THIN });
    return s + write(c, named, { x: -18, y: -138, w: 98, h: 64, lines: 2, size: 46 });
  },
};

export const flag = {
  w: 190, h: 280,
  about: 'a flag on a pole: a feature flag, a milestone, a claim, "shipped it"',
  params: { label: '', raised: 1 },
  knobs: { label: 'on the cloth', raised: '0..1, it is hoisted up the pole' },
  draw(c) {
    const { pen, p, t } = c;
    const up = unit(p.raised, 1), top = lerp(-122, -262, up);
    let s = pen.rect(-86, -274, 9, 262, { width: 4 }) + pen.ellipse(-81.5, -276, 8, 8, { width: 4 }) + pen.shape([[-108, 0], [-100, -13], [-63, -13], [-55, 0]]);
    const w = (x) => Math.sin(t * 3.2 - x * 0.035) * 8 * clamp((x + 76) / 60);
    const xs = [-76, -58, -38, -17, 4, 26, 48, 70, 92];
    s += pen.shape([...xs.map((x) => [x, top + w(x)]), ...xs.slice().reverse().map((x) => [x - (x > 80 ? 4 : 0), top + 100 + w(x)])]);
    return s + write(c, p.label, { x: 8, y: top + 50 + w(8), w: 136, h: 76, lines: 2, size: 48, rot: Math.cos(t * 3.2 - 0.28) * -5 });
  },
};

export const sign = {
  w: 250, h: 270,
  about: 'a signboard on a post: a warning, a rule, a doc nobody reads, a "you are here"',
  params: { label: '' },
  knobs: { label: 'up to 3 lines on the board' },
  draw(c) {
    const { pen, p } = c;
    let s = pen.shape([[-10, -130], [10, -130], [12, 0], [-12, 0]]);
    s += pen.shape([[-124, -266], [122, -270], [125, -116], [-122, -112]]);
    s += strokes(pen, [[[-112, -254], [-106, -250]], [[106, -258], [112, -254]], [[-110, -128], [-104, -124]], [[107, -130], [113, -126]]], { width: 4.5 });
    return s + write(c, p.label, { x: 0, y: -192, w: 202, h: 124, lines: 3, size: 60 });
  },
};

export const signpost = {
  w: 330, h: 310,
  about: 'a signpost pointing two ways: a branch, an if/else, a routing decision, a fork in the road',
  params: { left: '', right: '' },
  knobs: { left: 'on the arrow pointing left', right: 'on the arrow pointing right' },
  draw(c) {
    const { pen, p } = c;
    let s = pen.shape([[-10, -304], [0, -312], [10, -304], [13, 0], [-13, 0]]);
    s += strokes(pen, [[[-30, 0], [-24, -14]], [[-20, 0], [-19, -9]], [[24, 0], [30, -13]]], { width: 4 });
    s += pen.shape([[-22, -292], [130, -286], [164, -252], [128, -220], [-24, -226]]);
    s += pen.shape([[24, -204], [-128, -208], [-164, -172], [-130, -138], [22, -140]]);
    s += write(c, p.right, { x: 56, y: -255, w: 142, h: 54, lines: 2, size: 48 });
    return s + write(c, p.left, { x: -56, y: -172, w: 142, h: 54, lines: 2, size: 48 });
  },
};

export const ladder = {
  w: 120, h: 420,
  about: 'a ladder: escalation, privilege levels, scaling up, the only way out of a hole',
  params: {},
  knobs: {},
  draw({ pen }) {
    let s = '';
    for (let i = 0; i < 9; i++) { const y = -384 + i * 43, k = (y + 420) / 420; s += pen.rect(lerp(-38, -48, k), y, lerp(76, 96, k), 9, { width: 4 }); }
    s += pen.shape([[-46, -420], [-34, -420], [-46, 0], [-60, 0]]);
    return s + pen.shape([[34, -420], [46, -420], [60, 0], [46, 0]]);
  },
};

export const rope = {
  w: 460, h: 90,
  about: 'a horizontal rope: a dependency, a connection, coupling, a tug of war, something hanging by a thread',
  params: { slack: 0.4, fray: 0 },
  knobs: { slack: '0..1, from tight to sagging', fray: '0..1, the middle comes apart until one thread holds it' },
  draw({ pen, p, t }) {
    const sag = 74 * unit(p.slack, 0.4), fray = unit(p.fray), gap = 62 * fray;
    const y = (x) => -80 + sag * (1 - (x / 230) ** 2) + Math.sin(t * 2 + x * 0.01) * 1.5 * unit(p.slack, 0.4);
    let s = '';
    const thread = pen.curve([[-gap - 4, y(-gap)], [-gap / 3, y(0) + 5 * fray], [gap / 3, y(0) - 4 * fray], [gap + 4, y(gap)]], { width: THIN });
    s += when(fray > 0.01, thread);
    const twists = [];
    s += tube(pen, [-1, 1].map((m) => Array.from({ length: 8 }, (_, i) => { const x = m * lerp(222, gap, i / 7); return [x, y(x)]; })), 19);
    for (const m of [-1, 1]) {
      for (let x = 220; x > gap + 6; x -= 15) twists.push([[m * x - 5, y(m * x) + 7], [m * x + 5, y(m * x) - 7]]);
    }
    s += strokes(pen, twists, { width: 3 });
    const wisps = [-1, 1].flatMap((m) => [-13, -3, 9].map((d, i) => [[m * (gap + 2), y(gap) + d * 0.3], [m * (gap - 16 - i * 3), y(gap) + d]]));
    return s + when(fray > 0.05, strokes(pen, wisps, { width: 3, opacity: clamp(fray * 3) }));
  },
};

export const plug = {
  w: 360, h: 120,
  about: 'a plug and its socket: an integration, an API connection, a plugin, a dependency being wired up',
  params: { label: '', in: 0 },
  knobs: { label: 'on the socket', in: '0..1, the plug goes in; at 1 it sparks' },
  draw(c) {
    const { pen, p, t, colors } = c;
    const o = unit(p.in), x = -62 + 58 * o;
    let s = pen.curve([[-178, -12], [-150, -14], [-128, -34], [x - 62, -60], [x - 40, -60]], { width: 11 });
    s += pen.rect(x + 34, -82, 34, 9, { width: 4 }) + pen.rect(x + 34, -47, 34, 9, { width: 4 });
    s += pen.shape([[x - 46, -72], [x - 24, -72], [x - 14, -96], [x + 34, -96], [x + 34, -24], [x - 14, -24], [x - 24, -48], [x - 46, -48]]);
    s += pen.rect(32, -112, 146, 104) + pen.rect(44, -8, 26, 8, { width: 4 }) + pen.rect(140, -8, 26, 8, { width: 4 });
    s += pen.line(33, -78, 44, -78, { width: 9 }) + pen.line(33, -43, 44, -43, { width: 9 });
    s += write(c, p.label, { x: 112, y: -60, w: 106, h: 78, lines: 2, size: 48 });
    const zap = rays(pen, 32, -60, 62, 80, -122, -72, 3, { stroke: colors.flow, width: 6 }) + rays(pen, 32, -60, 56, 74, 78, 108, 2, { stroke: colors.flow, width: 6 });
    return s + when(o > 0.92 && wave(t, 2.5) > -0.5, zap);
  },
};

export const bulb = {
  w: 140, h: 210,
  about: 'a light bulb: an idea, an insight, a hint, the moment it finally makes sense',
  params: { label: '', on: 0 },
  knobs: { label: 'inside the glass, instead of the filament', on: '0..1, it lights up' },
  draw(c) {
    const { pen, p, colors } = c;
    const o = unit(p.on), named = String(p.label ?? '').trim();
    const glass = [[-24, -52], [-30, -74], ...bend(0, -138, 64, 66, 145, 395, 12), [30, -74], [24, -52]];
    let s = pen.shape(glass) + pen.group(pen.shape(glass, { fill: colors.flow }), { opacity: o });
    const wire = pen.poly([[-14, -54], [-22, -124], [-8, -110], [0, -128], [8, -110], [22, -124], [14, -54]], { width: THIN });
    s += when(!named, wire) + write(c, named, { x: 0, y: -138, w: 96, h: 72, lines: 2, size: 44 });
    s += pen.rect(-26, -52, 52, 34) + strokes(pen, [[[-26, -40], [26, -44]], [[-26, -28], [26, -32]]]) + pen.shape([[-14, -18], [14, -18], [8, -2], [-8, -2]], { fill: pen.ink });
    return s + when(o > 0.02, pen.group(rays(pen, 0, -138, 80, 80 + 22 * o, 170, 370, 8, { stroke: colors.flow, width: 6 }), { opacity: clamp(o * 2) }));
  },
};

export const trophy = {
  w: 180, h: 220,
  about: 'a trophy: success, a passing build, employee of the month, a vanity metric',
  params: { label: '' },
  knobs: { label: 'plaque on the base' },
  draw(c) {
    const { pen, p } = c;
    let s = '';
    for (const m of [-1, 1]) s += pen.curve([[m * 54, -198], [m * 84, -200], [m * 86, -168], [m * 68, -144], [m * 44, -136]]) + pen.curve([[m * 56, -186], [m * 72, -187], [m * 73, -168], [m * 60, -152], [m * 48, -148]], { width: THIN });
    s += pen.shape([[-9, -108], [9, -108], [12, -64], [-12, -64]]);
    s += pen.shape([[-60, -214], [60, -214], ...bend(0, -160, 58, 56, 0, 180, 8)]) + pen.ellipse(0, -214, 60, 8, { width: 4 });
    s += pen.curve([[-38, -188], [-37, -160], [-26, -138]], { width: THIN });
    s += pen.rect(-34, -66, 68, 14) + pen.rect(-62, -52, 124, 52);
    return s + write(c, p.label, { x: 0, y: -26, w: 106, h: 42, size: 40 });
  },
};

export const megaphone = {
  w: 260, h: 190,
  about: 'a megaphone: a broadcast, pub/sub, a notification, an announcement, console.log in production',
  params: { label: '', loud: 0 },
  knobs: { label: 'on the horn', loud: '0..1, sound comes out on the right' },
  draw(c) {
    const { pen, p, t, colors } = c;
    const o = unit(p.loud), q = wave(t, 6) * 1.6 * o;
    let m = pen.shape([[-70, -84], [-42, -84], [-34, -22], [-58, -18]]);
    m += pen.shape([[-116, -118], [-84, -128], [-84, -76], [-116, -86]]);
    m += pen.shape([[-84, -130], [74, -184], [74, -20], [-84, -74]]);
    m += pen.ellipse(74, -102, 22, 82) + pen.ellipse(74, -102, 11, 46, { width: THIN });
    m += write(c, p.label, { x: -14, y: -102, w: 104, h: 58, lines: 2, size: 44 });
    let s = pen.group(m, { rot: q });
    const beat = 1 + 0.12 * wave(t, 3);
    const waves = pen.arc(74, -102, 48 * beat, 56 * beat, -36, 36, { stroke: colors.flow, width: 6 }) + pen.arc(74, -102, 74 * beat, 84 * beat, -36, 36, { stroke: colors.flow, width: 6 });
    return s + when(o > 0.02, pen.group(waves, { opacity: clamp(o * 1.5) }));
  },
};

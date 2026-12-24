import { clamp, lerp } from '../draw.mjs';
import { THIN, num, unit, when, wave, spin, strokes, bend, tube, scrawl, rays, write } from './_kit.mjs';

// Things that go wrong, fall down, burn, or get slipped on.

export const bug = {
  w: 170, h: 120,
  about: 'a beetle with an attitude, facing right: a bug, a flaky test, a regression, an edge case',
  params: { label: '' },
  knobs: { label: 'on its shell, a bug can have a name' },
  draw(c) {
    const { pen, p, t } = c;
    const named = String(p.label ?? '').trim();
    let s = '';
    for (let i = 0; i < 6; i++) {
      const far = i % 2, x = -52 + i * 17, dir = i < 2 ? -1 : i < 4 ? -0.25 : 1, a = t * 9 + i * 2.1;
      const fx = x + dir * 24 + Math.sin(a) * 6, fy = Math.min(0, Math.cos(a) * 7) - (far ? 5 : 0);
      s += pen.poly([[x, -34], [x + dir * 16 + 3, -27], [fx, fy], [fx + 7, fy]], { width: far ? THIN : 5 });
    }
    const q = wave(t, 1.3) * 5;
    s += pen.curve([[56, -66], [62, -88], [74 + q, -100]], { width: THIN }) + pen.curve([[66, -62], [78, -78], [92 + q, -84]], { width: THIN });
    s += pen.ellipse(60, -46, 25, 24);
    s += pen.shape([...bend(-16, -30, 66, 72, 180, 360, 12), [40, -24], [-72, -24]]);
    // a scowl: big eye, tiny pupil, heavy brow
    s += pen.ellipse(66, -50, 11, 11, { width: THIN }) + pen.dot(70, -47, 4) + pen.line(53, -66, 80, -55, { width: 6 });
    s += pen.curve([[62, -29], [70, -33], [79, -31]], { width: THIN });
    s += pen.curve([[24, -87], [18, -60], [22, -26]], { width: THIN });
    s += when(!named, pen.dot(-46, -54, 8) + pen.dot(-14, -78, 7) + pen.dot(-10, -44, 9));
    return s + write(c, named, { x: -26, y: -52, w: 74, h: 42, lines: 2, size: 34 });
  },
};

export const fire = {
  w: 150, h: 180,
  about: 'a flame, put it on or behind something: an incident, an outage, a hot path, "this is fine"',
  params: { size: 1 },
  knobs: { size: '0..1, from nothing to a proper blaze' },
  draw({ pen, p, t, colors }) {
    const z = unit(p.size, 1);
    if (z < 0.03) return '';
    const flame = (k, phase) => {
      const f = (x, y) => { const h = -y / 170; return `${(x * k + Math.sin(t * 6.5 + phase + h * 3.4) * 13 * h * k).toFixed(1)} ${(y * k * (1 + 0.05 * Math.sin(t * 8 + phase + x * 0.05))).toFixed(1)}`; };
      return `M${f(-42, 0)}C${f(-84, -30)} ${f(-70, -66)} ${f(-56, -98)}C${f(-50, -82)} ${f(-44, -72)} ${f(-34, -70)}C${f(-40, -112)} ${f(-18, -142)} ${f(6, -168)}C${f(2, -132)} ${f(14, -112)} ${f(26, -88)}C${f(36, -94)} ${f(42, -104)} ${f(44, -120)}C${f(72, -84)} ${f(82, -34)} ${f(42, 0)}C${f(20, 5)} ${f(-20, 5)} ${f(-42, 0)}Z`;
    };
    return scrawl(pen, flame(z, 0), { fill: colors.flow, wobble: 1 }) + scrawl(pen, flame(z * 0.5, 1.4), { fill: true, width: THIN, wobble: 0.8, k: 1 });
  },
};

export const bomb = {
  w: 150, h: 200,
  about: 'a round bomb with a burning fuse: a deadline, a race condition, a breaking change, a migration on Friday',
  params: { label: '', fuse: 1 },
  knobs: { label: 'on the bomb', fuse: '1..0, what is left of the fuse' },
  draw(c) {
    const { pen, p, t, colors } = c;
    const L = unit(p.fuse, 1);
    // the fuse as a run of points; the lit end eats its way back to the cap
    const pts = Array.from({ length: 11 }, (_, i) => { const u = i / 10; return [28 + u * 40, -130 - 46 * Math.sin(u * 2.5) + u * 8]; });
    const cut = 0.4 + L * 9.6, n = Math.floor(cut), a = pts[n], b = pts[Math.min(10, n + 1)], end = [lerp(a[0], b[0], cut - n), lerp(a[1], b[1], cut - n)];
    let s = pen.curve([...pts.slice(0, n + 1), end], { width: 7 });
    s += pen.shape([[6, -136], [32, -146], [44, -122], [18, -108]].map((q) => spin(q, 6, 24, -128)), { fill: pen.ink });
    s += pen.ellipse(-8, -62, 62, 62) + pen.arc(-8, -62, 48, 48, 195, 235, { width: THIN }) + pen.arc(-8, -62, 48, 48, 245, 254, { width: THIN });
    s += write(c, p.label, { x: -8, y: -56, w: 92, h: 56, lines: 2, size: 46 });
    const star = Array.from({ length: 14 }, (_, i) => { const r = i % 2 ? 8 : 17 + 7 * Math.sin(t * 17 + i * 2.3), g = (i / 14) * Math.PI * 2 + t * 1.2; return [end[0] + Math.cos(g) * r, end[1] + Math.sin(g) * r]; });
    return s + pen.shape(star, { fill: colors.flow, width: THIN });
  },
};

export const anvil = {
  w: 260, h: 170,
  about: 'an anvil: a heavy dependency, a huge bundle, legacy weight, the thing that falls on people',
  params: { label: '' },
  knobs: { label: 'on the side, the weight for example' },
  draw(c) {
    const { pen, p } = c;
    let s = pen.shape([[-128, -146], [-104, -154], [-76, -158], [-52, -168], [118, -168], [118, -114], [78, -110], [58, -92], [50, -70], [56, -48], [78, -34], [96, -30], [96, 0], [-66, 0], [-66, -30], [-48, -34], [-26, -48], [-20, -70], [-28, -92], [-48, -108], [-82, -118], [-108, -130]]);
    s += pen.line(-52, -166, -48, -110, { width: THIN }) + pen.line(-52, -14, 82, -14, { width: THIN });
    return s + write(c, p.label, { x: 34, y: -140, w: 140, h: 48, size: 48 });
  },
};

export const piano = {
  w: 340, h: 260,
  about: 'an upright piano, best dropped from a height: a monolith, a rewrite, an oversized solution',
  params: { label: '' },
  knobs: { label: 'on the front panel, like a maker\'s name' },
  draw(c) {
    const { pen, p } = c;
    let s = pen.rect(-146, -246, 292, 236) + pen.rect(-156, -260, 312, 15);
    s += pen.rect(-126, -230, 252, 76, { width: THIN }) + pen.rect(-118, -78, 236, 52, { width: THIN });
    s += write(c, p.label, { x: 0, y: -192, w: 224, h: 62, size: 60 });
    // keys lie flat, so the row gets wider towards us
    s += pen.shape([[-150, -142], [150, -142], [164, -108], [-164, -108]], { width: 4 });
    const white = [], black = [];
    for (let i = 1; i < 14; i++) {
      const k = i / 7 - 1;
      white.push([[k * 146, -141], [k * 160, -109]]);
      if (![3, 7, 10].includes(i)) black.push([[k * 147, -138], [k * 154, -123]]);
    }
    s += strokes(pen, white, { width: 2.5 }) + strokes(pen, black, { width: 9 });
    s += pen.rect(-168, -108, 336, 15) + pen.rect(-160, -93, 20, 82) + pen.rect(140, -93, 20, 82) + pen.rect(-166, -12, 34, 12) + pen.rect(132, -12, 34, 12);
    return s + strokes(pen, [[[-26, -26], [-30, -7]], [[0, -26], [0, -6]], [[26, -26], [30, -7]]], { width: 8 });
  },
};

export const banana = {
  w: 170, h: 110,
  about: 'a banana peel on the floor: a gotcha, a footgun, undefined behaviour, the bug you are about to step on',
  params: {},
  knobs: {},
  draw({ pen, colors }) {
    const o = { fill: true };
    let s = scrawl(pen, 'M-4 -64C-36 -86 -76 -56 -84 -3C-64 -20 -34 -26 -8 -22Z', { ...o, k: 1 }) + scrawl(pen, 'M4 -64C38 -84 74 -56 84 -4C62 -22 34 -26 10 -22Z', { ...o, k: 2 });
    s += scrawl(pen, 'M-15 -62C-34 -38 -28 -10 -8 -1C16 -8 30 -32 14 -62', { ...o, k: 3 });
    s += scrawl(pen, 'M-16 -60C-12 -76 -16 -88 -26 -99L-9 -109C2 -94 12 -78 15 -60', { ...o, k: 4 });
    s += pen.shape([[-28, -99], [-9, -110], [-4, -101], [-21, -91]], { fill: pen.ink, width: 3 });
    return s + scrawl(pen, 'M-2 -56C-11 -38 -12 -22 -7 -10M-20 -62C-44 -62 -62 -42 -70 -22M20 -61C42 -62 60 -44 69 -24', { width: 4, stroke: colors.flow, k: 5 });
  },
};

export const hole = {
  w: 270, h: 30,
  about: 'a black hole in the floor, half of it in front of the ground line: a memory leak, null, a missing check, technical debt',
  params: { size: 1 },
  knobs: { size: '0..1, it opens up' },
  draw({ pen, p }) {
    const z = unit(p.size, 1);
    if (z < 0.02) return '';
    return pen.curve(bend(0, 2, 132 * z, 27 * z, 0, 345, 23), { closed: true, wobble: 0.8, fill: pen.ink }) + pen.arc(0, 6 - 2 * z, 118 * z, 19 * z, 198, 342, { stroke: pen.paper, width: THIN });
  },
};

export const spring = {
  w: 130, h: 190,
  about: 'a coil spring between two plates: autoscaling, a retry, backpressure, elasticity, a trap',
  params: { squash: 0 },
  knobs: { squash: '0..1, pressed flat; tween 1 to 0 with an overshoot and it launches things' },
  draw({ pen, p }) {
    const H = lerp(188, 74, clamp(num(p.squash), -0.15, 1)), n = 4, y0 = -30, g = (H - 56) / n;
    // one wire winding upwards; each turn is a near half in front and a far half behind
    const wire = (from, to) => Array.from({ length: 7 }, (_, i) => { const a = lerp(from, to, i / 6); return [-44 * Math.cos(a * Math.PI), y0 - (g * a) / 2 + 9 * Math.sin(a * Math.PI)]; });
    const far = [], near = [];
    for (let i = 0; i < n; i++) far.push(wire(i * 2 + 1, i * 2 + 2));
    for (let i = 0; i <= n; i++) near.push(wire(i * 2, i * 2 + 1));
    return tube(pen, far, 13, { line: 4 }) + tube(pen, near, 13, { line: 4 }) + pen.rect(-58, -H, 116, 16) + pen.rect(-58, -16, 116, 16);
  },
};

export const cactus = {
  w: 150, h: 240,
  about: 'a cactus in a pot: an awkward API, a hostile dependency, hard to touch but it survives neglect',
  params: { label: '' },
  knobs: { label: 'on the pot' },
  draw(c) {
    const { pen, p, colors } = c;
    let s = tube(pen, [[[0, -112], [-34, -114], [-50, -128], [-52, -160]], [[0, -134], [32, -136], [48, -150], [50, -180]]], 32);
    s += tube(pen, [[[0, -56], [1, -120], [0, -194]]], 58);
    // open the joints where the arms grow out of the trunk
    s += pen.line(-30, -113, -20, -112, { width: 22, stroke: pen.paper }) + pen.line(20, -134, 30, -135, { width: 22, stroke: pen.paper });
    s += strokes(pen, [[-12, -188], [8, -176], [-8, -158], [12, -148], [-14, -130], [6, -116], [-10, -98], [12, -90], [-52, -150], [-46, -128], [50, -172], [46, -150]].map(([x, y], i) => [[x - 4, y], [x, y - 6 + (i % 2)], [x + 5, y + 1]]), { width: 3 });
    s += [0, 72, 144, 216, 288].map((a) => { const [x, y] = spin([0, -233], a, 0, -224); return pen.dot(x, y, 6, colors.warn); }).join('') + pen.dot(0, -224, 4, pen.paper);
    s += pen.shape([[-46, -62], [46, -62], [38, 0], [-38, 0]]) + pen.rect(-54, -76, 108, 18);
    return s + write(c, p.label, { x: 0, y: -29, w: 70, h: 44, size: 38 });
  },
};

export const brick = {
  w: 320, h: 250,
  about: 'a brick wall: a blocker, a firewall, a rate limit, building something one piece at a time',
  params: { label: '', built: 1 },
  knobs: { label: 'poster taped to the wall once it is tall enough', built: '0..1, bricks land one after another' },
  draw(c) {
    const { pen, p } = c;
    const laid = unit(p.built, 1) * 22, counts = [4, 5, 4, 5, 4];
    const poster = pen.shape([[-96, -178], [94, -182], [97, -84], [-94, -80]]) + pen.rect(-18, -192, 38, 17, { width: THIN }) + write(c, p.label, { x: 0, y: -130, w: 168, h: 82, lines: 2, size: 56 });
    let s = '', before = 0, joints = [], loose = '';
    counts.forEach((n, r) => {
      const y = -50 * (r + 1), done = clamp(laid - before, 0, n);
      const edges = n === 4 ? [-160, -80, 0, 80, 160] : [-160, -120, -40, 40, 120, 160];
      before += n;
      if (done >= n) { s += pen.rect(-160, y, 320, 50); for (const x of edges.slice(1, -1)) joints.push([[x, y + 1], [x, y + 49]]); return; }
      for (let i = 0; i < Math.ceil(done); i++) {
        const k = clamp(done - i);
        loose += pen.group(pen.rect(edges[i], y, edges[i + 1] - edges[i], 50), { y: -(1 - k) * 34, opacity: Math.min(1, k * 2.5) });
      }
    });
    s += strokes(pen, joints, { width: pen.width }) + loose;
    const up = clamp((laid - 17) / 1.5);
    return s + when(String(p.label ?? '').trim() && up > 0, pen.group(poster, { opacity: up }));
  },
};

export const boulder = {
  w: 250, h: 230,
  about: 'a big rock to push uphill: a hard problem, a migration, legacy code, Sisyphus as a service',
  params: { label: '', roll: 0 },
  knobs: { label: 'painted on it, stays upright', roll: 'turns: 1 is one full turn to the right' },
  draw(c) {
    const { pen, p } = c;
    // degrees and radius of every corner: uneven on purpose, a regular one looks like a stop sign
    const corners = [[0, 114], [21, 119], [38, 104], [66, 112], [92, 108], [109, 117], [137, 106], [160, 118], [177, 112], [206, 101], [226, 114], [251, 112], [270, 99], [289, 110], [322, 118], [341, 106]], turn = num(p.roll) * 360;
    const at = (deg, r) => { const a = ((deg + turn) * Math.PI) / 180; return [Math.cos(a) * r, Math.sin(a) * r]; };
    const pts = corners.map(([a, r]) => at(a, r));
    const cy = -Math.max(...pts.map((q) => q[1]));                    // it rests on its lowest corner
    const down = (q) => q.map(([x, y]) => [x, y + cy]);
    let s = pen.shape(down(pts));
    s += strokes(pen, [down([at(38, 101), at(33, 84), at(18, 78), at(12, 86)]), down([at(33, 84), at(44, 77)]), down([at(177, 108), at(170, 92), at(181, 82)]), down([at(206, 97), at(213, 82), at(228, 80)]), down([at(270, 95), at(276, 80)]), down([at(108, 99), at(114, 86), at(104, 82)]), down([at(326, 100), at(318, 88)])]);
    return s + write(c, p.label, { x: 0, y: cy, w: 126, h: 84, lines: 2, size: 54 });
  },
};

export const duck = {
  w: 160, h: 150,
  about: 'a rubber duck: rubber-duck debugging, a silent reviewer, the best listener on the team',
  params: { squeak: 0 },
  knobs: { squeak: '0..1, it gets squeezed and squeaks' },
  draw({ pen, p, colors }) {
    const q = unit(p.squeak);
    let d = scrawl(pen, 'M42 -108L72 -112C80 -106 78 -100 70 -98C78 -94 74 -86 64 -86L40 -88Z', { fill: colors.flow });
    d += scrawl(pen, 'M-74 -86C-60 -66 -34 -64 -8 -72C-20 -88 -18 -112 -6 -126C10 -146 40 -142 48 -118C54 -100 46 -86 38 -78C64 -66 74 -36 50 -8C30 2 -36 2 -50 -8C-76 -26 -82 -58 -74 -86Z', { fill: true, k: 1 });
    d += scrawl(pen, 'M-40 -48C-20 -58 6 -54 18 -40C6 -20 -28 -18 -44 -30C-34 -32 -36 -42 -40 -48Z', { fill: true, width: THIN, k: 2 });
    d += pen.dot(24, -114, 6) + pen.dot(26, -116, 2, pen.paper);
    const s = pen.group(d, { sx: 1 + 0.1 * q, sy: 1 - 0.2 * q });
    return s + when(q > 0.05, pen.group(rays(pen, 60, -90, 34, 34 + 24 * q, -50, 10, 4, { stroke: colors.warn, width: 5 }), { opacity: clamp(q * 3) }));
  },
};

export const grave = {
  w: 200, h: 230,
  about: 'a tombstone: deprecated, end of life, a killed process, a feature nobody used',
  params: { label: '' },
  knobs: { label: 'who lies here, up to 3 lines' },
  draw(c) {
    const { pen, p } = c;
    const named = String(p.label ?? '').trim();
    let s = pen.shape([[-76, -4], [-76, -152], ...bend(0, -152, 76, 74, 180, 360, 12).slice(1, -1), [76, -152], [76, -4]]);
    s += pen.poly([[-62, -16], [-62, -150], ...bend(0, -150, 62, 61, 180, 360, 10).slice(1, -1), [62, -150], [62, -16]], { width: THIN });
    s += named ? c.text.draw('R.I.P.', { x: 0, y: -176, size: 34 }) + pen.line(-24, -154, 24, -154, { width: THIN }) + write(c, named, { x: 0, y: -92, w: 104, h: 104, lines: 3, size: 46 })
      : c.text.draw('R.I.P.', { x: 0, y: -126, size: 60 });
    s += pen.curve([[-98, -1], [-60, -9], [0, -6], [58, -10], [98, -1]]);
    return s + strokes(pen, [[[-88, -4], [-92, -20]], [[-82, -5], [-80, -24]], [[-75, -7], [-70, -18]], [[78, -7], [74, -22]], [[84, -6], [86, -26]], [[90, -4], [97, -16]]], { width: 4 });
  },
};

export const balloon = {
  w: 150, h: 350,
  about: 'a balloon on a string: scope creep, hype, memory growth, a promise full of air',
  params: { label: '', air: 1 },
  knobs: { label: 'on the balloon', air: '0..1, from limp to fully blown up' },
  draw(c) {
    const { pen, p, t } = c;
    const k = lerp(0.3, 1, unit(p.air, 1)), sway = wave(t, 0.3) * 8, top = -188 - wave(t, 0.45) * 3;
    let s = pen.curve([0, 1, 2, 3, 4, 5].map((i) => [sway * (i / 5) ** 2 + Math.sin(i * 1.9 + t * 1.5) * 5 * Math.sin((i / 5) * Math.PI), (top * i) / 5]), { width: THIN });
    const body = [[0, 0], [-26, -22], [-58, -62], [-66, -104], [-46, -142], [0, -158], [46, -142], [66, -104], [58, -62], [26, -22]].map(([x, y]) => [x * k, y * k - 6]);
    const b = pen.shape([[0, -8], [-8, 6], [8, 6]], { width: 4 }) + pen.curve(body, { closed: true }) + pen.curve([[-48 * k, -112 * k], [-39 * k, -130 * k], [-24 * k, -141 * k]], { width: THIN })
      + write(c, p.label, { x: 2 * k, y: -80 * k, w: 94 * k, h: 60 * k, lines: 2, size: Math.round(23 * k) * 2 });
    return s + pen.group(b, { x: sway, y: top, rot: sway * 0.6 });
  },
};

export const crown = {
  w: 160, h: 110,
  about: 'a crown: the source of truth, the leader node, root, the admin, the winner of a benchmark',
  params: { label: '' },
  knobs: { label: 'on the band' },
  draw(c) {
    const { pen, p, colors } = c;
    const named = String(p.label ?? '').trim();
    let s = pen.shape([[-60, -36], [-72, -84], [-36, -56], [0, -98], [36, -56], [72, -84], [60, -36]]);
    s += pen.ellipse(-72, -90, 8, 8, { fill: colors.flow, width: 4 }) + pen.ellipse(0, -103, 9, 9, { fill: colors.flow, width: 4 }) + pen.ellipse(72, -90, 8, 8, { fill: colors.flow, width: 4 });
    s += pen.shape([[-62, -38], [62, -38], [58, 0], [-58, 0]]);
    const gems = [-32, 0, 32].map((x) => pen.shape([[x, -28], [x + 9, -19], [x, -10], [x - 9, -19]], { width: THIN })).join('');
    return s + when(!named, gems) + write(c, named, { x: 0, y: -19, w: 100, h: 34, size: 34 });
  },
};

export const spotlight = {
  w: 380, h: 640,
  about: 'a stage light with its cone, put it behind the thing it lights: focus, the main point, being watched',
  params: { on: 1 },
  knobs: { on: '0..1, the beam comes on' },
  draw({ pen, p, colors }) {
    const o = unit(p.on, 1);
    const beam = pen.path('M-40 -572L-186 -2C-186 38 186 38 186 -2L40 -572Z', { fill: colors.flow, stroke: 'none', opacity: 0.16 }) + pen.ellipse(0, -2, 186, 29, { fill: colors.flow, stroke: 'none', opacity: 0.22 })
      + pen.line(-42, -566, -186, -4, { width: THIN, dash: '16 12' }) + pen.line(42, -566, 186, -4, { width: THIN, dash: '16 12' });
    let s = pen.group(beam, { opacity: o });
    s += pen.line(0, -640, 0, -624) + pen.poly([[-46, -604], [-46, -624], [46, -624], [46, -604]]);
    s += pen.shape([[-26, -616], [26, -616], [46, -574], [-46, -574]]) + pen.ellipse(0, -573, 46, 9, { fill: o > 0.5 ? colors.flow : true });
    return s + strokes(pen, [[[-14, -608], [-22, -588]], [[0, -608], [0, -588]], [[14, -608], [22, -588]]], { width: 3 });
  },
};

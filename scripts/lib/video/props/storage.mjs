import { clamp, lerp, hash } from '../draw.mjs';
import { THIN, num, unit, when, strokes, bend, block, capsule, write } from './_kit.mjs';

// Where data lives and how it moves: racks, pipes, belts, bins and boxes with lids.

export const server = {
  w: 190, h: 310,
  about: 'a server rack with blinking lamps: the backend, production, a host, "the box in the corner"',
  params: { label: '', lamps: 1, hot: 0 },
  knobs: { label: 'name plate on the top unit', lamps: '0..1, share of the lamps that are alive', hot: '0..1, lamps turn red and heat rises off the top' },
  draw(c) {
    const { pen, p, t, colors } = c;
    const alive = unit(p.lamps, 1), hot = unit(p.hot);
    let s = block(pen, -95, -276, 150, 268, 38, 30);
    s += pen.line(-82, -8, -82, 0) + pen.line(42, -8, 42, 0) + pen.line(82, -36, 82, -28);
    const named = String(p.label ?? '').trim();
    s += pen.rect(-83, -264, 126, 56, { width: THIN }) + write(c, named, { x: -20, y: -236, w: 112, h: 46, size: 42 });
    for (let u = 0; u < 3; u++) s += pen.rect(-83, -198 + u * 62, 126, 50, { width: THIN });
    s += strokes(pen, [0, 1, 2].flatMap((u) => [0, 1, 2].map((k) => [[-16 + k * 18, -184 + u * 62], [-16 + k * 18, -162 + u * 62]])));
    s += strokes(pen, [0, 1, 2, 3].map((k) => [[64, -238 + k * 16], [84, -254 + k * 16]]), { width: 3 });
    for (let i = 0; i < 6; i++) {
      const u = Math.floor(i / 2), x = -66 + (i % 2) * 24, y = -173 + u * 62;
      const lit = (i + 0.5) / 6 < alive && hash(i, Math.floor(t * (3 + hash(i, 2) * 3 + hot * 6)), 9) > 0.28;
      s += pen.ellipse(x, y, 7, 7, { width: 3, fill: lit ? (hash(i, 3) < hot ? colors.warn : colors.flow) : true });
    }
    if (hot > 0.02) for (let i = 0; i < 3; i++) {
      const x = -44 + i * 42, a = t * 4 + i * 2;
      s += pen.curve([0, 1, 2, 3, 4, 5].map((k) => [x + Math.sin(a - k * 1.5) * 6, -316 - k * 10 * hot]), { stroke: colors.warn, opacity: clamp(hot * 2) });
    }
    return s;
  },
};

export const bucket = {
  w: 180, h: 210,
  about: 'a bucket: object storage, a buffer, a token bucket, a place where data collects until it spills',
  params: { label: '', level: 0 },
  knobs: { label: 'painted on the side', level: '0..1, fills up with the flow colour' },
  draw(c) {
    const { pen, p, t, colors } = c;
    const L = unit(p.level), half = (y) => lerp(56, 82, -y / 140);
    let s = pen.curve([[-80, -140], [-66, -188], [0, -207], [66, -188], [80, -140]], { width: 4.5 });
    s += pen.shape([[-82, -140], [82, -140], [56, -4], [30, 0], [-30, 0], [-56, -4]], { width: 0 });
    if (L > 0) {
      const y = -4 - 128 * L, w = half(y) - 3, slosh = 3.5 * Math.min(1, L * 6) * (1 - L);
      const top = [-1, -0.5, 0, 0.5, 1].map((k) => [k * w, y + Math.sin(t * 3 + k * 4) * slosh]);
      s += pen.path(`M${top.map((q) => q.map((v) => v.toFixed(1)).join(' ')).join('L')}L53 -5L30 -2L-30 -2L-53 -5Z`, { fill: colors.flow, stroke: 'none' });
    }
    s += pen.poly([[-82, -140], [-56, -4], [-30, 0], [30, 0], [56, -4], [82, -140]]);
    s += pen.ellipse(0, -140, 82, 17, { fill: L > 0.9 ? colors.flow : true });
    s += pen.arc(0, -124, 78, 15, 14, 166, { width: THIN }) + pen.dot(-80, -138, 5) + pen.dot(80, -138, 5);
    return s + write(c, p.label, { x: 0, y: -58, w: 104, h: 74, lines: 2, size: 46, halo: L > 0.1 ? 6 : 0 });
  },
};

export const pipe = {
  w: 440, h: 120,
  about: 'a wide horizontal pipe: a pipeline, a stream, a connection, bandwidth, CI/CD',
  params: { label: '', run: 0 },
  knobs: { label: 'stencilled on the pipe', run: '0..1, stuff rushes in on the left and shoots out on the right' },
  draw(c) {
    const { pen, p, t, colors } = c;
    const run = unit(p.run);
    let s = pen.shape([[-184, -108], [184, -108], [184, -12], [-184, -12]], { width: 0 });
    s += pen.line(-186, -108, 186, -108) + pen.line(-186, -12, 186, -12);
    s += pen.curve([[-92, -107], [-80, -82], [-76, -60], [-80, -38], [-92, -13]], { width: THIN });
    s += pen.curve([[106, -107], [118, -82], [122, -60], [118, -38], [106, -13]], { width: THIN });
    // a flange at each end; on the right we look into the mouth
    s += pen.curve([[-204, -120], [-178, -120], [-166, -92], [-162, -60], [-166, -28], [-178, 0], [-204, 0], [-216, -28], [-219, -60], [-216, -92]], { closed: true });
    s += pen.curve([[-178, -119], [-190, -92], [-194, -60], [-190, -28], [-178, -1]], { width: THIN });
    s += pen.curve([[182, -120], [202, -120], [214, -92], [219, -60], [214, -28], [202, 0], [182, 0], [172, -28], [169, -60], [172, -92]], { closed: true });
    s += pen.ellipse(200, -60, 18, 58) + pen.ellipse(200, -60, 12, 46, { width: THIN });
    s += write(c, p.label, { x: 20, y: -60, w: 172, h: 76, lines: 2, size: 56 });
    if (run > 0.02) {
      const dash = (x, y, i) => { const k = (t * 1.6 + hash(i, 6)) % 1; return [[x + k * 34, y], [x + k * 34 + 22 * run, y]]; };
      s += strokes(pen, [dash(208, -84, 1), dash(214, -60, 2), dash(208, -36, 3), dash(-276, -84, 4), dash(-280, -60, 5), dash(-276, -36, 6)], { stroke: colors.flow, width: 6 });
    }
    return s;
  },
};

export const funnel = {
  w: 210, h: 250,
  about: 'a funnel: a filter, a reducer, a bottleneck, many things in and one thing out',
  params: { label: '', run: 0 },
  knobs: { label: 'on the cone', run: '0..1, bits rain into the top and one drips out at the bottom' },
  draw(c) {
    const { pen, p, t, colors } = c;
    const run = unit(p.run);
    // it hangs in a wire stand, so the spout has room to drip
    let s = pen.poly([[-66, -170], [-84, -2], [-98, -2]], { width: 4.5 }) + pen.poly([[66, -170], [84, -2], [98, -2]], { width: 4.5 }) + pen.shape([[-18, -92], [18, -92], [16, -38], [-10, -26], [-16, -40]]);
    s += pen.shape([[-104, -226], [104, -226], [104, -212], [20, -88], [-20, -88], [-104, -212]]);
    s += pen.ellipse(0, -226, 104, 20) + pen.ellipse(0, -226, 88, 13, { width: THIN });
    s += write(c, p.label, { x: 0, y: -170, w: 122, h: 48, size: 44 });
    if (run > 0.02) {
      for (let i = 0; i < 4; i++) {
        const k = (t * 0.9 + i * 0.27) % 1, x = -60 + i * 38;
        s += pen.group(pen.rect(-8, -8, 16, 16, { width: THIN }), { x: x * (1 - k * 0.3), y: -290 + 62 * k * k, rot: k * 90 + i * 30, opacity: run * Math.min(1, k * 5, (1 - k) * 5) });
      }
      const k = (t * 0.9) % 1;
      s += pen.group(pen.ellipse(2, -20 + 14 * k * k, 6, 7, { width: THIN, fill: colors.flow }), { opacity: run * Math.min(1, (1 - k) * 4) });
    }
    return s;
  },
};

export const conveyor = {
  w: 540, h: 130,
  about: 'a conveyor belt, its top is at y -130 so things can ride on it: a pipeline, a job queue, a stream of events',
  params: { label: '', run: 0 },
  knobs: { label: 'sign under the belt', run: 'above 0 the belt rolls (left to right), it does not change the speed' },
  draw(c) {
    const { pen, p, t } = c;
    const go = unit(p.run) > 0.02 ? t : 0;
    let s = '';
    for (const x of [-196, 196]) s += pen.shape([[x - 9, -72], [x + 9, -72], [x + 13, 0], [x - 13, 0]]);
    s += capsule(pen, -270, -130, 540, 60);
    s += capsule(pen, -257, -117, 514, 34, { width: THIN });
    const spokes = [], cleats = [], gap = 34, roll = (go * 120) % gap;
    for (let i = 0; i < 6; i++) {
      const x = -230 + i * 92, a = (go * 120) / 13;
      s += pen.ellipse(x, -100, 13, 13, { width: THIN });
      spokes.push([[x, -100], [x + Math.cos(a) * 11, -100 + Math.sin(a) * 11]]);
    }
    for (let x = -238 + roll; x < 238; x += gap) cleats.push([[x, -129], [x, -118]]);
    for (let x = 238 - roll; x > -238; x -= gap) cleats.push([[x, -82], [x, -71]]);
    s += strokes(pen, [...spokes, ...cleats], { width: 3 });
    if (String(p.label ?? '').trim()) s += pen.line(-60, -70, -60, -54, { width: THIN }) + pen.line(60, -70, 60, -54, { width: THIN }) + pen.rect(-100, -55, 200, 50, { width: THIN }) + write(c, p.label, { x: 0, y: -30, w: 182, h: 44, size: 42 });
    return s;
  },
};

export const queue = {
  w: 440, h: 150,
  about: 'a rack of slots with tickets waiting in line: a message queue, a buffer, rate limits, pending jobs. Next out is on the right',
  params: { label: '', count: 3, max: 5 },
  knobs: { label: 'on the front of the rack', count: 'how many tickets wait; more than max spills on the floor', max: '1..8 slots' },
  draw(c) {
    const { pen, p, colors } = c;
    const max = Math.round(clamp(num(p.max, 5), 1, 8)), count = clamp(num(p.count, 3), 0, max + 3);
    const gap = 400 / max, w = Math.min(64, gap - 14);
    const rack = pen.rect(-216, -62, 432, 58) + pen.line(-196, -4, -196, 0) + pen.line(196, -4, 196, 0) + write(c, p.label, { x: 0, y: -33, w: 380, h: 50, size: 46 });
    const empty = [];
    let s = '', over = '';
    for (let i = 0; i < max; i++) {
      const x = 200 - gap * (i + 0.5), k = clamp(count - i);
      if (k < 1) empty.push([[x - w / 2, -64], [x - w / 2, -136], [x + w / 2, -136], [x + w / 2, -64]]);
    }
    s += strokes(pen, empty, { dash: '3 9', width: 3 });
    for (let i = 0; i < Math.ceil(count); i++) {
      const k = clamp(count - i), last = 1 - k;
      if (i < max) {
        const x = 200 - gap * (i + 0.5), y = -last * 44, tilt = (hash(i, 12) - 0.5) * 7;
        s += pen.group(pen.shape([[-w / 2 + 1, 74], [-w / 2 + 1, 0], [w / 2 - 1, 0], [w / 2 - 1, 74]]) + strokes(pen, [[[-w * 0.28, 18], [w * 0.28, 18]], [[-w * 0.28, 34], [w * 0.12, 34]]], { width: 3 }), { x, y: -138 + y, rot: tilt * k, opacity: Math.min(1, k * 2) });
      } else {
        const j = i - max;
        over += pen.group(pen.rect(-30, -38, 60, 38, { width: 4 }) + strokes(pen, [[[-16, -24], [16, -24]], [[-16, -13], [4, -13]]], { width: 3, stroke: colors.warn }), { x: -214 - j * 13 + (j % 2) * 34, y: -j * 18 - last * 60 + 4, rot: [-12, 19, -34][j], opacity: Math.min(1, k * 2) });
      }
    }
    // the rack hides the lower half of every ticket
    return s + rack + over;
  },
};

export const shelf = {
  w: 260, h: 330,
  about: 'shelves that fill up: a package registry, a library, inventory, dependencies you forgot about',
  params: { label: '', full: 0.7 },
  knobs: { label: 'sign on top', full: '0..1, things appear on the shelves one after another' },
  draw(c) {
    const { pen, p } = c;
    const full = unit(p.full, 0.7) * 10;
    let s = pen.rect(-126, -330, 252, 330) + pen.rect(-112, -276, 224, 264, { width: THIN });
    s += write(c, p.label, { x: 0, y: -302, w: 214, h: 44, size: 42 });
    const floors = [-188, -100, -12];
    s += pen.line(-112, -188, 112, -188) + pen.line(-112, -100, 112, -100);
    // each thing is one outline plus one line of detail
    const books = (w, h) => pen.shape([[-w / 2, -h], [-w / 6, -h], [-w / 6, -h + 9], [w / 6, -h + 9], [w / 6, -h - 5], [w / 2, -h - 5], [w / 2, 0], [-w / 2, 0]], { width: 4 }) + strokes(pen, [[[-w / 6, -h + 9], [-w / 6, 0]], [[w / 6, -h + 9], [w / 6, 0]], [[-w / 2 + 3, -h + 14], [-w / 6 - 3, -h + 14]], [[w / 6 + 3, -h + 12], [w / 2 - 3, -h + 12]]], { width: 2.5 });
    const crate = (w, h) => pen.rect(-w / 2, -h, w, h, { width: 4 }) + strokes(pen, [[[-w / 2, -h + 14], [w / 2, -h + 14]], [[0, -h], [0, -h + 14]]], { width: 2.5 });
    const jar = (w, h) => pen.shape([[-w / 2, -h + 14], [w / 2, -h + 14], [w / 2, 0], [-w / 2, 0]], { width: 4 }) + pen.rect(-w / 2 + 5, -h, w - 10, 13, { width: 4 });
    const items = [[2, -72, crate, 66, 48], [2, 0, books, 58, 62], [1, -72, books, 62, 60], [2, 70, jar, 48, 58], [1, 58, crate, 88, 50], [1, -14, jar, 36, 46], [0, -76, jar, 46, 58], [0, 74, books, 56, 60], [0, -4, crate, 74, 40], [0, -8, crate, 46, 24]];
    for (let i = 0; i < Math.ceil(full); i++) {
      const [f, x, make, w, h] = items[i], k = clamp(full - i);
      s += pen.group(make(w, h), { x, y: floors[f] - (i === 9 ? 41 : 0) - (1 - k) * 16, opacity: k });
    }
    return s;
  },
};

export const drawer = {
  w: 220, h: 320,
  about: 'a filing cabinet: an archive, a file system, records, the place where decisions go to be forgotten',
  params: { label: '', open: 0 },
  knobs: { label: 'on the top drawer', open: '0..1, the top drawer slides out full of files' },
  draw(c) {
    const { pen, p } = c;
    const o = unit(p.open), dx = -40 * o, dy = 34 * o;
    let s = block(pen, -70, -290, 140, 284, 38, 30);
    s += pen.line(-60, -6, -60, 0) + pen.line(60, -6, 60, 0) + pen.line(100, -36, 100, -28);
    for (const y of [-190, -98]) s += pen.rect(-58, y, 116, 82, { width: THIN }) + pen.line(-16, y + 40, 16, y + 40);
    // the slot, the two rails, the folders, and last the face that slides towards us
    const slot = pen.rect(-58, -282, 116, 82, { width: THIN, fill: pen.ink });
    const rails = pen.shape([[-58, -282], [58, -282], [58 + dx, -282 + dy], [-58 + dx, -282 + dy]], { width: 4 }) + pen.shape([[58, -282], [58, -200], [58 + dx, -200 + dy], [58 + dx, -282 + dy]], { width: 4 });
    const files = [0.15, 0.4, 0.65].map((k, i) => pen.shape([[-48 + dx * k, -278 + dy * k], [-46 + dx * k, -300 + dy * k], [-20 + i * 16 + dx * k, -300 + dy * k], [-14 + i * 16 + dx * k, -291 + dy * k], [48 + dx * k, -291 + dy * k], [48 + dx * k, -276 + dy * k]], { width: 3 })).join('');
    s += when(o > 0.03, slot + rails) + when(o > 0.25, files);
    s += pen.rect(-58 + dx, -282 + dy, 116, 82, { width: lerp(THIN, 5, o) });
    s += pen.line(-16 + dx, -216 + dy, 16 + dx, -216 + dy);
    return s + write(c, p.label, { x: dx, y: -249 + dy, w: 98, h: 44, size: 40 });
  },
};

export const safe = {
  w: 260, h: 250,
  about: 'a steel safe: secrets, credentials, a vault, encrypted storage. Open, it holds only a cobweb',
  params: { label: '', open: 0 },
  knobs: { label: 'plate on the door', open: '0..1, the door swings open' },
  draw(c) {
    const { pen, p } = c;
    const o = unit(p.open), a = o * 1.95, cos = Math.cos(a), out = Math.sin(a) * 22;
    let s = block(pen, -120, -216, 200, 200, 40, 32);
    s += pen.rect(-108, -16, 34, 16) + pen.rect(34, -16, 34, 16);
    const X = -100, W = 160, T = -198, B = -34, x = X + W * cos;
    const hole = pen.rect(X, T, W, B - T, { width: THIN, fill: pen.ink });
    const web = strokes(pen, [[[60, -198], [6, -146]], [[24, -198], [28, -178], [44, -164], [60, -160]], [[2, -198], [10, -162], [28, -144], [60, -132]], [[60, -198], [34, -138]], [[60, -198], [2, -172]]], { stroke: pen.paper, width: 2.5 });
    s += when(o > 0.02, hole + web);
    s += pen.shape([[X, T], [x, T - out], [x, B + out], [X, B]]);
    s += strokes(pen, [[[X - 2, T + 20], [X - 2, T + 46]], [[X - 2, B - 46], [X - 2, B - 20]]], { width: 9 });
    if (cos > 0.12) {
      const cx = X + W * cos * 0.5, named = String(p.label ?? '').trim(), cy = named ? -86 : -116;
      const wheel = pen.ellipse(0, 0, 30, 30) + strokes(pen, [0, 60, 120].map((d) => { const r = (d + o * 200) * Math.PI / 180; return [[-Math.cos(r) * 40, -Math.sin(r) * 40], [Math.cos(r) * 40, Math.sin(r) * 40]]; }), { width: 4.5 }) + pen.ellipse(0, 0, 11, 11, { width: THIN });
      s += pen.group(wheel, { x: cx, y: cy, sx: cos, sy: 1 });
      if (named) s += pen.group(write(c, named, { x: 0, y: 0, w: 136, h: 46, size: 44 }), { x: cx, y: -160, sx: cos, sy: 1 });
    }
    return s;
  },
};

export const trash = {
  w: 170, h: 230,
  about: 'a bin with a lid: deleting, garbage collection, deprecated code, /dev/null, good intentions',
  params: { label: '', open: 0 },
  knobs: { label: 'on the front', open: '0..1, the lid tips back' },
  draw(c) {
    const { pen, p } = c;
    const o = unit(p.open), named = String(p.label ?? '').trim();
    let s = pen.shape([[-66, -162], [66, -162], [54, 0], [-54, 0]]);
    s += strokes(pen, [[[-46, -146], [-40, -14]], [[46, -146], [40, -14]]], { width: THIN });
    const ribs = strokes(pen, [[[-16, -146], [-14, -14]], [[16, -146], [14, -14]]], { width: THIN });
    s += when(!named, ribs) + when(named, pen.rect(-58, -112, 116, 62, { width: THIN })) + write(c, named, { x: 0, y: -81, w: 102, h: 54, lines: 2, size: 42 });
    s += when(o > 0.05, pen.ellipse(0, -164, 66, 9, { width: 4, fill: pen.ink }));
    const lid = pen.shape([[-18, -188], [-14, -202], [14, -202], [18, -188]], { width: 4 }) + pen.shape([[-60, -188], [60, -188], [74, -166], [-74, -166]]);
    // tips up around the right-hand rim
    return s + pen.group(pen.group(lid, { x: -74, y: 166 }), { x: 74, y: -166, rot: 32 * o });
  },
};

export const mailbox = {
  w: 200, h: 270,
  about: 'a mailbox on a post: an inbox, a webhook endpoint, a subscription, "you have events"',
  params: { label: '', flag: 0 },
  knobs: { label: 'name on the side', flag: '0..1, the red flag goes up: something arrived' },
  draw(c) {
    const { pen, p, colors } = c;
    const f = unit(p.flag);
    let s = pen.shape([[-12, -130], [12, -130], [14, 0], [-14, 0]]);
    s += pen.shape([[-60, -130], [-58, -238], ...bend(58, -196, 40, 42, -90, 0), [98, -130]]);
    // the door end: a tombstone shape on the left
    s += pen.shape([[-96, -130], ...bend(-59, -196, 37, 42, 180, 360, 8), [-22, -130]]);
    s += pen.ellipse(-58, -206, 7, 6, { width: THIN }) + pen.line(-94, -150, -24, -150, { width: THIN });
    s += write(c, p.label, { x: 38, y: -166, w: 92, h: 56, lines: 2, size: 38 });
    const arm = pen.rect(-4, -58, 8, 58, { fill: colors.warn, width: THIN }) + pen.rect(-4, -62, 34, 24, { fill: colors.warn, width: THIN });
    return s + pen.group(arm, { x: 58, y: -206, rot: -90 + 90 * f }) + pen.dot(58, -206, 5);
  },
};

export const cloud = {
  w: 300, h: 180,
  about: 'a cloud: someone else\'s computer, a provider, the internet, a managed service',
  params: { label: '' },
  knobs: { label: 'name inside' },
  draw(c) {
    const { pen, p } = c;
    const s = pen.path('M-98 -6C-142 -4 -162 -44 -138 -72C-150 -112 -106 -134 -78 -118C-66 -170 0 -194 34 -148C66 -172 116 -152 112 -106C156 -100 164 -30 112 -10C100 -2 88 -6 80 -6Z', { fill: true, width: 0 });
    return s + pen.curve([[-98, -5], [-138, -24], [-144, -58], [-134, -76]]) + pen.curve([[-134, -72], [-140, -106], [-108, -128], [-74, -114]])
      + pen.curve([[-78, -112], [-62, -158], [-14, -178], [24, -160], [38, -138]]) + pen.curve([[32, -148], [68, -164], [106, -146], [110, -106]])
      + pen.curve([[104, -110], [144, -90], [146, -40], [112, -8], [60, -5], [-20, -7], [-98, -5]])
      + write(c, p.label, { x: 0, y: -66, w: 206, h: 84, lines: 2, size: 58 });
  },
};

export const cache = {
  w: 170, h: 250,
  about: 'a bedside table with a cookie jar on it: a cache. Keep it close, reach without getting up, hope it is still fresh',
  params: { label: 'cache', level: 1, note: '' },
  knobs: { label: 'on the drawer', note: 'a slip of paper in the jar instead of cookies: the cached value itself ("$900"). Under 6 characters', level: '0..1, how many cookies are left in the jar' },
  draw(c) {
    const { pen, p } = c;
    const full = unit(p.level, 1) * 7;
    let s = pen.shape([[-66, -98], [-54, -98], [-58, 0], [-68, 0]]) + pen.shape([[54, -98], [66, -98], [68, 0], [58, 0]]);
    s += pen.rect(-70, -100, 140, 66) + pen.rect(-60, -92, 120, 50, { width: THIN });
    const named = String(p.label ?? '').trim();
    s += write(c, named, { x: 0, y: -67, w: 108, h: 42, size: 42 }) + when(!named, pen.ellipse(0, -67, 6, 6, { width: THIN }));
    s += pen.rect(-82, -114, 164, 14);
    // jar: glass behind, cookies, then the outline and the lid
    s += pen.curve([[-34, -210], [-50, -190], [-54, -150], [-48, -118], [-30, -114], [30, -114], [48, -118], [54, -150], [50, -190], [34, -210]], { closed: true });
    const lid = pen.shape([[-38, -224], [38, -224], [40, -208], [-40, -208]]) + pen.ellipse(0, -234, 10, 9);
    if (String(p.note ?? '').trim()) return s + pen.group(pen.rect(-36, -30, 72, 60, { width: THIN }) + write(c, p.note, { x: 0, y: 0, w: 64, h: 50, size: 40 }), { x: 0, y: -156, rot: -5 }) + lid;
    const spots = [[-32, -130], [-4, -129], [26, -131], [-20, -151], [12, -152], [36, -156], [-6, -172]];
    for (let i = 0; i < Math.ceil(full); i++) {
      const k = clamp(full - i), [x, y] = spots[i];
      s += pen.group(pen.ellipse(0, 0, 14, 13, { width: 3 }) + pen.path('M-4 -3h.1M5 1h.1M-2 6h.1'), { x, y: y - (1 - k) * 18, rot: i * 47, opacity: k });
    }
    return s + lid;
  },
};

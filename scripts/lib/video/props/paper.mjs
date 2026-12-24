import { clamp, lerp, hash } from '../draw.mjs';
import { THIN, num, unit, list, when, wave, step, squiggle, strokes, round, write } from './_kit.mjs';

// Paper and desk things: documents, screens and the furniture they pile up on.

export const paper = {
  w: 200, h: 260,
  about: 'one page of writing nobody will read: a doc, a spec, a log, a config file',
  params: { label: '', lines: 6 },
  knobs: { label: 'title at the top of the page', lines: '0..7 lines of scribble, tween it and the page gets written' },
  draw(c) {
    const { pen, p } = c;
    const n = clamp(num(p.lines, 6), 0, 7), titled = String(p.label ?? '').trim();
    let s = pen.shape([[-100, -260], [56, -260], [100, -216], [100, 0], [-100, 0]]);
    s += pen.poly([[56, -260], [58, -217], [100, -216]], { width: THIN });
    s += write(c, titled, { x: -14, y: -222, w: 128, h: 50, size: 44 });
    const top = titled ? -176 : -206, gap = titled ? 23 : 27;
    for (let i = 0; i < n; i++) {
      const full = i % 3 === 2 ? 96 : 146 - 16 * hash(i, 4);
      const k = clamp(n - i);
      if (full * k > 8) s += squiggle(pen, -74, top + i * gap, -74 + full * k, { k: i });
    }
    return s;
  },
};

export const stack = {
  w: 260, h: 430,
  about: 'a leaning tower of paper: the backlog, tech debt, the 40-page doc, too many PRs',
  params: { height: 0.6 },
  knobs: { height: '0..1, grows from 3 sheets to about 40' },
  draw({ pen, p, t }) {
    const H = unit(p.height, 0.6), n = 3 + 37 * H, whole = Math.ceil(n);
    const sway = wave(t, 0.35) * 7 * H * H;
    let s = '', y = 0, x = 0;
    for (let i = 0; i < whole; i++) {
      const f = i / 40, last = i === whole - 1;
      const proud = i % 6 === 4 && !last;                       // some sheets stick out and show their text
      const j = (hash(i, 7) - 0.5) * 11 - (proud ? 13 : 0), tilt = (hash(i, 8) - 0.5) * 7;
      x = -8 + f * 30 + (sway + 14) * f * f + Math.sin(f * 5) * 9;
      if (i) y -= i % 6 === 5 ? 24 : 6.8;                       // room to see the text of the proud one below
      const settle = last && i > 2 ? (1 - (n - Math.floor(n) || 1)) * -26 : 0;
      const at = (px, py) => [x + j + px, y + settle + py];
      const pts = [at(-106, -2), at(52, tilt * 0.4), at(98 + tilt, -56), at(-54 + tilt, -60)];
      s += pen.shape(pts, { width: last ? 4.5 : THIN });
      if (proud) s += strokes(pen, [[at(-80, -9), at(-20, -7), at(36, -8)], [at(-70, -17), at(-24, -18), at(20, -16)]], { width: 2.5 });
      if (last) for (let k = 0; k < 4; k++) s += squiggle(pen, x + j - 72 + k * 13, y + settle - 14 - k * 11, x + j + 44 + k * 9 - (k % 2) * 22, { k, amp: 1.6, width: 3 });
    }
    return s;
  },
};

export const envelope = {
  w: 230, h: 250,
  about: 'a letter: an email, a message, a request, an event on its way',
  params: { label: '', open: 0 },
  knobs: { label: 'address on the front', open: '0..1, the flap lifts and the letter peeks out' },
  draw(c) {
    const { pen, p, colors } = c;
    const o = unit(p.open), tip = lerp(-84, -242, o), up = tip < -156;
    const flap = pen.shape([[-115, -156], [115, -156], [0, tip]]);
    const letter = pen.rect(-88, lerp(-140, -206, clamp(o * 2 - 1)), 176, 150);
    const wax = pen.ellipse(0, tip + (up ? 14 : -10), 13, 12, { fill: colors.warn, width: THIN });
    let s = when(up, flap + wax) + when(o > 0.5, letter);
    s += pen.rect(-115, -156, 230, 156);
    s += when(up, pen.poly([[-115, -156], [0, -84], [115, -156]], { width: THIN })) + when(!up, flap + wax);
    return s + write(c, p.label, { x: 0, y: -36, w: 196, h: 56, size: 46 });
  },
};

export const clipboard = {
  w: 200, h: 290,
  about: 'a checklist on a board: requirements, a review, a health check, acceptance criteria',
  params: { label: '', done: 2 },
  knobs: { label: 'title of the list', done: '0..4 boxes ticked off, one after another' },
  draw(c) {
    const { pen, p, colors } = c;
    const done = clamp(num(p.done, 2), 0, 4);
    let s = round(pen, -100, -272, 200, 272, 14) + pen.rect(-82, -244, 164, 228, { width: THIN });
    s += pen.shape([[-44, -250], [-38, -272], [-16, -274], [-14, -288], [14, -288], [16, -274], [38, -272], [44, -250]]);
    s += write(c, p.label, { x: 0, y: -216, w: 134, h: 44, size: 40 });
    for (let i = 0; i < 4; i++) {
      const y = -178 + i * 43;
      s += pen.rect(-66, y, 24, 24, { width: THIN }) + squiggle(pen, -26, y + 13, 58 - (i % 2) * 22, { k: i });
    }
    let ticks = [];
    for (let i = 0; i < 4; i++) {
      const k = clamp(done - i), y = -178 + i * 43, a = [-62, y + 9], b = [-54, y + 20], e = [-34, y - 8];
      if (k > 0.05) ticks.push(k < 0.4 ? [a, [lerp(a[0], b[0], k / 0.4), lerp(a[1], b[1], k / 0.4)]] : [a, b, [lerp(b[0], e[0], (k - 0.4) / 0.6), lerp(b[1], e[1], (k - 0.4) / 0.6)]]);
    }
    return s + strokes(pen, ticks, { width: 6, stroke: colors.flow });
  },
};

export const book = {
  w: 200, h: 260,
  about: 'a thick book: the manual, the documentation, the rules, institutional knowledge',
  params: { label: '' },
  knobs: { label: 'title on the cover' },
  draw(c) {
    const { pen, p } = c;
    // back cover, page block, front cover: three slabs, each a step up and to the right
    let s = pen.rect(-54, -260, 154, 226);
    s += pen.shape([[-88, -228], [-54, -252], [92, -252], [92, -32], [58, -8], [58, -228]], { width: THIN });
    s += strokes(pen, [[[-74, -232], [-46, -245], [84, -246], [84, -30]], [[-60, -230], [-40, -238], [74, -238], [74, -22]]], { width: 2.5 });
    s += pen.rect(-100, -228, 160, 228);
    s += pen.line(-78, -228, -78, 0, { width: THIN }) + pen.rect(-62, -196, 106, 104, { width: THIN });
    s += pen.line(-46, -40, 28, -40, { width: THIN });
    return s + write(c, p.label, { x: -9, y: -144, w: 92, h: 92, lines: 3, size: 42 });
  },
};

export const sticky = {
  w: 140, h: 140,
  about: 'a sticky note: a TODO, a reminder, a temporary fix that will outlive us all',
  params: { label: '' },
  knobs: { label: 'the note itself, up to 3 lines' },
  draw(c) {
    const { pen, p, colors } = c;
    let s = pen.shape([[-66, -128], [58, -134], [68, -26], [34, -2], [-60, -4]]);
    s += pen.poly([[34, -2], [32, -30], [68, -26]], { width: THIN });
    s += pen.ellipse(-4, -128, 9, 9, { fill: colors.warn, width: THIN });
    return s + write(c, p.label, { x: -4, y: -70, w: 106, h: 84, lines: 3, size: 40, rot: -3 });
  },
};

export const folder = {
  w: 240, h: 190,
  about: 'a folder with paper sticking out: a directory, a repo, a module, a project',
  params: { label: '' },
  knobs: { label: 'name on the front' },
  draw(c) {
    const { pen, p } = c;
    let s = pen.shape([[-112, -168], [-98, -186], [-28, -186], [-12, -166], [112, -166], [112, -4], [-112, -4]]);
    s += pen.shape([[-78, -172], [70, -182], [78, -60], [-70, -50]], { width: THIN });
    s += strokes(pen, [[[-60, -158], [-10, -162], [52, -165]]], { width: 3 });
    s += pen.shape([[-120, -142], [120, -142], [110, 0], [-110, 0]]);
    return s + write(c, p.label, { x: 0, y: -70, w: 196, h: 104, lines: 2, size: 54 });
  },
};

export const desk = {
  w: 480, h: 200,
  about: 'a wide table, its top is at y -200 so things can stand on it: a workspace, a platform, localhost',
  params: { label: '' },
  knobs: { label: 'name plate on the drawer' },
  draw(c) {
    const { pen, p } = c;
    let s = pen.shape([[-206, -176], [-188, -176], [-198, 0], [-210, 0]]) + pen.shape([[-150, -176], [-136, -176], [-140, -14], [-150, -14]], { width: THIN });
    s += pen.rect(56, -176, 152, 164) + pen.rect(70, -162, 124, 62, { width: THIN }) + pen.rect(70, -90, 124, 62, { width: THIN });
    s += pen.line(66, -12, 66, 0) + pen.line(198, -12, 198, 0);
    s += pen.line(118, -60, 146, -60) + when(!String(p.label ?? '').trim(), pen.line(118, -132, 146, -132));
    s += pen.rect(-240, -200, 480, 24);
    return s + write(c, p.label, { x: 132, y: -131, w: 108, h: 48, size: 40 });
  },
};

export const laptop = {
  w: 270, h: 190,
  about: 'an open laptop: a developer, a client, a browser, "works on my machine"',
  params: { label: '', on: 1 },
  knobs: { label: 'what the screen says', on: '0..1, the screen lights up' },
  draw(c) {
    const { pen, p, t } = c;
    const on = unit(p.on, 1), says = String(p.label ?? '').trim();
    let s = round(pen, -108, -190, 216, 158, 12) + pen.rect(-94, -177, 188, 130, { width: THIN });
    s += pen.shape([[-108, -32], [108, -32], [135, -8], [135, 0], [-135, 0], [-135, -8]]);
    s += strokes(pen, [[[-135, -8], [135, -8]], [[-90, -23], [90, -23]], [[-24, -14], [24, -14]]]);
    // off: glare on a dead screen. on: words, or code if nobody said what it shows
    s += strokes(pen, [[[-74, -96], [-26, -160]], [[-54, -92], [-22, -134]]], { opacity: 1 - on * 2 });
    if (on > 0.5) {
      const cursor = Math.floor(t * 2) % 2 ? '' : pen.line(-76, -62, -58, -62);
      s += pen.group(says ? write(c, says, { x: 0, y: -116, w: 164, h: 86, lines: 2, size: 50 })
        : [0, 1, 2].map((i) => squiggle(pen, -76 + (i % 2) * 22, -154 + i * 26, 20 + i * 22, { k: i })).join(''), { opacity: on * 2 - 1 });
      s += pen.group(cursor, { opacity: on * 2 - 1 });
    }
    return s;
  },
};

export const monitor = {
  w: 300, h: 280,
  about: 'a screen on a stand with a few short lines on it: a dashboard, a terminal, an error message, logs',
  params: { label: '', lines: [] },
  knobs: { label: 'one big message, used when lines is empty', lines: 'up to 3 short lines of text' },
  draw(c) {
    const { pen, p } = c;
    const rows = list(p.lines).slice(0, 3);
    let s = pen.shape([[-22, -76], [22, -76], [28, -14], [-28, -14]]) + pen.shape([[-74, 0], [-64, -14], [64, -14], [74, 0]]);
    s += round(pen, -150, -280, 300, 206, 14) + pen.rect(-134, -264, 268, 164, { width: THIN }) + pen.ellipse(0, -87, 4, 4, { width: 3 });
    if (rows.length) rows.forEach((r, i) => { s += write(c, r, { x: 0, y: -182 + (i - (rows.length - 1) / 2) * 50, w: 236, h: 48, size: 46 }); });
    else s += write(c, p.label, { x: 0, y: -182, w: 240, h: 140, lines: 3, size: 64 });
    return s;
  },
};

export const card = {
  w: 400, h: 270,
  about: 'a code card, best for a diff: lines starting with + are the new code, - the old code struck out',
  params: { label: '', lines: ['- the old way', '+ the new way'], shown: 1 },
  knobs: { label: 'file name on the tab', lines: 'array of up to 7 short lines, "+ ..." added, "- ..." removed, anything else is context', shown: '0..1, lines appear one after another' },
  draw(c) {
    const { pen, text, p, colors } = c;
    const rows = list(p.lines).slice(0, 7), shown = unit(p.shown, 1), n = rows.length || 1;
    const named = String(p.label ?? '').trim(), tab = named ? clamp(text.measure(named, { size: 34 }).width + 44, 90, 280) : 90;
    let s = pen.shape([[-196, -226], [-188, -270], [-200 + tab, -270], [-192 + tab, -226]]);
    s += pen.rect(-200, -228, 400, 228);
    s += write(c, named, { x: -194 + tab / 2, y: -248, w: tab - 32, h: 38, size: 34 });
    // one size for the whole card, so it reads as code and not as a ransom note
    const gap = Math.min(62, 204 / n), room = 336;
    let size = Math.min(56, gap * 0.92);
    for (const r of rows) size = Math.min(size, text.measure(r.replace(/^[+-]\s*/, ''), { size: 56, maxWidth: room }).size);
    const top = -114 - ((n - 1) * gap) / 2;
    rows.forEach((r, i) => {
      const k = step(shown, i, n);
      if (k <= 0) return;
      const sign = /^[+-]/.exec(r)?.[0] ?? '', body = sign ? r.slice(1).trim() : r.trimEnd(), indent = sign ? 0 : /^\s*/.exec(r)[0].length * size * 0.22;
      const fill = sign === '+' ? colors.note : sign === '-' ? colors.warn : colors.ink, y = top + i * gap, x = -154 + indent;
      let row = when(sign, text.draw(sign, { x: -174, y, size: size * 1.1, fill }));
      row += text.draw(body.trim(), { x, y, size, fill, align: 'left', maxWidth: room - indent });
      if (sign === '-') row += pen.line(x - 4, y + 2, x - 4 + (text.width(body, size) + 8) * k, y - 1, { stroke: fill, width: THIN });
      s += pen.group(row, { x: (1 - k) * -14, opacity: k });
    });
    return s;
  },
};

export const mug = {
  w: 96, h: 120,
  about: 'a steaming mug of coffee: a build that takes forever, a break, fuel, waiting on CI',
  params: { label: '' },
  knobs: { label: 'tiny word on the mug' },
  draw(c) {
    const { pen, p, t } = c;
    let s = pen.curve([[26, -56], [46, -52], [46, -24], [24, -16]]) + pen.curve([[27, -44], [35, -41], [34, -29], [26, -26]], { width: THIN });
    s += pen.shape([[-42, -68], [28, -68], [25, 0], [-38, 0]]) + pen.ellipse(-7, -68, 35, 7, { width: THIN });
    for (let i = 0; i < 2; i++) {
      const x = -20 + i * 26, a = t * 2.2 + i * 1.7;
      s += pen.curve([[x, -80], [x + Math.sin(a) * 5, -91], [x + Math.sin(a + 1.6) * 6, -103], [x + Math.sin(a + 3) * 5, -116]], { width: THIN, wobble: 0.4 });
    }
    return s + write(c, p.label, { x: -7, y: -30, w: 56, h: 40, size: 30 });
  },
};

export const phone = {
  w: 120, h: 200,
  about: 'a smartphone: the mobile client, a notification, the on-call pager going off',
  params: { label: '', ringing: 0 },
  knobs: { label: 'what the screen says', ringing: '0..1, it buzzes and hops' },
  draw(c) {
    const { pen, p, t, colors } = c;
    const r = unit(p.ringing), buzz = wave(t, 9) * 3 * r * (wave(t, 0.8) > -0.4 ? 1 : 0.15);
    let s = round(pen, -50, -198, 100, 196, 16) + pen.rect(-40, -178, 80, 148, { width: THIN });
    s += pen.line(-12, -188, 12, -188, { width: THIN }) + pen.ellipse(0, -16, 7, 7, { width: THIN });
    s += write(c, p.label, { x: 0, y: -106, w: 70, h: 124, lines: 3, size: 38 });
    s = pen.group(s, { rot: buzz });
    const arcs = [[76, 34], [90, 50]].map(([x, h]) => pen.curve([[x - 4, -150 - h / 2], [x, -150], [x - 4, -150 + h / 2]], { stroke: colors.warn, width: 4.5 })
      + pen.curve([[4 - x, -150 - h / 2], [-x, -150], [4 - x, -150 + h / 2]], { stroke: colors.warn, width: 4.5 })).join('');
    return s + when(r > 0.02, pen.group(arcs, { opacity: clamp(r * 1.5) }));
  },
};

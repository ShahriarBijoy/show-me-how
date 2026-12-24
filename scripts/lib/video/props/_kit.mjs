import { clamp, lerp, hash, fmt, smoothPath } from '../draw.mjs';

// Shared helpers for the prop files. Never spread this into PROPS: index.mjs takes every export of
// a theme file as a prop.
//
// One trap worth knowing before adding a prop: the pen gives each stroke its own noise by counting
// calls. A stroke drawn only sometimes shifts the count for everything after it, and the prop
// twitches while a knob is tweened. So draw conditional strokes last, or always call the pen and
// throw the result away (see `when`).

export const THIN = 3.5;   // inner detail; outlines use the pen's own width

// Knobs come from a storyboard an LLM wrote: numbers may be strings, missing or out of range.
export const num = (v, d = 0) => { const n = typeof v === 'string' && !v.trim() ? NaN : Number(v); return Number.isFinite(n) ? n : d; };
export const unit = (v, d = 0) => clamp(num(v, d));
export const list = (v) => (Array.isArray(v) ? v : v === undefined || v === null || v === '' ? [] : String(v).split('\n')).map((x) => String(x ?? ''));

export const when = (cond, svg) => (cond ? svg : '');
export const wave = (t, hz = 1, phase = 0) => Math.sin(t * hz * Math.PI * 2 + phase);
// progress of step i out of n while v goes 0..1: steps finish one after another
export const step = (v, i, n) => clamp(v * n - i);

export const spin = ([x, y], deg, cx = 0, cy = 0) => {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c];
};
export const spinAll = (pts, deg, cx, cy) => pts.map((p) => spin(p, deg, cx, cy));

// Handwriting we do not want to read: one wavy stroke, always the same wave for the same `k`.
export function squiggle(pen, x1, y, x2, { k = 1, amp = 2.6, ...o } = {}) {
  const n = Math.max(2, Math.round(Math.abs(x2 - x1) / 15));
  const pts = Array.from({ length: n + 1 }, (_, i) => [lerp(x1, x2, i / n), y + (i % 2 ? 1 : -1) * amp * (0.35 + hash(k, i, 5))]);
  return pen.curve(pts, { width: THIN, wobble: 0.6, ...o });
}

// Many straight strokes as one element: ribs, ticks, teeth. Wobbles by itself because pen.path
// does not.
export function strokes(pen, segs, o = {}) {
  let d = '';
  segs.forEach((pts, i) => {
    pts.forEach(([x, y], j) => {
      const nx = (hash(pen.seed * 17 + i, j, pen.boil) - 0.5) * 1.8, ny = (hash(pen.seed * 17 + i, j + 50, pen.boil) - 0.5) * 1.8;
      d += `${j ? 'L' : 'M'}${fmt(x + nx)} ${fmt(y + ny)}`;
    });
  });
  return d ? pen.path(d, { width: THIN, ...o }) : '';
}

// Points along an arc (degrees, clockwise from 3 o'clock), to round a corner inside a pen.shape().
export const bend = (cx, cy, rx, ry, from, to, n = 5) => Array.from({ length: n + 1 }, (_, i) => {
  const a = (lerp(from, to, i / n) * Math.PI) / 180;
  return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry];
});

// Front, right side and top of a box drawn in the lazy way: depth goes up and to the right.
export function block(pen, x, y, w, h, dx, dy, o) {
  return pen.shape([[x, y], [x + dx, y - dy], [x + w + dx, y - dy], [x + w, y]], o)
    + pen.shape([[x + w, y], [x + w + dx, y - dy], [x + w + dx, y + h - dy], [x + w, y + h]], o)
    + pen.rect(x, y, w, h, o);
}

// Rounded rectangle as a pen curve would do it badly; this keeps straight sides and soft corners.
export function round(pen, x, y, w, h, r, o) {
  const q = r * 0.3;
  return pen.shape([[x + r, y], [x + w - r, y], [x + w - q, y + q], [x + w, y + r], [x + w, y + h - r], [x + w - q, y + h - q], [x + w - r, y + h], [x + r, y + h], [x + q, y + h - q], [x, y + h - r], [x, y + r], [x + q, y + q]], o);
}

// A belt, a pill, a tube: half circles at both ends. The curve needs points close to each end or it
// overshoots where a long straight side meets a tight bend.
export function capsule(pen, x, y, w, h, o) {
  const r = h / 2, L = x + r, R = x + w - r, cy = y + r, bend = [0, 45, 90, 135, 180];
  const n = Math.max(1, Math.round((R - L) / 90)), run = (a, b, yy) => Array.from({ length: n + 1 }, (_, i) => [lerp(a, b, lerp(0.03, 0.97, i / n)), yy]);
  const cap = (cx, from) => bend.map((d) => spin([cx, y], from + d, cx, cy));
  return pen.curve([...run(L, R, y), ...cap(R, 0), ...run(R, L, y + h), ...cap(L, 180)], { closed: true, wobble: 0.9, ...o });
}

// Fat round lines with an outline: ropes, cactus arms, springs. All the ink goes down first and the
// paper after, so runs that touch melt into one shape instead of crossing.
export function tube(pen, runs, width, o = {}) {
  const ds = runs.map((pts, r) => smoothPath(pts.map(([x, y], i) => [x + (hash(pen.seed + r * 13, i, pen.boil) - 0.5) * 1.6, y + (hash(pen.seed + r * 13, i + 40, pen.boil) - 0.5) * 1.6])));
  const line = o.line ?? pen.width;
  return ds.map((d) => pen.path(d, { width })).join('') + ds.map((d) => pen.path(d, { width: width - line * 2, stroke: o.fill ?? pen.paper })).join('');
}

// SVG path data -> the same path in our hand. pen.path() draws exactly what it is given, which next
// to everything else looks printed. Coordinates move a little and re-roll with the boil; long
// straight runs get a bow. Anything that is not path data is dropped, and a path that stops making
// sense is cut off there rather than drawn wrong.
const ARITY = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };
export function scrawl(pen, data, o = {}) {
  const amp = o.wobble ?? 1.3, salt = pen.seed * 53 + (o.k ?? 0) * 7;
  const tokens = String(data ?? '').slice(0, 6000).match(/[MLHVCSQTAZ]|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? [];
  let i = 0, n = 0, x = 0, y = 0, sx = 0, sy = 0, cmd = '', d = '';
  const jig = (v, a = amp) => v + (hash(salt, n++, pen.boil) - 0.5) * 2 * a;
  const isNum = (v) => v !== undefined && !/^[a-z]/i.test(v);
  const at = (px, py) => `${fmt(jig(px))} ${fmt(jig(py))}`;
  while (i < tokens.length) {
    if (!isNum(tokens[i])) cmd = tokens[i++];
    else if (!cmd || /z/i.test(cmd)) break;
    const up = cmd.toUpperCase(), rel = cmd !== up, need = ARITY[up];
    if (!d && up !== 'M') break;
    if (up === 'Z') { d += 'Z'; x = sx; y = sy; continue; }
    const v = tokens.slice(i, i + need).map(Number);
    if (v.length < need || !tokens.slice(i, i + need).every(isNum) || !v.every((q) => Math.abs(q) < 1e5)) break;
    i += need;
    const ox = rel ? x : 0, oy = rel ? y : 0;
    if (up === 'M') { x = sx = v[0] + ox; y = sy = v[1] + oy; d += `M${at(x, y)}`; cmd = rel ? 'l' : 'L'; continue; }
    if (up === 'L' || up === 'H' || up === 'V') {
      const nx = up === 'V' ? x : v[0] + ox, ny = up === 'H' ? y : v[up === 'V' ? 0 : 1] + oy, len = Math.hypot(nx - x, ny - y);
      if (len > 24) {
        const bow = Math.min(5, len * 0.012) * (hash(salt, n++, 991) - 0.5) * 2, bx = (-(ny - y) / len) * bow, by = ((nx - x) / len) * bow;
        d += `C${at(lerp(x, nx, 0.36) + bx, lerp(y, ny, 0.36) + by)} ${at(lerp(x, nx, 0.7) + bx * 0.4, lerp(y, ny, 0.7) + by * 0.4)} ${at(nx, ny)}`;
      } else d += `L${at(nx, ny)}`;
      x = nx; y = ny;
      continue;
    }
    if (up === 'A') { x = v[5] + ox; y = v[6] + oy; d += `A${fmt(Math.abs(v[0]))} ${fmt(Math.abs(v[1]))} ${fmt(v[2])} ${v[3] ? 1 : 0} ${v[4] ? 1 : 0} ${at(x, y)}`; continue; }
    const pts = [];
    for (let k = 0; k < need; k += 2) pts.push(at(v[k] + ox, v[k + 1] + oy));
    d += up + pts.join(' ');
    x = v[need - 2] + ox; y = v[need - 1] + oy;
  }
  return d ? pen.path(d, o) : '';
}

// text.draw() fits a label to a width; a prop also has a height to respect, and a word that is too
// long even at the smallest size must shrink rather than run out over the line art.
const fits = new WeakMap();
export const NUMBER = /^[$€£#+-]?\d[\d.,:]{0,4} ?[%kKmMsxh]?$/;
export function write({ text, pen }, label, { x = 0, y = 0, w, h, lines = 1, size = 46, grow = true, ...o }) {
  const s = String(label ?? '').trim();
  if (!s || w < 4 || h < 4) return '';
  // A number is there to be read from the back row. Its ink is only about 0.6 of the line height, so
  // it may use a taller box than words get without touching the edges.
  if (grow && NUMBER.test(s)) { h *= 1.4; size = Math.max(size, Math.min(230, h, w)); }
  if (!fits.has(text)) fits.set(text, new Map());
  const cache = fits.get(text), key = `${size}|${Math.round(w)}|${Math.round(h)}|${lines}|${s}`;
  let f = cache.get(key);
  if (!f) {
    let m = text.measure(s, { size, maxWidth: w, maxLines: lines });
    while (m.height > h && m.size > 16) m = text.measure(s, { size: m.size - 2, maxWidth: w, maxLines: lines });
    f = { size: m.size, str: m.lines.join('\n'), k: Math.min(1, w / (m.width || 1), h / (m.height || 1)) };
    cache.set(key, f);
  }
  const out = text.draw(f.str, { x: f.k < 1 ? 0 : x, y: f.k < 1 ? 0 : y, size: f.size, ...o });
  return f.k < 1 ? pen.group(out, { x, y, sx: f.k }) : out;
}

// Short lines flying off something that is loud, hot or just happened.
export function rays(pen, cx, cy, r1, r2, from, to, n, o) {
  return strokes(pen, Array.from({ length: n }, (_, i) => {
    const a = ((n > 1 ? lerp(from, to, i / (n - 1)) : from) * Math.PI) / 180;
    return [[cx + Math.cos(a) * r1, cy + Math.sin(a) * r1], [cx + Math.cos(a) * r2, cy + Math.sin(a) * r2]];
  }), o);
}

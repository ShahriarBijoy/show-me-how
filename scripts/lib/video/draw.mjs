// The pen. Everything on screen goes through here so it all looks drawn by the same hand.
//
// Two rules make line art read as hand-drawn instead of vector:
//   1. no line is quite straight: points are nudged by smooth noise, not random jitter;
//   2. the drawing "boils": the nudge is re-rolled a few times a second, as if every frame had
//      been traced again. `boil` is that re-roll counter; hold it still and the picture freezes.

export const INK = '#111111';
export const PAPER = '#ffffff';

// Small deterministic hash -> [0, 1). Rendering must be reproducible frame by frame, so nothing in
// the video code may call Math.random().
export function hash(a, b = 0, c = 0) {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 2147483647 - 1640531527);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export const clamp = (v, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;

export const ease = {
  linear: (t) => t,
  in: (t) => t * t * t,
  out: (t) => 1 - (1 - t) ** 3,
  inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  // overshoots, then settles: the default for anything that "pops" onto the page
  back: (t) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2,
  bounce: (t) => {
    const n = 7.5625, d = 2.75;
    if (t < 1 / d) return n * t * t;
    if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
    if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
    return n * (t -= 2.625 / d) * t + 0.984375;
  },
};

const f1 = (n) => (Math.round(n * 10) / 10).toString();
export const fmt = f1;

export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Closed or open Catmull-Rom through points -> cubic path data.
export function smoothPath(pts, closed = false) {
  const n = pts.length;
  if (n < 2) return '';
  if (n === 2 && !closed) return `M${f1(pts[0][0])} ${f1(pts[0][1])}L${f1(pts[1][0])} ${f1(pts[1][1])}`;
  const at = (i) => (closed ? pts[(i + n) % n] : pts[clamp(i, 0, n - 1)]);
  let d = `M${f1(pts[0][0])} ${f1(pts[0][1])}`;
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    d += `C${f1(p1[0] + (p2[0] - p0[0]) / 6)} ${f1(p1[1] + (p2[1] - p0[1]) / 6)} ${f1(p2[0] - (p3[0] - p1[0]) / 6)} ${f1(p2[1] - (p3[1] - p1[1]) / 6)} ${f1(p2[0])} ${f1(p2[1])}`;
  }
  return closed ? d + 'Z' : d;
}

// A pen bound to one object. `seed` keeps two boxes from wobbling in unison; `boil` is the
// re-trace counter; `rough` scales the wobble (0 = ruler, 1 = normal, 2 = nervous).
// Every method returns an SVG string. Coordinates are local to the object.
export function makePen({ seed = 1, boil = 0, rough = 1, ink = INK, paper = PAPER, width = 5 } = {}) {
  let stroke = 0; // counts strokes so each one gets its own noise

  // Displaces a polyline: long edges get a gentle bow plus two extra points, corners move a little.
  function wobble(pts, closed) {
    const s = seed * 31 + stroke++;
    const out = [];
    const n = pts.length;
    const nudge = (k, amp) => (hash(s, k, boil) - 0.5) * 2 * amp * rough;
    const segs = closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const a = pts[i], b = pts[(i + 1) % n];
      const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len, ny = dx / len;
      const corner = Math.min(2.2, len * 0.02);
      const p0 = [a[0] + nudge(i * 7, corner), a[1] + nudge(i * 7 + 1, corner)];
      out.push({ p: p0, corner: true });
      if (len > 24) {
        // the bow is mostly fixed (the same crooked line every time) and only partly re-rolled
        const bow = Math.min(5, len * 0.012) * rough;
        const fixed = (hash(s, i, 991) - 0.5) * 2 * bow;
        const m = fixed + nudge(i * 7 + 2, bow * 0.35);
        const m2 = fixed * 0.4 + nudge(i * 7 + 3, bow * 0.35);
        out.push({ p: [a[0] + dx * 0.36 + nx * m, a[1] + dy * 0.36 + ny * m] });
        out.push({ p: [a[0] + dx * 0.7 + nx * m2, a[1] + dy * 0.7 + ny * m2] });
      }
    }
    if (!closed) out.push({ p: pts[n - 1], corner: true });
    return out;
  }

  // Straight-edged shapes keep crisp corners: each edge is its own quadratic run through its bow points.
  function edgePath(pts, closed) {
    const w = wobble(pts, closed);
    let d = `M${f1(w[0].p[0])} ${f1(w[0].p[1])}`;
    const list = closed ? [...w.slice(1), w[0]] : w.slice(1);
    for (let i = 0; i < list.length; i++) {
      const cur = list[i], a = list[i + 1], b = list[i + 2];
      if (!cur.corner && a && b && !a.corner) {
        d += `C${f1(cur.p[0])} ${f1(cur.p[1])} ${f1(a.p[0])} ${f1(a.p[1])} ${f1(b.p[0])} ${f1(b.p[1])}`;
        i += 2;
      } else d += `L${f1(cur.p[0])} ${f1(cur.p[1])}`;
    }
    return closed ? d + 'Z' : d;
  }

  const attrs = (o = {}) => {
    const fill = o.fill === undefined ? 'none' : o.fill === true ? paper : o.fill;
    const sw = o.width ?? width;
    let a = `fill="${fill}"`;
    if (o.stroke === 'none' || sw === 0) a += ' stroke="none"';
    else a += ` stroke="${o.stroke ?? ink}" stroke-width="${f1(sw)}" stroke-linecap="round" stroke-linejoin="round"`;
    if (o.dash) a += ` stroke-dasharray="${o.dash}"`;
    if (o.opacity !== undefined && o.opacity < 1) a += ` opacity="${Math.max(0, o.opacity).toFixed(2)}"`;
    return a;
  };

  const pen = {
    ink, paper, width, seed, boil,
    path: (d, o) => `<path d="${d}" ${attrs(o)}/>`,
    line: (x1, y1, x2, y2, o) => `<path d="${edgePath([[x1, y1], [x2, y2]], false)}" ${attrs(o)}/>`,
    // open run of straight edges
    poly: (pts, o) => `<path d="${edgePath(pts, false)}" ${attrs(o)}/>`,
    // closed shape with corners, filled with paper unless told otherwise so it hides what is behind it
    shape: (pts, o = {}) => `<path d="${edgePath(pts, true)}" ${attrs({ fill: true, ...o })}/>`,
    rect: (x, y, w, h, o) => pen.shape([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], o),
    // smooth curve through points (closed: a blob)
    curve(pts, o = {}) {
      const s = seed * 31 + stroke++;
      const amp = (o.wobble ?? 1.6) * rough;
      const moved = pts.map((p, i) => [p[0] + (hash(s, i, boil) - 0.5) * 2 * amp, p[1] + (hash(s, i + 500, boil) - 0.5) * 2 * amp]);
      return `<path d="${smoothPath(moved, o.closed)}" ${attrs(o.closed ? { fill: true, ...o } : o)}/>`;
    },
    ellipse(cx, cy, rx, ry = rx, o = {}) {
      const n = Math.max(8, Math.min(16, Math.round((rx + ry) / 12)));
      const start = hash(seed, stroke, 3) * Math.PI;
      const pts = Array.from({ length: n }, (_, i) => {
        const a = start + (i / n) * Math.PI * 2;
        return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry];
      });
      return pen.curve(pts, { ...o, closed: true, wobble: o.wobble ?? Math.min(1.6, (rx + ry) * 0.012) });
    },
    // plain, unwobbled dot: eyes, rivets
    dot: (cx, cy, r, fill = ink) => `<circle cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(Math.max(0, r))}" fill="${fill}"/>`,
    // arc of an ellipse, degrees, clockwise from 3 o'clock
    arc(cx, cy, rx, ry, from, to, o) {
      const n = Math.max(3, Math.ceil(Math.abs(to - from) / 25));
      const pts = Array.from({ length: n + 1 }, (_, i) => {
        const a = ((from + ((to - from) * i) / n) * Math.PI) / 180;
        return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry];
      });
      return pen.curve(pts, { wobble: 0.8, ...o });
    },
    arrow(x1, y1, x2, y2, o = {}) {
      const a = Math.atan2(y2 - y1, x2 - x1), s = o.head ?? 26;
      const p = (t) => [x2 - s * Math.cos(a - t), y2 - s * Math.sin(a - t)];
      return pen.line(x1, y1, x2, y2, o) + pen.poly([p(0.5), [x2, y2], p(-0.5)], o);
    },
    group: (inner, { x = 0, y = 0, rot = 0, sx = 1, sy = sx, opacity } = {}) =>
      `<g transform="translate(${f1(x)} ${f1(y)})${rot ? ` rotate(${rot.toFixed(2)})` : ''}${sx !== 1 || sy !== 1 ? ` scale(${sx.toFixed(3)} ${sy.toFixed(3)})` : ''}"${opacity !== undefined && opacity < 1 ? ` opacity="${Math.max(0, opacity).toFixed(2)}"` : ''}>${inner}</g>`,
  };
  return pen;
}

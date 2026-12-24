import { clamp, ease, fmt, hash, lerp } from './draw.mjs';
import { STAGE } from './acts.mjs';

// Marks that are not things: dust, stars, bubbles, comic lettering, arrows. Each has a default
// `life` in seconds, a layer (under the cast, over it, or `screen` = fixed to the panel) and a
// draw(f, age, ctx) that returns SVG. `y` on particles is height above the ground, like props.

const TAU = Math.PI * 2;
const gy = (y) => STAGE.GROUND - y;
const rand = (f, i, k = 0) => hash(f.id * 101 + 7, i, k);
const col = (ctx, name) => (name === 'ink' ? '#111111' : ctx.colors[name] ?? '#111111');
const PANEL = { x0: 62, x1: 1858, y0: 56, y1: 892 };

// Moves a w*h block so it stays inside the panel and clear of blocks already placed this frame.
function place(ctx, x, y, w, h, said) {
  x = clamp(x, PANEL.x0 + w / 2 + 10, PANEL.x1 - w / 2 - 10); y = clamp(y, PANEL.y0 + h / 2 + 10, PANEL.y1 - h / 2 - 10);
  for (let tries = 0; tries < 8; tries++) {
    const hit = ctx.placed.find((r) => Math.abs(r.x - x) < (r.w + w) / 2 + 12 && Math.abs(r.y - y) < (r.h + h) / 2 + 8);
    if (!hit) break;
    const up = hit.y - (hit.h + h) / 2 - 14;
    if (up - h / 2 > PANEL.y0) y = up; else { y = hit.y + (hit.h + h) / 2 + 14; }
  }
  ctx.placed.push({ x, y, w, h, ...said });
  return [x, y];
}

// A still has no next moment in which the mascot has walked on, so there a label climbs over whoever
// stands in its place. (In a film it would hop up and down as somebody walks past.)
function clearOf(ctx, ref, x, y, w, h) {
  if (!ctx.world.still) return y;
  const bodies = ctx.world.bodies().filter((b) => b.id !== ref);
  for (let tries = 0; tries < 5; tries++) {
    const hit = bodies.find((b) => overlap(b, { x, y, w, h }) > 0.12 * w * h), up = hit && hit.y - hit.h / 2 - h / 2 - 18;
    if (!hit || up - h / 2 < PANEL.y0 + 10) return y;
    y = up;
  }
  return y;
}
export const overlap = (a, b) => Math.max(0, Math.min(a.x + a.w / 2, b.x + b.w / 2) - Math.max(a.x - a.w / 2, b.x - b.w / 2)) * Math.max(0, Math.min(a.y + a.h / 2, b.y + b.h / 2) - Math.max(a.y - a.h / 2, b.y - b.h / 2));

const star = (x, y, r, rot, n = 5, inner = 0.45) => 'M' + Array.from({ length: n * 2 }, (_, i) => { const a = rot + (i * Math.PI) / n - Math.PI / 2, q = i % 2 ? r * inner : r; return `${fmt(x + Math.cos(a) * q)} ${fmt(y + Math.sin(a) * q)}`; }).join('L') + 'Z';

function burst(f, x, y, rx, ry, points) {
  return Array.from({ length: points * 2 }, (_, i) => { const a = (i / (points * 2)) * TAU + 0.1, q = i % 2 ? 0.72 : 1 + 0.16 * (rand(f, i) - 0.3); return [x + Math.cos(a) * rx * q, y + Math.sin(a) * ry * q]; });
}

function bracket(q, side) {
  if (side === 'left') return { x: q.x - q.w / 2 - 150, y: gy(q.y + q.h * 0.6), tx: q.x - q.w / 2 - 12, ty: gy(q.y + q.h * 0.55) };
  if (side === 'right') return { x: q.x + q.w / 2 + 150, y: gy(q.y + q.h * 0.6), tx: q.x + q.w / 2 + 12, ty: gy(q.y + q.h * 0.55) };
  return { x: q.x, y: gy(q.y + q.h) - 92, tx: q.x, ty: gy(q.y + q.h) - 14 };
}

export const FX = {
  // `w`: width of what landed; the dust comes out from under its edges, not through its label
  dust: { life: 0.55, layer: 'over', draw(f, age, { pen }) { let s = ''; const p = age / f.life; for (let i = 0; i < Math.min(12, f.n ?? 3); i++) { const a = Math.PI + rand(f, i) * Math.PI, d = (40 + rand(f, i, 1) * 90) * ease.out(p); s += pen.ellipse(f.x + Math.cos(a) * d * 1.4 + Math.sign(Math.cos(a)) * (f.w ?? 0) * 0.5, gy(f.y) - 8 + Math.sin(a) * d * 0.35, 13 * (1 - p) + 3, undefined, { width: 3.5, opacity: 1 - p }); } return s; } },
  puff: { life: 0.8, layer: 'over', draw(f, age, { pen }) { const p = age / f.life; return [0, 1, 2].map((i) => pen.ellipse(f.x + (i - 1) * 16 + Math.sin(p * 5 + i) * 10, gy(f.y) - p * 90 - i * 14, 12 + p * 14, undefined, { width: 3.5, opacity: 1 - p })).join(''); } },
  poof: { life: 0.6, layer: 'over', draw(f, age, { pen }) { const p = age / f.life, R = (f.big ? 250 : 140) * ease.out(p); let s = ''; for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU + rand(f, i); s += pen.ellipse(f.x + Math.cos(a) * R, gy(f.y) + Math.sin(a) * R * 0.75, (f.big ? 74 : 46) * (1 - p * 0.75), undefined, { opacity: p < 0.5 ? 1 : 2 - 2 * p }); } return s; } },
  shadow: { life: 0.05, layer: 'under', draw: (f) => `<ellipse cx="${fmt(f.x)}" cy="${STAGE.GROUND + 6}" rx="${fmt(f.w * 0.55)}" ry="12" fill="#111" opacity="0.18"/>` },
  stars: { life: 1.5, layer: 'over', draw(f, age, { colors }) { const p = age / f.life; let s = ''; for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + age * 5; s += `<path d="${star(f.x + Math.cos(a) * 120, gy(f.y) - 16 + Math.sin(a) * 32, 21, age * 3 + i)}" fill="${colors.flow}" stroke="#111" stroke-width="3.5" stroke-linejoin="round" opacity="${(p > 0.75 ? (1 - p) * 4 : 1).toFixed(2)}"/>`; } return s; } },
  sweat: { life: 0.6, layer: 'over', draw(f, age, { world, colors }) { const q = world.where(f.who); if (!q) return ''; const p = age / f.life; return [0, 1, 2].map((i) => { const s = i % 2 ? 1 : -1, x = q.x + s * (100 + p * 100 + i * 12), y = gy(q.y + q.h * 0.92) - 40 * Math.sin(p * Math.PI) + p * 40 - i * 12; return `<path d="M${fmt(x)} ${fmt(y - 15)}q11 17 0 24q-11 -7 0 -24Z" fill="${colors.note}" stroke="#111" stroke-width="3" opacity="${(1 - p).toFixed(2)}"/>`; }).join(''); } },
  zzz: { life: 1.5, layer: 'over', draw(f, age, { text }) { const p = age / f.life; return text.draw('z', { x: f.x + p * 70 + Math.sin(p * 7) * 12, y: gy(f.y) - p * 130, size: 50 + p * 46, weight: 2.4, opacity: p > 0.7 ? (1 - p) / 0.3 : 1 }); } },
  confetti: { life: 2.4, layer: 'over', draw(f, age, { colors }) { let s = ''; const c = [colors.flow, colors.warn, colors.note, '#111']; const n = f.wide ? 60 : 34; for (let i = 0; i < n; i++) { const vx = f.wide ? (rand(f, i) - 0.5) * 2000 : (rand(f, i) - 0.5) * 900, vy = f.wide ? 60 + rand(f, i, 1) * 200 : 620 + rand(f, i, 1) * 620; const drag = 1 - Math.exp(-2.2 * age); const x = f.x + (f.wide ? vx : (vx * drag) / 2.2) + Math.sin(age * 6 + i) * 14, h = f.y + (f.wide ? -age * vy * 2 : (vy * drag) / 1.6 - 260 * age * age * 0.9); if (h < 0) continue; const w = 9 + rand(f, i, 2) * 9; s += `<rect x="${fmt(-w / 2)}" y="-5" width="${fmt(w)}" height="${fmt(3 + 9 * Math.abs(Math.sin(age * 9 + i)))}" fill="${c[i % 4]}" transform="translate(${fmt(x)} ${fmt(gy(h))}) rotate(${fmt(age * 300 * (rand(f, i, 3) - 0.5) + i * 40)})"/>`; } return s; } },
  impact: { life: 0.32, layer: 'over', draw(f, age, { pen, colors }) { const p = age / f.life, R = (f.big ? 270 : 130) * (0.6 + 0.4 * ease.out(p)); return pen.shape(burst(f, f.x, gy(f.y), R, R * 0.72, 11), { fill: p < 0.4 ? '#ffffff' : colors.flow, opacity: 1 - p * p }); } },
  debris: { life: 1.1, layer: 'over', draw(f, age, { pen }) { let s = ''; for (let i = 0; i < 10; i++) { const vx = (rand(f, i) - 0.5) * 1500, vy = 500 + rand(f, i, 1) * 700, h = Math.max(0, f.y + vy * age - 1500 * age * age); s += pen.group(pen.shape([[-20, -14], [18, -18], [24, 12], [-14, 17]]), { x: f.x + vx * age, y: gy(h), rot: age * 500 * (rand(f, i, 2) - 0.5), sx: 0.6 + rand(f, i, 3) }); } return s; } },
  zap: { life: 1, layer: 'over', draw(f, age, { world, colors, boil }) { const q = world.where(f.who); if (!q) return ''; let s = ''; for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + hash(boil * 3, i) * 0.7, x = q.x + Math.cos(a) * 170, y = gy(q.y + q.h * 0.55) + Math.sin(a) * 205; const k = Array.from({ length: 4 }, (_, j) => `${fmt(x + Math.cos(a) * j * 32 + (hash(boil, i, j) - 0.5) * 46)} ${fmt(y + Math.sin(a) * j * 32 + (hash(boil, i, j + 9) - 0.5) * 46)}`); s += `<path d="M${k.join('L')}" fill="none" stroke="${colors.flow}" stroke-width="7" stroke-linejoin="round" stroke-linecap="round"/>`; } return s; } },

  bubble: {
    life: 2, layer: 'over',
    draw(f, age, ctx) {
      const q = ctx.world.where(f.who); if (!q) return '';
      const { pen, text } = ctx, m = text.measure(f.text, { size: 60, maxWidth: 520, maxLines: 3 });
      const w = Math.max(130, m.width + 78), h = m.height + 56;
      const side = q.x > STAGE.W * 0.6 ? -1 : 1;
      const held = q.actor?.holding; // whatever is held overhead is where the bubble would be, so it goes beside it
      const [x, y] = place(ctx, q.x + side * (w / 2 + (held ? held.w / 2 + 34 : 40)), gy(q.y + q.h) - h / 2 - 40, w, h);
      const s = ease.back(clamp(age / 0.22)) * (age > f.life - 0.12 ? clamp((f.life - age) / 0.12) : 1);
      if (s <= 0.02) return '';
      const hx = q.x + side * (held ? 104 : 80), hy = gy(q.y + q.h) + (held ? 74 : 16);
      const dx = hx - x, dy = hy - y;
      let g = '';
      if (f.thought) { g += pen.ellipse(dx * 0.92, dy * 0.92, 9, 9) + pen.ellipse(dx * 0.76, dy * 0.8, 15, 13); }
      const n = 18, pts = Array.from({ length: n }, (_, i) => { const a = (i / n) * TAU, k = f.thought ? 1 + 0.055 * (i % 2 ? 1 : -1) : 1; const c = Math.cos(a), v = Math.sin(a); return [Math.sign(c) * Math.abs(c) ** 0.62 * (w / 2) * k, Math.sign(v) * Math.abs(v) ** 0.62 * (h / 2) * k]; });
      const tail = f.thought ? '' : pen.shape([[-side * (w / 2 - 74), h / 2 - 16], [dx * 0.96, dy * 0.96], [-side * (w / 2 - 128), h / 2 - 14]]);
      g += tail + pen.curve(pts, { closed: true }) + (f.thought ? '' : `<path d="M${fmt(-side * (w / 2 - 80))} ${fmt(h / 2 - 12)}L${fmt(-side * (w / 2 - 122))} ${fmt(h / 2 - 12)}" stroke="#fff" stroke-width="11"/>`);
      g += text.draw(f.text, { size: m.size, maxWidth: 520, maxLines: 3, weight: 1.3 });
      return pen.group(g, { x, y, sx: s });
    },
  },
  word: {
    life: 1, layer: 'over',
    draw(f, age, ctx) {
      const { pen, text } = ctx, q = f.ref ? ctx.world.where(f.ref) : null;
      const size = 150, m = text.measure(f.text, { size, maxWidth: 900, maxLines: 2 });
      let [x, y] = q ? [q.x + 90, gy(q.y + q.h) - 40] : [(f.x ?? 0.5) * STAGE.W, f.y !== undefined ? gy(f.y * STAGE.H) : 330];
      const rx = m.width / 2 + 120, ry = m.height / 2 + 84;
      [x, y] = place(ctx, x, y, rx * 2.25, ry * 2.2, { text: f.text, on: f.ref, burst: true });
      const s = ease.back(clamp(age / 0.16)) * (age > f.life - 0.15 ? clamp((f.life - age) / 0.15) : 1);
      if (s <= 0.02) return '';
      const c = col(ctx, f.color), wob = Math.sin(age * 40) * 3 * Math.max(0, 1 - age * 3);
      return pen.group(pen.shape(burst(f, 10, 12, rx, ry, 13), { fill: '#111' }) + pen.shape(burst(f, 0, 0, rx, ry, 13), { fill: '#fff', width: 7 }) + text.draw(f.text, { size: m.size, maxWidth: 900, maxLines: 2, fill: c, weight: 4.2 }), { x, y, rot: -7 + wob, sx: s });
    },
  },
  label: {
    life: 999, layer: 'over',
    draw(f, age, ctx) {
      const q = ctx.world.where(f.ref); if (!q || q.prop?.hidden || q.actor?.hidden) return '';
      const held = q.actor?.holding; if (held && !held.hidden && f.side !== 'left' && f.side !== 'right') q.h = Math.max(q.h, held.y + held.h - q.y); // above what is carried, not across it
      const { pen, text } = ctx, c = col(ctx, f.color), m = text.measure(f.text, { size: 58, maxWidth: 420, maxLines: 2 });
      const b = bracket(q, f.side); if (f.side === 'left') b.x -= m.width / 2 - 70; if (f.side === 'right') b.x += m.width / 2 - 70;
      const [x, y] = place(ctx, b.x, clearOf(ctx, f.ref, b.x, b.y, m.width + 16, m.height + 6), m.width + 16, m.height + 6, { text: f.text, on: f.ref });
      const p = clamp(age / 0.3), out = f.life - age < 0.15 ? (f.life - age) / 0.15 : 1;
      const dx = b.tx - x, dy = b.ty - y, d = Math.hypot(dx, dy) || 1;
      // start the arrow where the straight line leaves the text block
      const k = Math.min(Math.abs((m.width / 2 + 14) / (dx || 1e-6)), Math.abs((m.height / 2 + 4) / (dy || 1e-6)));
      const sx = x + dx * Math.min(k, 0.8), sy = y + dy * Math.min(k, 0.8);
      const long = d * (1 - Math.min(k, 0.8));
      return `<g opacity="${(p * out).toFixed(2)}">${long > 26 ? pen.arrow(sx, sy, lerp(sx, b.tx, p), lerp(sy, b.ty, p), { stroke: c, width: 5, head: 20 }) : ''}${text.draw(f.text, { x, y, size: m.size, maxWidth: 420, maxLines: 2, fill: c, weight: 1.6, halo: 7, haloColor: ctx.paper })}</g>`;
    },
  },
  arrow: {
    life: 999, layer: 'over',
    draw(f, age, ctx) {
      const a = ctx.world.where(f.from), b = ctx.world.where(f.to); if (!a || !b) return '';
      const { pen, text } = ctx, c = col(ctx, f.color), s = Math.sign(b.x - a.x) || 1, p = ease.inOut(clamp(age / 0.5));
      const x0 = a.x + s * (a.w / 2 + 24), x1 = b.x - s * (b.w / 2 + 24), y0 = gy(a.y + a.h * 0.62), y1 = gy(b.y + b.h * 0.62);
      const bow = -Math.min(120, Math.abs(x1 - x0) * 0.16), at = (u) => [lerp(x0, x1, u), lerp(y0, y1, u) + 4 * bow * u * (1 - u)];
      const pts = Array.from({ length: 9 }, (_, i) => at((i / 8) * p)), [ex, ey] = pts[8], [qx, qy] = pts[7], an = Math.atan2(ey - qy, ex - qx);
      const out = f.life - age < 0.15 ? (f.life - age) / 0.15 : 1;
      const head = [[ex - 34 * Math.cos(an - 0.5), ey - 34 * Math.sin(an - 0.5)], [ex, ey], [ex - 34 * Math.cos(an + 0.5), ey - 34 * Math.sin(an + 0.5)]];
      const [mx, my] = at(0.5);
      let lab = '';
      if (f.text) { const m = text.measure(f.text, { size: 54, maxWidth: 460 }); const [lx, ly] = place(ctx, mx, my - 44, m.width + 10, m.height, { text: f.text }); lab = text.draw(f.text, { x: lx, y: ly, size: m.size, maxWidth: 460, fill: c, weight: 1.6, halo: 7, haloColor: ctx.paper, opacity: clamp(age * 3 - 0.6) }); }
      return `<g opacity="${out.toFixed(2)}">${pen.curve(pts, { stroke: c, width: 8 })}${pen.poly(head, { stroke: c, width: 8 })}${lab}</g>`;
    },
  },
  cross: { life: 999, layer: 'over', draw(f, age, { pen, world, colors }) { const q = world.where(f.ref); if (!q) return ''; const r = clamp(Math.min(q.w, q.h) * 0.55, 80, 190), x = q.x, y = gy(q.y + q.h / 2), p = clamp(age / 0.12), p2 = clamp((age - 0.14) / 0.12); return `<g opacity="${clamp((f.life - age) * 7).toFixed(2)}">${pen.line(x - r, y - r, x - r + 2 * r * p, y - r + 2 * r * p, { stroke: colors.warn, width: 20 })}${p2 > 0 ? pen.line(x + r, y - r, x + r - 2 * r * p2, y - r + 2 * r * p2, { stroke: colors.warn, width: 20 }) : ''}</g>`; } },
  check: { life: 999, layer: 'over', draw(f, age, { pen, world, colors }) { const q = world.where(f.ref); if (!q) return ''; const r = clamp(Math.min(q.w, q.h) * 0.5, 70, 160), x = q.x, y = gy(q.y + q.h / 2), p = clamp(age / 0.1), p2 = clamp((age - 0.1) / 0.16); return `<g opacity="${clamp((f.life - age) * 7).toFixed(2)}">${pen.line(x - r, y, x - r + r * 0.7 * p, y + r * 0.7 * p, { stroke: colors.note, width: 20 })}${p2 > 0 ? pen.line(x - r * 0.3, y + r * 0.7, x - r * 0.3 + r * 1.5 * p2, y + r * 0.7 - r * 1.7 * p2, { stroke: colors.note, width: 20 }) : ''}</g>`; } },
  circle: { life: 1.8, layer: 'over', draw(f, age, { pen, world, colors }) { const q = world.where(f.ref); if (!q) return ''; const p = clamp(age / 0.4); return pen.arc(q.x, gy(q.y + q.h / 2), q.w * 0.62 + 34, q.h * 0.58 + 34, -110, -110 + 385 * p, { stroke: colors.warn, width: 9, opacity: clamp((f.life - age) * 5), wobble: 3 }); } },
  lines: { life: 0.8, layer: 'screen', draw(f, age, { boil }) { let d = ''; const n = 46; for (let i = 0; i < n; i++) { const a = (i / n) * TAU + hash(boil, i) * 0.08, r0 = 520 + hash(boil, i, 2) * 200, w = 0.012 + hash(boil, i, 3) * 0.016, C = (q, r) => `${fmt(960 + Math.cos(q) * r * 1.45)} ${fmt(476 + Math.sin(q) * r * 0.86)}`; d += `M${C(a, r0)}L${C(a - w, 1300)}L${C(a + w, 1300)}Z`; } return `<path d="${d}" fill="#111" opacity="${clamp((f.life - age) * 6).toFixed(2)}"/>`; } },
  flash: { life: 0.25, layer: 'screen', draw: (f, age) => `<rect width="1920" height="1080" fill="#fff" opacity="${(1 - age / f.life).toFixed(2)}"/>` },
};

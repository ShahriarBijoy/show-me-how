import { clamp } from '../draw.mjs';
import { NUMBER, write } from './_kit.mjs';

export const box = {
  w: 220, h: 190,
  about: 'cardboard box: a package, a payload, "the work"',
  params: { label: '', open: 0 },
  knobs: { label: 'written on the front', open: '0..1, flaps swing up' },
  draw({ pen, text, p, colors }) {
    const o = clamp(p.open);
    let s = '';
    if (o > 0.02) {
      const lift = -70 * o, out = 60 * o;
      s += pen.shape([[-110, -190], [-20, -190], [-30 - out * 0.4, -190 + lift], [-110 - out, -190 + lift * 0.6]]);
      s += pen.shape([[110, -190], [20, -190], [30 + out * 0.4, -190 + lift], [110 + out, -190 + lift * 0.6]]);
    }
    s += pen.rect(-110, -190, 220, 190);
    if (o <= 0.02) s += pen.line(-110, -150, 110, -150) + pen.line(-18, -190, -18, -150) + pen.line(18, -190, 18, -150);
    if (p.label) s += write({ text, pen }, p.label, { y: -75, w: 190, h: 130, lines: 2, size: 54, fill: colors.ink });
    return s;
  },
};

export const door = {
  w: 220, h: 400,
  about: 'a door in its frame: access, an endpoint, a gate that needs permission',
  params: { label: '', open: 0 },
  knobs: { label: 'sign on the door', open: '0..1, swings open' },
  draw({ pen, text, p, colors }) {
    const o = clamp(p.open);
    let s = pen.rect(-110, -400, 220, 400) + pen.rect(-92, -382, 184, 382, { fill: o > 0.05 ? colors.ink : true });
    // the hinge is on the left, so opening is just the free edge moving in and up a little
    const x = 92 - 150 * o, skew = 26 * o;
    s += pen.shape([[-92, -382], [x, -382 - skew], [x, skew * 0.6], [-92, 0]]);
    s += pen.ellipse(x - 22, -185, 9, 9);
    if (p.label) s += write({ text, pen }, p.label, { x: (-92 + x) / 2, y: -290, w: Math.max(30, (x + 92) * 0.85), h: 110, lines: 2, size: 46 });
    return s;
  },
};

export const database = {
  w: 220, h: 270,
  about: 'the classic cylinder: a database, storage, the source of truth',
  params: { label: '', level: 0 },
  knobs: { label: 'name on the side', level: '0..1, fills up with the flow colour' },
  draw({ pen, text, p, colors }) {
    const L = clamp(p.level);
    const rim = (y, from, to, o) => pen.arc(0, y, 110, 34, from, to, o);
    let s = pen.path('M-110 -234L-110 -34C-110 12 110 12 110 -34L110 -234C110 -280 -110 -280 -110 -234Z', { fill: true, width: 0 });
    if (L > 0) {
      const y = -34 - 200 * L;
      s += pen.path(`M-108 ${y}L-108 -34C-108 10 108 10 108 -34L108 ${y}C108 ${y + 44} -108 ${y + 44} -108 ${y}Z`, { fill: colors.flow, stroke: 'none', opacity: 0.85 });
    }
    s += pen.line(-110, -234, -110, -34) + pen.line(110, -234, 110, -34);
    s += rim(-34, 0, 180) + rim(-100, 0, 180, { opacity: 0.9 }) + rim(-167, 0, 180, { opacity: 0.9 });
    s += pen.ellipse(0, -234, 110, 34);
    if (p.label) s += NUMBER.test(p.label) ? write({ text, pen }, p.label, { y: -105, w: 190, h: 120, halo: 9 }) : text.draw(p.label, { x: 0, y: -52, size: 46, maxWidth: 190, halo: L > 0.1 ? 6 : 0 });
    return s;
  },
};

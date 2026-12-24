import { clamp } from '../draw.mjs';
import { num, scrawl, write } from './_kit.mjs';

// For what the cupboard does not have: plain lettering, and a drawing the storyboard brings along.

const pick = (colors, name, none) => (name === 'none' ? none : Object.hasOwn(colors, String(name)) ? colors[name] : undefined);

export const text = {
  w: 640, h: 150,
  // as big as what it says, so it can be carried, thrown and stood next to like anything else
  box(p) {
    const size = clamp(num(p.size, 110), 16, 320), k = Math.max(1, size / 110), chars = String(p.label ?? '').length || 1;
    const wide = chars * size * 0.56, lines = wide > 610 * k ? 2 : 1;
    return { w: Math.max(size * 0.6, Math.min(610 * k, wide / lines + size * 0.1)), h: size * 1.05 * lines };
  },
  about: 'big hand lettering and nothing else: a number, a punchline, a sound effect, a chapter title',
  params: { label: '', size: 110, color: 'ink' },
  knobs: { label: 'the words, one or two lines', size: 'letter height in px, 40 is a caption, 110 shouts', color: 'ink | flow | warn | note' },
  draw(c) {
    const { p, colors } = c;
    const size = clamp(Math.round(num(p.size, 110) / 2) * 2, 16, 320), k = Math.max(1, size / 110);
    return write(c, p.label, { x: 0, y: -this.box(p).h / 2, w: 610 * k, h: 150 * k, lines: 2, size, grow: false, fill: pick(colors, p.color, colors.ink) ?? colors.ink });
  },
};

export const custom = {
  w: 200, h: 200,
  about: 'a drawing you bring yourself, for an object nothing else here can stand for. Keep it to a few closed outlines',
  params: { w: 200, h: 200, shapes: [], label: '', labelX: 0, labelY: null },
  knobs: {
    w: 'width of the drawing in px', h: 'height of the drawing in px',
    shapes: 'up to 40 of { d, fill, stroke, width }. d is SVG path data with the origin at the bottom centre, y grows downwards, so the drawing lives in negative y. fill: none | paper | ink | flow | warn | note (default paper). stroke: ink | flow | warn | note | none (default ink). width: 1..20 (default 5)',
    label: 'words on it', labelX: 'centre of the label', labelY: 'centre of the label, default the middle of the drawing',
  },
  draw(c) {
    const { pen, p, colors } = c;
    const w = clamp(num(p.w, 200), 10, 1920), h = clamp(num(p.h, 200), 10, 1080);
    let s = '';
    (Array.isArray(p.shapes) ? p.shapes : []).slice(0, 40).forEach((q, k) => {
      if (!q || typeof q !== 'object') return;
      s += scrawl(pen, q.d, { k, fill: pick(colors, q.fill ?? 'paper', 'none') ?? colors.paper, stroke: pick(colors, q.stroke ?? 'ink', 'none') ?? colors.ink, width: clamp(num(q.width, 5), 1, 20) });
    });
    return s + write(c, p.label, { x: num(p.labelX), y: p.labelY === null ? -h / 2 : num(p.labelY, -h / 2), w: w * 0.8, h: h * 0.6, lines: 3, size: 54 });
  },
};

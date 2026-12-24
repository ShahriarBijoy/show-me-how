import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import opentype from 'opentype.js';
import { fmt } from './draw.mjs';

// Words are drawn as glyph outlines, never as SVG <text>. label.mjs documents why: on Windows
// librsvg cannot be steered to a font file at all, and on macOS sharp ignores the file and falls
// back to Helvetica. Outlines look the same on every machine and need no installed font.

export const DEFAULT_FONT_FILE = fileURLToPath(new URL('../../../assets/fonts/Caveat-Regular.ttf', import.meta.url));

const loaded = new Map();
function loadFont(file) {
  if (!loaded.has(file)) {
    const b = readFileSync(file);
    loaded.set(file, opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)));
  }
  return loaded.get(file);
}

// Characters handwriting fonts tend to lack, mapped to something they do have. Without this an
// arrow in a label comes out as an empty box.
const SUBSTITUTE = { '→': '->', '←': '<-', '⇒': '=>', '✓': 'ok', '✔': 'ok', '✅': 'ok', '❌': 'x', '\ufe0f': '', '✗': 'x', '✘': 'x', '…': '...', '—': '-', '–': '-', '“': '"', '”': '"', '‘': "'", '’': "'", '•': '-', '\u00a0': ' ' };

export function makeText(file = DEFAULT_FONT_FILE) {
  const font = loadFont(file);
  const cache = new Map();

  const has = (ch) => font.charToGlyphIndex(ch) > 0;
  const safe = (s) => [...String(s)].map((ch) => (has(ch) ? ch : SUBSTITUTE[ch] ?? (ch === ' ' ? ' ' : ''))).join('');

  // The characters of `s` that would be left out of the picture.
  const missing = (s) => [...new Set(String(s).normalize('NFC'))].filter((ch) => !has(ch) && !(ch in SUBSTITUTE) && !/[\s\p{M}\p{Cf}]/u.test(ch));

  const width = (s, size) => font.getAdvanceWidth(safe(s), size);

  // Greedy wrap to maxWidth; a single word that is too long stays on its own line.
  function wrap(s, size, maxWidth) {
    const lines = [];
    for (const para of String(s).split('\n')) {
      let line = '';
      for (const w of para.split(/\s+/).filter(Boolean)) {
        const next = line ? `${line} ${w}` : w;
        if (line && width(next, size) > maxWidth) { lines.push(line); line = w; } else line = next;
      }
      lines.push(line);
    }
    return lines;
  }

  // Largest size (<= size) at which `s` wraps into at most maxLines lines of maxWidth.
  function fit(s, { size, maxWidth, maxLines = 1, min = 16 }) {
    for (let z = size; z > min; z -= 2) {
      const lines = wrap(s, z, maxWidth);
      if (lines.length <= maxLines && lines.every((l) => width(l, z) <= maxWidth)) return { size: z, lines };
    }
    return { size: min, lines: wrap(s, min, maxWidth) };
  }

  function outline(s, size) {
    const key = `${size}|${s}`;
    if (!cache.has(key)) cache.set(key, font.getPath(safe(s), 0, 0, size).toPathData(1));
    return cache.get(key);
  }

  // One or more lines centred on (x, y) by default. `weight` thickens the outline: Caveat is thin,
  // and at video size on a phone it needs help. `halo` paints a paper-coloured edge behind the
  // letters so a label stays readable over line art.
  function draw(s, { x = 0, y = 0, size = 48, fill = '#111111', align = 'center', valign = 'middle', maxWidth, maxLines, lineHeight = 1.05, weight = 0.9, halo = 0, haloColor = '#ffffff', opacity, rot = 0 } = {}) {
    let lines;
    if (maxWidth) ({ size, lines } = fit(s, { size, maxWidth, maxLines: maxLines ?? 1 }));
    else lines = String(s).split('\n');
    const lh = size * lineHeight;
    // 0.33em puts the visual middle of Caveat's x-height on y
    const top = valign === 'middle' ? y - ((lines.length - 1) * lh) / 2 + size * 0.28 : valign === 'top' ? y + size * 0.78 : y - (lines.length - 1) * lh;
    let out = '';
    lines.forEach((line, i) => {
      const w = width(line, size);
      const lx = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
      const d = outline(line, size);
      if (!d) return;
      const place = `transform="translate(${fmt(lx)} ${fmt(top + i * lh)})"`;
      if (halo) out += `<path d="${d}" ${place} fill="${haloColor}" stroke="${haloColor}" stroke-width="${fmt(halo * 2)}" stroke-linejoin="round"/>`;
      out += `<path d="${d}" ${place} fill="${fill}"${weight ? ` stroke="${fill}" stroke-width="${fmt((weight * size) / 48)}" stroke-linejoin="round"` : ''}/>`;
    });
    if (rot || (opacity !== undefined && opacity < 1)) out = `<g${rot ? ` transform="rotate(${rot.toFixed(2)} ${fmt(x)} ${fmt(y)})"` : ''}${opacity !== undefined && opacity < 1 ? ` opacity="${Math.max(0, opacity).toFixed(2)}"` : ''}>${out}</g>`;
    return out;
  }

  // Size of a block as draw() would lay it out: for bubbles and cards that wrap around text.
  function measure(s, { size = 48, maxWidth, maxLines, lineHeight = 1.05 } = {}) {
    let lines;
    if (maxWidth) ({ size, lines } = fit(s, { size, maxWidth, maxLines: maxLines ?? 1 }));
    else lines = String(s).split('\n');
    return { size, lines, width: Math.max(0, ...lines.map((l) => width(l, size))), height: lines.length * size * lineHeight };
  }

  return { draw, measure, width, wrap, fit, missing, file };
}

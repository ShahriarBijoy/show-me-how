import { clamp, ease, fmt, hash, INK, lerp, makePen, PAPER } from './draw.mjs';
import { World } from './sim.mjs';
import { ACTOR_ACTS, STAGE } from './acts.mjs';
import { drawRig, rigHeight } from './rig.mjs';

// The comic page: one drawn panel with a caption strip under it (the same shape as the panels
// /show-me-how:explain makes), plus everything that happens between scenes.

const P = { x: 40, y: 32, w: 1840, h: 888 };
const CAPTION_Y = 1000;
const SLIDE = 0.42;

const mix = (hex, k) => { const n = parseInt(hex.slice(1), 16); const f = (v) => Math.round(255 + (v - 255) * k); return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`; };

// Dots that thin out away from a corner: printed-comic shading, the only "tone" the style allows.
function halftone(color, corner) {
  let d = '';
  for (let i = 0; i < 15; i++) for (let j = 0; j < 9; j++) {
    const r = 13 * (1 - (i + j * 1.4) / 15.5) + (i % 2) * 0.8; if (r < 1.6) continue;
    const x = corner > 0 ? P.x + P.w - 14 - i * 34 - (j % 2) * 17 : P.x + 14 + i * 34 + (j % 2) * 17, y = P.y + 14 + j * 30;
    d += `M${fmt(x - r)} ${fmt(y)}a${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(r * 2)} 0a${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(-r * 2)} 0`;
  }
  return `<path d="${d}" fill="${color}" opacity="0.5"/>`;
}

function panel(inner, screen, { tint, corner, boil, id }) {
  const pen = makePen({ seed: 11, boil, width: 9 });
  return `<g clip-path="url(#panel)"><rect x="0" y="0" width="1920" height="940" fill="${tint ? mix(tint, 0.1) : PAPER}"/>${tint ? halftone(tint, corner) : ''}${inner}${screen}</g>${pen.rect(P.x, P.y, P.w, P.h, { fill: 'none' })}`;
}

function synthetic(clips, actors, t0) {
  return { t0, actors, props: {}, clips: clips.map((c) => ({ ...c, table: ACTOR_ACTS, c: { who: c.who, act: c.act, ...c.c } })) };
}

// Yields one SVG string per frame (or null with draw:false, which is how the sound cues are
// collected before anything is rasterised). Read `cues` after the generator is exhausted.
export function* pages(timeline, { rigs, lead, text, colors, fps = 30, defaults, images, captions = true, draw = true, cues = [], from = 0, only, inspect, still }) {
  let frame = 0, prev = null;
  const wants = (i) => draw && i >= from && (!only || only.has(i));
  const lastScene = timeline.scenes.at(-1);
  for (const [si, sc] of timeline.scenes.entries()) {
    const n1 = sc === lastScene ? Math.ceil(sc.t1 * fps) : Math.round(sc.t1 * fps);
    const env = { rigs, text, colors, defaults, fps, images, still };
    let world = null;
    if (sc.kind === 'stage') world = new World(sc, env);
    if (sc.kind === 'title') world = new World(synthetic([
      { who: lead, act: 'enter', t0: 0.15, T: 0.8, c: { from: 'right', to: 0.78 } }, { who: lead, act: 'look', t0: 0.95, T: 0.3, c: { at: 'left' } }, { who: lead, act: 'stare', t0: 1.4, T: 0.9, c: {} },
    ], { [lead]: { x: 1.2, hidden: true } }, sc.t0), env);
    if (sc.kind === 'end') world = new World(synthetic(endActs(sc, lead), { [lead]: { x: 0.5 } }, sc.t0), env);
    if (sc.kind === 'card') cues.push({ t: sc.t0, name: 'stamp', gain: 0.6 });
    if (sc.kind === 'title') cues.push({ t: 0.2, name: 'paper', gain: 0.4 });
    if (si > 0 && sc.kind !== 'card' && sc.transition === 'slide') cues.push({ t: sc.t0 - 0.02, name: 'whoosh', gain: 0.35 });
    if (sc.transition === 'wipe') cues.push({ t: sc.t0 - 0.1, name: 'whoosh', gain: 0.5 });
    if (sc.kind === 'end') cues.push({ t: sc.t1 - 0.95, name: 'bell', gain: 0.5 }, { t: sc.t1 - 0.32, name: 'pop', gain: 0.4 });

    let shot = null;
    const start = frame;
    for (; frame < n1; frame++) {
      world?.step();
      const t = (frame - start) / fps, T = (n1 - start) / fps, boil = Math.floor(frame / fps * 5);
      const keep = draw && frame >= n1 - 1; // the next scene's slide needs our last picture
      if (!wants(frame) && !keep) { if (!draw) yield null; else yield null; continue; }
      const tint = sc.tint ? colors[sc.tint] : null;
      const opt = { tint, corner: 1, boil }; // the note always in the same place, or it hops about at every cut
      let body;
      if (sc.kind === 'card') body = intertitle(sc, t, { text, boil });
      else {
        const note = sc.place ? placeRect(sc.place, text, opt.corner) : null;
        const { stage, screen } = world.draw(note, tint ? mix(tint, 0.1) : PAPER);
        if (inspect && sc.kind === 'stage' && wants(frame)) inspect(world, sc, frame / fps);
        let extra = '';
        if (sc.kind === 'title') extra = titleText(sc, t, { text, colors });
        if (sc.kind === 'end') extra = endText(sc, t, { text, colors, boil });
        body = panel(stage, screen + extra, opt);
        if (sc.place) body += placeBox(sc.place, { text, boil, corner: opt.corner });
      }
      shot = body;
      let out = body;
      if (prev && sc.transition === 'slide' && t < SLIDE) { const e = ease.inOut(t / SLIDE); out = `<g transform="translate(${fmt(-1920 * e)} 0)">${prev}</g><g transform="translate(${fmt(1920 * (1 - e))} 0)">${body}</g>`; }
      if (prev && sc.transition === 'wipe') out = inkWipe(prev, body, t);
      if (prev && sc.transition === 'iris' && t < 0.7) out = t < 0.35 ? prev + iris(960, 500, 1150 * (1 - ease.in(t / 0.35))) : body + iris(960, 500, 1150 * ease.out((t - 0.35) / 0.35));
      if (prev && sc.transition === 'flash' && t < 0.3) out += `<rect width="1920" height="1080" fill="#fff" opacity="${(1 - t / 0.3).toFixed(2)}"/>`;
      if (sc.kind === 'end') out += closing(world, lead, T - t);
      if (captions && !(sc.kind === 'end' && T - t < 0.9)) out += captionStrip(timeline.captions, frame / fps, text, sc.kind === 'end' ? { shown: `remember ${sc.text}` } : sc.kind === 'card' ? { shown: `${sc.text} ${sc.sub ?? ''}`, y: 893, size: 62, maxWidth: 1560, fill: PAPER } : {});
      yield wants(frame) ? `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080"><clipPath id="panel"><rect x="${P.x}" y="${P.y}" width="${P.w}" height="${P.h}"/></clipPath><rect width="1920" height="1080" fill="${PAPER}"/>${out}</svg>` : null;
    }
    if (world) cues.push(...world.sounds);
    // clip ids inside a frozen picture must not collide with the live one
    prev = shot?.replaceAll(/(id="|url\(#)c(\d+)/g, '$1p$2') ?? null;
  }
}

// The mascot reads the card, looks at us, and looks up again when the narrator adds something.
function endActs(sc, lead) {
  const words = sc.lines[0]?.words ?? [], last = words.findLastIndex((w, i) => i < words.length - 1 && /[.!?]$/.test(w.word)) + 1;
  const again = last ? sc.lines[0].t0 - sc.t0 + words[last].t0 : 0, done = last ? sc.lines[0].t0 - sc.t0 + words.at(-1).t1 : 0;
  const acts = [{ act: 'look', t0: 0.3, T: 0.3, c: { at: 'up' } }, { act: 'stare', t0: 1.5, T: 1.2, c: {} }];
  if (again > 2.8) acts.push({ act: 'look', t0: again, T: 0.3, c: { at: 'up' } }, { act: 'stare', t0: Math.max(again + 0.5, done - 0.2), T: 0.8, c: {} });
  return acts.map((a) => ({ who: lead, ...a }));
}

const plain = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

// `shown` is what the picture already says in big letters: repeating it underneath helps nobody.
function captionStrip(captions, t, text, { shown = '', y = CAPTION_Y, size = 74, maxWidth = 1720, fill } = {}) {
  const c = captions.find((q) => t >= q.t0 - 0.05 && t < q.t1);
  if (!c || (shown && plain(shown).includes(plain(c.full ?? c.text)))) return '';
  const m = text.measure(c.full ?? c.text, { size, maxWidth, maxLines: 1 });
  return text.draw(c.text, { x: 960 - m.width / 2, y, size: m.size, align: 'left', weight: 1.5, fill });
}

// The note sits opposite the halftone corner; lettering on the stage keeps clear of it.
function placeRect(s, text, corner) {
  const w = text.measure(s, { size: 56, maxWidth: 700 }).width + 56, h = 84;
  return { x: corner > 0 ? P.x + 34 : P.x + P.w - 34 - w, y: P.y + 24, w, h };
}

function placeBox(s, { text, boil, corner }) {
  const m = text.measure(s, { size: 56, maxWidth: 700 }), { x, y, w, h } = placeRect(s, text, corner);
  // slightly off square, like something taped on
  const pen = makePen({ seed: 5, boil, width: 6 });
  return pen.group(pen.rect(0, 0, w, h) + text.draw(s, { x: w / 2, y: h / 2 + 2, size: m.size, weight: 1.5 }), { x, y, rot: corner > 0 ? -1.2 : 1.2 });
}

function titleText(sc, t, { text, colors }) {
  const m = text.measure(sc.text, { size: 190, maxWidth: 1180, maxLines: 3 });
  const x = 700, // the title is there from the first frame: that frame is the thumbnail when the file is shared
    p = 1, y = sc.sub ? 380 : 430;
  const line = `<path d="M${fmt(x - m.width / 2)} ${fmt(y + m.height / 2 + 26)}q${fmt(m.width * 0.3)} 16 ${fmt(m.width * ease.out(clamp((t - 0.8) / 0.4)))} -4" fill="none" stroke="${colors.flow}" stroke-width="12" stroke-linecap="round"/>`;
  return `<clipPath id="title"><rect x="0" y="0" width="${fmt(x - m.width / 2 - 20 + (m.width + 60) * p)}" height="1080"/></clipPath><g clip-path="url(#title)">${text.draw(sc.text, { x, y, size: m.size, maxWidth: 1180, maxLines: 3, weight: 2.4 })}</g>${t > 0.8 ? line : ''}${sc.sub ? text.draw(sc.sub, { x, y: y + m.height / 2 + 100, size: 70, maxWidth: 1100, maxLines: 2, fill: '#555', opacity: clamp((t - 1) * 4) }) : ''}`;
}

function endText(sc, t, { text, colors }) {
  if (!sc.text) return '';
  const p = clamp((t - 0.35) / 0.3), one = text.measure(sc.text, { size: 104, maxWidth: 1660, maxLines: 1 });
  // two lines only when one would be small, and never so tall that the mascot stands on them
  const m = one.size >= 74 && one.width <= 1660 ? one : text.measure(sc.text, { size: 80, maxWidth: 1500, maxLines: 2 }), fit = m === one ? { maxWidth: 1660, maxLines: 1 } : { maxWidth: 1500, maxLines: 2 };
  return `<g opacity="${p.toFixed(2)}">${text.draw('Remember:', { x: 960, y: 128, size: 84, fill: colors.warn, weight: 2.2 })}${text.draw(sc.text, { x: 960, y: 208 + m.height / 2, size: m.size, ...fit, weight: 1.8 })}</g>`;
}

// Silent-film card: the one place the page goes black, so it lands as a punchline.
function intertitle(sc, t, { text, boil }) {
  const pen = makePen({ seed: 21, boil, ink: PAPER, width: 6 }), z = 1 + 0.02 * Math.exp(-t * 9), j = (hash(boil, 4) - 0.5) * 3;
  const inner = pen.rect(90, 80, 1740, 920, { fill: 'none' }) + pen.rect(116, 106, 1688, 868, { fill: 'none', width: 3 }) + text.draw(sc.text, { x: 960, y: sc.sub ? 440 : 540, size: 170, maxWidth: 1460, maxLines: 3, fill: PAPER, weight: 2.2 }) + (sc.sub ? text.draw(sc.sub, { x: 960, y: 735, size: 80, maxWidth: 1300, maxLines: 2, fill: '#cccccc' }) : '');
  return `<rect width="1920" height="1080" fill="${INK}"/><g transform="translate(${fmt(960 + j)} 540) scale(${z.toFixed(4)}) translate(-960 -540)">${inner}</g>`;
}

const iris = (x, y, r) => `<path fill-rule="evenodd" fill="${INK}" d="M-10 -10H1930V1090H-10ZM${fmt(x - r)} ${fmt(y)}a${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(2 * r)} 0a${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(-2 * r)} 0Z"/>`;

// A blob of ink rolls across; the picture changes behind it.
function inkWipe(prev, body, t) {
  const p = t / 0.6; if (p >= 1) return body;
  const x = lerp(-1300, 2400, p), edge = (s) => Array.from({ length: 9 }, (_, i) => { const y = -60 + i * 150; return `${fmt(x + s * (1050 + 90 * Math.sin(i * 1.9 + s)))} ${y}`; });
  return `${p < 0.42 ? prev : body}<path d="M${edge(-1).join('L')}L${edge(1).reverse().join('L')}Z" fill="${INK}" stroke="${INK}" stroke-width="90" stroke-linejoin="round"/>`;
}

// Iris-out on the mascot. A dark mascot leaves only its eyes in the dark, which blink, then go.
function closing(world, lead, left) {
  if (left > 1.0) return '';
  const a = world.actors.get(lead), ey = STAGE.GROUND - rigHeight(a.rig) * 0.64;
  const r = left > 0.62 ? lerp(120, 1250, ease.in((left - 0.62) / 0.38)) : left > 0.45 ? lerp(0, 120, (left - 0.45) / 0.17) : 0;
  let s = r > 1 ? iris(a.x, ey, r) : `<rect width="1920" height="1080" fill="${INK}"/>`;
  if (left > 0.16 && a.rig.color.toLowerCase() === INK) s += `<g transform="translate(${fmt(a.x)} ${STAGE.GROUND})">${drawRig(a.rig, { ...a.cur, aL: 0, aR: 0, lid: left < 0.34 && left > 0.26 ? 1 : 0 }, { seed: a.seed, eyeShape: 'dot', front: 'back' })}</g>`;
  return s;
}

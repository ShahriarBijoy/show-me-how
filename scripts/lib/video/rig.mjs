import { clamp, lerp, hash, smoothPath, fmt, INK, PAPER } from './draw.mjs';

// The mascot, as a puppet. A pose is a flat bag of numbers; this file turns a pose into a drawing
// and knows nothing about time or acting (that is acts.mjs) or physics (sim.mjs).
//
// Local coordinates: origin on the ground between the feet, y grows downwards, 1 unit = 1 stage
// pixel at scale 1. Flow stands about 330 tall.

// Outlines traced from assets/flow/front.png, centred on x, bottom of the body at y 0, in units of
// body height. Slightly lopsided on purpose: a symmetric blob looks like a logo.
const BLOB = [[0, -1], [0.185, -0.972], [0.318, -0.862], [0.4, -0.7], [0.437, -0.52], [0.447, -0.36], [0.43, -0.215], [0.375, -0.115], [0.275, -0.045], [0.13, -0.008], [-0.03, 0], [-0.17, -0.02], [-0.3, -0.07], [-0.385, -0.16], [-0.43, -0.29], [-0.432, -0.42], [-0.405, -0.6], [-0.355, -0.755], [-0.3, -0.865], [-0.17, -0.96]];

const ring = (n, fx, fy) => Array.from({ length: n }, (_, i) => { const a = -Math.PI / 2 + (i / n) * Math.PI * 2; return [fx(a), fy(a)]; });

// Body silhouettes a custom mascot can pick from. `flat` ones have straight edges.
export const BODIES = {
  blob: { pts: BLOB, eyeY: -0.53 },
  round: { pts: ring(16, (a) => Math.cos(a) * 0.48, (a) => -0.48 + Math.sin(a) * 0.48), eyeY: -0.54 },
  box: { flat: true, pts: [[-0.42, -0.86], [0.42, -0.88], [0.43, 0], [-0.43, 0]], eyeY: -0.58 },
  tall: { pts: [[0, -1.12], [0.2, -1.08], [0.29, -0.93], [0.3, -0.6], [0.31, -0.3], [0.28, -0.07], [0.16, 0], [-0.16, 0], [-0.28, -0.07], [-0.31, -0.3], [-0.3, -0.6], [-0.29, -0.93], [-0.2, -1.08]], eyeY: -0.8 },
  drop: { pts: [[0.02, -1.12], [0.12, -0.92], [0.28, -0.7], [0.42, -0.46], [0.43, -0.22], [0.3, -0.04], [0, 0.01], [-0.3, -0.04], [-0.43, -0.22], [-0.42, -0.46], [-0.27, -0.7], [-0.1, -0.92]], eyeY: -0.42 },
  ghost: { pts: [[0, -1], [0.27, -0.93], [0.4, -0.7], [0.42, -0.4], [0.45, -0.04], [0.3, -0.1], [0.16, 0], [0, -0.09], [-0.16, 0], [-0.3, -0.1], [-0.45, -0.04], [-0.42, -0.4], [-0.4, -0.7], [-0.27, -0.93]], eyeY: -0.64 },
  cloud: { pts: [[-0.02, -0.86], [0.2, -0.8], [0.3, -0.62], [0.5, -0.56], [0.55, -0.34], [0.46, -0.1], [0.22, -0.04], [0, 0], [-0.24, -0.04], [-0.48, -0.1], [-0.56, -0.33], [-0.48, -0.55], [-0.3, -0.62], [-0.2, -0.8]], eyeY: -0.42 },
};
export const LEGS = ['sticks', 'treads', 'wheels', 'none'];
export const ARMS = ['sticks', 'claws'];
export const TOPS = ['none', 'antenna', 'ears', 'horns', 'tuft'];

export const FLOW_RIG = Object.freeze({ body: 'blob', color: INK, eyes: 2, eyeColor: '', legs: 'sticks', arms: 'sticks', top: 'none', size: 1 });

const BODY_H = 235;
const LEG = 88;
const legOf = (rig) => ({ none: 14, treads: 60, wheels: 56 }[rig.legs] ?? LEG);
const WIDTHS = { stroke: 6.5 };

function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}

// "box #8A8F98 one-eye treads claws antenna" -> rig object. Used by show-me-how.md `rig:` and by
// the storyboard's cast. Words can come in any order; an unknown word is an error so a typo does
// not silently draw the wrong character.
export function parseRig(value) {
  if (!value) return { ...FLOW_RIG };
  if (typeof value === 'object') {
    const r = { ...FLOW_RIG, ...value };
    if (!BODIES[r.body]) throw new Error(`rig body "${r.body}" is unknown. Use ${Object.keys(BODIES).join(' | ')}`);
    if (!LEGS.includes(r.legs)) throw new Error(`rig legs "${r.legs}" is unknown. Use ${LEGS.join(' | ')}`);
    if (!ARMS.includes(r.arms)) throw new Error(`rig arms "${r.arms}" is unknown. Use ${ARMS.join(' | ')}`);
    if (!String(r.top).split(' ').every((t) => TOPS.includes(t))) throw new Error(`rig top "${r.top}" is unknown. Use ${TOPS.join(' | ')}`);
    if (!/^#[0-9a-fA-F]{6}$/.test(r.color)) throw new Error(`rig color must be a 6-digit hex like #111111, got "${r.color}"`);
    if (r.eyeColor && !/^#[0-9a-fA-F]{6}$/.test(r.eyeColor)) throw new Error(`rig eyeColor must be a 6-digit hex, got "${r.eyeColor}"`);
    if (![1, 2].includes(r.eyes)) throw new Error(`rig eyes must be 1 or 2, got ${JSON.stringify(r.eyes)}`);
    r.size = Number.isFinite(r.size) ? clamp(r.size, 0.3, 2.5) : 1;
    return r;
  }
  const r = { ...FLOW_RIG };
  for (const w of String(value).trim().split(/\s+/)) {
    const word = w.toLowerCase();
    if (/^#[0-9a-f]{6}$/.test(word)) r.color = word;
    else if (BODIES[word]) r.body = word;
    else if (word === 'one-eye') r.eyes = 1;
    else if (word === 'two-eyes') r.eyes = 2;
    else if (word === 'no-legs') r.legs = 'none';
    else if (word === 'legs') r.legs = 'sticks';
    else if (word === 'treads' || word === 'wheels') r.legs = word;
    else if (word === 'claws') r.arms = 'claws';
    else if (TOPS.includes(word) && word !== 'none') r.top = r.top === 'none' ? word : r.top.split(' ').includes(word) ? r.top : `${r.top} ${word}`; // a cat has ears and a tuft
    else throw new Error(`rig word "${w}" is unknown. Use a body (${Object.keys(BODIES).join(' ')}), a #rrggbb colour, one-eye, treads | wheels | no-legs, claws, ${TOPS.slice(1).join(' | ')}`);
  }
  return r;
}

// Every number a pose has, with its neutral value. Acts write targets into these; the springs in
// sim.mjs chase them.
export const NEUTRAL = Object.freeze({
  dx: 0, dy: 0,           // offset from the actor's ground point (dy < 0 is up in the air)
  rot: 0,                 // lean in degrees, pivoting between the feet; positive leans right
  sy: 1, sx: 1,           // sy squashes/stretches (width compensates); sx is extra width
  spin: 0,                // whole-body rotation about its middle, degrees
  face: 0,                // -1 looks/turns left, 1 right, 0 at the camera
  lookX: 0, lookY: 0,     // eyes, -1..1
  lid: 0,                 // 0 open, 0.5 half-lidded, 1 shut
  tilt: 0,                // lid slant: 1 angry, -1 worried
  eye: 1,                 // eye size
  mouth: 0,               // 0 none; 1 screaming
  aL: 0, aLx: -120, aLy: -90,   // left arm: how much of it exists (0..1) and where the hand is
  aR: 0, aRx: 120, aRy: -90,    //   hands are relative to the body's bottom centre
  fLx: 0, fLy: 0, fRx: 0, fRy: 0, // feet, offset from where they normally stand
  shiver: 0,              // fast tremble, 0..1
  melt: 0,                // 0..1, turns into a puddle
  fade: 1,
});

export const CHANNELS = Object.keys(NEUTRAL);
export const overBody = (x, y) => Math.hypot(x / 84, (y + 100) / 92) < 1;

// Two-bone limb. Returns the joint so that both halves have length l/2 when they can reach.
function joint(ax, ay, bx, by, len, bend) {
  const dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy) || 1;
  const h = Math.sqrt(Math.max(0, (len / 2) ** 2 - (d / 2) ** 2));
  return [(ax + bx) / 2 + (-dy / d) * h * bend, (ay + by) / 2 + (dx / d) * h * bend];
}

export const rigHeight = (rig) => (BODY_H + legOf(rig)) * rig.size;

// Body frame -> actor frame: where a point given relative to the body's bottom centre ends up.
export function bodyPoint(rig, pose, x, y) {
  const legH = legOf(rig);
  const kx = pose.sx / Math.sqrt(Math.max(0.2, pose.sy));
  const a = (pose.rot * Math.PI) / 180;
  const px = x * kx, py = y * pose.sy;
  const hipY = -legH * clamp(0.35 + 0.65 * pose.sy, 0.15, 1.12) * (1 - pose.melt * 0.95);
  return [(pose.dx + px * Math.cos(a) - py * Math.sin(a)) * rig.size, (pose.dy + hipY + px * Math.sin(a) + py * Math.cos(a)) * rig.size];
}

const toSegment = (x, y, [ax, ay], [bx, by]) => {
  const dx = bx - ax, dy = by - ay, q = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1));
  return Math.hypot(x - ax - q * dx, y - ay - q * dy);
};

// opts: { boil, seed, eyeShape: dot|x|spiral|line|happy|star, t }
export function drawRig(rig, pose, { boil = 0, seed = 7, eyeShape = 'dot', t = 0, pen, front = 'all' } = {}) {
  const body = BODIES[rig.body];
  const dark = luminance(rig.color) < 0.45;
  const eyeFill = rig.eyeColor || (dark ? PAPER : INK);
  const legH = legOf(rig);
  const sy = Math.max(0.12, pose.sy), kx = pose.sx / Math.sqrt(Math.max(0.2, sy));
  const tremble = pose.shiver ? Math.sin(t * 95 + seed) * 5 * pose.shiver : 0;
  const melt = clamp(pose.melt);
  const hipY = -legH * clamp(0.35 + 0.65 * sy, 0.15, 1.12) * (1 - melt * 0.95);
  const a = (pose.rot * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
  // body-local -> actor-local
  const P = (x, y) => [pose.dx + tremble + x * kx * cos - y * sy * sin, pose.dy + hipY + x * kx * sin + y * sy * cos];

  let back = '', mid = '', over = '';
  const stick = (pts, w = WIDTHS.stroke) => `<path d="${smoothPath(pts)}" fill="none" stroke="${INK}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const bent = (p, w = WIDTHS.stroke) => `<path d="M${p.map(([x, y]) => `${fmt(x)} ${fmt(y)}`).join('L')}" fill="none" stroke="${INK}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

  // --- legs: hips ride on the body, feet stay where the pose says, knees do the rest
  if (rig.legs === 'sticks' && melt < 0.7) {
    for (const s of [-1, 1]) {
      const fx = s < 0 ? pose.fLx : pose.fRx, fy = s < 0 ? pose.fLy : pose.fRy;
      const hip = P(s * 0.135 * BODY_H, -6);
      const foot = [pose.dx + s * 36 + fx, Math.min(0, pose.dy) + fy];
      const dir = Math.abs(pose.face) > 0.35 ? Math.sign(pose.face) : s;
      const len = Math.max(legH * 1.02, Math.min(Math.hypot(foot[0] - hip[0], foot[1] - hip[1]), legH * 1.6));
      const knee = joint(hip[0], hip[1], foot[0], foot[1], len, -dir);
      const lift = clamp(-fy / 40) * 10;
      back += bent([hip, knee, foot, [foot[0] + dir * 21, foot[1] + 1 + lift * 0.6]]);
    }
  } else if (rig.legs === 'treads' && pen) {
    const x = pose.dx, y = Math.min(0, pose.dy);
    back += pen.shape([[x - 88, y - 62], [x + 88, y - 62], [x + 104, y - 32], [x + 84, y], [x - 84, y], [x - 104, y - 32]]);
    for (const k of [-58, 0, 58]) back += pen.ellipse(x + k, y - 30, 17, 17);
    back += pen.line(x, y - 62, ...P(0, -8), { width: 16 });
  } else if (rig.legs === 'wheels' && pen) {
    for (const k of [-46, 46]) { const [hx, hy] = P(k, -6); back += pen.line(hx, hy, pose.dx + k, Math.min(0, pose.dy) - 26); back += pen.ellipse(pose.dx + k, Math.min(0, pose.dy) - 26, 26, 26) + pen.dot(pose.dx + k, Math.min(0, pose.dy) - 26, 5); }
  }

  // --- body
  const pts = body.pts.map(([x, y], i) => {
    const j = 0.9 + 1.4 * pose.shiver;
    let bx = x * BODY_H + (hash(seed, i, boil) - 0.5) * 2 * j, by = y * BODY_H + (hash(seed, i + 60, boil) - 0.5) * 2 * j;
    if (melt) { bx *= 1 + melt * 1.15 * (1 + y * 0.5); by *= 1 - melt * 0.86; }
    return P(bx, by);
  });
  const outline = dark ? '' : ` stroke="${INK}" stroke-width="5.5" stroke-linejoin="round"`;
  const bodyD = body.flat ? `M${pts.map(([x, y]) => `${fmt(x)} ${fmt(y)}`).join('L')}Z` : smoothPath(pts, true);
  if (rig.top !== 'none') {
    const topY = Math.min(...body.pts.map((p) => p[1])) * BODY_H * (1 - (melt || 0) * 0.86);
    const [x, y] = P(0, topY + 6), tops = rig.top.split(' ');
    const lag = pose.rot * 0.6;
    if (tops.includes('antenna')) { const [bx, by] = P(-lag * 1.2, topY - 56); mid += stick([[x, y], P(-lag * 0.4, topY - 28), [bx, by]]) + `<circle cx="${fmt(bx)}" cy="${fmt(by)}" r="10" fill="${rig.color}"${outline || ''}/>`; }
    if (tops.includes('ears')) for (const s of [-1, 1]) mid += `<path d="${smoothPath([P(s * 30, topY + 26), P(s * 62, topY - 30), P(s * 84, topY + 44)], true)}" fill="${rig.color}"${outline}/>`;
    if (tops.includes('horns')) for (const s of [-1, 1]) mid += `<path d="M${[P(s * 42, topY + 26), P(s * 74, topY - 34), P(s * 78, topY + 46)].map((p) => p.map(fmt).join(' ')).join('L')}Z" fill="${rig.color}"${outline}/>`;
    if (tops.includes('tuft')) for (const k of [-18, 0, 18]) mid += stick([P(k * 0.4, topY + 8), P(k - lag, topY - 34)], 5);
  }
  mid += `<path d="${bodyD}" fill="${rig.color}"${outline}/>`;

  // --- face
  const fx = pose.face * 0.17 * BODY_H + pose.lookX * 0.045 * BODY_H;
  const ey = body.eyeY * BODY_H + pose.lookY * 0.06 * BODY_H;
  const gap = 0.165 * BODY_H * (1 - 0.32 * Math.abs(pose.face));
  const r0 = (rig.eyes === 1 ? 32 : 9.6) * pose.eye;
  const eyesAt = rig.eyes === 1 ? [[fx, 0]] : [[fx - gap, -1], [fx + gap, 1]];
  const lid = clamp(pose.lid);
  const eyeSpots = [];
  for (const [ex, side] of eyesAt) {
    const [cx, cy] = P(ex * (1 + melt * 0.7), ey * (1 - melt * 0.8));
    // the far eye is a touch smaller when the head is turned: cheap depth
    const r = r0 * (side && Math.sign(pose.face) === side ? 1 - 0.14 * Math.abs(pose.face) : 1);
    eyeSpots.push([cx, cy, r + 4]);
    const mark = (d, w = 4.6) => `<path d="${d}" fill="none" stroke="${eyeFill}" stroke-width="${w}" stroke-linecap="round"/>`;
    if (eyeShape === 'x') { const k = r * 1.05; mid += mark(`M${fmt(cx - k)} ${fmt(cy - k)}L${fmt(cx + k)} ${fmt(cy + k)}M${fmt(cx + k)} ${fmt(cy - k)}L${fmt(cx - k)} ${fmt(cy + k)}`, 5.2); continue; }
    if (eyeShape === 'spiral') {
      const n = 15, sp = Array.from({ length: n }, (_, i) => { const q = (i / (n - 1)) * Math.PI * 4 + t * 7 * (side || 1); const rr = (i / (n - 1)) * r * 1.7; return [cx + Math.cos(q) * rr, cy + Math.sin(q) * rr]; });
      mid += mark(smoothPath(sp), 3.4); continue;
    }
    if (eyeShape === 'happy') { mid += mark(`M${fmt(cx - r * 1.2)} ${fmt(cy + r * 0.5)}Q${fmt(cx)} ${fmt(cy - r * 1.4)} ${fmt(cx + r * 1.2)} ${fmt(cy + r * 0.5)}`, 5.4); continue; }
    if (eyeShape === 'star') { const st = Array.from({ length: 10 }, (_, i) => { const q = -Math.PI / 2 + (i * Math.PI) / 5; const rr = i % 2 ? r * 0.75 : r * 1.75; return `${fmt(cx + Math.cos(q) * rr)} ${fmt(cy + Math.sin(q) * rr)}`; }); mid += `<path d="M${st.join('L')}Z" fill="${eyeFill}"/>`; continue; }
    if (eyeShape === 'line' || lid > 0.93) { mid += mark(`M${fmt(cx - r * 1.05)} ${fmt(cy)}L${fmt(cx + r * 1.05)} ${fmt(cy)}`, 5); continue; }
    // an eye is a disc with the lid's chord cut off the top; the chord slants with `tilt`
    if (lid < 0.03 && Math.abs(pose.tilt) < 0.05) mid += `<circle cx="${fmt(cx)}" cy="${fmt(cy)}" r="${fmt(r)}" fill="${eyeFill}"/>`;
    else {
      const slant = -pose.tilt * (side || (pose.face < -0.1 ? -1 : 1)) * (side ? 0.55 : 0.4);
      const cut = Math.max(lid, Math.abs(pose.tilt) * 0.34) * 2 - 1; // -1 open .. 1 shut, in radii
      const base = Math.asin(clamp(cut, -0.98, 0.98));
      const a0 = base + slant, a1 = Math.PI - base + slant;
      mid += `<path d="M${fmt(cx + Math.cos(a0) * r)} ${fmt(cy + Math.sin(a0) * r)}A${fmt(r)} ${fmt(r)} 0 ${cut < 0 ? 1 : 0} 1 ${fmt(cx + Math.cos(a1) * r)} ${fmt(cy + Math.sin(a1) * r)}Z" fill="${eyeFill}"/>`;
    }
    if (rig.eyes === 1) mid += `<circle cx="${fmt(cx + pose.lookX * r * 0.4 + pose.face * r * 0.2)}" cy="${fmt(cy + pose.lookY * r * 0.4)}" r="${fmt(r * 0.36)}" fill="${dark ? INK : PAPER}"/>`;
  }
  if (pose.mouth > 0.04) {
    const [mx, my] = P(fx, ey + 0.2 * BODY_H);
    mid += `<ellipse cx="${fmt(mx)}" cy="${fmt(my)}" rx="${fmt(9 + 13 * pose.mouth)}" ry="${fmt(3 + 24 * pose.mouth)}" fill="${eyeFill}"/>`;
  }

  // --- arms: grow out of the body when needed, like they were always there
  for (const s of [-1, 1]) {
    const on = clamp(s < 0 ? pose.aL : pose.aR);
    if (on < 0.04 || melt > 0.6) continue;
    // on a turned body both shoulders move round towards the side it faces
    const shoulder = P(s * 0.36 * BODY_H * (1 - 0.25 * Math.abs(pose.face)) + pose.face * 0.09 * BODY_H, -0.4 * BODY_H);
    const target = P(s < 0 ? pose.aLx : pose.aRx, s < 0 ? pose.aLy : pose.aRy);
    const hx = lerp(shoulder[0], target[0], on), hy = lerp(shoulder[1], target[1], on);
    const d = Math.hypot(hx - shoulder[0], hy - shoulder[1]);
    const elbow = joint(shoulder[0], shoulder[1], hx, hy, Math.max(118 * on, d * 1.015), s * (hy < shoulder[1] ? 1 : -1));
    // An arm in front of the body has the body's own colour, so it gets a light edge there, and the
    // hand becomes a mitten: otherwise a facepalm is an invisible gesture.
    const tx = lerp(s * 0.36 * BODY_H, s < 0 ? pose.aLx : pose.aRx, on), ty = lerp(-0.4 * BODY_H, s < 0 ? pose.aLy : pose.aRy, on);
    const inFront = on > 0.5 && overBody(tx, ty) && (s < 0 ? pose.inL : pose.inR) !== false;
    if (inFront) {
      const edge = dark ? PAPER : INK, line = [shoulder, elbow, [hx, hy]];
      over += `<path d="${smoothPath(line)}" fill="none" stroke="${edge}" stroke-width="22" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${fmt(hx)}" cy="${fmt(hy)}" r="29" fill="${edge}"/>`
        + `<path d="${smoothPath(line)}" fill="none" stroke="${rig.color}" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${fmt(hx)}" cy="${fmt(hy)}" r="25" fill="${rig.color}"/>`;
      continue;
    }
    // The arm starts inside the body, where only its passing over an eye would show: the eye wins.
    const crossed = eyeSpots.filter(([cx, cy, r]) => Math.min(toSegment(cx, cy, shoulder, elbow), toSegment(cx, cy, elbow, [hx, hy])) < r + 6);
    if (crossed.length) {
      const id = `arm${seed}${s < 0 ? 'l' : 'r'}`;
      over += `<clipPath id="${id}"><path clip-rule="evenodd" d="M-4000 -4000H4000V4000H-4000Z${crossed.map(([cx, cy, r]) => `M${fmt(cx - r)} ${fmt(cy)}a${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(2 * r)} 0a${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(-2 * r)} 0Z`).join('')}"/></clipPath><g clip-path="url(#${id})">${stick([shoulder, elbow, [hx, hy]])}</g>`;
    } else over += stick([shoulder, elbow, [hx, hy]]);
    const q = Math.atan2(hy - elbow[1], hx - elbow[0]);
    const spread = rig.arms === 'claws' ? [-0.75, 0.75] : [-0.55, 0.05, 0.6];
    const fl = rig.arms === 'claws' ? 22 : 13;
    for (const k of spread) over += bent([[hx, hy], [hx + Math.cos(q + k) * fl, hy + Math.sin(q + k) * fl]], rig.arms === 'claws' ? 7 : 4.6);
  }

  const wrap = (s) => {
    if (!s) return '';
    const tf = [];
    if (rig.size !== 1) tf.push(`scale(${rig.size})`);
    if (Math.abs(pose.spin) > 0.2) tf.push(`rotate(${pose.spin.toFixed(1)} ${fmt(pose.dx)} ${fmt(pose.dy + hipY - BODY_H * 0.45)})`);
    const op = pose.fade < 0.99 ? ` opacity="${Math.max(0, pose.fade).toFixed(2)}"` : '';
    return tf.length || op ? `<g${tf.length ? ` transform="${tf.join(' ')}"` : ''}${op}>${s}</g>` : s;
  };
  if (front === 'back') return wrap(back + mid);
  if (front === 'front') return wrap(over);
  return wrap(back + mid + over);
}

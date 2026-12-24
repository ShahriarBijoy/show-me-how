import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { PROPS, PROP_NAMES } from '../scripts/lib/video/props/index.mjs';
import { makePen, hashString } from '../scripts/lib/video/draw.mjs';
import { makeText } from '../scripts/lib/video/text.mjs';

const EXPECTED = `box door database
paper stack envelope clipboard book sticky folder desk laptop monitor card mug phone
server bucket pipe funnel conveyor queue shelf drawer safe trash mailbox cloud cache
machine lever button gauge switch gear scale gate traffic clock alarm robot hourglass
key lock shield ticket stamp magnifier flag sign signpost ladder rope plug bulb trophy megaphone
bug fire bomb anvil piano banana hole spring cactus brick boulder duck grave balloon crown spotlight
text custom image`.split(/\s+/);
// `image` draws nothing without a loaded picture, so it only has to follow the contract here
const DRAWN = EXPECTED.filter((n) => n !== 'image');

const text = makeText();
const colors = { ink: '#111111', paper: '#ffffff', flow: '#F28C28', warn: '#D93025', note: '#1A73E8' };
const SHAPES = [{ d: 'M-90 0L-90 -150L90 -150L90 0Z' }, { d: 'M-90 -150C-60 -210 60 -210 90 -150Z', fill: 'flow', width: 4 }];

// The props as a storyboard would use them: labelled, and with something in `custom`.
function filled(name) {
  const p = { ...PROPS[name].params };
  for (const k of ['label', 'left', 'right']) if (p[k] === '') p[k] = name;
  if (name === 'custom') p.shapes = SHAPES;
  return p;
}
const numeric = (name) => Object.keys(PROPS[name].params).filter((k) => typeof PROPS[name].params[k] === 'number');
function draw(name, over = {}, { t = 1.3, boil = 0 } = {}) {
  const P = PROPS[name];
  return P.draw({ pen: makePen({ seed: hashString(name) % 997, boil }), text, colors, p: { ...filled(name), ...over }, t, w: P.w, h: P.h });
}
const clean = (svg, what) => {
  assert.equal(typeof svg, 'string', what);
  const bad = /NaN|undefined|Infinity|null|\[object/.exec(svg);
  assert.ok(!bad, `${what}: ${bad?.[0]} in ${svg.slice(Math.max(0, (bad?.index ?? 0) - 80), (bad?.index ?? 0) + 40)}`);
};

test('the cupboard holds exactly the props we promise', () => {
  assert.deepEqual([...PROP_NAMES].sort(), [...EXPECTED].sort());
});

test('every prop follows the contract', () => {
  for (const [name, P] of Object.entries(PROPS)) {
    assert.ok(P.w > 0 && P.h > 0, `${name} needs a size`);
    assert.ok(typeof P.about === 'string' && P.about.length > 20, `${name} needs an about line`);
    assert.equal(typeof P.draw, 'function', `${name} needs draw()`);
    assert.deepEqual(Object.keys(P.knobs).sort(), Object.keys(P.params).sort(), `${name}: knobs and params must list the same names`);
  }
});

test('knobs can be anywhere, or nonsense, without breaking the markup', () => {
  for (const name of DRAWN) {
    clean(draw(name), name);
    clean(PROPS[name].draw({ pen: makePen(), text, colors, p: { ...PROPS[name].params }, t: 0, w: PROPS[name].w, h: PROPS[name].h }), `${name} bare`);
    for (const k of numeric(name)) {
      for (const v of [0, 0.37, 0.5, 1, -1, 2, 13.5]) clean(draw(name, { [k]: v }), `${name} ${k}=${v}`);
      // box, door and database do their own reading of p and expect numbers
      if (!['box', 'door', 'database'].includes(name)) for (const v of ['0.5', '', null, undefined, 'lots', NaN]) clean(draw(name, { [k]: v }), `${name} ${k}=${JSON.stringify(v)}`);
    }
  }
});

test('the same frame is always the same drawing, and a re-trace is not', () => {
  for (const name of DRAWN) {
    assert.equal(draw(name), draw(name), name);
    if (name !== 'text') assert.notEqual(draw(name), draw(name, {}, { boil: 1 }), `${name} does not boil`);
  }
});

test('labels, however long, stay letters: nothing from a storyboard reaches the markup raw', () => {
  const nasty = '"/><script>alert(1)</script> antidisestablishmentarianism & co';
  for (const name of DRAWN) {
    const over = Object.fromEntries(Object.keys(PROPS[name].params).filter((k) => typeof PROPS[name].params[k] === 'string').map((k) => [k, nasty]));
    const svg = draw(name, over);
    clean(svg, name);
    assert.ok(!/script|alert/.test(svg), name);
  }
  const svg = draw('custom', { shapes: [{ d: 'M0 0L50 -50"/><script>x</script>', fill: 'url(#x)', stroke: '"><b', width: '9"' }, null, 'M0 0', { d: 42 }, { d: 'L1 1' }, { fill: 'flow' }] });
  clean(svg, 'custom');
  assert.ok(!/script|url|<b/.test(svg));
});

test('custom understands every path command and stops at the first broken one', () => {
  const d = (path) => /<path d="([^"]*)"/.exec(draw('custom', { label: '', shapes: [{ d: path }] }))?.[1];
  assert.match(d('M0 0 h10 v-10 l-5-5 q5 5 5 9 t3 3 c1 1 2 2 3 3 s1 1 2 2 a5 5 0 0 1 6 6 z'), /^M.*L.*L.*L.*Q.*T.*C.*S.*A.*Z$/);
  assert.match(d('M0 0 L10 -10 L20'), /^M[^L]*L[^L]*$/);
  assert.equal(d('hello'), undefined);
  // relative and absolute say the same thing
  assert.equal(d('M10 -10 l20 -5 v-8'), d('M10 -10 L30 -15 V-23'));
});

test('card: + is new, - is struck out, and lines arrive one by one', () => {
  const lines = ['- old', '+ new', 'same'];
  const svg = draw('card', { lines });
  assert.ok(svg.includes(colors.warn) && svg.includes(colors.note));
  assert.ok(!draw('card', { lines, shown: 0.3 }).includes(colors.note));
  assert.ok(draw('card', { lines: 'one\ntwo' }).length > draw('card', { lines: [] }).length);
});

// Overhang the engine has to live with; the flaps of an open box are meant to stick out.
const LOOSE = { box: 0.45 };
// A hole and a pool of light lie on the floor, so half of them is in front of the ground line.
const BELOW = { hole: 32, spotlight: 32 };

test('every prop is drawn inside its own box, and there is something to see', async () => {
  const jobs = [];
  for (const name of DRAWN) {
    jobs.push([name, {}, true]);
    for (const k of numeric(name)) for (const v of [0, 0.5, 1]) if (v !== PROPS[name].params[k]) jobs.push([name, { [k]: v }, false]);
  }
  await Promise.all(jobs.map(async ([name, over, mustShow]) => {
    const { w, h } = PROPS[name], K = Math.min(0.3, 160 / Math.max(w, h)), pad = 0.5;
    const W = Math.ceil(w * (1 + 2 * pad) * K), H = Math.ceil(h * (1 + 2 * pad) * K);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="100%" height="100%" fill="#fff"/><g transform="translate(${W / 2} ${h * (1 + pad) * K}) scale(${K})">${draw(name, over)}</g></svg>`;
    const { data, info } = await sharp(Buffer.from(svg)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    let x0 = W, x1 = -1, y0 = H, y1 = -1, ink = 0;
    for (let y = 0, i = 0; y < info.height; y++) for (let x = 0; x < info.width; x++, i += info.channels) {
      if (Math.min(data[i], data[i + 1], data[i + 2]) > 170) continue;
      ink++;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    const what = `${name} ${JSON.stringify(over)}`, slack = LOOSE[name] ?? 0.2, eps = 1.5;
    if (mustShow) assert.ok(ink > 40, `${what} is nearly empty (${ink} px)`);
    if (!ink) return;
    const mx = Math.max(w * slack, 30) * K + eps, my = Math.max(h * slack, 30) * K + eps;
    const L = (W - w * K) / 2, T = h * pad * K;
    assert.ok(x0 >= L - mx && x1 <= L + w * K + mx, `${what} is too wide: ${Math.round((x0 - W / 2) / K)}..${Math.round((x1 - W / 2) / K)} in a width of ${w}`);
    assert.ok(y0 >= T - my && y1 <= T + h * K + (BELOW[name] ?? 14) * K + eps, `${what} is too tall: ${Math.round((y0 - T) / K - h)}..${Math.round((y1 - T) / K - h)} in a height of ${h}`);
  }));
});

test('props stay cheap to draw', () => {
  for (const name of DRAWN) {
    const n = (draw(name).match(/<(path|circle)/g) ?? []).length;
    assert.ok(n <= 60, `${name} is made of ${n} elements`);
  }
});

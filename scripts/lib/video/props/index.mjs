// The prop cupboard. A prop is a small drawing with a few knobs the storyboard can turn.
//
// Contract, for every file in this folder:
//   export const NAME = { w, h, about, params: { knob: default }, knobs: { knob: 'what it does' }, draw(c) }
//   - Local coordinates: origin at the BOTTOM CENTRE of the prop, y grows downwards, so the drawing
//     lives in x -w/2..w/2 and y -h..0 and stands on the ground by itself. w/h are its natural
//     size on a 1920x1080 stage (the mascot is about 330 tall).
//   - draw(c) returns an SVG string. c = { pen, text, colors, p, t, w, h }
//       pen     makePen() from draw.mjs: line/poly/shape/rect/curve/ellipse/arc/dot/arrow/group
//       text    makeText() from text.mjs: text.draw(str, {x, y, size, fill, maxWidth, maxLines})
//       colors  { ink, paper, flow, warn, note }: brand accents. Use them sparingly.
//       p       params merged with what the storyboard set; numeric knobs may be mid-tween (0.37)
//       image   { href, w, h } of a loaded picture, for the `image` prop only
//       t       seconds since the scene began, for idle motion (a flame, a blinking lamp)
//   - Closed shapes are filled with paper so they hide what is behind them. Nothing is shaded.
//   - Deterministic: no Math.random, no Date. Use hash() from draw.mjs.
import * as basics from './basics.mjs';
import * as paper from './paper.mjs';
import * as storage from './storage.mjs';
import * as machines from './machines.mjs';
import * as access from './access.mjs';
import * as hazards from './hazards.mjs';
import * as generic from './generic.mjs';
import { image } from './image.mjs';

export const PROPS = { ...basics, ...paper, ...storage, ...machines, ...access, ...hazards, ...generic, image };

export const PROP_NAMES = Object.keys(PROPS);

// How big a prop is, in its own px (the stage shows them 1.3x). Most have one size; a drawing says
// its own, and lettering is as big as its words.
export function propBox(is, params = {}) {
  const def = PROPS[is], own = def.box?.({ ...def.params, ...params }) ?? def;
  return { w: params.w ?? own.w, h: params.h ?? own.h };
}

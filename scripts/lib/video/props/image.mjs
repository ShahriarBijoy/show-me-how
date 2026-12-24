// A picture file as a prop. make.mjs loads it once and clears the paper around the drawing.
export const image = {
  w: 420, h: 320,
  about: 'a picture file on the stage, for the one set piece no prop here can stand in for. White around the drawing becomes transparent',
  params: { src: '', w: 420, h: 320 },
  knobs: { src: 'file, relative to the storyboard', w: 'widest it may get, px', h: 'tallest it may get, px' },
  // keeps its proportions inside w x h, standing on the ground
  draw({ image: pic, w, h }) {
    if (!pic) return '';
    const k = Math.min(w / pic.w, h / pic.h), iw = pic.w * k, ih = pic.h * k;
    return `<image x="${(-iw / 2).toFixed(1)}" y="${(-ih).toFixed(1)}" width="${iw.toFixed(1)}" height="${ih.toFixed(1)}" href="${pic.href}"/>`;
  },
};

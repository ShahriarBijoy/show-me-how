#!/usr/bin/env node
// Draws the panels of a storybook in code: no image model, no key, no network. Prints one JSON line
// and exits 0; read success from `ok`, like video.mjs.
//
//   node scripts/panels.mjs --panels P.json --out DIR [--sheet sheet.png] [--only 2,4] [--cwd REPO]
//   node scripts/panels.mjs --panels P.json --lint
//
// The vocabulary (acts, props) is the cartoon's: node scripts/video.mjs catalog acts | props
import { dirname, resolve } from 'node:path';
import { loadDesign } from './lib/design.mjs';

const args = process.argv.slice(2), opt = {};
for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[i + 1] === undefined || args[i + 1].startsWith('--') ? true : args[++i];
const say = (o) => console.log(JSON.stringify(o)), FLAGS = ['panels', 'out', 'sheet', 'only', 'cwd', 'lint'];

async function main() {
  const odd = Object.keys(opt).filter((k) => !FLAGS.includes(k));
  if (odd.length) throw new Error(`there is no --${odd.join(', --')}. Flags: ${FLAGS.map((f) => `--${f}`).join(' ')}`);
  if (typeof opt.panels !== 'string' || !(opt.lint || typeof opt.out === 'string')) { console.error('usage: panels.mjs --panels P.json --out DIR [--sheet S.png] [--only 2,4] [--cwd REPO] | --panels P.json --lint'); process.exit(2); }
  const P = await import('./lib/video/panels.mjs'), cwd = resolve(typeof opt.cwd === 'string' ? opt.cwd : process.cwd()), design = loadDesign(cwd);
  const file = resolve(opt.panels), { book, source, errors, warnings } = P.readPanels(file);
  if (!errors.length) warnings.push(...P.lettersNote(book, design, cwd));
  if (opt.lint || errors.length) return say({ ok: !errors.length, errors, warnings });
  const only = typeof opt.only === 'string' ? opt.only.split(',').map(Number) : undefined;
  const r = await P.drawPanels({ book, source, design, cwd, base: dirname(file), out: opt.out, only, sheet: typeof opt.sheet === 'string' ? opt.sheet : undefined });
  say({ ok: true, ...r, warnings: [...warnings, ...P.strangerNote(book, design)] });
}

main().catch((err) => say({ ok: false, stderr: err.message }));

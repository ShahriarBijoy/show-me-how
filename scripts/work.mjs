#!/usr/bin/env node
// The work folder of a run, and what is left when it is over. Prints one JSON line and exits 0; read
// success from `ok`.
//
//   node scripts/work.mjs start --dir REPO/.show-me-how/NAME [--cwd REPO]                     makes it, hidden from git
//   node scripts/work.mjs clean --dir REPO/.show-me-how/NAME --made MOVIE.mp4|DIR [--cwd REPO]  removes it; needs the finished result
//   node scripts/work.mjs open  --from MOVIE.mp4|DIR --out REPO/.show-me-how/NAME/BOARD.json [--cwd REPO]            gets the storyboard or the panels back out
import { clean, open, start } from './lib/work.mjs';

const [, , cmd, ...rest] = process.argv, opt = {}, NEEDS = { start: ['dir'], clean: ['dir', 'made'], open: ['from', 'out'] };
for (let i = 0; i < rest.length; i++) if (rest[i].startsWith('--')) opt[rest[i].slice(2)] = rest[i + 1] === undefined || rest[i + 1].startsWith('--') ? true : rest[++i];
if (!NEEDS[cmd]) { console.error('usage: work.mjs start | clean | open  (see the top of scripts/work.mjs)'); process.exit(2); }

const say = (o) => console.log(JSON.stringify(o)), cwd = typeof opt.cwd === 'string' ? opt.cwd : process.cwd();
try {
  for (const n of NEEDS[cmd]) if (typeof opt[n] !== 'string') throw new Error(`${cmd} needs --${n}`);
  say(await { start, clean, open }[cmd]({ ...opt, cwd }));
} catch (e) { say({ ok: false, stderr: e.message }); }

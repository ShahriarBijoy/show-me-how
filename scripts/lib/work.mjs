import { copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from 'node:path';
import { readSource } from './source.mjs';

// Everything a run needs on the way (storyboard, recordings, contact sheets) lives in one folder,
// REPO/.show-me-how/<name>. Git never sees it, and it goes when the result is finished.
const ROOT = '.show-me-how', IGNORE = '.gitignore';
const isLink = (path) => lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink();
// Nothing we make is a link. One in here came with the repo, and writing through it could reach any file.
function refuseLinks(dir) {
  for (const e of existsSync(dir) ? readdirSync(dir, { withFileTypes: true }) : []) {
    const path = join(dir, e.name);
    if (isLink(path)) throw new Error(`${path} is a link, so nothing is written here. Remove the link and try again`);
    if (e.isDirectory()) refuseLinks(path);
  }
}
const PICTURE = /\.(png|jpe?g|webp)$/i;

function workFolder(dir, cwd) {
  const root = join(resolve(cwd), ROOT), path = resolve(dir);
  if (relative(root, dirname(path)) !== '') throw new Error(`${path}: this only makes and only removes a folder directly inside ${root}`);
  // a repo can bring a link with this name, and it could point anywhere
  for (const p of [root, path]) if (isLink(p)) throw new Error(`${p} is a link, so it is left alone. Remove the link and try again`);
  return { root, path };
}

export function start({ dir, cwd }) {
  const { root, path } = workFolder(dir, cwd); refuseLinks(path); if (isLink(join(root, IGNORE))) throw new Error(`${join(root, IGNORE)} is a link. Remove it and try again`);
  mkdirSync(path, { recursive: true });
  if (!existsSync(join(root, IGNORE))) writeFileSync(join(root, IGNORE), '*\n');
  return { ok: true, dir: path };
}

// Recordings cost money or a share of the day's free requests, so they outlive the work folder by a
// week, outside the repo. They are named by their content: whoever needs the same line finds it.
const CLIP = /^[0-9a-f]{12}\.wav$/, WEEK = 7 * 864e5;
// a film without a narrator has a silence for every line, and nobody needs those back
const speaks = (wav) => readFileSync(wav).subarray(44).some((byte) => byte !== 0);
export const voiceStore = (home = homedir()) => join(home, ROOT, 'voice');

function keepVoice(from, home) {
  if (!existsSync(from)) return;
  try {
    const store = voiceStore(home); mkdirSync(store, { recursive: true });
    for (const f of readdirSync(from)) if (CLIP.test(f) && speaks(join(from, f))) copyFileSync(join(from, f), join(store, f));
    for (const f of readdirSync(store)) if (CLIP.test(f) && Date.now() - statSync(join(store, f)).mtimeMs > WEEK) rmSync(join(store, f), { force: true });
  } catch { /* a sandbox may not let us write there: then a changed film is read again, and nothing else is lost */ }
}

// Moves a clip back into the work folder. Moved and not copied: one that is deleted there because it
// sounds wrong must not come back.
export function fetchVoice(file, home) {
  const kept = join(voiceStore(home), basename(file)); if (existsSync(file) || !existsSync(kept)) return;
  try { copyFileSync(kept, file); rmSync(kept, { force: true }); } catch { /* recorded again */ }
}

const filesIn = (dir) => readdirSync(dir).sort();
const panelsIn = (dir) => filesIn(dir).filter((f) => /^\d\d\.(webp|png)$/.test(f));

// Removes the work folder once `made` is there and complete: the film, the storybook's folder, or any
// other file that was the point of the run.
export function clean({ dir, made, cwd, home }) {
  try {
    const { root, path } = workFolder(dir, cwd), result = resolve(made), film = extname(result).toLowerCase() === '.mp4';
    if (!existsSync(result)) throw new Error(`${result} is not there yet, so the work folder stays`);
    if (!relative(path, result).startsWith('..') && !isAbsolute(relative(path, result))) throw new Error(`${result} is inside the work folder, so it would be deleted too`);
    const book = statSync(result).isDirectory();
    if (film ? !readSource(result) : book && !panelsIn(result).length) throw new Error(`${result} ${film ? 'does not carry its storyboard' : 'has no panels'}, so the work folder stays. ${film ? 'Render it again first' : 'Draw them first'}`);
    keepVoice(join(path, 'voice'), home);
    rmSync(path, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    // the last one out takes the folder along; another run may still be busy in there
    if (existsSync(root) && filesIn(root).every((f) => f === IGNORE)) { rmSync(join(root, IGNORE), { force: true }); rmdirSync(root); }
    return { ok: true, removed: path, kept: film || book ? filesIn(book ? result : dirname(result)) : [basename(result)] };
  } catch (e) { return { ok: false, stderr: e.message }; }
}

// Puts what a finished film, or a folder of panels, was made from back into a work folder.
export async function open({ from, out, cwd }) {
  const path = resolve(from), target = resolve(out), folder = dirname(target), film = statSync(path).isFile();
  workFolder(folder, cwd);
  const parts = (film ? [path] : panelsIn(path).map((f) => join(path, f))).map(readSource);
  if (!parts.length) throw new Error(`${path} has no panels (01.webp, 02.webp, ...)`);
  if (parts.some((p) => !p)) throw new Error(`${path} ${film ? 'was' : 'has panels that were'} not made by show-me-how${film ? '' : ' in code'}, or by a version before 0.8, which kept the ${film ? '.storyboard.json' : '.panels.json'} next to it`);
  const board = film ? parts[0].storyboard : { ...parts[0].book, panels: parts.map((p) => p.panel) }, pictures = Object.assign({}, ...parts.map((p) => p.files));
  // the file can come from anybody, so it may only bring pictures, and only into this folder
  for (const name of Object.keys(pictures)) if (/^[\\/]|^\w:|(^|[\\/])\.\.([\\/]|$)/.test(name) || !PICTURE.test(name)) throw new Error(`${path} brings a file called "${name}"; this will not write that`);
  refuseLinks(folder); mkdirSync(folder, { recursive: true });
  for (const [name, data] of Object.entries(pictures)) { const file = join(folder, name); mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, Buffer.from(data, 'base64')); }
  writeFileSync(target, `${JSON.stringify(board, null, 2)}\n`);
  return { ok: true, board: target, pictures: Object.keys(pictures) };
}

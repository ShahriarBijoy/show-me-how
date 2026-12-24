import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { findOnPath } from '../which.mjs';

// ffmpeg is never shipped with the plugin: the builds on npm are GPL and this is MIT. Whoever has
// none can fetch one of those builds with a single npm command. It needs no admin rights and no new
// terminal, and it lives in the home folder because a plugin's own folder is replaced by updates.
export function findFfmpeg({ env = process.env, run = spawnSync, home = homedir(), which = (c) => findOnPath(c, { env }), exists = existsSync } = {}) {
  const own = join(home, '.show-me-how'), fetched = join(own, 'node_modules', 'ffmpeg-static', process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg');
  const install = `npm install --prefix "${own}" ffmpeg-static`;
  let poor = false;
  for (const bin of [env.FFMPEG_PATH, which('ffmpeg'), exists(fetched) ? fetched : null].filter(Boolean)) {
    const r = run(bin, ['-hide_banner', '-encoders'], { encoding: 'utf8', timeout: 15000 });
    if (r.status === 0 && /libx264/.test(r.stdout)) return { ok: true, bin, note: 'ffmpeg ready' };
    poor ||= r.status === 0;
  }
  return { ok: false, install, note: `${poor ? 'the ffmpeg on this computer cannot write H.264 (no libx264)' : 'ffmpeg not found'}. \`${install}\` fetches one (about 80 MB, once, no admin rights).` };
}

const raster = (svg, width) => sharp(Buffer.from(svg)).resize(width === 1920 ? undefined : { width }).removeAlpha();

// Rasterises frames in parallel but hands them to ffmpeg strictly in order, never holding more
// than `ahead` of them: one raw 1080p frame is 6 MB, so an unbounded queue would eat the machine.
export async function encode({ frames, total, out, audio, fps, width = 1920, ffmpeg = 'ffmpeg', crf = 24, ahead = 8, onProgress }) {
  const height = Math.round((width * 9) / 16);
  const args = ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${width}x${height}`, '-r', String(fps), '-i', 'pipe:0'];
  if (audio) args.push('-i', audio);
  args.push('-map', '0:v', ...(audio ? ['-map', '1:a', '-c:a', 'aac', '-b:a', '160k'] : []), '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'animation', '-crf', String(crf),
    '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', out);
  const p = spawn(ffmpeg, args, { stdio: ['pipe', 'ignore', 'pipe'] });
  let err = '', dead = false;
  p.stderr.on('data', (d) => { err += d; });
  p.stdin.on('error', () => { dead = true; }); // ffmpeg died; the exit code below says why
  const exit = new Promise((res) => { p.on('close', (code) => { dead = true; res(code); }); p.on('error', (e) => { err += e.message; dead = true; res(1); }); });
  sharp.concurrency(1); // frames already run side by side; more threads inside each one only get in the way
  const queue = [];
  let done = 0;
  const flush = async () => {
    const buf = await queue.shift();
    if (dead) return;
    // not events.once(): it rejects on EPIPE and would hide what ffmpeg has to say about it
    if (!p.stdin.write(buf)) await Promise.race([new Promise((res) => p.stdin.once('drain', res)), exit]);
    done++; if (onProgress && done % 60 === 0) onProgress(done, total);
  };
  try {
    for (const svg of frames) {
      if (dead) break;
      const job = raster(svg, width).raw().toBuffer(); job.catch(() => {}); // awaited in order in flush()
      queue.push(job);
      if (queue.length >= ahead) await flush();
    }
    while (queue.length && !dead) await flush();
  } catch (e) {
    // A frame that cannot be drawn must not leave ffmpeg waiting on its input forever. Outside
    // Windows it takes a polite SIGTERM as "finish up", and finishing up means reading more input.
    p.stdin.destroy(); p.kill('SIGKILL'); await exit; throw e;
  }
  p.stdin.end();
  const code = await exit;
  if (code !== 0) throw new Error(`ffmpeg failed (${code}): ${err.slice(-1500)}`);
  return { frames: done, out };
}

export async function still(svg, out, width = 960) { await raster(svg, width).png().toFile(out); return out; }

// One finished panel; the format follows the file name.
export async function picture(svg, out, { width = 1600, quality = 80 } = {}) {
  const img = raster(svg, width);
  await (/\.png$/i.test(out) ? img.png({ palette: true, quality }) : img.webp({ quality })).toFile(out);
}

// Contact sheet: the whole video at a glance, for the author's review pass.
export async function contactSheet(shots, out, { cols = 4, width = 480 } = {}) {
  const h = Math.round((width * 9) / 16), rows = Math.ceil(shots.length / cols), gap = 8;
  const tiles = await Promise.all(shots.map(async (s, i) => ({ input: await raster(s, width).png().toBuffer(), left: gap + (i % cols) * (width + gap), top: gap + Math.floor(i / cols) * (h + gap) })));
  await sharp({ create: { width: gap + cols * (width + gap), height: gap + rows * (h + gap), channels: 3, background: '#999999' } }).composite(tiles).png().toFile(out);
  return out;
}

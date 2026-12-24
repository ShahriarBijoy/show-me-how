import { statSync } from 'node:fs';
import { posix, win32 } from 'node:path';

const isFile = (p) => { try { return statSync(p).isFile(); } catch { return false; } };

// The absolute path of a program on PATH, or null. On Windows a bare name is looked up in the
// current folder first, and these scripts run inside whatever repo or pull request is being
// explained: an ffmpeg.exe lying in there must never be the one that runs. Relative PATH entries
// ("." and empty ones) are the same hole, so they are skipped too.
export function findOnPath(cmd, { env = process.env, platform = process.platform, exists = isFile } = {}) {
  const { join, isAbsolute, delimiter } = platform === 'win32' ? win32 : posix;
  const path = env[Object.keys(env).find((k) => k.toUpperCase() === 'PATH')] ?? '';
  const name = platform === 'win32' && !/\.exe$/i.test(cmd) ? `${cmd}.exe` : cmd;
  for (const dir of path.split(delimiter).map((d) => d.replace(/^"|"$/g, ''))) if (isAbsolute(dir) && exists(join(dir, name))) return join(dir, name);
  return null;
}

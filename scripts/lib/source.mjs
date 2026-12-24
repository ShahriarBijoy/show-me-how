import { appendFileSync, closeSync, fstatSync, openSync, readSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';

// What a finished film or panel was made from, kept inside the finished file. So a repo holds the
// result and nothing else, and the result can still be opened and changed next year.
//
// It is one box at the very end: size, 'uuid', our id, gzipped JSON, size again. That is how MP4
// carries private data, and whatever comes after the end of a WebP or PNG is skipped by every reader.
const ID = Buffer.from('show-me-how/src1'), HEAD = 8 + ID.length, MOST = 64 * 2 ** 20;

export function pack(file, source) {
  const body = gzipSync(JSON.stringify(source)), size = Buffer.alloc(4); size.writeUInt32BE(HEAD + body.length + 4);
  appendFileSync(file, Buffer.concat([size, Buffer.from('uuid'), ID, body, size]));
}

// null when the file carries nothing of ours
export function readSource(file) {
  const fd = openSync(file, 'r');
  try {
    const total = fstatSync(fd).size, take = (at, n) => { const b = Buffer.alloc(n); return b.subarray(0, readSync(fd, b, 0, n, at)); };
    if (total < HEAD + 4) return null;
    const size = take(total - 4, 4).readUInt32BE(); if (size < HEAD + 4 || size > total || size > MOST) return null;
    const box = take(total - size, size);
    if (box.readUInt32BE() !== size || box.toString('latin1', 4, 8) !== 'uuid' || !box.subarray(8, HEAD).equals(ID)) return null;
    return JSON.parse(gunzipSync(box.subarray(HEAD, -4), { maxOutputLength: MOST }).toString('utf8'));
  } catch { return null; } finally { closeSync(fd); }
}

// The pictures that were on stage, as the stage loaded them: checked, no larger than they are drawn,
// and without what a camera writes into a photo. A storyboard can name any file on this computer, and
// the result is made to be shared.
export const picturesOf = (images) => Object.fromEntries([...images].map(([name, { copy }]) => [name, copy.toString('base64')]));

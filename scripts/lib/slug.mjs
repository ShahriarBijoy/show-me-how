import { createHash } from 'node:crypto';

export function slugify(text) {
  return String(text)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function topicSlug(topic) {
  const s = slugify(topic).slice(0, 60).replace(/^-+|-+$/g, '');
  if (s) return s;
  // A topic in Cyrillic or Chinese has no letters left here. It still needs a folder of its own.
  const t = String(topic).trim();
  return t ? `topic-${createHash('sha256').update(t).digest('hex').slice(0, 6)}` : 'untitled';
}

export function shotFilename(n, title) {
  return `${String(n).padStart(2, '0')}-${topicSlug(title)}`;
}

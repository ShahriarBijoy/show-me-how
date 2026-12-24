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
  const all = slugify(topic), cut = all.slice(0, 60);
  const s = (all.length > 60 && all[60] !== '-' && cut.includes('-', 30) ? cut.slice(0, cut.lastIndexOf('-')) : cut).replace(/^-+|-+$/g, ''); // never half a word
  if (s) return s;
  // A topic in Cyrillic or Chinese has no letters left here. It still needs a folder of its own.
  const t = String(topic).trim();
  return t ? `topic-${createHash('sha256').update(t).digest('hex').slice(0, 6)}` : 'untitled';
}

export function shotFilename(n, title) {
  return `${String(n).padStart(2, '0')}-${topicSlug(title)}`;
}

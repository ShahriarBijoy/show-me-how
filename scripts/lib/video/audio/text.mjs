// Narration text carries Gemini's inline markup: <sigh>, <short pause>, and |uh-huh| for an
// overlapping aside. Captions, the OS voices, the length estimate and word alignment all need to
// agree on which words are left once that is removed, so they share this one tokenizer.
const TAG = /(?<![\p{L}\p{N}_])<\/?[a-z][a-z -]*>/giu; // not the <String> of List<String>
const SHORT = '\uE000', LONG = '\uE001', VOCAL = '\uE002';
const MARKS = /[\uE000-\uE002]/g;

const mark = (tag) => (/long\s+pause/i.test(tag) ? LONG : /pause/i.test(tag) ? SHORT : VOCAL);

function marked(text) {
  return String(text ?? '')
    .replace(MARKS, '')
    .replace(/\|([^|\n]+)\|/g, '$1')
    .replace(new RegExp(`\\s*(${TAG.source})\\s*`, 'giu'), (_, tag) => `${mark(tag)} `)
    // "well <sigh>, fine" must not leave a comma standing on its own as a word.
    .replace(/([\uE000-\uE002]) ([,.;:!?…]+)(?=\s|$)/g, '$2$1');
}

export function plainText(text) {
  return marked(text).replace(MARKS, '').replace(/\s+/g, ' ').trim();
}

// Seconds of silence a narrator typically leaves, and how strongly each mark predicts one.
const PAUSES = [
  [/[.!?…]+["'”’)\]]*$|\.{3}$/u, 0.35, 3],
  [/[;:]["'”’)\]]*$|^[-–—]+$|[–—]$|--$/u, 0.2, 2],
  [/,["'”’)\]]*$/u, 0.15, 1.5],
];
export const PAUSE_TAG = { short: 0.4, long: 1.0 };

// One token per whitespace-separated word of plainText(text), in order. `pause`/`strength`
// describe the gap after the word, `asked` is the part of it a pause tag asked for, and `vocal`
// counts sounds such as a sigh that take up time in the clip without being a word. `lead` is the same for anything before the first word.
export function tokenize(text) {
  const lead = { pause: 0, asked: 0, strength: 0, vocal: 0 };
  const tokens = [];
  for (const raw of marked(text).split(/\s+/)) {
    if (!raw) continue;
    const word = raw.replace(MARKS, '');
    const hit = word && PAUSES.find(([re]) => re.test(word));
    if (word) tokens.push({ word, pause: hit ? hit[1] : 0, asked: 0, strength: hit ? hit[2] : 0, vocal: 0 });
    const at = tokens.at(-1) ?? lead;
    for (const m of raw.match(MARKS) ?? []) {
      if (m === VOCAL) { at.vocal++; at.strength = Math.max(at.strength, 1); continue; }
      at.asked += m === LONG ? PAUSE_TAG.long : PAUSE_TAG.short;
      at.pause += m === LONG ? PAUSE_TAG.long : PAUSE_TAG.short;
      at.strength = Math.max(at.strength, 3) + (m === LONG ? 2 : 1);
    }
  }
  return { lead, tokens };
}

export const hasWords = (text) => /[\p{L}\p{N}]/u.test(plainText(text));

// How many words long a text is to say. Chinese, Japanese and Thai put no spaces between words, so
// there the characters count: about 4.5 a second where each is a syllable, 8 where it is not.
const SYLLABLE = /\p{Script=Han}/gu, LETTER = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/gu;
const PACE = 2.6;
function wordsIn(token) {
  if (!/[\p{L}\p{N}]/u.test(token)) return 0;
  const unspaced = (token.match(SYLLABLE)?.length ?? 0) / 4.5 + (token.match(LETTER)?.length ?? 0) / 8;
  return unspaced ? unspaced * PACE : 1;
}
export const wordCount = (text) => tokenize(text).tokens.reduce((n, t) => n + wordsIn(t.word), 0);

// ~2.6 words a second is an unhurried narrator. Used to pace silent videos and to notice a TTS
// clip that is far too long or short for its text.
export function estimateSeconds(text) {
  const { lead, tokens } = tokenize(text);
  let s = wordCount(text) / PACE + lead.pause + lead.vocal * 0.5;
  tokens.forEach((t, i) => { s += t.vocal * 0.5 + (i < tokens.length - 1 ? t.pause : 0); });
  return Math.round(s * 1000) / 1000;
}

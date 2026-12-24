// Google's prebuilt voices, with the one-word character Google gives each of them.
// https://aistudio.google.com/docs/speech-generation
export const VOICES = [
  ['Zephyr', 'Bright'], ['Puck', 'Upbeat'], ['Charon', 'Informative'], ['Kore', 'Firm'], ['Fenrir', 'Excitable'],
  ['Leda', 'Youthful'], ['Orus', 'Firm'], ['Aoede', 'Breezy'], ['Callirrhoe', 'Easy-going'], ['Autonoe', 'Bright'],
  ['Enceladus', 'Breathy'], ['Iapetus', 'Clear'], ['Umbriel', 'Easy-going'], ['Algieba', 'Smooth'], ['Despina', 'Smooth'],
  ['Erinome', 'Clear'], ['Algenib', 'Gravelly'], ['Rasalgethi', 'Informative'], ['Laomedeia', 'Upbeat'], ['Achernar', 'Soft'],
  ['Alnilam', 'Firm'], ['Schedar', 'Even'], ['Gacrux', 'Mature'], ['Pulcherrima', 'Forward'], ['Achird', 'Friendly'],
  ['Zubenelgenubi', 'Casual'], ['Vindemiatrix', 'Gentle'], ['Sadachbia', 'Lively'], ['Sadaltager', 'Knowledgeable'], ['Sulafat', 'Warm'],
].map(([name, label]) => ({ name, label }));

// `style` describes delivery only, in a few words. Google's docs warn that long styles and
// meta-instructions ("keep the same timbre") make the voice drift between calls, and every
// narration line is its own call. Age, accent and gender belong to the choice of voice instead.
export const TONES = {
  sarcastic: {
    id: 'sarcastic', label: 'Sarcastic narrator', voice: 'Schedar', music: 'sneaky',
    style: 'Lively, playful sarcasm with big swings in pitch and pace. Amused, animated, enjoying the disaster.',
    blurb: 'A narrator who has seen this bug before, and is enjoying it far too much.',
  },
  documentary: {
    id: 'documentary', label: 'Nature documentary', voice: 'Enceladus', music: 'curious',
    style: 'Hushed, reverent nature documentary, as if not to startle the animal.',
    blurb: 'A hushed nature documentary about a blob in its natural habitat: work.',
  },
  noir: {
    id: 'noir', label: 'Noir detective', voice: 'Algenib', music: 'noir',
    style: 'Tired, low and world-weary, like a detective at the end of a long night.',
    blurb: 'A tired detective. It was a quiet night in production. Too quiet.',
  },
  hype: {
    id: 'hype', label: 'Sports commentator', voice: 'Fenrir', music: 'hype',
    style: 'Breathless live sports commentary, fast and wildly over-excited.',
    blurb: 'A sports commentator losing their mind over a cache lookup.',
  },
  corporate: {
    id: 'corporate', label: 'Corporate onboarding', voice: 'Laomedeia', music: 'muzak',
    style: 'Relentlessly cheerful corporate training video, smiling a little too hard.',
    blurb: 'A cheerful onboarding video that is dying inside.',
  },
  bedtime: {
    id: 'bedtime', label: 'Bedtime story', voice: 'Vindemiatrix', music: 'lullaby',
    style: 'Soft, slow bedtime story, gently and increasingly concerned.',
    blurb: 'A gentle storyteller who grows concerned about where this story is going.',
  },
  plain: {
    id: 'plain', label: 'Plain and friendly', voice: 'Achird', music: 'curious',
    style: 'Clear, warm and friendly.',
    blurb: 'A clear, friendly explanation with no jokes in the voice.',
  },
};

export const DEFAULT_TONE = 'sarcastic';

export function resolveTone(id = DEFAULT_TONE) {
  const key = String(id || DEFAULT_TONE).trim().toLowerCase();
  if (!Object.hasOwn(TONES, key)) throw new Error(`Unknown tone "${id}". Use ${Object.keys(TONES).join(' | ')}`);
  return TONES[key];
}

export function isGoogleVoice(name) {
  return VOICES.some((v) => v.name.toLowerCase() === String(name ?? '').trim().toLowerCase());
}

// '' or 'auto' means the tone's own voice. The OS engines and non-Gemini OpenRouter models have
// voice names of their own that we cannot list, so for those any name is passed through.
// So is one nobody will speak with: it must not stop a silent film.
export function resolveVoice(name = '', tone = DEFAULT_TONE, { backend = '', model = '' } = {}) {
  const wanted = String(name ?? '').trim();
  if (!wanted || wanted.toLowerCase() === 'auto') return (typeof tone === 'object' && tone ? tone : resolveTone(tone)).voice;
  const hit = VOICES.find((v) => v.name.toLowerCase() === wanted.toLowerCase());
  if (hit) return hit.name;
  if (backend === 'system' || backend === 'silent' || (backend === 'openrouter' && model && !/gemini/i.test(model))) return wanted;
  throw new Error(`Unknown voice "${name}". Use ${VOICES.map((v) => `${v.name} (${v.label})`).join(', ')}`);
}

import { resolve } from 'node:path';
import { defaultWhich } from '../../backends/codex.mjs';
import { fetchWithTimeout, httpFailure } from '../../backends/http.mjs';
import { runTool, systemSpeech } from './system-voice.mjs';
import { estimateSeconds, plainText } from './text.mjs';
import { isGoogleVoice } from './voices.mjs';
import { decodePcm16, isRiff, readWav, trimSilence, writeWav } from './wav.mjs';

export { estimateSeconds, plainText };

// Detection order for `auto`. Google's voice acts. Without a key nobody speaks: the script is on
// screen and the music carries it, like a silent film. The computer's own voice reads the jokes
// like a parking announcement, so it only speaks when somebody asks for it by name.
export const TTS_ORDER = ['gemini-api', 'openrouter'];
export const TTS_BACKENDS = [...TTS_ORDER, 'system', 'silent'];

export const GOOGLE_VOICE_HINT = 'For a narrator set GEMINI_API_KEY: a free key takes a minute at https://aistudio.google.com/apikey';

// List price of audio output at 25 tokens per second, plus a line's text input, rounded up.
// Google charges half of this until 2026-12-31; the full price is used so an estimate errs high.
// OpenRouter passes the vendor price through. https://aistudio.google.com/docs/pricing
export const TTS_PRICES_AS_OF = '2026-12';
export const TTS_MODELS = [
  { id: 'gemini-3.8-flash-tts', label: 'Gemini 3.8 Flash TTS', usdPerMinute: 0.028, default: true },
  { id: 'gemini-3.8-flash-lite-tts', label: 'Gemini 3.8 Flash Lite TTS', usdPerMinute: 0.019 },
];

const KEYS = { 'gemini-api': 'GEMINI_API_KEY', openrouter: 'OPENROUTER_API_KEY' };

// The same Google model is `gemini-...` at Google and `google/gemini-...` at OpenRouter. Accepting
// either spelling for both means switching keys does not also mean editing the model setting.
export function resolveTtsModel(backend, model = '') {
  if (!(backend in KEYS)) return '';
  const wanted = String(model || TTS_MODELS.find((m) => m.default).id);
  if (backend === 'openrouter') {
    const id = wanted.startsWith('gemini-') ? `google/${wanted}` : wanted;
    if (!/^[\w.-]+\/[\w.:-]+$/.test(id)) throw new Error(`TTS model "${model}" is not an openrouter model id (expected vendor/model, e.g. google/${TTS_MODELS[0].id})`);
    return id;
  }
  const id = wanted.replace(/^google\//, '');
  if (!TTS_MODELS.some((m) => m.id === id)) throw new Error(`TTS model "${model}" is not a ${backend} model. Use ${TTS_MODELS.map((m) => m.id).join(' | ')}`);
  return id;
}

export function usdPerMinute(backend, model = '') {
  if (!(backend in KEYS)) return 0;
  return TTS_MODELS.find((m) => m.id === String(model).replace(/^google\//, ''))?.usdPerMinute;
}

const SYSTEM_TOOLS = { win32: [['powershell'], 'Windows voice'], darwin: [['say'], 'macOS voice'] };
const LINUX_TOOLS = [['espeak-ng', 'espeak'], 'espeak voice'];

function probe(name, { env, platform, which }) {
  const key = KEYS[name];
  if (key) return env[key] ? { ready: true } : { ready: false, problem: `${key} is not set` };
  const [tools, label] = SYSTEM_TOOLS[platform] ?? LINUX_TOOLS;
  return tools.some((t) => which(t)) ? { ready: true, label } : { ready: false, problem: `no system voice found (looked for ${tools.join(', ')})` };
}

export function detectTts({ pinned = 'auto', model = '', env = process.env, platform = process.platform, which = defaultWhich } = {}) {
  if (pinned !== 'auto' && !TTS_BACKENDS.includes(pinned)) throw new Error(`Unknown TTS backend "${pinned}". Use auto | ${TTS_BACKENDS.join(' | ')}`);
  const hint = Object.values(KEYS).some((k) => env[k]) ? '' : ` ${GOOGLE_VOICE_HINT}`;
  const finish = (name, { label }) => {
    if (name === 'system') return { name, note: `system (${label}, free).${hint}`, estimatedUsdPerMinute: 0 };
    const id = resolveTtsModel(name, model);
    const usd = usdPerMinute(name, id);
    const cost = usd === undefined ? 'cost depends on the model' : `~$${usd.toFixed(3)}/minute of speech`;
    return { name, model: id, note: `${name} (${id}, ${cost})`, ...(usd === undefined ? {} : { estimatedUsdPerMinute: usd }) };
  };
  if (pinned === 'silent') return { name: 'silent', note: 'silent (pinned): the script as text on screen, with music', estimatedUsdPerMinute: 0 };
  if (pinned !== 'auto') {
    const d = probe(pinned, { env, platform, which });
    if (!d.ready) throw new Error(`TTS backend "${pinned}" is pinned but ${d.problem}.${pinned === 'gemini-api' ? ` ${GOOGLE_VOICE_HINT}` : ''}`);
    return finish(pinned, d);
  }
  for (const name of TTS_ORDER) {
    const d = probe(name, { env, platform, which });
    if (d.ready) return finish(name, d);
  }
  return { name: 'silent', note: `silent (no voice key): the script as text on screen, with music.${hint}`, needsKey: true, estimatedUsdPerMinute: 0 };
}

export const GEMINI_TTS_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/interactions';
export const OPENROUTER_TTS_ENDPOINT = 'https://openrouter.ai/api/v1/audio/speech';

// The transcript is read out verbatim, so delivery notes may only travel in the annotation.
export function buildGeminiTtsRequest({ text, voice, style = '', model, apiKey }) {
  const part = { type: 'text', text };
  if (style) part.annotations = [{ type: 'speech_metadata', style }];
  const body = {
    model,
    input: [{ type: 'user_input', content: [part] }],
    response_format: { type: 'audio' },
    generation_config: { speech_config: [{ voice }] },
  };
  return { url: GEMINI_TTS_ENDPOINT, init: { method: 'POST', headers: { 'x-goog-api-key': apiKey, 'content-type': 'application/json' }, body: JSON.stringify(body) } };
}

export function buildOpenRouterTtsRequest({ text, voice, style = '', model, apiKey }) {
  // OpenRouter gives a WAV for Google's voices; most other vendors refuse that and send bare samples
  const body = { model, input: text, voice, response_format: /gemini/i.test(model) ? 'wav' : 'pcm' };
  if (style) body.instructions = style;
  return {
    url: OPENROUTER_TTS_ENDPOINT,
    init: {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'content-type': 'application/json', 'HTTP-Referer': 'https://github.com/ShahriarBijoy/show-me-how', 'X-Title': 'show-me-how' },
      body: JSON.stringify(body),
    },
  };
}

// Google documents a WAV for plain requests and headerless samples for streamed ones. Telling them
// apart by the magic bytes instead of the declared type survives either being served.
export function decodeAudio(bytes, mime = '') {
  if (isRiff(bytes)) { const { samples, sampleRate } = readWav(bytes); return { samples, sampleRate }; }
  if (bytes.toString('latin1', 0, 3) === 'ID3' || /mpeg|mp3|ogg|flac/i.test(mime)) throw new Error(`expected WAV audio but got ${mime || 'mp3'}`);
  return { samples: decodePcm16(bytes), sampleRate: Number(/rate=(\d+)/.exec(mime)?.[1]) || 24000 };
}

export function parseGeminiTtsResponse(json) {
  const parts = (json?.steps ?? []).filter((s) => s?.type === 'model_output').flatMap((s) => s.content ?? []);
  const audio = parts.filter((p) => p?.type === 'audio' && p.data).at(-1) ?? (json?.output_audio?.data ? json.output_audio : null);
  if (!audio) {
    const why = parts.find((p) => p?.text)?.text ?? json?.error?.message ?? json?.status ?? 'empty response';
    throw new Error(`gemini returned no audio: ${String(why).slice(0, 500)}`);
  }
  return decodeAudio(Buffer.from(audio.data, 'base64'), audio.mime_type ?? audio.mimeType ?? '');
}

const MAX_WAIT_MS = 60_000;

// Retry-After is either seconds or a date. Google usually sends neither and puts a `retryDelay`
// in the error body, which on the free tier is the only way to know when the minute rolls over.
function serverWaitMs(res, bodyText) {
  const header = res.headers?.get?.('retry-after');
  if (header) return /^\s*\d+(\.\d+)?\s*$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now();
  const delay = /"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/.exec(bodyText)?.[1];
  if (delay) return Number(delay) * 1000;
  // "Please retry in 20h30m", "retry in 36.2s"
  const said = /retry in ((?:\d+(?:\.\d+)?[hms])+)/i.exec(bodyText)?.[1];
  return said ? [...said.matchAll(/([\d.]+)([hms])/gi)].reduce((ms, [, n, u]) => ms + Number(n) * { h: 3600e3, m: 60e3, s: 1e3 }[u.toLowerCase()], 0) : NaN;
}

// Waiting out a daily limit is pointless, so it is not retried, and the message says what else works.
const DAILY = /requests? per day|PerDay|daily (limit|quota)/i;
function dailyLimit(backend, model, waitMs) {
  const lite = TTS_MODELS.find((m) => !m.default).id, hours = waitMs > 0 ? ` It resets in about ${waitMs < 5400e3 ? `${Math.ceil(waitMs / 60e3)} min` : `${Math.round(waitMs / 3600e3)} h`}.` : '';
  return `today's free requests for ${model} are used up.${hours} Options: ${model.endsWith(lite) ? '' : `--tts-model ${lite} (same voices, its own daily limit, but it needs more requests and sometimes adds words that are not in the script), `}--tts silent (text on screen and music), --tts system (this computer's voice), or turn on billing for the ${KEYS[backend]} project`;
}

const transient = (message, waitMs) => Object.assign(new Error(message), { transient: true, waitMs });

async function request({ backend, text, voice, style, model, env, fetch, timeoutMs }) {
  const keyVar = KEYS[backend];
  const apiKey = env[keyVar]?.trim();
  if (!apiKey) throw new Error(`${keyVar} is not set`);
  if (/[^\x21-\x7e]/.test(apiKey)) throw new Error(`${keyVar} has characters in it that no key has; copy the key again`);
  const build = backend === 'gemini-api' ? buildGeminiTtsRequest : buildOpenRouterTtsRequest;
  const { url, init } = build({ text, voice, style, model, apiKey });
  // Reading the body inside the timed call matters here: speech is generated while it is sent, so
  // a stalled model can answer 200 straight away and then never finish.
  const readAll = async (u, i) => {
    const res = await fetch(u, i);
    const body = !res.ok ? await res.text() : backend === 'gemini-api' ? await res.json() : Buffer.from(await res.arrayBuffer());
    return { res, body };
  };
  let answer, clip;
  try {
    answer = await fetchWithTimeout(readAll, url, init, timeoutMs);
  } catch (err) {
    throw transient(err.message);
  }
  const { res, body } = answer;
  if (!res.ok) {
    if (res.status === 429 && DAILY.test(body)) throw new Error(dailyLimit(backend, model, serverWaitMs(res, body)));
    const message = httpFailure(res.status, body, keyVar);
    throw res.status === 429 || res.status >= 500 ? transient(message, serverWaitMs(res, body)) : new Error(message);
  }
  try {
    clip = backend === 'gemini-api' ? parseGeminiTtsResponse(body) : decodeOpenRouter(body, res.headers?.get?.('content-type') ?? '');
  } catch (err) {
    throw transient(err.message);
  }
  if (!clip.samples.some((v) => Math.abs(v) > 0.001)) throw transient(`${backend} returned empty audio`);
  return clip;
}

function decodeOpenRouter(bytes, mime) {
  if (/json/i.test(mime) || bytes[0] === 0x7b) throw new Error(`openrouter returned no audio: ${bytes.toString('utf8', 0, 500)}`);
  return decodeAudio(bytes, mime);
}

async function withRetries(call, sleep, attempts = 3) {
  for (let n = 1; ; n++) {
    try {
      return await call();
    } catch (err) {
      if (!err.transient || n >= attempts) throw err;
      const wait = err.waitMs > 0 ? err.waitMs : 1000 * 3 ** (n - 1);
      await sleep(Math.min(MAX_WAIT_MS, wait));
    }
  }
}

// How far a clip's length is from what its text should take, as a log ratio; 0 when plausible.
// A TTS model that reads the style note aloud, or drops half the line, still answers 200.
function implausibility(seconds, expected) {
  const ratio = Math.max(seconds, 0.01) / Math.max(expected, 0.01);
  return (ratio < 0.35 || ratio > 3) && Math.abs(seconds - expected) > 2 ? Math.abs(Math.log(ratio)) : 0;
}

const trimmed = ({ samples, sampleRate, ...rest }) => ({ ...rest, sampleRate, samples: trimSilence(samples, sampleRate).samples });
const length = (clip) => clip.samples.length / clip.sampleRate;

async function apiSpeech(args, sleep) {
  const expected = estimateSeconds(args.text);
  const take = async () => trimmed(await withRetries(() => request(args), sleep));
  const first = await take();
  const off = implausibility(length(first), expected);
  if (!off) return { ...first, billedSeconds: length(first) };
  // A failed second take is no reason to lose the first one.
  const second = await take().catch(() => null);
  const best = second && implausibility(length(second), expected) < off ? second : first;
  const billedSeconds = length(first) + (second ? length(second) : 0);
  const stillOff = implausibility(length(best), expected);
  return { ...best, billedSeconds, ...(stillOff ? { warning: `clip is ${length(best).toFixed(1)}s but the text should take about ${expected.toFixed(1)}s` } : {}) };
}

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

export async function speak({ backend, text, voice = '', style = '', model = '', out, env = process.env, fetch = globalThis.fetch, platform = process.platform, run = runTool, sleep = wait, timeoutMs = 120_000 }) {
  try {
    if (!TTS_BACKENDS.includes(backend)) throw new Error(`Unknown TTS backend "${backend}". Use ${TTS_BACKENDS.join(' | ')}`);
    out = resolve(out);
    let clip, estimatedUsd = 0;
    if (backend === 'silent') {
      clip = { sampleRate: 24000, samples: new Float32Array(Math.round(estimateSeconds(text) * 24000)) };
    } else if (backend === 'system') {
      // Tones name a Google voice; the OS has never heard of it and should pick its own.
      clip = trimmed(await systemSpeech({ text, voice: isGoogleVoice(voice) ? '' : voice, platform, env, run }));
      if (!clip.samples.some((v) => Math.abs(v) > 0.001)) throw new Error(`this computer's voice${clip.voice ? ` (${clip.voice})` : ''} cannot read "${plainText(text)}"; it may not know the language`);
    } else {
      const id = resolveTtsModel(backend, model);
      clip = await apiSpeech({ backend, text, voice, style, model: id, env, fetch, timeoutMs }, sleep);
      const rate = usdPerMinute(backend, id);
      estimatedUsd = rate === undefined ? undefined : rate * clip.billedSeconds / 60;
    }
    writeWav(out, clip.samples, clip.sampleRate);
    return {
      ok: true, backend, out, seconds: length(clip),
      ...(estimatedUsd === undefined ? {} : { estimatedUsd }),
      ...(clip.voice ? { voice: clip.voice } : {}),
      ...(clip.warning ? { warning: clip.warning } : {}),
    };
  } catch (err) {
    // the one way out for every error, wherever its text came from
    const key = env[KEYS[backend]]?.trim();
    return { ok: false, backend, out, stderr: key ? err.message.replaceAll(key, '***') : err.message };
  }
}
